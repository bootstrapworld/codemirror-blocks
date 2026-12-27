/** @jest-environment jsdom */
/*
 * A call written without parentheses (`print "a"`) gets them when another argument is put beside its own, and not when a statement is put after
 * the call: that is no argument, although it is written right where the argument ends.
 */
import { undo } from "@codemirror/commands";
import type { BNode } from "../../cm6-blocks/src/model/types";
import { all, key, make, text } from "../../cm6-blocks/spec/helpers";

type Editor = ReturnType<typeof make>;
const block = (ed: Editor, src: string): BNode =>
  all(ed).find((n) => text(ed).slice(n.from, n.to) === src)!;
function undone(ed: Editor, before: string): void {
  undo(ed.view);
  expect(text(ed)).toBe(before);
}

const CALLS = ['print "a"', "f{1}", "f[[s]]", 'a.b:c "x"', "f 'x'"];

describe.each(CALLS)("%s", (call) => {
  const before = `do f() end\n${call}`;
  const after = `${call}\ndo f() end`;

  test.each(["blocks", "structured"] as const)(
    "a statement moved past it with the keys, %s",
    (mode) => {
      for (const [program, src, k, moved] of [
        [before, "do f() end", "PageDown", after],
        [before, call, "PageUp", after],
        [after, "do f() end", "PageUp", before],
        [after, call, "PageDown", before],
      ]) {
        const ed = make("lua", program);
        const { from, to } = block(ed, src);
        ed.setMode(mode);
        if (mode === "blocks") ed.focusNode(block(ed, src));
        else ed.view.dispatch({ selection: { anchor: from, head: to } });
        const at =
          mode === "blocks" ? document.activeElement! : ed.view.contentDOM;
        key(at, k, { altKey: true });
        expect(text(ed)).toBe(moved);
        undone(ed, program);
      }
    }
  );

  test("a statement dropped after it, in the program and in a body", () => {
    const ed = make("lua", before);
    const n = block(ed, "do f() end");
    ed.moveNode(n, { slot: ed.slotOfNode(n)!, index: 2 });
    expect(text(ed).trim()).toBe(after);
    undone(ed, before);
    const body = `if x then\n  ${call}\nend\ng()`;
    const inner = make("lua", body);
    const slot = inner.slotOfNode(block(inner, call))!;
    inner.moveNode(block(inner, "g()"), { slot, index: 1 });
    expect(text(inner).trim()).toBe(`if x then\n  ${call}\n  g()\nend`);
    undone(inner, body);
  });

  test("a statement pasted after it", () => {
    const ed = make("lua", call);
    ed.pasteText(block(ed, call), "g()");
    expect(text(ed)).toBe(`${call}\ng()`);
    undone(ed, call);
  });

  test.each([
    ["g(", ")"],
    ["a = {", "}"],
    ["a = ", ""],
    ["return ", ""],
  ])("a value after it in the list that it is in: %s…%s", (open, close) => {
    const program = open + call + close;
    const ed = make("lua", program);
    const slot = ed.slotOfNode(block(ed, call))!;
    ed.insertText(slot, slot.nodes.length, "2");
    expect(text(ed)).toBe(`${open}${call}, 2${close}`);
    undone(ed, program);
  });

  test("a value moved after it in the list that it is in", () => {
    const program = `g(2, ${call})`;
    const ed = make("lua", program);
    const n = block(ed, "2");
    ed.moveNode(n, { slot: ed.slotOfNode(n)!, index: 2 });
    expect(text(ed)).toBe(`g(${call}, 2)`);
    undone(ed, program);
  });

  test("another argument, before its own and after it, gives it parentheses", () => {
    const ed = make("lua", call);
    const own = block(ed, call).slots.find((s) => s.name === "args")!.nodes[0];
    const arg = text(ed).slice(own.from, own.to);
    const func = call.slice(0, own.from);
    for (const [index, args] of [
      [1, `(${arg}, 2)`],
      [0, `(2, ${arg})`],
    ] as const) {
      const slot = block(ed, call).slots.find((s) => s.name === "args")!;
      ed.insertText(slot, index, "2");
      expect(text(ed)).toBe(func + args);
      undone(ed, call);
    }
    const program = `${call}\ng(2)`;
    const two = make("lua", program);
    const slot = block(two, call).slots.find((s) => s.name === "args")!;
    two.moveNode(block(two, "2"), { slot, index: 1 });
    expect(text(two)).toBe(`${func}(${arg}, 2)\ng()`);
    undone(two, program);
  });
});
