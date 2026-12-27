// HTML blocks from @lezer/html. An element is its tag name, its attributes and its children; every element that is not void needs its
// closing tag (an omitted one is a parse error: the file is edited as text until it is written).
import { parser } from "@lezer/html";
import type { SyntaxNode, SyntaxNodeRef } from "@lezer/common";
import {
  leaf,
  lezerLanguage,
  BlockTable,
  lineSeparator,
  statementsCss,
  tagChanges,
} from "@bootstrapworld/cm6-blocks";
import htmlCss from "./html.css";
const tag = {
  name: "name",
  kind: "one" as const,
  take: ["TagName"],
  // (`...` is no tag name; a custom element's name is one, and means nothing)
  blank: "x-tag",
  // (what is in a `script`, a `textarea` or an `svg` is read as it is because of the name)
  rules: true,
};
const attributes = {
  name: "attributes",
  kind: "list" as const,
  take: ["Attribute"],
  noComments: true,
};

/** a node the grammar reads as part of the document, which is not good HTML for this editor */
const damaged = (n: SyntaxNodeRef): boolean => {
  switch (n.name) {
    case "MismatchedCloseTag":
    case "IncompleteTag":
    case "IncompleteCloseTag":
      return true;
    case "OpenTag":
      return !n.node.parent?.getChild("CloseTag");
    case "CloseTag":
      return n.node.parent?.name !== "Element";
    default:
      return false;
  }
};

/** "line L, column C" (both from 1) */
const place = (text: string, pos: number): string => {
  const before = text.slice(0, pos);
  return `line ${before.split("\n").length}, column ${pos - before.lastIndexOf("\n")}`;
};

function explain(text: string, from: number, to: number): string | undefined {
  const src = text.slice(from, to);
  const name = /^<\/?([^\s/>]+)/.exec(src)?.[1];
  if (!name)
    return src.startsWith("<")
      ? `"<" starts no tag at ${place(text, from)}: write &lt; for the sign`
      : undefined;
  if (src.startsWith("</"))
    return `</${name}> closes nothing at ${place(text, from)}`;
  // (an opening tag that is whole is here only because its element has no closing tag)
  return src.endsWith(">")
    ? `<${name}> has no closing tag at ${place(text, from)}`
    : undefined;
}

export const htmlTable: BlockTable = {
  lang: "html",
  quiet: true,
  syntax: {
    // (brackets and quotes are plain text between tags: nothing is typed in pairs)
    pairs: { brackets: "", quotes: "" },
    blockComment: ["<!--", "-->"],
    strings: "",
    multiline: "",
  },
  css: statementsCss + htmlCss,
  adjustChanges: tagChanges(
    parser,
    (a, b) => a.toLowerCase() === b.toLowerCase()
  ),
  damaged,
  explain,
  textRuns: {
    names: [
      "Text",
      "EntityReference",
      "CharacterReference",
      "InvalidEntity",
      // (what is between the tags of a script, a style sheet and a text area is text, not markup)
      "ScriptText",
      "StyleText",
      "TextareaText",
    ],
    row: "Text",
  },
  nodes: {
    Element: {
      collapsedShows: "name",
      kind: "element",
      label: "element",
      describe:
        "${name} element[?attributes:, ${attributes.length|attribute|attributes}][?body:, ${body.length|child|children}]",
      slots: [tag, attributes, { name: "body", kind: "list", take: "*" }],
    },
    // (an element that has no closing tag by nature, `<br>`, or is closed in its own tag, as in SVG: it can hold nothing)
    VoidElement: {
      collapsedShows: "name",
      kind: "void",
      label: "empty element",
      describe:
        "empty ${name} element[?attributes:, ${attributes.length|attribute|attributes}]",
      // (an element that cannot hold anything keeps a name that is closed by nature)
      slots: [{ ...tag, blank: "wbr" }, attributes],
    },
    TagName: leaf("literal", "tag name", "symbol"),
    Attribute: {
      kind: "attribute",
      label: "attribute",
      describe: "attribute ${name}[?value:, ${value}]",
      slots: [
        {
          name: "name",
          kind: "one",
          take: ["AttributeName"],
          blank: "data-name",
        },
        {
          name: "value",
          kind: "list",
          take: ["AttributeValue", "UnquotedAttributeValue"],
          before: "=",
          noComments: true,
        },
      ],
    },
    AttributeName: leaf("literal", "attribute name", "symbol"),
    AttributeValue: leaf("literal", "attribute value", "string"),
    UnquotedAttributeValue: leaf("literal", "attribute value", "string"),
    Text: leaf("literal", "text", "other"),
    Comment: leaf("comment", "comment"),
    DoctypeDecl: leaf("literal", "doctype", "other"),
    ProcessingInst: leaf("literal", "processing instruction", "other"),
  },
  kindOf: (n: SyntaxNode) =>
    n.name === "Element" && n.getChild("SelfClosingTag")
      ? "VoidElement"
      : undefined,
  separators: { attributes: " ", value: "", roots: "\n" },
  // (children that stand on lines of their own are joined by new ones; children within a line stay within it, so no space is added to the page)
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
    if (slot.name === "value")
      return { from: o.to, to: o.to, insert: "=" + snippet };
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
      text: "<${name|div}>${body}</${name|div}>",
      kind: "element",
      stmt: true,
    },
    paragraph: { text: "<p>${text}</p>", kind: "element", stmt: true },
    heading: { text: "<h1>${text}</h1>", kind: "element", stmt: true },
    link: {
      text: '<a href="${url|#}">${text}</a>',
      kind: "element",
      stmt: true,
    },
    image: {
      text: '<img src="${src|image.png}" alt="${alt|}">',
      kind: "void",
      stmt: true,
    },
    list: {
      text: "<ul>\n  <li>${item}</li>\n</ul>",
      kind: "element",
      stmt: true,
    },
    comment: { text: "<!-- ${note|note} -->", kind: "comment", stmt: true },
    text: { text: "${text|text}", kind: "literal", stmt: true },
  },
};
export { parser as htmlParser };
export const html = lezerLanguage(parser as never, htmlTable);

export { htmlEs } from "./spanish";
