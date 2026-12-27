/** @jest-environment jsdom */
/*
 * A list that is written one block to a line stays so when a block is moved in it or put into it: the new text has the list's own line break and
 * indentation around it, and not only its comma or space (`separatorFor`). (Every choice of blocks to every gap: move-plan.test.ts.)
 */
import { make } from "./helpers";
import type { EditorInternals } from "../src/editor/lezer-view";
import type { BNode } from "../src/model/types";

function find(ed: EditorInternals, src: string): BNode {
  const all: BNode[] = [];
  const walk = (n: BNode): void => {
    all.push(n);
    n.slots.forEach((s) => s.nodes.forEach(walk));
  };
  ed.roots().forEach(walk);
  const n = all.find((x) => ed.view.state.sliceDoc(x.from, x.to) === src);
  if (!n) throw new Error(`no block \`${src}\``);
  return n;
}

/** the text after Alt-PageDown or Alt-PageUp on the block `src` */
function moved(lang: string, text: string, src: string, key: string): string {
  const ed = make(lang, text);
  ed.focusDrawn(find(ed, src));
  document.activeElement!.dispatchEvent(
    new KeyboardEvent("keydown", {
      key,
      code: key,
      altKey: true,
      bubbles: true,
      cancelable: true,
    })
  );
  const now = ed.view.state.doc.toString();
  ed.destroy();
  return now;
}

describe("a moved block has a line of its own", () => {
  test.each([
    // the last two, and the first two
    [
      "javascript",
      "f(\n  a(1),\n  b(2)\n);\n",
      "a(1)",
      "Down",
      "f(\n  b(2),\n  a(1)\n);\n",
    ],
    [
      "javascript",
      "f(\n  a,\n  b,\n  c\n);\n",
      "a",
      "Down",
      "f(\n  b,\n  a,\n  c\n);\n",
    ],
    [
      "javascript",
      "f(\n  a,\n  b,\n  c\n);\n",
      "c",
      "Up",
      "f(\n  a,\n  c,\n  b\n);\n",
    ],
    // the first right after the bracket
    [
      "cpp",
      "int x = f(a,\n          b);\n",
      "a",
      "Down",
      "int x = f(b,\n          a);\n",
    ],
    [
      "python",
      "def f(a,\n      b):\n    pass\n",
      "a",
      "Down",
      "def f(b,\n      a):\n    pass\n",
    ],
    // a comma after the last
    [
      "python",
      "x = [\n    a,\n    b,\n]\n",
      "b",
      "Up",
      "x = [\n    b,\n    a,\n]\n",
    ],
    // no commas (soak seed 479541)
    [
      "scheme",
      "(g (f x)\n  y\n  z)\n",
      "(f x)",
      "Down",
      "(g y\n  (f x)\n  z)\n",
    ],
    ["scheme", "(g (f x)\n  y\n  z)\n", "z", "Up", "(g (f x)\n  z\n  y)\n"],
    // a block of several lines
    [
      "javascript",
      "x = {\n  a: 1,\n  b: {\n    c: 2\n  }\n};\n",
      "a: 1",
      "Down",
      "x = {\n  b: {\n    c: 2\n  },\n  a: 1\n};\n",
    ],
    // a comment that goes with a block
    [
      "javascript",
      "f(\n  // of a\n  a,\n  // of b\n  b\n);\n",
      "a",
      "Down",
      "f(\n  // of b\n  b,\n  // of a\n  a\n);\n",
    ],
    [
      "javascript",
      "f(\n  a, // of a\n  b,\n  c\n);\n",
      "c",
      "Up",
      "f(\n  a, // of a\n  c,\n  b\n);\n",
    ],
    // the comma at the start of the line
    [
      "sql",
      "SELECT a\n     , b\n     , c\nFROM t;\n",
      "a",
      "Down",
      "SELECT b\n     , a\n     , c\nFROM t;\n",
    ],
    // a selector list, which has no brackets
    ["css", "h1,\nh2 { a: b }\n", "h1", "Down", "h2,\nh1 { a: b }\n"],
  ])("%s: %j, %j %s", (lang, text, src, dir, want) => {
    expect(moved(lang, text, src, `Page${dir}`)).toBe(want);
  });

  test("a list with several blocks on a line has no line for each", () => {
    const text = "f(a, b,\n  c, d);\n";
    expect(moved("javascript", text, "c", "PageDown")).toBe(
      "f(a, b,\n  d, c);\n"
    );
    expect(moved("javascript", "f(a, b);\n", "a", "PageDown")).toBe(
      "f(b, a);\n"
    );
  });
});

describe("a block that is put into such a list", () => {
  test.each([
    ["javascript", "f(\n  a,\n  b\n);\n", "b", "f(\n  a,\n  b,\n  new1\n);\n"],
    ["javascript", "f(\n  a,\n  b\n);\n", "a", "f(\n  a,\n  new1,\n  b\n);\n"],
    [
      "python",
      "x = [\n    a,\n    b,\n]\n",
      "b",
      "x = [\n    a,\n    b,\n    new1,\n]\n",
    ],
    ["scheme", "(g a\n   b)\n", "b", "(g a\n   b\n   new1)\n"],
    // (one block says nothing of how the others are to be written)
    ["javascript", "f(\n  a\n);\n", "a", "f(\n  a, new1\n);\n"],
  ])("%s: %j, after %j", (lang, text, src, want) => {
    const ed = make(lang, text);
    const n = find(ed, src);
    const slot = ed.slotOfNode(n)!;
    ed.insertText(slot, slot.nodes.indexOf(n) + 1, "new1");
    expect(ed.view.state.doc.toString()).toBe(want);
    ed.destroy();
  });
});
