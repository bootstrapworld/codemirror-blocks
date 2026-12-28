/** @jest-environment jsdom */
// How HTML's table behaves in the editor: what is a block, what is an error, and what an edit writes.
import { htmlParser, htmlTable } from "../src";
import { drawn } from "../../cm6-blocks/spec/draw";
import { type EditorInternals } from "../../cm6-blocks/src/editor/lezer-view";
import { checkBlockEditor } from "../../cm6-blocks/src/editor/check";
import { lezerLanguage } from "../../cm6-blocks/src/language/lezer";
import { fillTemplate } from "../../cm6-blocks/src/language/writing";
import type { BNode } from "../../cm6-blocks/src/model/types";

const OPTIONS = { parser: htmlParser as never, table: htmlTable };
const language = lezerLanguage(htmlParser as never, htmlTable);

const edit = (text: string): EditorInternals => drawn(OPTIONS, text).ed;
const textOf = (ed: EditorInternals): string => ed.view.state.doc.toString();
const slot = (n: BNode, name: string) => n.slots.find((s) => s.name === name)!;
const body = (n: BNode): BNode[] => slot(n, "body").nodes;
const attrs = (n: BNode) => slot(n, "attributes").nodes;
const name = (n: BNode) => slot(n, "name").nodes[0];
const ok = (ed: EditorInternals) => expect(checkBlockEditor(ed)).toEqual([]);
const shape = (n: BNode): string =>
  n.slots.length
    ? `${n.kind}(${n.slots.flatMap((s) => s.nodes.map(shape)).join(" ")})`
    : n.value!;

describe("what is a block", () => {
  test.each([
    ['<p class="a">x &amp; y</p>', 'element(p attribute(class "a") x &amp; y)'],
    ["<div>\n  <br>\n</div>", "element(div void(br))"],
    ["<svg><path d=M0 /></svg>", "element(svg void(path attribute(d M0)))"],
    ["<input disabled>", "void(input attribute(disabled))"],
    ["<script>a < b</script>", "element(script a < b)"],
    ["<style>\n</style>", "element(style)"],
    ["<p><!-- c --></p>", "element(p <!-- c -->)"],
    ['<a href="x"><!-- c --></a>', 'element(a attribute(href "x") <!-- c -->)'],
  ])("%j", (text, expected) => {
    expect(language.parse(text).map(shape).join(" ")).toBe(expected);
  });

  test("a doctype, a comment and text at the top", () => {
    expect(
      language.parse("<!DOCTYPE html>\n<!-- c -->\n  hi\n").map((n) => n.value)
    ).toEqual(["<!DOCTYPE html>", "<!-- c -->", "hi"]);
  });
});

describe("errors", () => {
  test.each([
    ["<ul><li>one<li>two</ul>", "<li> has no closing tag"],
    ["<p>a", "<p> has no closing tag"],
    ["a</b>", "</b> closes nothing"],
    ["<a></b></a>", "</b> closes nothing"],
    ["a < b", '"<" starts no tag'],
    // (outside SVG and MathML a `/` closes nothing, as the HTML standard has it)
    ["<div />", "<div> has no closing tag"],
  ])("%j is said to be wrong", (text, message) => {
    const ed = edit(text);
    ed.setMode("text");
    expect(ed.setMode("blocks")).toContain(message);
  });

  test("a void element needs no closing tag", () => {
    expect(edit("<ul><li><br></li></ul>").modeProblem()).toBeNull();
  });

  test("an edit that would leave a tag unclosed is refused", () => {
    const ed = edit("<div><p>a</p></div>");
    const p = body(ed.roots()[0])[0];
    expect(ed.refuseReplace(p, "<p>b")).toContain("no closing tag");
    expect(ed.refuseReplace(p, "<p>b</p>")).toBeNull();
  });
});

