/*
 * `checkDoc` (model/doc.ts) is the oracle of the model's tests: it must report a broken document. Each kind of breakage is made by hand here, on a
 * text that does not parse as a whole where the check of error roots is wanted.
 */
import { wescheme } from "./support/wescheme/wescheme";
import { checkDoc, createDoc } from "../src/model/doc";
import { makeNode } from "../src/model/node";
import type { BNode, Doc } from "../src/model/types";

/** a document of `(a)` whose text goes on with something unreadable, with these error roots after `(a)` */
function damaged(
  text: string,
  ...errors: { from: number; to: number; value?: string }[]
): { doc: Doc; nodes: BNode[] } {
  const doc = createDoc(wescheme, "(a)");
  const slot = doc.program.slots[0];
  doc.program.to = text.length;
  const nodes = errors.map(({ from, to, value }) => {
    const n = makeNode("error", [], {
      from,
      to,
      value: value ?? text.slice(from, to),
    });
    n.parent = doc.program;
    n.slot = slot;
    slot.nodes.push(n);
    doc.byId.set(n.id, n);
    return n;
  });
  return { doc, nodes };
}
const said = (doc: Doc, text: string) => checkDoc(doc, text).join("\n");

test("an error root around what does not parse is accepted", () => {
  const text = "(a) (b";
  expect(checkDoc(damaged(text, { from: 4, to: 6 }).doc, text)).toEqual([]);
});

describe("what is wrong with an error root is named", () => {
  test("it has slots", () => {
    const text = "(a) (b";
    const { doc, nodes } = damaged(text, { from: 4, to: 6 });
    nodes[0].slots.push({
      name: "args",
      kind: "list",
      owner: nodes[0],
      nodes: [],
    });
    expect(said(doc, text)).toMatch(/roots\[1\]: an error root has slots/);
  });

  test("its value is not its text", () => {
    const text = "(a) (b";
    const { doc } = damaged(text, { from: 4, to: 6, value: "(c" });
    expect(said(doc, text)).toMatch(/error value is not its text/);
  });

  test("its text is not trimmed", () => {
    const text = "(a) (b \n";
    const { doc } = damaged(text, { from: 4, to: 7 });
    expect(said(doc, text)).toMatch(/error text is not trimmed/);
  });

  test("its text parses", () => {
    const text = "(a) (b) )";
    const { doc } = damaged(text, { from: 4, to: 7 }, { from: 8, to: 9 });
    expect(said(doc, text)).toMatch(
      /roots\[1\]: an error root whose text parses/
    );
  });

  test("it starts inside the root before it", () => {
    const text = "(a) (b";
    const { doc } = damaged(text, { from: 2, to: 6 });
    expect(said(doc, text)).toMatch(
      /starts at 2, before the end of the one before \(3\)/
    );
  });
});

test("text between the roots that is more than space and comments", () => {
  const text = "(a) x (b";
  const { doc } = damaged(text, { from: 6, to: 8 });
  expect(said(doc, text)).toMatch(/before roots\[1\]: text outside the roots/);
});

test("a root whose own text is not one node", () => {
  const text = "(a) (b";
  const { doc } = damaged(text, { from: 4, to: 6 });
  doc.program.slots[0].nodes[0].to = 2;
  expect(said(doc, text)).toMatch(
    /roots\[0\]: the text of a root does not parse/
  );
});

test("a program that does not span the text, has a parent, or has other slots", () => {
  const doc = createDoc(wescheme, "(a)");
  doc.program.to = 2;
  doc.program.parent = doc.program.slots[0].nodes[0];
  doc.program.kind = "literal";
  const out = said(doc, "(a)");
  expect(out).toMatch(/program range \[0,2\) but the text has 3/);
  expect(out).toMatch(/program has a parent/);
  expect(out).toMatch(/the root is not a program/);
  (doc.program.slots[0] as { name: string }).name = "other";
  expect(said(doc, "(a)")).toMatch(/program slots are not \[roots\]/);
});

test("a tree that differs from the text's in shape or in links", () => {
  const doc = createDoc(wescheme, "(f a b)");
  const call = doc.program.slots[0].nodes[0];
  const args = call.slots.find((s) => s.name === "args")!;
  const [a, b] = args.nodes;
  args.nodes.pop();
  a.parent = doc.program;
  const out = said(doc, "(f a b)");
  expect(out).toMatch(/args: 1 nodes, the text has 2/);
  expect(out).toMatch(/parent link is wrong/);
  expect(out).toMatch(/byId holds \d+ nodes, the tree has \d+/);
  expect(doc.byId.has(b.id)).toBe(true);
});

describe("a node that is not what the text says is named", () => {
  const TEXT = "(if a b c)";
  const broken = (damage: (root: BNode) => void): string => {
    const doc = createDoc(wescheme, TEXT);
    expect(checkDoc(doc, TEXT)).toEqual([]);
    damage(doc.program.slots[0].nodes[0]);
    return said(doc, TEXT);
  };

  test.each<[string, (r: BNode) => void, RegExp]>([
    [
      "a field",
      (r) => (r.slots[0].nodes[0].value = "z"),
      /value is z, the text says a/,
    ],
    ["the number of slots", (r) => r.slots.pop(), /2 slots, the text has 3/],
    [
      "a slot's name",
      (r) => ((r.slots[0] as { name: string }).name = "other"),
      /slot 0 is other\/one, the text has test\/one/,
    ],
    [
      "a one-slot with two nodes",
      (r) => r.slots[0].nodes.push(r.slots[1].nodes[0]),
      /a "one" slot holds 2 nodes[^]*in the tree twice/,
    ],
    [
      "a slot's owner",
      (r) => ((r.slots[0] as { owner: BNode }).owner = r.slots[1].nodes[0]),
      /slot owner is wrong/,
    ],
    [
      "a child's slot",
      (r) => (r.slots[0].nodes[0].slot = r.slots[1]),
      /slot link is wrong/,
    ],
    [
      "a child's id",
      (r) => (r.slots[0].nodes[0] = { ...r.slots[0].nodes[0], id: -1 }),
      /byId does not hold node -1/,
    ],
  ])("%s", (_name, damage, message) => {
    expect(broken(damage)).toMatch(message);
  });
});
