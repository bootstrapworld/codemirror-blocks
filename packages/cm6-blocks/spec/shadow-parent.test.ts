/** @jest-environment jsdom */
// A page may give a shadow root itself as the editor's parent, also in TypeScript, and an element, or nothing, as before.
import { createBlockEditor, type BlockEditorOptions } from "../src";
import { schemeParser, schemeTable } from "@bootstrapworld/cmb6-scheme";

const options: BlockEditorOptions = {
  parser: schemeParser,
  table: schemeTable,
};
const shadow = (): ShadowRoot => {
  const host = document.createElement("div");
  document.body.appendChild(host);
  return host.attachShadow({ mode: "closed" });
};

afterEach(() => (document.body.textContent = ""));

test("a shadow root is the parent, as an argument", () => {
  const root = shadow();
  const ed = createBlockEditor(root, "(f 1)\n", options);
  expect(ed.view.dom.parentNode).toBe(root);
  expect(root.querySelector(".blocks-announcer")).not.toBeNull();
  ed.destroy();
});

test("a shadow root is the parent, in CodeMirror's kind of configuration", () => {
  const root = shadow();
  const ed = createBlockEditor({ ...options, parent: root, doc: "(f 1)\n" });
  expect(ed.view.dom.parentNode).toBe(root);
  ed.destroy();
});

test("an element is, or none is given", () => {
  const parent: HTMLElement = document.createElement("div");
  for (const given of [parent, undefined]) {
    const ed = createBlockEditor({ ...options, parent: given, doc: "(f 1)\n" });
    if (given) expect(ed.view.dom.parentNode).toBe(given);
    expect(ed.roots()).toHaveLength(1);
    ed.destroy();
  }
});
