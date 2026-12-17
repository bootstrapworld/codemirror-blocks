/** @jest-environment jsdom */
/* What a screen reader needs beyond the blocks' own labels: every edit box has a name, and the words say which language they are in. */
import { spanishEditor } from "../src/feedback/locales/es";
import { walk } from "../src/model/doc";
import { make } from "./helpers";
import type { BNode } from "../src/model/types";

const open = (locale?: string) =>
  make("python", "a = 1\n", {
    editorLocales: { es: spanishEditor },
    ...(locale ? { locale } : {}),
  });
const block = (ed: ReturnType<typeof make>, value: string): BNode => {
  let found: BNode | undefined;
  ed.roots().forEach((r) =>
    walk(r, (n) => {
      if (n.value === value) found = n;
    })
  );
  return found!;
};
const key = (el: Element, k: string, mods: Partial<KeyboardEventInit> = {}) =>
  el.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: k,
      bubbles: true,
      cancelable: true,
      ...mods,
    })
  );
const box = (ed: ReturnType<typeof make>) =>
  ed.view.dom.querySelector(".blocks-edit");

describe("names and languages for a screen reader", () => {
  test("the box of a literal is named", () => {
    const ed = open();
    ed.edit(block(ed, "1"));
    expect(box(ed)!.getAttribute("aria-label")).toMatch(/^editing 1/);
  });

  test("the box of a comment is named", () => {
    const ed = open();
    ed.focusNode(ed.roots()[0]);
    key(ed.view.dom.querySelector("[data-id]")!, "]", {
      ctrlKey: true,
      shiftKey: true,
      code: "BracketRight",
    });
    expect(box(ed)!.getAttribute("aria-label")).toMatch(/^adding a comment/);
  });

  test("the editor, its program and its box follow the locale", () => {
    const ed = open("es");
    const tree = ed.view.contentDOM;
    expect(ed.view.dom.lang).toBe("es");
    expect(tree.getAttribute("aria-label")).toBe("programa");
    ed.edit(block(ed, "1"));
    expect(box(ed)!.getAttribute("aria-label")).toMatch(/^editando 1/);
    ed.setLocale("en");
    expect(ed.view.dom.lang).toBe("en");
    expect(tree.getAttribute("aria-label")).toBe("program");
  });
});
