/** @jest-environment jsdom */
/*
 * A move key swaps the texts of two parts of one block (a condition and a body, a body and its `else`). A language that writes a `;` or `,` where
 * two statements come to stand beside each other must not do so here: the block would be cut in two, with no parse error to show it.
 */
import { all, key, make, text } from "./helpers";

test.each([
  ["php", "<?php\nif ($a) {\n    b();\n} else {\n    c();\n}", "Else"],
  ["php", "<?php\nif ($a) b(); else c();", "Else"],
  ["rust", "fn f() { x += 1; }", "UpdateOp"],
  ["cpp", "struct S { int x; S() : x(1) { } };", "CompoundStatement"],
])("%s: %j, the %s is not moved up", (lang, program, row) => {
  const ed = make(lang, program);
  const el = ed.renderer.elementOf(all(ed).find((n) => n.rowKey === row)!.id)!;
  el.focus();
  key(el, "PageUp", { altKey: true });
  expect(text(ed)).toBe(program);
});

test("two parts that are read the same way round or the other still swap", () => {
  const ed = make("php", "<?php\nf($a, $b);");
  const el = ed.renderer.elementOf(all(ed).find((n) => n.value === "$b")!.id)!;
  el.focus();
  key(el, "PageUp", { altKey: true });
  expect(text(ed)).toBe("<?php\nf($b, $a);");
});
