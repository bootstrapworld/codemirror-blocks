/** @jest-environment jsdom */
/* Brackets that are no block (`(x)`) are part of the group they stand in, and go with it: a dict's entry, a target of `x = y = 5`. */
import { checkBlockEditor } from "../../cm6-blocks/src/editor/check";
import { make, all, text } from "../../cm6-blocks/spec/helpers";

test.each([
  ["d = {1: (x), 2: y}\n", "1: (x)", "d = {2: y}\n"],
  ["d = {(k): x, 2: (y)}\n", "(k): x", "d = {2: (y)}\n"],
  ["d = {(k): x, 2: (y)}\n", "2: (y)", "d = {(k): x}\n"],
  ["d = {1: x, **(e)}\n", "**(e)", "d = {1: x}\n"],
  ["(a) = b = 5\n", "(a)", "b = 5\n"],
  ["(a) = b = 5\n", "a", "(___) = b = 5\n"],
  ["a = (b) = 5\n", "(b)", "a = 5\n"],
  ["a, (b) = c = 5\n", "a, (b)", "c = 5\n"],
  // (a tuple of one: its comma is its own)
  ["x, = y = 5\n", "x,", "y = 5\n"],
  ["x, = y = 5\n", "x", "___, = y = 5\n"],
  ["x, y, = z = 5\n", "x, y,", "z = 5\n"],
])("%j without %j", (source, what, want) => {
  const ed = make("python", source);
  const block = all(ed).find((n) => source.slice(n.from, n.to) === what)!;
  ed.removeNode(block);
  expect(text(ed)).toBe(want);
  expect(all(ed).some((n) => n.kind === "error")).toBe(false);
  expect(checkBlockEditor(ed)).toEqual([]);
});
