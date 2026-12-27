/** @jest-environment jsdom */
/*
 * Runs of random edits (move, delete, cut, paste, a template from the toolbar, move keys, undo, redo) in programs that have parse errors: no text
 * goes but the blocks asked for, no words fall out of the blocks (model/loose-words.ts), undo and redo give back exactly what was, and the page is
 * what a fresh drawing of the text would be. The programs are those of e2e/shown with one or two characters put in or taken out.
 * Then: a block that is cut and pasted back goes where it was, whether there is a parse error somewhere else or not.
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
const OPS = [
  "move",
  "up",
  "down",
  "delete",
  "cut",
  "paste",
  "pasteOver",
  "template",
  "undo",
  "redo",
] as const;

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

/** a cut or a paste on the block `b`; `clip` is what the clipboard holds */
function clipboard(
  ed: EditorInternals,
  type: "cut" | "paste",
  b: BNode,
  clip: { text: string }
): void {
  const e = new Event(type, { bubbles: true, cancelable: true });
  Object.defineProperty(e, "clipboardData", {
    value: {
      setData: (_: string, t: string) => (clip.text = t),
      getData: () => clip.text,
    },
  });
  (ed.renderer.element(b) as HTMLElement).dispatchEvent(e);
}
/** close the edit box that a template opens, or a paste that does not parse */
const closeBox = (ed: EditorInternals): void =>
  void ed.view.dom.querySelector(".blocks-edit")?.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "Escape",
      bubbles: true,
      cancelable: true,
    })
  );
/** select `b`, and nothing else */
function select(ed: EditorInternals, b: BNode): void {
  ed.clearSelection();
  ed.focusNode(b);
  key(ed.renderer.element(b) as HTMLElement, " ");
}

function act(
  ed: EditorInternals,
  op: (typeof OPS)[number],
  b: BNode,
  other: string,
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
  } else if (op === "template") {
    const { name } = pick(ed.templates());
    try {
      if (pick([true, false])) ed.insertTemplate(name, b);
      else ed.insertTemplateAt(name, placeFor(ed, b, pick));
    } catch {
      // (as above)
    }
    closeBox(ed);
  } else if (op === "paste" || op === "pasteOver") {
    if (op === "pasteOver") select(ed, b);
    else {
      ed.clearSelection();
      ed.focusNode(b);
    }
    clipboard(ed, "paste", b, { text: other });
    closeBox(ed);
  } else {
    ed.focusNode(b);
    const el = ed.renderer.element(b) as HTMLElement;
    if (op === "up" || op === "down") {
      const k = op === "up" ? "PageUp" : "PageDown";
      key(el, k, { altKey: true, code: k });
      return;
    }
    if (!ed.selectedBlocks().includes(b)) key(el, " ");
    if (op === "delete") key(ed.renderer.element(b) as HTMLElement, "Delete");
    else clipboard(ed, "cut", b, { text: "" });
  }
}

const IDS = LANGUAGES.map((l) => l.id);
const programsOf = (id: string): string[] =>
  fs
    .readFileSync(path.join(__dirname, `../e2e/shown/${id}.txt`), "utf8")
    .replace(/\n$/, "")
    .split("\n%%\n")
    .filter((p) => p.length < 300);
const blocksOf = (ed: EditorInternals): BNode[] =>
  all(ed).filter(
    (n) => n.kind !== "comment" && n.kind !== "error" && n.to > n.from
  );

test.each(IDS)("edits (%s)", (id) => {
  const programs = programsOf(id);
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
      const blocks = blocksOf(ed);
      if (!blocks.length) break;
      const op = pick(OPS);
      const b = pick(blocks);
      const from = pick(blocks);
      const before = text(ed);
      const other = before.slice(from.from, from.to);
      const loose = keysProbe(ed, false).loose;
      const depth = undoDepth(view.state);
      const own = before.slice(b.from, b.to);
      // (a block that an edit before this one left selected goes too)
      const goes =
        op === "delete" || op === "cut"
          ? [...new Set([...ed.selectedBlocks(), b])]
          : op === "pasteOver" || (op === "paste" && ed.isBlank(b))
            ? [b]
            : [];
      const left = without(before, goes);
      // (a cut takes the comments that go with the blocks, and a paste replaces them)
      const clip = op === "delete" ? "" : ed.copyTexts(goes).join("\n");
      act(ed, op, b, other, pick);
      const after = text(ed);
      const what = [seed, op, own, other, before, after];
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

/** cut the `nth` block of `program` and paste it back beside each block that touches the place where it was: what the program is then, spaces aside */
function backAgain(
  id: string,
  program: string,
  nth: number
): { errors: number; after: string[] } {
  const ed = make(id, program);
  const errors = ed.errorCount();
  const b = blocksOf(ed)[nth];
  const { from } = b;
  select(ed, b);
  const clip = { text: "" };
  clipboard(ed, "cut", b, clip);
  const touching = (): BNode[] =>
    blocksOf(ed).filter((n) => Math.abs(n.from - from) < 3 || n.to === from);
  const cut = text(ed);
  const after = touching().map((_, i) => {
    const depth = undoDepth(ed.view.state);
    const n = touching()[i];
    ed.focusNode(n);
    clipboard(ed, "paste", n, clip);
    closeBox(ed);
    const now = text(ed).replace(/\s+/g, "");
    if (undoDepth(ed.view.state) > depth) undo(ed.view);
    expect([program, text(ed)]).toEqual([program, cut]);
    return now;
  });
  ed.destroy();
  return { errors, after };
}

test.each(IDS)("cut and paste back (%s)", (id) => {
  let back = 0;
  const damage = id === "html" ? "\n<" : id === "xml" ? "\n&" : "\n)";
  /** the blocks of `program`, whatever comes after it */
  const read = (program: string, more = ""): string[] => {
    const ed = make(id, program + more);
    const blocks = blocksOf(ed).map((n) => `${n.kind} ${n.from} ${n.to}`);
    ed.destroy();
    return blocks;
  };
  programsOf(id).forEach((program, i) => {
    const blocks = read(program);
    // (an error can change how the rest is read)
    if (back > 9 || `${read(program, damage)}` !== `${blocks}`) return;
    for (const nth of new Set([0, i, 7 * i].map((x) => x % blocks.length))) {
      const goal = program.replace(/\s+/g, "");
      if (!backAgain(id, program, nth).after.includes(goal)) continue; // (its place is gone)
      const { errors, after } = backAgain(id, program + damage, nth);
      expect(errors).toBeGreaterThan(0);
      expect([program, nth, after]).toEqual([
        program,
        nth,
        expect.arrayContaining([goal + damage.trim()]),
      ]);
      back++;
    }
  });
  expect(back).toBeGreaterThan(1);
});
