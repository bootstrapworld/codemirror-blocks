/*
 * Where C++ puts what goes into a slot that is empty (`emptyChange`), and what goes between two things of a slot (`separatorFor`): the brackets and
 * signs that the grammar needs are the table's to write.
 */
import { lezerLanguage, type BNode } from "@bootstrapworld/cm6-blocks";
import { cppParser, cppTable } from "../src";

const cpp = lezerLanguage(cppParser as never, cppTable);

/** the first node of this kind in `text` */
function node(text: string, kind: string): BNode {
  const find = (n: BNode): BNode | undefined =>
    n.kind === kind
      ? n
      : n.slots
          .flatMap((s) => s.nodes)
          .map(find)
          .find(Boolean);
  return cpp.parse(text).map(find).find(Boolean)!;
}
/** `text` with `snippet` put into the empty slot `slot` of its first `kind`, or null if the table has no place for it */
function filled(
  text: string,
  kind: string,
  slot: string,
  snippet: string
): string | null {
  const owner = node(text, kind);
  const change = cppTable.emptyChange!(
    owner.slots.find((s) => s.name === slot)!,
    text,
    snippet
  );
  return change
    ? text.slice(0, change.from) + change.insert + text.slice(change.to)
    : null;
}

test.each([
  ["void f() {}", "function", "params", "int x", "void f(int x) {}"],
  // (a bracket or a colon in a comment or a string is not the one meant)
  [
    "void /* ( */ f() {}",
    "function",
    "params",
    "int x",
    "void /* ( */ f(int x) {}",
  ],
  ["A::A() {}", "function", "inits", "x(1)", "A::A() : x(1) {}"],
  [
    "switch (c) { case A::B: }",
    "case",
    "body",
    "break;",
    "switch (c) { case A::B: break; }",
  ],
  ["void f() { return; }", "return", "value", "1", "void f() { return 1; }"],
])("%j: the %s's %s", (text, kind, slot, snippet, want) => {
  expect(filled(text, kind, slot, snippet)).toBe(want);
});

test("what goes between the things of a slot", () => {
  const between = (text: string, kind: string): string | undefined => {
    const owner = node(text, kind);
    return cppTable.separatorFor!(
      owner.slots.find((s) => s.nodes.length > 1)!,
      text
    );
  };
  expect(between('cout << "a" << x;', "output")).toBe(" << ");
  expect(between("cin >> a >> b;", "input")).toBe(" >> ");
  // (the values of an enum that are a line each stay a line each)
  expect(between("enum E {\n  A,\n  B\n};", "enum-values")).toBe(",\n  ");
});
