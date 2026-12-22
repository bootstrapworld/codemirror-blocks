/** @jest-environment jsdom */
// several blocks of a list, moved to a gap beside or between them, in the editor: one change, one undo, and the same blocks afterwards
import { undo } from "@codemirror/commands";
import { checkBlockEditor } from "../src/editor/check";
import { all, make, text } from "./helpers";

test.each([
  ["scheme", "(f 1 2 3)", ["1", "3"], "2", "(f 2 1 3)"],
  ["javascript", "f(1, 2, 3);", ["1", "3"], "2", "f(2, 1, 3);"],
  ["python", "f(1, 2, 3)\n", ["1", "3"], "2", "f(2, 1, 3)\n"],
  [
    "rust",
    "fn f(a: u8, b: u8, c: u8) {}",
    ["a: u8", "c: u8"],
    "b: u8",
    "fn f(b: u8, a: u8, c: u8) {}",
  ],
])("%s: %s, %j to the gap after %s", (lang, program, what, after, want) => {
  const ed = make(lang, program);
  const block = (src: string) =>
    all(ed).find((n) => program.slice(n.from, n.to) === src)!;
  const nodes = what.map(block);
  const slot = block(after).slot!;
  ed.moveNodes(nodes, { slot, index: slot.nodes.indexOf(block(after)) + 1 });
  expect(text(ed)).toBe(want);
  expect(checkBlockEditor(ed)).toEqual([]);
  undo(ed.view);
  expect(text(ed)).toBe(program);
  // (all of them, to a gap among themselves: nothing to do)
  const again = [...slotOf(ed, after).nodes];
  ed.moveNodes(again, { slot: slotOf(ed, after), index: 1 });
  expect(text(ed)).toBe(program);
});
const slotOf = (ed: ReturnType<typeof make>, src: string) =>
  all(ed).find((n) => text(ed).slice(n.from, n.to) === src)!.slot!;
