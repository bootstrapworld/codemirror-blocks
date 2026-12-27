// What the `keys` soak op reads from an editor, shared by the jsdom runner (spec/soak-jsdom.ts) and the browser runner (e2e/soak-run.ts, through the
// demo page's `demo.keysProbe`) so both judge a move by the same rule: the top-level blocks, the leaves, the parse damage and the move's allowed changes.
import { walk } from "../src/model/doc";
import {
  checkerAccess,
  EditorInternals,
  structureOf,
} from "../src/editor/lezer-view";
import type { BNode } from "../src/model/types";
export { sameAtoms } from "./keys-atoms";

export type KeysProbe = {
  /** how many top-level blocks (structured mode: the structure host's roots) */
  roots: number;
  /** two top-level blocks share a line */
  rootsShareLine: boolean;
  /** two statements of one block share a line (`x; 1`): a move may put them one to a line */
  statementsShareLine: boolean;
  /** the texts of the leaves, sorted */
  leaves: string;
  /** the texts of the comments, sorted: a move never loses, copies or edits one */
  comments: string;
  /** how many words are in no top-level block: an edit of blocks never leaves more (src/model/loose-words.ts, counted here in another way) */
  loose: number;
  problem: string | null;
};

/** the probe of an editor in structured mode (`structured`) or block mode */
export function keysProbe(ed: EditorInternals, structured: boolean): KeysProbe {
  const view = ed.view;
  const st = structureOf(ed);
  const host = st.host;
  const roots: readonly BNode[] = structured
    ? host.roots(view.state)
    : ed.roots();
  const range = (n: BNode): { from: number; to: number } | null =>
    structured ? host.rangeOf(view.state, n) : { from: n.from, to: n.to };
  const leaves: string[] = [];
  const comments: string[] = [];
  const seen = new Set<number>();
  // (once per place in the text: a block tree may hold one comment under more than one block)
  const comment = (r: { from: number; to: number }): void => {
    if (seen.has(r.from)) return;
    seen.add(r.from);
    comments.push(
      // (exactly as written: the lines inside a block comment are its text, and a move leaves them alone. This was `.replace(/\s+/g, " ")` until
      // seed 17602141 re-indented one and the check said nothing)
      view.state.doc.sliceString(r.from, r.to).trim()
    );
  };
  // (and those no list holds, which are no blocks: the one after the last name of a `const`, before its `;`. Seed 30052842)
  const { nodes } = ed.options.table;
  view.state.field(checkerAccess(ed).field).tree.iterate({
    enter: (n) => {
      if (nodes[n.name]?.kind === "comment") comment(n);
    },
  });
  const lineOf = (p: number): number => view.state.doc.lineAt(p).number;
  let statementsShareLine = false;
  const visit = (n: BNode): void => {
    for (const sl of n.slots) {
      if (!ed.options.table.statementSlots?.includes(sl.name)) continue;
      const at = sl.nodes.map(range);
      if (at.some((r, i) => i && r && lineOf(r.from) === lineOf(at[i - 1]!.to)))
        statementsShareLine = true;
    }
    if (n.kind !== "program" && n.kind !== "error") {
      const r = range(n);
      if (r && n.kind === "comment") comment(r);
      if (r && n.slots.every((sl) => !sl.nodes.length))
        leaves.push(view.state.doc.sliceString(r.from, r.to));
    }
    n.slots.forEach((sl) => sl.nodes.forEach(visit));
  };
  if (structured) roots.forEach(visit);
  else roots.forEach((r) => walk(r, visit));
  let outside = view.state.doc.toString();
  for (const r of roots) {
    const at = range(r);
    if (at && r.kind !== "error")
      outside =
        outside.slice(0, at.from) +
        " ".repeat(at.to - at.from) +
        outside.slice(at.to);
  }
  const words = (t: string): number =>
    st.errorCount(view.state)
      ? t.split(/[^\p{L}\p{N}_$]+/u).filter(Boolean).length
      : 0;
  const rs = roots
    .map(range)
    .filter((r): r is { from: number; to: number } => !!r && r.to > r.from);
  return {
    // (comments are not counted: Python gives the comments after a block's last statement to the outside, so a move that puts a statement
    // above them turns them into top-level comments; the comments are checked as texts, by `comments`)
    // (markup: texts that become neighbours are ONE block, `textRuns`, so a text counts as its words)
    roots: roots
      .filter((r) => r.kind !== "comment")
      .reduce((sum, r) => {
        const at = ed.options.table.textRuns && !r.slots.length && range(r);
        const s = at ? view.state.doc.sliceString(at.from, at.to) : "<";
        return sum + (s.startsWith("<") ? 1 : s.split(/\s+/).length);
      }, 0),
    rootsShareLine: rs.some(
      (r, i) => i > 0 && lineOf(r.from) === lineOf(rs[i - 1].to)
    ),
    statementsShareLine,
    leaves: leaves.sort().join("\u0001"),
    comments: comments.sort().join("\u0001"),
    loose: words(outside),
    problem: ed.modeProblem(),
  };
}

/** the ranges of every node but the program (structured mode: the structure host's, block mode: the blocks'), for "does a selection cover whole nodes" */
export function keysNodes(
  ed: EditorInternals,
  structured: boolean
): { from: number; to: number; leaf: boolean; error: boolean }[] {
  const view = ed.view;
  const host = structureOf(ed).host;
  const out: { from: number; to: number; leaf: boolean; error: boolean }[] = [];
  const visit = (n: BNode): void => {
    if (n.kind !== "program" && (structured || n.kind !== "error")) {
      const r = structured
        ? host.rangeOf(view.state, n)
        : { from: n.from, to: n.to };
      if (r)
        out.push({
          from: r.from,
          to: r.to,
          leaf: n.slots.every((sl) => !sl.nodes.length),
          error: n.kind === "error",
        });
    }
    n.slots.forEach((sl) => sl.nodes.forEach(visit));
  };
  (structured ? host.roots(view.state) : ed.roots()).forEach((r) =>
    structured ? visit(r) : walk(r, visit)
  );
  return out;
}
