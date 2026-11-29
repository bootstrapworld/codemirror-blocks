/** @jest-environment jsdom */
/*
 * A state computed with `state.update(...).state` and never dispatched (what a transaction filter, a test or a plugin can do) changes the
 * live block nodes (ranges, links, byId): see below.
 */
import { make } from "./helpers";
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
 * The field edits the live nodes in place (reconcile, shiftTree, byId), so a speculative state leaves them as THAT state has them: the
 * corruption is reachable, and this test pins that fact (it documents a known gap, it is not a wish). A first version made the next update
 * read the roots again from the view's tree ("heal"); it was reverted on 2026-11-29 (no path in our code drops a state; see the
 * experiments doc, 'Editor state in CM6 state'). If the nodes become persistent, turn this test around: the nodes must not change.
 */
describe("a state that is computed and never applied", () => {
  test("is reachable: the live nodes are those of the dropped state", () => {
    const ed = make("scheme", SRC);
    const before = snapshot(ed.doc.program.slots[0].nodes);
    const dropped = ed.view.state.update({
      changes: [
        { from: 0, insert: "(z 0)\n" },
        { from: 9, to: 10, insert: "9" },
      ],
    }).state;
    expect(dropped.doc.length).toBeGreaterThan(0);
    expect(snapshot(ed.doc.program.slots[0].nodes)).not.toEqual(before);
  });
});
