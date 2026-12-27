/** @jest-environment jsdom */
/*
 * Blocks that a parse error cuts out of one word (src/model/glued.ts): they move together, nothing goes between them, and a program without errors
 * has none. (That no move pulls such a word apart, in all languages: damaged-moves.test.ts.)
 */
import * as fs from "fs";
import * as path from "path";
import { undo } from "@codemirror/commands";
import type { EditorInternals } from "../src/editor/lezer-view";
import type { BNode } from "../src/model/types";
import { all, key, make, text } from "./helpers";
import { LANGUAGES } from "./languages";

/** the outermost block whose text is `src` */
function block(ed: EditorInternals, src: string): BNode {
  const n = all(ed).find(
    (b) => b.kind !== "error" && text(ed).slice(b.from, b.to).trim() === src
  );
  if (!n) throw new Error(`no block ${src}`);
  return n;
}

const CSS =
  '.main, #card {\n  color: translate(13%) "s1";\n  10px\n"s"\n"s"\n}';
const XML = '<name id="a">\n</name>\n<!-a < b- a b c -->\n<x/>';

describe.each(["blocks", "structured"] as const)("the keys, %s", (mode) => {
  test.each([
    [
      "a number and its unit (CSS)",
      "css",
      CSS,
      'px\n"s"\n"s"',
      "PageUp",
      '.main, #card {\n  10px\n"s"\n"s"\n  color: translate(13%) "s1";\n}',
    ],
    [
      "past the whole of a word (XML)",
      "xml",
      XML,
      '<name id="a">\n</name>',
      "PageDown",
      '<!-a <name id="a">\n</name>\n< b- a b c -->\n<x/>',
    ],
    [
      "the first piece of an argument",
      "javascript",
      "f(1end, 2);",
      "1",
      "PageDown",
      "f(2, 1end);",
    ],
    [
      "past an argument in two pieces",
      "javascript",
      "f(1end, 2);",
      "2",
      "PageUp",
      "f(2, 1end);",
    ],
    [
      "two statements with nothing between them",
      "javascript",
      "let a = 1end;\nb();",
      "let a = 1",
      "PageDown",
      "b();\nlet a = 1end;",
    ],
    [
      "a sign that is no part of the program",
      "go",
      "package main\n\ntype T interface {\n\tF()\n\t#G()\n}",
      "G()",
      "PageUp",
      "package main\n\ntype T interface {\n\t#G()\n\tF()\n}",
    ],
    [
      "a list of a query (SQL): no `;` in the word",
      "sql",
      "SELECT a FROM t WHERE a IN (.SELECT b FROM u);\nSELECT c FROM v;",
      "SELECT c FROM v;",
      "PageUp",
      "SELECT c FROM v;\nSELECT a FROM t WHERE a IN (.SELECT b FROM u);",
    ],
    [
      "not a tag that nothing closes (HTML): it is no part of the word beside it",
      "html",
      "<p>a</p>\n</i><b>x</b>",
      "<b>x</b>",
      "PageUp",
      "<p>a</p>\n<b>x</b>\n</i>",
    ],
  ])("%s", (_, language, before, src, k, after) => {
    const ed = make(language, before);
    const { from, to } = block(ed, src);
    ed.setMode(mode);
    if (mode === "blocks") ed.focusNode(block(ed, src));
    else
      ed.view.dispatch({
        selection: { anchor: from, head: to },
      });
    const at = mode === "blocks" ? document.activeElement! : ed.view.contentDOM;
    key(at, k, { altKey: true });
    expect(text(ed)).toBe(after);
    undo(ed.view);
    expect(text(ed)).toBe(before);
  });

  test("a word that goes on outside the list stays, and that is said", () => {
    const before = "x = [a, */b]";
    const ed = make("python", before);
    const { from, to } = block(ed, "b");
    ed.setMode(mode);
    if (mode === "blocks") ed.focusNode(block(ed, "b"));
    else ed.view.dispatch({ selection: { anchor: from, head: to } });
    const at = mode === "blocks" ? document.activeElement! : ed.view.contentDOM;
    key(at, "PageUp", { altKey: true });
    expect(text(ed)).toBe(before);
    expect(ed.said[ed.said.length - 1]).toBe(
      "Cannot move: the two are not separated"
    );
  });
});

