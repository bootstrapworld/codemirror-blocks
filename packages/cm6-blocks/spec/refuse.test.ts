/** @jest-environment jsdom */
// An insertion box refuses text that does not parse (as the old editor's edit boxes do); the messages.
import { all, make, key } from "./helpers";
import { schemeTable, scheme } from "@bootstrapworld/cmb6-scheme";
import { javascript } from "@bootstrapworld/cmb6-javascript";
import { python } from "@bootstrapworld/cmb6-python";
import { refusal, END_MESSAGE } from "../src/language/explain";
const SIB: Record<string, [string, string]> = {
  scheme: ["(", "(g 7)"],
  wescheme: ["(", "(g 7)"],
  javascript: ["f(", "g(7);"],
  python: ["f(", "g(7)"],
};

describe.each(["scheme", "wescheme", "javascript", "python"])(
  "insertion box: %s",
  (l) => {
    test("a text that does not parse is refused; a good one commits", () => {
      const ed = make(l);
      const before = ed.view.state.doc.toString();
      const first = ed.roots()[0];
      ed.focusNode(first);
      key(ed.renderer.element(first), "]", { ctrlKey: true });
      const input = ed.view.dom.querySelector(
        "input.blocks-edit"
      ) as HTMLInputElement;
      input.value = SIB[l][0];
      key(input, "Enter");
      expect(ed.view.state.doc.toString()).toBe(before);
      expect(input.isConnected).toBe(true);
      expect(input.classList.contains("blocks-error")).toBe(true);
      expect(input.title).not.toBe("");
      expect(input.getAttribute("aria-invalid")).toBe("true");
      input.value = SIB[l][1];
      input.dispatchEvent(new Event("input"));
      expect(input.classList.contains("blocks-error")).toBe(false);
      key(input, "Enter");
      expect(ed.view.state.doc.toString()).toContain(SIB[l][1]);
    });
  }
);

describe("a refused box is not closed for another", () => {
  const TEXT = "(f x y)\n(g 1 2)\n";
  const setup = () => {
    const ed = make("scheme", TEXT);
    const block = (text: string) =>
      all(ed).find(
        (n) => ed.view.state.doc.sliceString(n.from, n.to) === text
      )!;
    const el = (text: string) => ed.renderer.element(block(text));
    const boxes = () => [
      ...ed.view.dom.querySelectorAll<HTMLInputElement>(".blocks-edit"),
    ];
    ed.focusNode(block("y"));
    key(el("y"), "Enter");
    const [input] = boxes();
    input.value = "(a";
    key(input, "Enter");
    expect(input.classList.contains("blocks-error")).toBe(true);
    return { ed, block, el, boxes, input };
  };
  type Setup = ReturnType<typeof setup>;
  // (the keys come before the box has taken the focus back)
  const ways: Record<string, (s: Setup) => void> = {
    "a click on a value": ({ el }) =>
      el("1").dispatchEvent(
        new MouseEvent("click", { bubbles: true, detail: 1 })
      ),
    "a click on a gap": ({ el }) =>
      el("(g 1 2)")
        .querySelector(".blocks-gap")!
        .dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 1 })),
    "Enter on a value": ({ ed, block, el }) => {
      ed.focusNode(block("1"));
      key(el("1"), "Enter");
    },
    "the key that edits a whole block": ({ ed, block, el }) => {
      ed.focusNode(block("(g 1 2)"));
      key(el("(g 1 2)"), "Enter", { ctrlKey: true });
    },
    "the key for a new block": ({ ed, block, el }) => {
      ed.focusNode(block("1"));
      key(el("1"), "]", { ctrlKey: true });
    },
    "the key for a comment": ({ ed, block, el }) => {
      ed.focusNode(block("(g 1 2)"));
      key(el("(g 1 2)"), "]", {
        ctrlKey: true,
        shiftKey: true,
        code: "BracketRight",
      });
    },
    "a letter typed where no block is": ({ ed }) =>
      ed.topLevelInput!(TEXT.length, TEXT.length, "z", "type"),
    "the page's own call": ({ ed, block }) => ed.edit(block("1")),
  };
  test.each(Object.keys(ways))("%s", async (way) => {
    const s = setup();
    ways[way](s);
    await new Promise((r) => setTimeout(r, 0));
    expect(s.boxes()).toEqual([s.input]);
    expect(s.input.value).toBe("(a");
    expect(s.input.classList.contains("blocks-error")).toBe(true);
    expect(document.activeElement).toBe(s.input);
    // Escape gives it up, and then the same opens a box
    key(s.input, "Escape");
    expect(s.boxes()).toEqual([]);
    ways[way](s);
    expect(s.boxes().length).toBe(1);
    expect(s.boxes()[0]).not.toBe(s.input);
    expect(s.ed.view.state.doc.toString()).toBe(TEXT);
  });
});

describe("messages", () => {
  const msg = (lang: typeof scheme, text: string, at: number, ins: string) =>
    refusal(lang, text, { from: at, to: at, insert: ins });
  test("scheme names the bracket", () => {
    expect(msg(scheme, "(a 1)\n", 6, "(b")).toBe(
      'Missing ")" to close the "(" at line 2, column 1'
    );
    expect(msg(scheme, "(a 1)\n", 6, ")")).toBe(
      'Unexpected ")" at line 2, column 1: no bracket is open'
    );
    expect(msg(scheme, "(a 1)\n", 6, "(b]")).toMatch(/^Unexpected "\]"/);
    expect(msg(scheme, "(a 1)\n", 6, '"ab')).toMatch(/closing quote/);
  });
  test("a text that parses is not refused", () => {
    expect(msg(scheme, "(a 1)\n", 6, "(b 2)")).toBeNull();
    expect(msg(javascript, "f(1);\n", 6, "g(2);")).toBeNull();
    expect(msg(python, "f(1)\n", 5, "g(2)")).toBeNull();
  });
  test("javascript and python say it generically", () => {
    for (const lang of [javascript, python]) {
      const m = msg(lang, "f(1)\n", 5, ")");
      expect(m).toMatch(/^Unexpected "\)" at line 2, column 1$/);
      expect(msg(lang, "f(1)\n", 5, "g(")).toBe(END_MESSAGE);
    }
  });
  test("an error that was there before is not blamed on the edit", () => {
    expect(msg(scheme, "(a\n", 3, "1")).toBeNull();
    expect(schemeTable.explain).toBeDefined();
  });
});
