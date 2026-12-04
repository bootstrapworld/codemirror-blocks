/** @jest-environment jsdom */
// A key move takes the line of a top-level block with it; a drag leaves it blank, as the old editor does.
import { make } from "./helpers";

describe("a move takes the line of a top-level block with it (no blank line is left)", () => {
  const t = "a = 1;\nb = 2;\nc = 3;\n";
  const go = (
    lang: string,
    text: string,
    pick: string,
    key: string
  ): string => {
    const ed = make(lang, text);
    ed.setMode("structured");
    const at = text.indexOf(pick);
    ed.view.dispatch({ selection: { anchor: at, head: at + pick.length } });
    ed.view.contentDOM.dispatchEvent(
      new KeyboardEvent("keydown", {
        key,
        code: key,
        altKey: true,
        bubbles: true,
        cancelable: true,
      })
    );
    return ed.view.state.doc.toString();
  };
  test.each([
    ["javascript", t, "a = 1;", "PageDown", "b = 2;\na = 1;\nc = 3;\n"],
    ["javascript", t, "c = 3;", "PageUp", "a = 1;\nc = 3;\nb = 2;\n"],
    [
      "python",
      "a = 1\nb = 2\nc = 3\n",
      "a = 1",
      "PageDown",
      "b = 2\na = 1\nc = 3\n",
    ],
    ["scheme", "(a)\n(b)\n(c)\n", "(a)", "PageDown", "(b)\n(a)\n(c)\n"],
  ])("%s %s %s", (lang, text, pick, key, want) => {
    expect(go(lang, text, pick, key)).toBe(want);
  });
});

describe("a move that cannot happen says so", () => {
  // seed 17201345: comments after the last block stay after it, so there is nothing to move past
  test("down, past only the comments at the end of the file: refused and announced", () => {
    const text = "function f() {\n  return 1;\n}\n\n// the end\n";
    const ed = make("javascript", text);
    ed.setMode("structured");
    ed.view.dispatch({ selection: { anchor: 0, head: text.indexOf("}") + 1 } });
    ed.view.contentDOM.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "PageDown",
        code: "PageDown",
        altKey: true,
        bubbles: true,
        cancelable: true,
      })
    );
    expect(ed.view.state.doc.toString()).toBe(text);
    expect(ed.said[ed.said.length - 1]).toMatch(/^Already last/);
  });
});

describe("a moved block comment keeps the lines inside it as they are", () => {
  // seed 17602141: the line inside the comment gained the indentation of where it went
  test("a multi-line comment moved up past a block", () => {
    const text = "(cond\n  [a 1]\n\n  #| apar\nt |#\n\n  [b 2])\n";
    const ed = make("scheme", text);
    ed.setMode("structured");
    const at = text.indexOf("#|");
    ed.view.dispatch({ selection: { anchor: at + 3 } });
    ed.view.contentDOM.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "PageUp",
        code: "PageUp",
        altKey: true,
        bubbles: true,
        cancelable: true,
      })
    );
    const out = ed.view.state.doc.toString();
    expect(out).toContain("#| apar\nt |#");
  });
});
