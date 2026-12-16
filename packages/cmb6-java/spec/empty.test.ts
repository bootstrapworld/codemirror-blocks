// Where Java puts what goes into a slot that is empty (src/empty.ts), when that is not just before the closing bracket.
import { lezerLanguage, type BNode } from "@bootstrapworld/cm6-blocks";
import { javaParser, javaTable } from "../src";

const java = lezerLanguage(javaParser as never, javaTable);

/** `text` with `snippet` put into the slot `slot` of its first node that has an empty one */
function filled(text: string, slot: string, snippet: string): string | null {
  const find = (n: BNode): BNode | undefined =>
    n.slots.some((s) => s.name === slot && s.nodes.length === 0)
      ? n
      : n.slots
          .flatMap((s) => s.nodes)
          .map(find)
          .find(Boolean);
  const owner = java.parse(text).map(find).find(Boolean)!;
  const change = javaTable.emptyChange!(
    owner.slots.find((s) => s.name === slot)!,
    text,
    snippet
  );
  return change
    ? text.slice(0, change.from) + change.insert + text.slice(change.to)
    : null;
}

test.each([
  // (a bracket in a comment is not the one meant)
  [
    "class A { void f /* ( */ () {} }",
    "params",
    "int x",
    "class A { void f /* ( */ (int x) {} }",
  ],
  // (an enum constant with no arguments gets its brackets)
  ["enum E { A }", "args", "1", "enum E { A(1) }"],
  ["class A { int x; }", "value", "1", "class A { int x = 1; }"],
])("%j: the empty %s", (text, slot, snippet, want) => {
  expect(filled(text, slot, snippet)).toBe(want);
});

test("the constants of an enum that are a line each stay a line each", () => {
  const text = "enum E {\n  A,\n  B\n}";
  const find = (n: BNode): BNode["slots"][number] | undefined =>
    n.slots.find((s) => s.name === "constants") ??
    n.slots
      .flatMap((s) => s.nodes)
      .map(find)
      .find(Boolean);
  const slot = java.parse(text).map(find).find(Boolean)!;
  expect(javaTable.separatorFor!(slot, text)).toBe(",\n  ");
});
