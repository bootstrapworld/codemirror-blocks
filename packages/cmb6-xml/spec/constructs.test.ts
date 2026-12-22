/** @jest-environment jsdom */
// How XML's table behaves in the editor: what is a block, what is an error, and what an edit writes.
import { xmlParser, xmlTable } from "../src";
import { drawn } from "../../cm6-blocks/spec/draw";
import { type EditorInternals } from "../../cm6-blocks/src/editor/lezer-view";
import { checkBlockEditor } from "../../cm6-blocks/src/editor/check";
import { lezerLanguage } from "../../cm6-blocks/src/language/lezer";
import { fillTemplate } from "../../cm6-blocks/src/language/writing";
import type { BNode } from "../../cm6-blocks/src/model/types";

const OPTIONS = { parser: xmlParser as never, table: xmlTable };
const language = lezerLanguage(xmlParser as never, xmlTable);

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
    ["<a:b>\n  <c/>\n</a:b>", "element(a:b empty-element(c))"],
    ["<a><![CDATA[<b>]]></a>", "element(a <![CDATA[<b>]]>)"],
    ["<a><!-- c --></a>", "element(a <!-- c -->)"],
  ])("%j", (text, expected) => {
    expect(language.parse(text).map(shape).join(" ")).toBe(expected);
  });

  test("a declaration, a doctype and a comment at the top", () => {
    expect(
      language
        .parse('<?xml version="1.0"?>\n<!DOCTYPE a>\n<!-- c -->\n<a/>\n')
        .map(shape)
    ).toEqual([
      '<?xml version="1.0"?>',
      "<!DOCTYPE a>",
      "<!-- c -->",
      "empty-element(a)",
    ]);
  });
});

describe("errors", () => {
  test.each([
    ["<a>", "<a> has no closing tag"],
    ["<a><b></a>", "<b> has no closing tag"],
    // (a tag's case counts: the element is the one left open)
    ["<a></A>", "<a> has no closing tag"],
    ["a</b>", "</b> closes nothing"],
  ])("%j is said to be wrong", (text, message) => {
    const ed = edit(text);
    ed.setMode("text");
    expect(ed.setMode("blocks")).toContain(message);
  });

  test.each(["<a x/>", "<a x=1/>", "a < b", "<a>&nope</a>"])(
    "%j is no block text",
    (text) => {
      const ed = edit(text);
      ed.setMode("text");
      expect(ed.setMode("blocks")).toBeTruthy();
    }
  );

  test("an empty document has nothing wrong with it", () => {
    expect(edit("").modeProblem()).toBeNull();
  });
});

describe("edits", () => {
  test("a deleted name leaves a name that parses, and the closing tag follows", () => {
    for (const [text, part, expected] of [
      ["<a>x</a>", "tag", "<___>x</___>"],
      ["<a/>", "tag", "<___/>"],
      ['<a n="1"/>', "name", '<a ___="1"/>'],
      ['<a n="1"/>', "value", '<a n="___"/>'],
    ] as const) {
      const ed = edit(text);
      const gone = (): BNode =>
        part === "tag"
          ? name(ed.roots()[0])
          : slot(attrs(ed.roots()[0])[0], part).nodes[0];
      ed.removeNode(gone());
      expect(textOf(ed)).toBe(expected);
      expect(ed.modeProblem()).toBeNull();
      expect(ed.isBlank(gone())).toBe(true);
      ok(ed);
    }
  });

  test("renaming a tag renames its closing tag, in its case only", () => {
    const ed = edit("<a><a/></a>");
    ed.replaceText(name(ed.roots()[0]), "list");
    expect(textOf(ed)).toBe("<list><a/></list>");
    ok(ed);
  });

  test("a child written into an element", () => {
    let ed = edit("<a></a>");
    ed.insertText(slot(ed.roots()[0], "body"), 0, "<b/>");
    expect(textOf(ed)).toBe("<a><b/></a>");
    ed = edit("<a>\n</a>");
    ed.insertText(slot(ed.roots()[0], "body"), 0, "<b/>");
    expect(textOf(ed)).toBe("<a>\n  <b/>\n</a>");
    ed.insertText(slot(ed.roots()[0], "body"), 1, "<c/>");
    expect(textOf(ed)).toBe("<a>\n  <b/>\n  <c/>\n</a>");
    ok(ed);
  });

  test("an attribute written and removed", () => {
    const ed = edit("<a/>");
    ed.insertText(slot(ed.roots()[0], "attributes"), 0, 'id="1"');
    expect(textOf(ed)).toBe('<a id="1"/>');
    ed.removeNode(attrs(ed.roots()[0])[0]);
    expect(textOf(ed).replace(" ", "")).toBe("<a/>");
    ok(ed);
  });

  test("texts brought together keep a space between them", () => {
    const ed = edit("<p>apples</p>");
    ed.insertText(slot(ed.roots()[0], "body"), 1, "pears");
    expect(textOf(ed)).toBe("<p>apples pears</p>");
    expect(body(ed.roots()[0])).toHaveLength(1);
  });

  test("each template is a block of its kind", () => {
    for (const [id, t] of Object.entries(xmlTable.templates!))
      expect(language.parse(fillTemplate(xmlTable, id).text)[0].kind).toBe(
        t.kind
      );
  });
});
