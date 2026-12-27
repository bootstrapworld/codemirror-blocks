/** @jest-environment jsdom */
/*
 * Instructions in the two forms of the text format: one with no parentheses gets them where it becomes an operand (src/changes.ts)
 */
import { all, make, text } from "../../cm6-blocks/spec/helpers";

const find = (ed: ReturnType<typeof make>, source: string) => {
  const b = all(ed).find((n) => text(ed).slice(n.from, n.to) === source);
  if (!b) throw new Error(`no block ${source}`);
  return b;
};
const slotOf = (ed: ReturnType<typeof make>, source: string, name: string) =>
  find(ed, source).slots.find((s) => s.name === name)!;

test.each([
  [
    "among operands it gets parentheses",
    "(func\n  local.get 0\n  (i32.neg))",
    "local.get 0",
    ["(i32.neg)", "args"],
    "(func\n  (i32.neg (local.get 0)))",
  ],
  [
    "the test of an `if` in parentheses is an operand",
    "(func\n  i32.eqz\n  (if (local.get 0) (then nop)))",
    "i32.eqz",
    ["(if (local.get 0) (then nop))", "test"],
    "(func\n  (if (i32.eqz) (local.get 0) (then nop)))",
  ],
  [
    "in a body it stays as it is",
    "(func\n  local.get 0\n  (block))",
    "local.get 0",
    ["(block)", "body"],
    "(func\n  (block local.get 0))",
  ],
  [
    "one that has parentheses keeps them",
    "(func\n  (local.get 0)\n  loop\n  end)",
    "(local.get 0)",
    ["loop\n  end", "body"],
    "(func\n  loop (local.get 0)\n  end)",
  ],
])("%s", (_name, before, moved, [owner, slot], after) => {
  const ed = make("wast", before);
  ed.moveNode(find(ed, moved), { slot: slotOf(ed, owner, slot), index: 0 });
  expect(text(ed)).toBe(after);
  ed.destroy();
});
