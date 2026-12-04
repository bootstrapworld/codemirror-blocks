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
