/** @jest-environment jsdom */
/*
 * A letter typed where no block is does not reach the document: it is held, and opens a box in a microtask (toplevel.test.ts). A page can
 * change the program before that, in the same task: the box then opens where the letter's place is by then.
 */
import { checkBlockEditor } from "../src/editor/check";
import { key, make, text } from "./helpers";
import type { ChangeSpec } from "@codemirror/state";

type Editor = ReturnType<typeof make>;
const type = (ed: Editor, from: number, insert: string, to = from): void =>
  ed.view.dispatch({ changes: { from, to, insert }, userEvent: "input.type" });
const boxOf = (ed: Editor) =>
  ed.view.dom.querySelector<HTMLInputElement>(".blocks-pending .blocks-edit");
const later = () => new Promise((r) => setTimeout(r, 0));

/** type `h` at the end of the program, change the program in the same task, and write `(h 3)` in the box */
const typeAndChange = async (
  source: string,
  changes: ChangeSpec,
  at = source.length
) => {
  const ed = make("scheme", source);
  type(ed, at, "h");
  ed.view.dispatch({ changes });
  await later();
  const box = boxOf(ed)!;
  expect(box.value).toBe("h");
  expect(document.activeElement).toBe(box);
  expect(ed.view.state.doc.length).toBeGreaterThanOrEqual(ed.pendingAt()!);
  box.value = "(h 3)";
  key(box, "Enter");
  await later();
  expect(boxOf(ed)).toBeNull();
  expect(checkBlockEditor(ed)).toEqual([]);
  // (and the editor goes on)
  ed.view.dispatch({ changes: { from: 0, insert: "(z)\n" } });
  expect(checkBlockEditor(ed)).toEqual([]);
  return text(ed).slice(4);
};

const SOURCE = "(f 1)\n(g 2)\n";
test("the program gets shorter: the letter's place is no longer past its end", async () => {
  expect(await typeAndChange(SOURCE, { from: 0, to: 6 })).toBe("(g 2)\n(h 3)");
});
test("the program is emptied", async () => {
  expect(await typeAndChange(SOURCE, { from: 0, to: 12 })).toBe("(h 3)");
});
test("the program is replaced", async () => {
  expect(
    await typeAndChange(SOURCE, { from: 0, to: 12, insert: "(k)\n" })
  ).toBe("(k)\n(h 3)");
});
test("the program gets longer before the letter's place", async () => {
  expect(await typeAndChange(SOURCE, { from: 0, insert: "(e 0)\n" })).toBe(
    "(e 0)\n(f 1)\n(g 2)\n(h 3)"
  );
});
test("a letter between two blocks stays between them", async () => {
  expect(
    await typeAndChange(
      "(f 1)\n\n(g 2)\n",
      { from: 0, to: 5, insert: "(f)" },
      6
    )
  ).toBe("(f)\n(h 3)\n(g 2)\n");
});
test("the letter's place becomes part of a block: the box is after that block", async () => {
  // (the two blocks become one, `(f 1 (g 2))`, around the empty line the letter was typed on)
  expect(
    await typeAndChange(
      "(f 1)\n\n(g 2)\n",
      [
        { from: 4, to: 5 },
        { from: 12, insert: ")" },
      ],
      6
    )
  ).toBe("(f 1\n\n(g 2))\n(h 3)\n");
});
test("the editor is gone, or shows text, by then: nothing happens", async () => {
  const gone = make("scheme", SOURCE);
  type(gone, 12, "h");
  gone.destroy();
  const asText = make("scheme", SOURCE);
  type(asText, 12, "h");
  asText.setMode("text");
  await later();
  expect(boxOf(asText)).toBeNull();
  expect(text(asText)).toBe(SOURCE);
});

test("two letters in one task are both in the box", async () => {
  const ed = make("scheme", SOURCE);
  type(ed, 12, "(");
  type(ed, 12, "h");
  await later();
  expect(boxOf(ed)!.value).toBe("(h");
  expect(text(ed)).toBe(SOURCE);
});
