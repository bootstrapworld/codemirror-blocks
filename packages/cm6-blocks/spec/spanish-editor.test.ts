/** @jest-environment jsdom */
import { createBlockEditor } from "../src/editor/lezer-view";
import { readdirSync, readFileSync } from "fs";
import { join } from "path";
import { redo, undo } from "@codemirror/commands";
import {
  javascriptParser,
  javascriptTable,
} from "@bootstrapworld/cmb6-javascript";
import { pythonParser, pythonTable } from "@bootstrapworld/cmb6-python";
import { spanishEditor, spanishMessages } from "../src";

const mount = (
  lang: "javascript" | "python",
  text: string,
  locale?: string
) => {
  const parent = document.createElement("div");
  document.body.appendChild(parent);
  return createBlockEditor(parent, text, {
    parser: (lang === "python" ? pythonParser : javascriptParser) as never,
    table: lang === "python" ? pythonTable : javascriptTable,
    editorLocales: { es: spanishEditor },
    locale,
  });
};
const key = (el: Element, k: string) =>
  el.dispatchEvent(
    new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true })
  );

describe("the editor's words in Spanish, with any programming language", () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  test.each(["javascript", "python"] as const)(
    "%s: English is the default, and Spanish is on offer",
    (lang) => {
      const ed = mount(lang, "f(1, 2)\n");
      expect(ed.locale()).toBe("en");
      expect(ed.locales()).toEqual([
        { code: "en", name: "English" },
        { code: "es", name: "Español" },
      ]);
      ed.say("Nothing selected");
      expect(ed.said[ed.said.length - 1]).toBe("Nothing selected");
    }
  );

  test.each(["javascript", "python"] as const)(
    "%s: announcements, refusals and the summary are Spanish, the blocks stay English",
    (lang) => {
      const ed = mount(lang, "f(1, 2)\n", "es");
      expect(ed.said[0]).toMatch(
        /^En el nivel superior, este programa contiene/
      );
      ed.say("Nothing selected");
      expect(ed.said[ed.said.length - 1]).toBe("No hay nada seleccionado");
      // (the table has no Spanish: what a block says of itself is English, the joiner is the editor's)
      expect(ed.language.describe(ed.roots()[0])).toMatch(/call|statement/);
    }
  );

  test("an edit, its undo and redo", () => {
    const ed = mount("javascript", "f(1, 2);\n", "es");
    const leaf = ed.roots()[0].slots[0].nodes[0].slots[1].nodes[0];
    ed.focusNode(leaf);
    key(ed.renderer.element(leaf), "Enter");
    const box = ed.view.dom.querySelector(
      "input.blocks-edit"
    ) as HTMLInputElement;
    box.value = "9";
    key(box, "Enter");
    expect(ed.said.some((s) => /^se cambió a 9/.test(s))).toBe(true);
    undo(ed.view);
    expect(ed.said[ed.said.length - 1]).toMatch(/^DESHECHO: se cambió a 9/);
    redo(ed.view);
    expect(ed.said[ed.said.length - 1]).toMatch(/^REHECHO: se cambió a 9/);
  });

  test("setLocale switches the editor's words both ways", () => {
    const ed = mount("python", "f(1)\n");
    expect(ed.setLocale("es")).toBe(true);
    ed.say("Nothing selected");
    expect(ed.said[ed.said.length - 1]).toBe("No hay nada seleccionado");
    expect(ed.setLocale("en")).toBe(true);
    ed.say("Nothing selected");
    expect(ed.said[ed.said.length - 1]).toBe("Nothing selected");
  });

  test("every sentence in the dictionary is one the editor says (a changed English sentence would leave its translation unused)", () => {
    const dir = join(__dirname, "../../cm6-blocks/src");
    const source = (readdirSync(dir, { recursive: true }) as string[])
      .filter((f) => f.endsWith(".ts"))
      .map((f) => readFileSync(join(dir, f), "utf8"))
      .join("\n");
    const missing = Object.keys(spanishMessages.phrases ?? {}).filter(
      (k) =>
        !source.includes(JSON.stringify(k).slice(1, -1)) &&
        !(k.endsWith(" Mode Enabled") && source.includes("Mode Enabled"))
    );
    expect(missing).toEqual([]);
  });
});
