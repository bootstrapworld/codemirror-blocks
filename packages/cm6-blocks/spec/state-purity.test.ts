/** @jest-environment jsdom */
/*
 * A state computed with `state.update(...).state` and never dispatched (what a transaction filter, a test or a plugin can do) must not
 * change the live editor: the block nodes (ranges, links, byId) and the text stay what the view shows.
 */
import { make } from "./helpers";
import { checkLezerEditor } from "../src/lezer-view";
import type { BNode } from "../src/types";

const SRC = "(a 1)\n(b 2)\n(c 3)\n";

const snapshot = (roots: readonly BNode[]): string[] => {
  const out: string[] = [];
  const go = (n: BNode, path: string) => {
    out.push(
      `${path} ${n.kind} ${n.from}-${n.to} parent=${n.parent?.id ?? "-"} slot=${n.slot?.name ?? "-"}`
    );
    n.slots.forEach((s) =>
      s.nodes.forEach((c, i) => go(c, `${path}.${s.name}${i}`))
    );
  };
  roots.forEach((r, i) => go(r, `r${i}`));
  return out;
};

/*
 * The field edits the live nodes in place (reconcile, shiftTree, byId), so a speculative state leaves them as THAT state has them (the
 * first test: the corruption is reachable). The next update of the field reads the view's roots again from its tree, so what is
 * applied is right; the tests below pin that.
 */
describe("a state that is computed and never applied", () => {
  const speculate = (ed: ReturnType<typeof make>) =>
    ed.view.state.update({
      changes: [
        { from: 0, insert: "(z 0)\n" },
        { from: 9, to: 10, insert: "9" },
      ],
    }).state;

  test("is reachable: the live nodes are those of the dropped state until the next update", () => {
    const ed = make("scheme", SRC);
    const before = snapshot(ed.doc.program.slots[0].nodes);
    speculate(ed);
    expect(snapshot(ed.doc.program.slots[0].nodes)).not.toEqual(before);
  });

  test("an edit after it is right: the live nodes agree with the view's state", () => {
    const ed = make("scheme", SRC);
    speculate(ed);
    ed.view.dispatch({ changes: { from: 1, to: 2, insert: "q" } });
    const text = "(q 1)\n(b 2)\n(c 3)\n";
    expect(ed.view.state.doc.toString()).toBe(text);
    expect(ed.doc.program.to).toBe(text.length);
    expect(ed.doc.program.slots[0].nodes.map((r) => [r.from, r.to])).toEqual([
      [0, 5],
      [6, 11],
      [12, 17],
    ]);
    expect(checkLezerEditor(ed)).toEqual([]);
  });

  test("so is a non-document transaction, and an edit made through the API", () => {
    const ed = make("scheme", SRC);
    speculate(ed);
    ed.view.dispatch({ selection: { anchor: 2 } });
    expect(checkLezerEditor(ed)).toEqual([]);
    speculate(ed);
    ed.view.dispatch({ changes: { from: 0, insert: "(w)\n" } });
    expect(checkLezerEditor(ed)).toEqual([]);
    expect(ed.doc.program.slots[0].nodes).toHaveLength(4);
  });
});