describe("edits", () => {
  test("a deleted name leaves a name that parses, and the closing tag follows", () => {
    for (const [text, attribute, expected] of [
      ["<a>x</a>", false, "<x-tag>x</x-tag>"],
      ["<br>", false, "<wbr>"],
      ['<a id="1"></a>', true, '<a data-name="1"></a>'],
    ] as const) {
      const ed = edit(text);
      const part = (): BNode =>
        name(attribute ? attrs(ed.roots()[0])[0] : ed.roots()[0]);
      ed.removeNode(part());
      expect(textOf(ed)).toBe(expected);
      expect(ed.modeProblem()).toBeNull();
      expect(ed.isBlank(part())).toBe(true);
      ok(ed);
    }
  });

  test("an empty document is no error: the only block can be removed", () => {
    expect(edit("").modeProblem()).toBeNull();
    const ed = edit("<br>");
    ed.removeNode(ed.roots()[0]);
    expect(textOf(ed)).toBe("");
    expect(ed.modeProblem()).toBeNull();
    ok(ed);
  });
  test("texts brought together keep a space between them", () => {
    let ed = edit("<p>apples</p>");
    ed.insertText(slot(ed.roots()[0], "body"), 1, "pears");
    expect(textOf(ed)).toBe("<p>apples pears</p>");
    ed = edit("<p>apples</p>");
    ed.insertText(slot(ed.roots()[0], "body"), 0, "ripe");
    expect(textOf(ed)).toBe("<p>ripe apples</p>");
    ed = edit("<p>a<br>b</p>");
    ed.removeNode(body(ed.roots()[0])[1]);
    expect(textOf(ed)).toBe("<p>a b</p>");
    // (no space is made between a text and a tag, nor within a value)
    ed = edit('<p title="x&amp;y">a</p>');
    ed.insertText(slot(ed.roots()[0], "body"), 1, "<br>");
    expect(textOf(ed)).toBe('<p title="x&amp;y">a<br></p>');
    ok(ed);
  });

  test("renaming a tag renames its closing tag", () => {
    const ed = edit("<div><div>x</div></div>");
    ed.replaceText(name(ed.roots()[0]), "section");
    expect(textOf(ed)).toBe("<section><div>x</div></section>");
    ed.replaceText(name(body(ed.roots()[0])[0]), "b");
    expect(textOf(ed)).toBe("<section><b>x</b></section>");
    ok(ed);
  });

  test("the edit box of a tag's name takes a new one: the closing tag is read with its new name too", () => {
    const refuse = (text: string, to: string) => {
      const ed = edit(text);
      return ed.refuseReplace(name(ed.roots()[0]), to);
    };
    expect(refuse("<div>a</div>", "section")).toBeNull();
    expect(refuse("<x-tag>a</x-tag>", "p")).toBeNull();
    expect(refuse("<script>if (a < b) c();</script>", "style")).toBeNull();
    // (what is in it would be read as tags)
    expect(refuse("<script>if (a <b) c();</script>", "div")).not.toBeNull();
    // (`<br>` can hold nothing, and has no closing tag)
    expect(refuse("<div>a</div>", "br")).not.toBeNull();
    expect(refuse("<div>a</div>", "a b=")).not.toBeNull();
  });

  test.each([
    ["<div></div>", "body", "<div><b></b></div>"],
    ["<div>\n</div>", "body", "<div>\n  <b></b>\n</div>"],
    ["<ul>\n  <li></li>\n</ul>", "inner", "<ul>\n  <li><b></b></li>\n</ul>"],
  ])("a child written into the empty %j", (text, where, expected) => {
    const ed = edit(text);
    const root = ed.roots()[0];
    const owner = where === "inner" ? body(root)[0] : root;
    ed.insertText(slot(owner, "body"), 0, "<b></b>");
    expect(textOf(ed)).toBe(expected);
    ok(ed);
  });

  test.each([
    ["<div></div>", '<div id="a"></div>'],
    ["<br>", '<br id="a">'],
    ["<br />", '<br id="a" />'],
  ])("an attribute written into %j", (text, expected) => {
    const ed = edit(text);
    ed.insertText(slot(ed.roots()[0], "attributes"), 0, 'id="a"');
    expect(textOf(ed)).toBe(expected);
    ok(ed);
  });

  test("a second attribute, and one removed", () => {
    const ed = edit('<a href="x">y</a>');
    ed.insertText(slot(ed.roots()[0], "attributes"), 1, 'id="a"');
    expect(textOf(ed)).toBe('<a href="x" id="a">y</a>');
    ed.removeNode(attrs(ed.roots()[0])[0]);
    expect(textOf(ed)).toBe('<a id="a">y</a>');
    ok(ed);
  });

  test("siblings on lines of their own stay on lines of their own", () => {
    const ed = edit("<ul>\n  <li>a</li>\n  <li>b</li>\n</ul>");
    ed.insertText(slot(ed.roots()[0], "body"), 2, "<li>c</li>");
    expect(textOf(ed)).toBe(
      "<ul>\n  <li>a</li>\n  <li>b</li>\n  <li>c</li>\n</ul>"
    );
    ed.removeNode(body(ed.roots()[0])[0]);
    expect(textOf(ed)).toBe("<ul>\n  <li>b</li>\n  <li>c</li>\n</ul>");
    ok(ed);
  });

  test("a comment is written above a block as an HTML comment", () => {
    const ed = edit("<div>\n  <p>a</p>\n</div>");
    ed.setComment(body(ed.roots()[0])[0], "hello");
    expect(textOf(ed)).toBe("<div>\n  <!-- hello -->\n  <p>a</p>\n</div>");
    const p = body(ed.roots()[0])[1];
    expect(ed.commentOf(p)?.value).toBe("<!-- hello -->");
    ed.setComment(p, "bye");
    expect(textOf(ed)).toContain("<!-- bye -->");
    ed.setComment(body(ed.roots()[0])[1], "");
    expect(textOf(ed)).not.toContain("<!--");
    ok(ed);
  });

  test("text moved out of an element is trimmed of the space around it", () => {
    const ed = edit("<p>\n  hello\n</p>");
    const [text] = body(ed.roots()[0]);
    expect(text.value).toBe("hello");
    ed.removeNode(text);
    expect(language.parse(textOf(ed)).map(shape)).toEqual(["element(p)"]);
    ok(ed);
  });
});

describe("templates", () => {
  test.each(Object.entries(htmlTable.templates!))("%s", (name_, t) => {
    const { text } = fillTemplate(htmlTable, name_);
    const [node] = language.parse(text);
    expect(node.kind).toBe(t.kind);
    const ed = edit(text);
    expect(ed.modeProblem()).toBeNull();
  });
});
