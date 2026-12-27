/** @jest-environment jsdom */
/*
 * Runs of random edits (move, delete, cut, move keys, undo, redo) in programs that have parse errors: no text goes but the blocks asked for, no
 * words fall out of the blocks (model/loose-words.ts), undo and redo give back exactly what was, and the page is what a fresh drawing of the
 * text would be. The programs are those of e2e/shown with one or two characters put in or taken out.
 */
import * as fs from "fs";
import * as path from "path";
import { redo, undo, undoDepth } from "@codemirror/commands";
import { checkBlockEditor } from "../src/editor/check";
import type { EditorInternals } from "../src/editor/lezer-view";
import { walk } from "../src/model/doc";
import type { BNode, Slot } from "../src/model/types";
import { all, key, make, text } from "./helpers";
import { keysProbe } from "./keys-probe";
import { LANGUAGES } from "./languages";
import { mulberry32 } from "./soak-gen";

const RUNS = 40;
const EDITS = 5;
const JUNK = [")", "(", "}", "{", "]", "[", '"', "=", ",", ";", "end", "<"];
const OPS = ["move", "up", "down", "delete", "cut", "undo", "redo"] as const;

const words = (s: string): string[] => s.match(/[\p{L}\p{N}_$]+/gu) ?? [];
/** the letters and digits of `s`, sorted: a word near a parse error can be cut in two by a move, but none of it goes */
const letters = (s: string): string =>
  words(s).join("").split("").sort().join("");
/** is every letter of `part` in `whole`, as many times? (both sorted) */
function within(part: string, whole: string): boolean {
  let at = 0;
  for (const c of part) {
    while (at < whole.length && whole[at] < c) at++;
    if (whole[at++] !== c) return false;
  }
  return true;
}
/** `t` without the text of `blocks` */
const without = (t: string, blocks: readonly BNode[]): string =>
  blocks.reduce(
    (s, b) => s.slice(0, b.from) + " ".repeat(b.to - b.from) + s.slice(b.to),
    t
  );
/**
 * the words of a form that come and go with a block in it (`JOIN u ON a`, `transform t using a:`, `case a when b`), and the name at the end of an
 * element, which changes with the one at its start
 */
const COME_AND_GO =
  /\b(ON|USING|OFFSET|LIMIT|using|hiding|when|if|for|else|from|as|extends|implements|throws|where)\b|<\/[^>]*>?/g;
const kept = (s: string): string => letters(s.replace(COME_AND_GO, " "));

/** where `b` can be moved: a list that is not in it, or a gap between the roots */
function placeFor(
  ed: EditorInternals,
  b: BNode,
  pick: <T>(from: readonly T[]) => T
): { slot: Slot; index: number } {
  const slots: Slot[] = [ed.slotOfNode(ed.roots()[0])!];
  for (const r of ed.roots())
    walk(r, (n) => {
      if (n === b) return false;
      for (const s of n.slots) if (s.kind !== "one" && !s.pieces) slots.push(s);
    });
  const slot = pick(slots);
  return { slot, index: pick([...slot.nodes.keys(), slot.nodes.length]) };
}

function act(
  ed: EditorInternals,
  op: (typeof OPS)[number],
  b: BNode,
  pick: <T>(from: readonly T[]) => T
): void {
  if (op === "undo") undo(ed.view);
  else if (op === "redo") redo(ed.view);
  else if (op === "move") {
    try {
      ed.moveNode(b, placeFor(ed, b, pick));
    } catch {
      // (there is no place for a block there: nothing is changed, which is what the caller sees)
    }
  } else {
    ed.focusNode(b);
    const el = ed.renderer.element(b) as HTMLElement;
    if (op === "up" || op === "down") {
      const k = op === "up" ? "PageUp" : "PageDown";
      key(el, k, { altKey: true, code: k });
      return;
    }
    if (!ed.selectedBlocks().includes(b)) key(el, " ");
    const target = ed.renderer.element(b) as HTMLElement;
    if (op === "delete") return void key(target, "Delete");
    const e = new Event("cut", { bubbles: true, cancelable: true });
    Object.defineProperty(e, "clipboardData", { value: { setData: () => {} } });
    target.dispatchEvent(e);
  }
}

test.each(LANGUAGES.map((l) => l.id))("%s", (id) => {
  const programs = fs
    .readFileSync(path.join(__dirname, `../e2e/shown/${id}.txt`), "utf8")
    .replace(/\n$/, "")
    .split("\n%%\n")
    .filter((p) => p.length < 300);
  let edits = 0;
  for (let seed = 1; seed <= RUNS; seed++) {
    const random = mulberry32(seed);
    const pick = <T>(from: readonly T[]): T =>
      from[Math.floor(random() * from.length)];
    let program = pick(programs);
    for (let n = 1 + Math.floor(random() * 2); n > 0; n--) {
      const at = Math.floor(random() * (program.length + 1));
      program =
        random() < 0.5
          ? program.slice(0, at) + pick(JUNK) + program.slice(at)
          : program.slice(0, at) + program.slice(at + 1);
    }
    const ed = make(id, program);
    const { view } = ed;
    for (let k = 0; k < EDITS; k++) {
      const blocks = all(ed).filter(
        (n) => n.kind !== "comment" && n.kind !== "error" && n.to > n.from
      );
      if (!blocks.length) break;
      const op = pick(OPS);
      const b = pick(blocks);
      const before = text(ed);
      const loose = keysProbe(ed, false).loose;
      const depth = undoDepth(view.state);
      const own = before.slice(b.from, b.to);
      // (a block that an edit before this one left selected goes too)
      const goes =
        op === "delete" || op === "cut"
          ? [...new Set([...ed.selectedBlocks(), b])]
          : [];
      const left = without(before, goes);
      // (a cut takes the comments that go with the blocks: they are on the clipboard)
      const clip = op === "cut" ? ed.copyTexts(goes).join("\n") : "";
      act(ed, op, b, pick);
      const after = text(ed);
      const what = [seed, op, own, before, after];
      expect([...what, checkBlockEditor(ed)]).toEqual([...what, []]);
      if (after === before || op === "undo" || op === "redo") continue;
      edits++;
      expect([
        ...what,
        within(kept(left), letters(`${after}\n${clip}`)),
      ]).toEqual([...what, true]);
      expect([...what, keysProbe(ed, false).loose <= loose]).toEqual([
        ...what,
        true,
      ]);
      expect([...what, undoDepth(view.state)]).toEqual([...what, depth + 1]);
      undo(view);
      expect([...what, text(ed)]).toEqual([...what, before]);
      redo(view);
      expect([...what, text(ed)]).toEqual([...what, after]);
    }
    ed.destroy();
  }
  expect(edits).toBeGreaterThan(RUNS / 2);
});
