// XML blocks from @lezer/xml. An element is its tag name, its attributes and its children; its closing tag has to be there and has to
// match (a file where one does not is a parse error: it is edited as text until it is written).
import { parser } from "@lezer/xml";
import type { SyntaxNode, SyntaxNodeRef } from "@lezer/common";
import {
  lezerLanguage,
  BlockRow,
  BlockTable,
  lineSeparator,
  statementsCss,
} from "@bootstrapworld/cm6-blocks";
import { adjustChanges } from "./adjust";
import xmlCss from "./xml.css";

const leaf = (kind: string, label: string, dataType?: string): BlockRow => ({
  kind,
  label,
  leaf: true,
  ...(dataType ? { dataType: dataType as never } : {}),
});
const tag = {
  name: "name",
  kind: "one" as const,
  take: ["TagName"],
  // (the table's `"___"` is for a value: no name has quotes)
  blank: "___",
};
const attributes = {
  name: "attributes",
  kind: "list" as const,
  take: ["Attribute"],
  noComments: true,
};

/** a node the grammar reads as part of the document, which is not well-formed */
const damaged = (n: SyntaxNodeRef): boolean =>
  n.name === "MismatchedCloseTag" ||
  (n.name === "OpenTag" && !n.node.parent?.getChild("CloseTag"));

/** "line L, column C" (both from 1) */
const place = (text: string, pos: number): string => {
  const before = text.slice(0, pos);
  return `line ${before.split("\n").length}, column ${pos - before.lastIndexOf("\n")}`;
};

function explain(text: string, from: number, to: number): string | undefined {
  const src = text.slice(from, to);
  const name = /^<\/?([^\s/>]+)/.exec(src)?.[1];
  if (!name) return undefined;
  if (src.startsWith("</"))
    return `</${name}> closes nothing at ${place(text, from)}`;
  // (an opening tag that is whole is here only because its element has no closing tag)
  return src.endsWith(">")
    ? `<${name}> has no closing tag at ${place(text, from)}`
    : undefined;
}

export const xmlTable: BlockTable = {
  lang: "xml",
  syntax: {
    // (brackets and quotes are plain text between tags: nothing is typed in pairs)
    pairs: { brackets: "", quotes: "" },
    blockComment: ["<!--", "-->"],
    strings: "",
    multiline: "",
  },
  css: statementsCss + xmlCss,
  adjustChanges,
  damaged,
  explain,
  textRuns: {
    names: ["Text", "EntityReference", "CharacterReference"],
    row: "Text",
  },
  nodes: {
    Element: {
      kind: "element",
      label: "element",
      describe:
        "${name} element[?attributes:, ${attributes.length|attribute|attributes}][?body:, ${body.length|child|children}]",
      slots: [tag, attributes, { name: "body", kind: "list", take: "*" }],
    },
    // (an element closed in its own tag, `<a/>`: it can hold nothing)
    EmptyElement: {
      kind: "empty-element",
      label: "empty element",
      describe:
        "empty ${name} element[?attributes:, ${attributes.length|attribute|attributes}]",
      slots: [tag, attributes],
    },
    TagName: leaf("literal", "tag name", "symbol"),
    Attribute: {
      kind: "attribute",
      label: "attribute",
      describe: "attribute ${name}, ${value}",
      slots: [
        { name: "name", kind: "one", take: ["AttributeName"], blank: "___" },
        { name: "value", kind: "one", take: ["AttributeValue"] },
      ],
    },
    AttributeName: leaf("literal", "attribute name", "symbol"),
    AttributeValue: leaf("literal", "attribute value", "string"),
    Text: leaf("literal", "text", "other"),
    Cdata: leaf("literal", "character data", "other"),
    Comment: leaf("comment", "comment"),
    DoctypeDecl: leaf("literal", "doctype", "other"),
    ProcessingInst: leaf("literal", "processing instruction", "other"),
  },
  kindOf: (n: SyntaxNode) =>
    n.name === "Element" && n.getChild("SelfClosingTag")
      ? "EmptyElement"
      : undefined,
  blank: '"___"',
  separators: { attributes: " ", value: "", roots: "\n" },
  // (children that stand on lines of their own are joined by new ones; children within a line stay within it, so no space is added to
  // the document)
  separatorFor: lineSeparator(""),
  statementSlots: ["body", "roots"],
  emptyChange(slot, text, snippet) {
    const o = slot.owner;
    if (slot.name === "attributes") {
      const at =
        o.from +
        (/^<[^\s/>]+/.exec(text.slice(o.from, o.to)) ?? [""])[0].length;
      return { from: at, to: at, insert: " " + snippet };
    }
    if (slot.name !== "body") return undefined;
    const at = text.lastIndexOf("</", o.to - 1);
    const before = text.slice(text.lastIndexOf("\n", at - 1) + 1, at);
    // (the closing tag stands on a line of its own: the child gets one too)
    const insert =
      at > o.from && /^[ \t]*$/.test(before)
        ? "  " + snippet + "\n" + before
        : snippet;
    return { from: at, to: at, insert };
  },
  templates: {
    element: {
      text: "<${name|item}>${body|}</${name|item}>",
      kind: "element",
      stmt: true,
    },
    empty: { text: "<${name|item} />", kind: "empty-element", stmt: true },
    comment: { text: "<!-- ${note|note} -->", kind: "comment", stmt: true },
    data: { text: "<![CDATA[${data|data}]]>", kind: "literal", stmt: true },
    text: { text: "${text|text}", kind: "literal", stmt: true },
  },
};
export { parser as xmlParser };
export const xml = lezerLanguage(parser as never, xmlTable);

export { xmlEs } from "./spanish";
