/** @jest-environment jsdom */
/*
 * A move in a program that does not parse leaves no word in two: the programs of e2e/shown with a character or two put in or taken out (as
 * damaged-shown.test.ts does), and blocks moved in them with the keys of both modes and by dropping them in a gap. Wherever an error ends or starts
 * in the middle of a word, the characters on both sides of that place are still beside each other afterwards.
 */
import * as fs from "fs";
import * as path from "path";
import { undo } from "@codemirror/commands";
import { structureOf, treeOf } from "../src/editor/lezer-view";
import type { EditorInternals } from "../src/editor/lezer-view";
import { walk } from "../src/model/doc";
import type { BNode, Slot } from "../src/model/types";
import { key, make, text } from "./helpers";
import { LANGUAGES } from "./languages";
import { mulberry32 } from "./soak-gen";

/** (`RUNS=1000 SEED=7 npx jest damaged-moves` looks further) */
const RUNS = Number(process.env.RUNS ?? 40);
const SEED = Number(process.env.SEED ?? 4242);
const MOVES = 6;
const JUNK = [..."(){}[]\"'=,;<>:.%/#@?!", ">>", "end", "10"];

const blocksOf = (ed: EditorInternals): BNode[] => {
  const out: BNode[] = [];
  for (const r of treeOf(ed, ed.view.state)) walk(r, (n) => void out.push(n));
  return out;
};

/** two characters that can be beside each other in a word */
const INNER = /^[^\s()[\]{},;]{2}$/;

/** the places where an error cuts a word */
function cutsOf(ed: EditorInternals): Set<number> {
  const t = text(ed);
  const out = new Set<number>();
  for (const [from, to] of structureOf(ed).errors(ed.view.state)) {
    // (a tag is no part of the word beside it)
    if (/^<[^]*>$/.test(t.slice(from, to))) continue;
    for (const at of [from, to]) {
      const pair = t.slice(Math.max(at - 1, 0), at + 1);
      // (nor is there a word where one tag ends and another starts)
      if (pair === "><") continue;
      if (INNER.test(pair) && (from < to || !/^>|<$/.test(pair))) out.add(at);
    }
  }
  // (a sign or a comment is a word of its own)
  for (const n of blocksOf(ed))
    if (/^(comment|operator|keyword)$/.test(n.kind))
      for (const at of [n.from, n.to]) out.delete(at);
  return out;
}

/** what is beside each of `cuts` (`size` characters on each side, of the same words), is nowhere else in `before`, and is not in `after` */
function pulledApart(
  cuts: Set<number>,
  before: string,
  after: string,
  size: 1 | 2
): string[] {
  const goesOn = (at: number): boolean =>
    size === 2 &&
    !cuts.has(at) &&
    /^(?!>|.<)[^\s()[\]{},;]{2}$/.test(
      before.slice(Math.max(at - 1, 0), at + 1)
    );
  return [...cuts]
    .map((at) =>
      before.slice(at - (goesOn(at - 1) ? 2 : 1), at + (goesOn(at + 1) ? 2 : 1))
    )
    .filter((part) => before.split(part).length === 2 && !after.includes(part));
}

/** is the word that `n` is in cut from what is around its list? Then it cannot leave whole */
function isPart(ed: EditorInternals, n: BNode, cuts: Set<number>): boolean {
  const word = ed.wordOf(n);
  return cuts.has(word[0].from) || cuts.has(word[word.length - 1].to);
}

/** has the list no gap at the end of a word near its gap `index`? */
function isInWord(
  ed: EditorInternals,
  { nodes }: Slot,
  index: number,
  cuts: Set<number>
): boolean {
  return [nodes[index - 1], nodes[index]].some(
    (n: BNode | undefined) =>
      !!n && (cuts.has(n.from) || cuts.has(n.to)) && isPart(ed, n, cuts)
  );
}

describe.each(["blocks", "structured"] as const)("%s mode", (mode) => {
  test.each(LANGUAGES.map((l) => l.id))("%s", (id) => {
    const random = mulberry32(SEED);
    const pick = <T>(from: readonly T[]): T =>
      from[Math.floor(random() * from.length)];
    const programs = fs
      .readFileSync(path.join(__dirname, `../e2e/shown/${id}.txt`), "utf8")
      .replace(/\n$/, "")
      .split("\n%%\n");
    const ed = make(id, "", { detectStale: false, freezeTrees: false });
    ed.setMode(mode);
    const { view } = ed;
    let moved = 0;
    for (let run = 0; run < RUNS; run++) {
      let program = `${pick(programs)}\n${pick(programs)}`;
      for (let k = random() < 0.5 ? 1 : 2; k; k--) {
        const at = Math.floor(random() * program.length);
        const gone = random() < 0.4 ? 1 + Math.floor(random() * 3) : 0;
        program =
          program.slice(0, at) +
          (gone ? "" : pick(JUNK)) +
          program.slice(at + gone);
      }
      const whole = { from: 0, to: view.state.doc.length };
      view.dispatch({ changes: { ...whole, insert: program } });
      const cuts = cutsOf(ed);
      if (!cuts.size) continue;
      for (let k = 0; k < MOVES; k++) {
        const blocks = blocksOf(ed).filter(
          (n) => n.kind !== "error" && n.kind !== "comment" && n.from < n.to
        );
        if (!blocks.length) break;
        const beside = blocks.filter((n) =>
          [...cuts].some((at) => at >= n.from - 9 && at <= n.to + 9)
        );
        const n = pick(beside.length && random() < 0.7 ? beside : blocks);
        const down = random() < 0.5;
        // (a drop can take a sign along that is beside a cut, `end=` minus the value: only the word that moves and the gap are looked at)
        let looked = cuts;
        if (mode === "structured" || random() < 0.4) {
          if (mode === "structured")
            view.dispatch({ selection: { anchor: n.from, head: n.to } });
          else ed.focusNode(n);
          const at =
            mode === "structured" ? view.contentDOM : document.activeElement!;
          key(at, down ? "PageDown" : "PageUp", { altKey: true });
        } else {
          // (a list of the same kind: a statement among statements)
          const from = ed.slotOfNode(n)!;
          if (from.kind !== "list" || from.pieces) continue;
          const slot = pick(
            blocks
              .map((b) => ed.slotOfNode(b)!)
              .filter((s) => s.name === from.name)
          );
          const index = Math.floor(random() * (slot.nodes.length + 1));
          if (isPart(ed, n, cuts) || isInWord(ed, slot, index, cuts)) continue;
          // (dropped in a block that is itself a piece of the word: only the block asked for goes there)
          const word = ed.wordOf(n);
          let into: BNode | null = slot.owner;
          while (into && !word.includes(into)) into = ed.parentOfNode(into);
          if (into) continue;
          const { from: start } = word[0];
          const { to: end } = word[word.length - 1];
          const gap = [slot.nodes[index - 1]?.to, slot.nodes[index]?.from];
          looked = new Set(
            [...cuts].filter(
              (at) => (at > start && at < end) || gap.includes(at)
            )
          );
          try {
            ed.moveNode(n, { slot, index });
          } catch {
            continue; // (no place for it there)
          }
        }
        const after = text(ed);
        if (after === program) continue;
        moved++;
        const lost = pulledApart(
          looked,
          program,
          after,
          looked === cuts ? 2 : 1
        );
        const what = [program, program.slice(n.from, n.to), after];
        expect([...what, lost]).toEqual([...what, []]);
        undo(view);
        expect(text(ed)).toBe(program);
      }
    }
    // (hardly an error of WeScheme cuts a word)
    if (id !== "wescheme") expect(moved).toBeGreaterThan(0);
  });
});
