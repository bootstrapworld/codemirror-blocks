/** @jest-environment jsdom */
/* Two editors on one page. A refused box takes its focus back, but never from the other editor's box. */
import { createBlockEditor } from "../src/editor/lezer-view";
import { LANGUAGES } from "./languages";

const javascript = LANGUAGES.find((l) => l.id === "javascript")!;
const eds: ReturnType<typeof createBlockEditor>[] = [];
const inputs: HTMLInputElement[] = [];

/** an editor with a box open on its first leaf, holding text that is refused */
const refusedBox = (code: string, typed: string) => {
  const parent = document.createElement("div");
  document.body.appendChild(parent);
  const ed = createBlockEditor(parent, code, {
    parser: javascript.parser as never,
    table: javascript.table,
  });
  eds.push(ed);
  const block =
    ed.view.contentDOM.querySelector<HTMLElement>(".blocks-literal")!;
  block.focus();
  block.dispatchEvent(
    new KeyboardEvent("keydown", { key: "Enter", bubbles: true })
  );
  const input = ed.view.dom.querySelector<HTMLInputElement>(".blocks-edit")!;
  input.value = typed;
  input.dispatchEvent(
    new KeyboardEvent("keydown", { key: "Enter", bubbles: true })
  );
  inputs.push(input);
  return input;
};

// (also after a failure: two boxes that are refused would go on taking the focus)
afterEach(() => {
  inputs.forEach((i) => (i.value = ""));
  eds.splice(0).forEach((e) => e.destroy());
  inputs.length = 0;
  document.body.textContent = "";
});

test("a refused box in each of two editors: the focus stays where it was put", async () => {
  const a = refusedBox("f(a);\n", "))");
  const b = refusedBox("g(b);\n", "]]");
  let moves = 0;
  // (a stop, so that a failure ends: an accepted text closes the loop)
  for (const i of [a, b])
    i.addEventListener("focus", () => {
      if (++moves > 20) a.value = b.value = "ok";
    });
  for (const box of [a, b, a]) {
    box.focus();
    await new Promise((r) => setTimeout(r, 0));
    expect(document.activeElement).toBe(box);
  }
  expect(moves).toBeLessThanOrEqual(3);
  expect([a.isConnected, b.isConnected]).toEqual([true, true]);
});
