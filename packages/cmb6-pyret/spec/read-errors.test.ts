/** @jest-environment jsdom */
/* A token that is wrong in itself says so to the user, not "Pyret did not expect … here". */
import { createBlockEditor } from "../../cm6-blocks/src/editor/lezer-view";
import { withLocales } from "../../cm6-blocks/src/language/lezer";
import { spanishEditor } from "../../cm6-blocks/src/feedback/locales/es";
import { pyretEs, pyretParser, pyretTable } from "../src";

const COMMENT = [
  "this comment is not closed with |#",
  "este comentario no está cerrado con |#",
];
const STRING = ["this string is not closed", "esta cadena no está cerrada"];
const CHARACTER = (c: string) => [
  `Pyret does not know the character ${c}`,
  `Pyret no conoce el carácter ${c}`,
];
const OPERATOR = (o: string) => [
  `the operator ${o} needs a space on each side`,
  `el operador ${o} necesita un espacio a cada lado`,
];

const BROKEN: [string, string[]][] = [
  ["#| abc", COMMENT],
  ["x = 1\n#| abc\ny = 2\n", COMMENT],
  ["#| a #| b |#\ny = 2\n", COMMENT],
  // the comment takes the `end` with it: the comment is the cause, not the missing `end`
  ["fun f(x):\n  x #| c\nend\n", COMMENT],
  ["data D: | a #| c", COMMENT],
  ["x = [list: 1 #| c", COMMENT],
  ['x = "abc', STRING],
  ['x = "abc\ny = 2\n', STRING],
  ["x = 'abc\n", STRING],
  ["x = ```abc\ny = 2\n", STRING],
  ['fun f(x):\n  "abc\nend\n', STRING],
  ['fun f(x): "abc end', STRING],
  ['f(1, "a', STRING],
  ["x = @\n", CHARACTER("@")],
  ["f($)\n", CHARACTER("$")],
  ["fun f():\n  ?\nend\n", CHARACTER("?")],
  ["x = 1 `\n", CHARACTER("`")],
  ["x+ 1\n", OPERATOR("+")],
];

// (also after a failed test: an editor left with its edit box open keeps jest from finishing)
let ed: ReturnType<typeof createBlockEditor>;
afterEach(() => {
  ed.destroy();
  document.body.textContent = "";
});

const mount = (text: string) => {
  const parent = document.createElement("div");
  document.body.appendChild(parent);
  return createBlockEditor(parent, text, {
    parser: pyretParser as never,
    table: withLocales(pyretTable, { es: pyretEs }),
    editorLocales: { es: spanishEditor },
  });
};

describe.each([
  ["en", 0],
  ["es", 1],
])("Pyret read errors (%s)", (locale, at) => {
  test.each(BROKEN)("loaded: %j", (text, said) => {
    ed = mount(text);
    ed.setLocale(locale);
    expect(ed.modeProblem()).toBe(said[at]);
  });

  test.each(BROKEN)("typed into a block's edit box: %j", (text, said) => {
    ed = mount("zz\n");
    ed.setLocale(locale);
    const block = ed.roots()[0];
    ed.focusNode(block);
    const press = (el: Element, key: string, ctrlKey = false) =>
      el.dispatchEvent(
        new KeyboardEvent("keydown", {
          key,
          ctrlKey,
          bubbles: true,
          cancelable: true,
        })
      );
    press(ed.renderer.element(block), "Enter", true);
    const box = ed.view.dom.querySelector<HTMLTextAreaElement>(
      "textarea.blocks-edit"
    )!;
    box.value = text.trimEnd();
    press(box, "Enter");
    expect(box.title).toBe(said[at]);
    expect(ed.view.state.doc.toString()).toBe("zz\n");
  });
});
