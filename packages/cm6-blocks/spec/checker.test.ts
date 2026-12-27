/** @jest-environment jsdom */
/*
 * The checker (editor/check.ts) is what the tests and the soak trust to notice a broken editor. A checker that says nothing about a broken state
 * would pass every test, so here each kind of breakage is made on purpose (the live tree or the drawn DOM is changed behind the editor's back) and
 * the checker has to name it.
 */
import { checkBlockEditor } from "../src/editor/check";
import type { EditorInternals } from "../src/editor/lezer-view";
import type { BNode } from "../src/model/types";
import { makeNode } from "../src/model/node";
import { make } from "./helpers";

const TEXT = "(define (f x) (g x 1))\n(h 2)\n";

/** a writable view of a node: the checker is here to notice exactly what nothing else should do */
type Broken = {
  -readonly [K in keyof BNode]: BNode[K];
};

let ed: EditorInternals;
beforeEach(() => {
  // (the other tests freeze their trees, so nothing can write to one; here writing to it is the point)
  ed = make("scheme", TEXT, { freezeTrees: false, detectStale: false });
  expect(checkBlockEditor(ed)).toEqual([]);
});
afterEach(() => ed.destroy());

const root = (i = 0): Broken => ed.roots()[i] as Broken;
/** the first node under `n` (itself included) that `ok` takes */
function find(n: BNode, ok: (n: BNode) => boolean): Broken | undefined {
  if (ok(n)) return n as Broken;
  for (const s of n.slots)
    for (const c of s.nodes) {
      const hit = find(c, ok);
      if (hit) return hit;
    }
  return undefined;
}
const one = (): Broken => find(root(), (n) => n.value === "1")!;
const said = (): string => checkBlockEditor(ed).join("\n");

describe("the checker names a tree that is not the text's", () => {
  test("a node with another value, and where it is", () => {
    one().value = "7";
    expect(said()).toMatch(/roots\[0\].*: value is 7, expected 1/);
  });

  test("a slot with another name", () => {
    (root().slots[0] as { name: string }).name = "elsewhere";
    expect(said()).toMatch(/roots\[0\]: slot 0 differs/);
  });

  test("a node with a slot too many", () => {
    const n = one();
    n.slots = [...n.slots, { ...root().slots[0], owner: n, nodes: [] }];
    expect(said()).toMatch(/1 slots, expected 0/);
  });

  test("a block that begins inside the one before it", () => {
    const last = one();
    const [a, b] = last.slot!.nodes as Broken[];
    expect(b).toBe(last);
    a.to = b.from + 1;
    expect(said()).toMatch(/begins inside the block before it/);
  });

  test("a child that is missing, and an id that byId still holds", () => {
    const slot = root().slots.find((s) => s.nodes.length > 0)!;
    (slot.nodes as BNode[]).pop();
    const out = said();
    expect(out).toMatch(/\d+ nodes, expected \d+/);
    expect(out).toMatch(/byId holds \d+ nodes, the tree has \d+/);
  });

  test("a root that is missing, and the program's end", () => {
    const program = ed.doc.program as Broken;
    (program.slots[0].nodes as BNode[]).pop();
    program.to = 3;
    const out = said();
    expect(out).toMatch(/1 roots, expected 2/);
    expect(out).toMatch(
      new RegExp(`program ends at 3, the text has ${TEXT.length}`)
    );
  });
});

describe("the checker names broken links", () => {
  test("a child that points to the wrong parent", () => {
    one().parent = root(1);
    expect(said()).toMatch(/parent\/slot link wrong/);
  });

  test("a slot that another node owns", () => {
    (root().slots[0] as { owner: BNode }).owner = root(1);
    expect(said()).toMatch(/slot owner wrong/);
  });

  test("a node that is in the tree twice", () => {
    const nodes = ed.doc.program.slots[0].nodes as BNode[];
    nodes.push(nodes[1]);
    expect(said()).toMatch(/in the tree twice/);
  });

  test("a node that byId does not hold under its id", () => {
    one().id = 999999;
    expect(said()).toMatch(/byId does not hold node 999999/);
  });

  test("a selected node that is no longer in the tree", () => {
    const gone = { ...one(), id: 999999 } as BNode;
    jest.spyOn(ed.renderer, "selected").mockReturnValueOnce([gone]);
    expect(said()).toMatch(/node 999999 is selected but no longer in the tree/);
  });
});

describe("the checker names a drawing that is not the tree's", () => {
  const element = (): HTMLElement => ed.renderer.element(root());
  const leaf = (): HTMLElement => ed.renderer.element(one());

  test("an attribute", () => {
    leaf().setAttribute("title", "stale");
    expect(said()).toMatch(
      /its DOM is not what a fresh drawing gives \(.*@title: live stale, fresh null\)/
    );
  });

  test("an element too many", () => {
    element().appendChild(document.createElement("i"));
    expect(said()).toMatch(/\d+ children, fresh \d+/);
  });

  test("other words", () => {
    let el: Element = leaf();
    while (el.firstElementChild) el = el.firstElementChild;
    el.textContent = "42";
    expect(said()).toMatch(/text 42, fresh/);
  });

  test("a decoration that is not where its root is", () => {
    root(1).from += 1;
    expect(said()).toMatch(/decoration \[\d+,\d+\), node \[\d+,\d+\)/);
  });

  test("a root the tree no longer has, and a root the drawing never got", () => {
    const nodes = ed.doc.program.slots[0].nodes as BNode[];
    nodes.splice(1, 1, makeNode("call", [], { from: 23, to: 28 }));
    const out = said();
    expect(out).toMatch(/root \d+ \[23,28\) has 0 decorations/);
    expect(out).toMatch(/a decoration for node \d+, which is not a root/);
  });

  test("it stops after 30 problems", () => {
    ed.view.dispatch({
      changes: { from: 0, to: TEXT.length, insert: "(a)\n".repeat(40) },
    });
    for (const r of ed.roots()) (r as Broken).id += 100000;
    expect(checkBlockEditor(ed)).toHaveLength(30);
  });
});
