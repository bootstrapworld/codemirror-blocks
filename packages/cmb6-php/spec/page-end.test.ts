/** @jest-environment jsdom */
import { make, text } from "../../cm6-blocks/spec/helpers";

/** a program that ends in page text, and what is after it when a statement is added at the end */
test.each([
  ["<?php\nx;\n?><b>hi</b>\n", "<?php\necho ___;"],
  ["<?php\nx;\n?><b>hi</b>", "\n<?php\necho ___;"],
])("a statement added below the page text of %j is PHP", (program, added) => {
  const ed = make("php", program);
  ed.insertTemplate("echo", ed.roots()[1]);
  expect(text(ed)).toBe(program + added);
  expect(ed.roots().map((r) => r.kind)).toEqual(["statement", "html", "echo"]);
  expect(ed.modeProblem()).toBeNull();
});

test("a word written into the page text at the end stays text", () => {
  const ed = make("php", "<?php\nx;\n?><b>hi</b>");
  const { slots } = ed.roots()[1];
  ed.insertText(slots[0], slots[0].nodes.length, "word");
  expect(text(ed)).toBe("<?php\nx;\n?><b>hi</b>word");
  expect(ed.roots().map((r) => r.kind)).toEqual(["statement", "html"]);
});