describe("a drop", () => {
  const slotOf = (ed: EditorInternals, src: string) =>
    ed.slotOfNode(block(ed, src))!;
  test("in a gap in the middle of a word goes after the word", () => {
    const ed = make("javascript", "f(1end, 2, 3);");
    ed.moveNode(block(ed, "3"), { slot: slotOf(ed, "1"), index: 1 });
    expect(text(ed)).toBe("f(1end, 3, 2);");
    undo(ed.view);
    expect(text(ed)).toBe("f(1end, 2, 3);");
  });
  test("between a tag and a stray `<` goes right there: they are no word", () => {
    const ed = make("xml", "<b>c</b>\n<a><{?pi x?></a>");
    const { slot } = all(ed).find((n) => text(ed)[n.from] === "{")!;
    ed.moveNode(block(ed, "c"), { slot: slot!, index: 0 });
    expect(text(ed)).toBe("<b></b>\n<a> c <{?pi x?></a>");
  });

  test("of a template between two top-level pieces of a word goes after the word", () => {
    const ed = make("xml", XML);
    const [name] = ed.templates().map((t) => t.name);
    ed.insertTemplateAt(name, { at: XML.indexOf("!-a") });
    expect(text(ed)).toMatch(/\n<!-a\n<[^]*\n? *< b- a/);
    undo(ed.view);
    expect(text(ed)).toBe(XML);
  });
  test("of a piece in the place of a value takes the whole word there", () => {
    const ed = make("javascript", "f(1end, 2, g(3));");
    ed.moveNode(block(ed, "1"), { blank: block(ed, "3") });
    expect(text(ed)).toBe("f(2, g(1end));");
  });
  test("of a piece beside its own word changes nothing", () => {
    const ed = make("javascript", "f(1end, 2);");
    for (const index of [0, 1, 2])
      ed.moveNode(block(ed, "1"), { slot: slotOf(ed, "1"), index });
    expect(text(ed)).toBe("f(1end, 2);");
  });
  test("of a piece inside another piece of the word takes only the one", () => {
    const ed = make("css", CSS);
    const color = block(ed, 'color: translate(13%) "s1"');
    const px = block(ed, 'px\n"s"\n"s"');
    expect(() =>
      ed.moveNode(color, { slot: px.slots[0], index: 0 })
    ).not.toThrow();
    expect(text(ed)).toContain("10");
  });
});

test("a paste beside a piece of a word goes beside the word; what is cut or deleted is only the block", () => {
  const ed = make("javascript", "f(1end, 2);");
  ed.pasteText(block(ed, "1"), "9");
  expect(text(ed)).toBe("f(1end, 9, 2);");
  undo(ed.view);
  ed.removeNode(block(ed, "1"));
  expect(text(ed)).toContain("end, 2);");
  undo(ed.view);
  expect(text(ed)).toBe("f(1end, 2);");
  const top = make("xml", XML);
  top.pasteText(block(top, "!-a"), "<y/>", true);
  expect(text(top)).toContain("</name>\n<y/>\n<!-a");
});

test.each(LANGUAGES.map((l) => l.id))(
  "a program without errors has no such words: %s",
  (id) => {
    const programs = fs
      .readFileSync(path.join(__dirname, `../e2e/shown/${id}.txt`), "utf8")
      .replace(/\n$/, "")
      .split("\n%%\n");
    const ed = make(id, "", { detectStale: false, freezeTrees: false });
    let seen = 0;
    for (const insert of programs) {
      const { length } = ed.view.state.doc;
      ed.view.dispatch({ changes: { from: 0, to: length, insert } });
      if (ed.errorCount()) continue;
      seen++;
      for (const n of all(ed)) {
        expect(ed.wordOf(n)).toEqual([n]);
        expect(ed.isWhole(n)).toBe(true);
        for (const s of n.slots)
          for (let i = 0; i <= s.nodes.length; i++)
            expect(ed.isClear(s, i)).toBe(true);
      }
    }
    expect(seen).toBeGreaterThan(0);
  }
);
