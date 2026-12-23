/** @jest-environment jsdom */
/*
 * Two editors on one page. A refused box takes its focus back, but never from the other editor's box, nor again and again from a page that
 * keeps the focus for itself. (Editors in shadow roots: e2e/two-editors.e2e.ts.)
 */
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

test("a refused box in each of two editors: a click on a value gives the focus to the box of its editor, which keeps its text", async () => {
  const a = refusedBox("f(a, 1);\n", "))");
  const b = refusedBox("g(b, 2);\n", "]]");
  let moves = 0;
  for (const i of [a, b])
    i.addEventListener("focus", () => {
      if (++moves > 20) a.value = b.value = "ok";
    });
  for (const [box, ed] of [
    [a, eds[0]],
    [b, eds[1]],
    [a, eds[0]],
  ] as const) {
    const values =
      ed.view.contentDOM.querySelectorAll<HTMLElement>(".blocks-literal");
    const value = values[values.length - 1];
    value.focus();
    await new Promise((r) => setTimeout(r, 0));
    value.dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 1 }));
    await new Promise((r) => setTimeout(r, 0));
    expect(document.activeElement).toBe(box);
  }
  expect([a.value, b.value]).toEqual(["))", "]]"]);
  expect(document.querySelectorAll(".blocks-edit").length).toBe(2);
  expect(moves).toBeLessThanOrEqual(9);
});

test("a field of the page that also takes the focus back: it goes to and fro once, not without end", async () => {
  const box = refusedBox("f(a);\n", "))");
  const field = document.body.appendChild(document.createElement("input"));
  let moves = 0;
  // (a stop, so that a failure ends)
  field.addEventListener("blur", () => {
    if (++moves <= 20) queueMicrotask(() => field.focus());
  });
  field.focus();
  await new Promise((r) => setTimeout(r, 0));
  expect(moves).toBe(1);
  expect(document.activeElement).toBe(field);
  expect(box.isConnected).toBe(true);
  expect(box.value).toBe("))");
});

test("the same when the page's script also clicks its field: only what the user does lets the box take the focus back again at once", async () => {
  const box = refusedBox("f(a);\n", "))");
  const field = document.body.appendChild(document.createElement("input"));
  let moves = 0;
  field.addEventListener("blur", () => {
    if (++moves <= 20)
      queueMicrotask(() => {
        field.click();
        field.focus();
      });
  });
  field.focus();
  await new Promise((r) => setTimeout(r, 0));
  expect(moves).toBe(1);
  expect(document.activeElement).toBe(field);
  expect(box.isConnected).toBe(true);
});

test("a refused box still takes the focus back from the rest of the page", async () => {
  const box = refusedBox("f(a);\n", "))");
  const button = document.body.appendChild(document.createElement("button"));
  for (let i = 0; i < 2; i++) {
    button.focus();
    await new Promise((r) => setTimeout(r, 0));
    expect(document.activeElement).toBe(box);
    await new Promise((r) => setTimeout(r, 120));
  }
});
