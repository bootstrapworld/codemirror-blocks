/** @jest-environment jsdom */
/* A collapsed element still shows its name, so one with nothing else in it has nothing to collapse. */
import { createBlockEditor } from "../../cm6-blocks/src/editor/lezer-view";
import { checkBlockEditor } from "../../cm6-blocks/src/editor/check";
import { htmlParser, htmlTable } from "../src";

let ed: ReturnType<typeof createBlockEditor>;
const mount = (code: string) => {
  const parent = document.createElement("div");
  document.body.appendChild(parent);
  return (ed = createBlockEditor(parent, code, {
    parser: htmlParser as never,
    table: htmlTable,
  }));
};
afterEach(() => {
  ed.destroy();
  document.body.textContent = "";
});

const block = () =>
  ed.view.contentDOM.querySelector<HTMLElement>(".blocks-node")!;
const press = (key: string) =>
  block().dispatchEvent(
    new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true })
  );
const state = () => [
  block().classList.contains("blocks-collapsed"),
  block().getAttribute("aria-expanded"),
];

test.each(["<br>", "<p></p>", "<br/>"])("%s does not collapse", (code) => {
  mount(code);
  block().focus();
  press("ArrowLeft");
  expect(state()).toEqual([false, null]);
  expect(checkBlockEditor(ed)).toEqual([]);
});

test.each(['<img src="x">', "<p>a</p>", '<p class="c"></p>'])(
  "%s collapses and expands",
  (code) => {
    mount(code);
    block().focus();
    press("ArrowLeft");
    expect(state()).toEqual([true, "false"]);
    press("ArrowRight");
    expect(state()).toEqual([false, "true"]);
    expect(checkBlockEditor(ed)).toEqual([]);
  }
);

test("a collapsed element that loses its content is drawn open", () => {
  mount("<p>a</p>");
  block().focus();
  press("ArrowLeft");
  ed.view.dispatch({ changes: { from: 3, to: 4 } });
  expect(state()).toEqual([false, null]);
  expect(checkBlockEditor(ed)).toEqual([]);
  ed.view.dispatch({ changes: { from: 3, insert: "b" } });
  expect(checkBlockEditor(ed)).toEqual([]);
});
