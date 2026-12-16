// Where C# puts what goes into a slot that is empty (src/empty.ts), when that is not just before the closing bracket.
import { lezerLanguage, type BNode } from "@bootstrapworld/cm6-blocks";
import { csharpParser, csharpTable } from "../src";

const csharp = lezerLanguage(csharpParser as never, csharpTable);

/** `text` with `snippet` put into the slot `slot` of its first node that has an empty one */
function filled(text: string, slot: string, snippet: string): string | null {
  const find = (n: BNode): BNode | undefined =>
    n.slots.some((s) => s.name === slot && s.nodes.length === 0)
      ? n
      : n.slots
          .flatMap((s) => s.nodes)
          .map(find)
          .find(Boolean);
  const owner = csharp.parse(text).map(find).find(Boolean)!;
  const change = csharpTable.emptyChange!(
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
    "class A { void F /* ( */ () {} }",
    "params",
    "int x",
    "class A { void F /* ( */ (int x) {} }",
  ],
  ["class A {}", "modifiers", "public", "public class A {}"],
  ["class A { int x; }", "value", "1", "class A { int x = 1; }"],
])("%j: the empty %s", (text, slot, snippet, want) => {
  expect(filled(text, slot, snippet)).toBe(want);
});
