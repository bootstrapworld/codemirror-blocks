// Which family a type belongs to (the row a type is drawn as): a pointer, a shared box, a boolean, an error.
import { lezerLanguage, type BNode } from "@bootstrapworld/cm6-blocks";
import { rustParser, rustTable } from "../src";

const rust = lezerLanguage(rustParser as never, rustTable);
const kinds = (n: BNode): string[] => [
  (n as { rowKey?: string }).rowKey ?? n.kind,
  ...n.slots.flatMap((s) => s.nodes).flatMap(kinds),
];

test.each([
  ["*const u8", "TypeRef"],
  ["Box<u8>", "TypeRef"],
  ["bool", "TypeBool"],
  ["ParseError", "TypeResult"],
  ["std::fmt::Error", "TypeResult"],
])("%s is drawn as a %s", (type, family) => {
  const found = rust.parse(`fn f(x: ${type}) {}`).flatMap(kinds);
  expect(found.filter((k) => /^Type/.test(k))).toContain(family);
});
