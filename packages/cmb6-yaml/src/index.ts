// YAML blocks from @lezer/yaml: the entries of a document, lists, mappings and values. See README.md.
import type { SyntaxNode } from "@lezer/common";
import yamlCss from "./yaml.css";
import {
  leaf,
  list,
  one,
  lezerLanguage,
  BlockRow,
  BlockTable,
  statementsCss,
} from "@bootstrapworld/cm6-blocks";
import { adjustChanges } from "./changes";
import { before as lineTo, indentation, spaces } from "./indentation";
import { yamlParser } from "./parser";

const typed = (label: string, dataType: string): BlockRow => ({
  ...leaf("literal", label),
  dataType,
});
/** a part that can be missing: YAML reads nothing there as null */
const value = { ...one("value", "*"), blank: "" };

const pair = (before: string, more: Partial<BlockRow> = {}): BlockRow => ({
  kind: "pair",
  label: "pair",
  describe: "${key}: ${value.describe}",
  slots: [one("key", ["Key"]), { ...value, before }],
  ...more,
});
/** `&name` or `!tag` and what it is on */
const marked = (name: string, label: string, kind: string): BlockRow => ({
  kind,
  label,
  describe: `\${${name}} \${value.describe}`,
  slots: [{ ...one(name, ["#0"]), blank: "" }, value],
});

const nodes: BlockTable["nodes"] = {
  Literal: typed("text", "string"),
  QuotedLiteral: typed("string", "string"),
  BlockLiteral: typed("block of text", "string"),
  IntLiteral: typed("number", "number"),
  FloatLiteral: typed("number", "number"),
  BoolLiteral: typed("boolean", "boolean"),
  NullLiteral: leaf("literal", "null"),
  Alias: leaf("literal", "alias"),
  Anchor: leaf("literal", "anchor"),
  Tag: leaf("literal", "tag"),
  Comment: { kind: "comment", label: "comment", leaf: true },
  Pair: pair(": "),
  ExplicitPair: pair("\n: ", {
    keyword: "?",
    // (the parser reads a `:` with nothing after it as an error here)
    slots: [one("key", ["Key"]), { ...one("value", "*"), before: "\n: " }],
  }),
  Item: {
    kind: "item",
    label: "item",
    describe: "item[?value: ${value.describe}]",
    keyword: "-",
    slots: [value],
  },
  BlockMapping: {
    kind: "mapping",
    label: "mapping",
    describe: "mapping of ${entries.length|pair|pairs}",
    trimStart: true,
    slots: [list("entries", "*")],
  },
  BlockSequence: {
    kind: "sequence",
    label: "list",
    describe: "list of ${entries.length|item|items}",
    trimStart: true,
    slots: [list("entries", "*")],
  },
  FlowMapping: {
    kind: "flow-mapping",
    label: "mapping",
    describe: "mapping of ${items.length|pair|pairs}",
    slots: [list("items", "*")],
  },
  FlowSequence: {
    kind: "flow-sequence",
    label: "list",
    describe: "list of ${items.length|item|items}",
    slots: [list("items", "*")],
  },
  Anchored: marked("anchor", "anchored value", "anchored"),
  Tagged: marked("tag", "tagged value", "tagged"),
  DirectiveEnd: leaf("document", "document start"),
  DocEnd: leaf("document", "document end"),
  Directive: { ...leaf("document", "directive"), trimEnd: true },
};

/** the `-` or the `?` that the entry `n` starts with: it is before the parser's node, comments aside */
function markOf(n: SyntaxNode): SyntaxNode | null {
  let mark = n.prevSibling;
  while (mark?.name === "Comment") mark = mark.prevSibling;
  return mark;
}

/** the row of `n` where its name does not say it; "Inner": what is in it goes to the block around it */
function kindOf(n: SyntaxNode, text: string): string | undefined {
  const parent = n.parent?.name;
  switch (n.name) {
    case "BlockMapping":
    case "BlockSequence":
      // (the entries of a document are its top-level blocks)
      return parent === "Document" ? "Inner" : undefined;
    case "FlowMapping":
      // (`[a: 1]`: a pair that is an item)
      return text[n.from] === "{" ? undefined : "Inner";
    case "Item":
      return parent === "FlowSequence" ? "Inner" : undefined;
    case "Pair":
      if (markOf(n)?.name === "?") return "ExplicitPair";
      // (made up where the text does not parse)
      return n.from === n.to ? "Inner" : undefined;
    default:
      return undefined;
  }
}

export const yamlTable: BlockTable = {
  lang: "yaml",
  css: statementsCss + yamlCss,
  syntax: {
    pairs: { brackets: "[{", quotes: `"'` },
    strings: `"'`,
    multiline: `"'`,
  },
  lineComment: "#",
  nodes,
  kindOf,
  signs: { "-": "Item", "?": "ExplicitPair" },
  indentation,
  adjustChanges,
  separators: { items: ", ", roots: "\n" },
  separatorFor: ({ name, nodes: entries }, text) => {
    if (name !== "entries") return undefined;
    // (a comment before the first entry can be at any column)
    const { from } = entries.find((n) => n.kind !== "comment") ?? entries[0];
    return "\n" + spaces(lineTo(text, from).length);
  },
  statementSlots: ["entries", "roots"],
  templates: {
    pair: { text: "${name|key}: ${value}", kind: "pair", stmt: true },
    item: { text: "- ${value}", kind: "item", stmt: true },
    mapping: {
      text: "${name|key}:\n  ${inner|name}: ${value}",
      kind: "pair",
      stmt: true,
    },
    list: {
      text: "${name|key}:\n  - ${first}\n  - ${second}",
      kind: "pair",
      stmt: true,
    },
    "short list": { text: "[${a}, ${b}]", kind: "flow-sequence" },
    text: { text: "words", kind: "literal" },
    string: { text: '"text"', kind: "literal" },
    "lines of text": { text: "|\n  text", kind: "literal" },
    number: { text: "0", kind: "literal" },
    boolean: { text: "true", kind: "literal" },
    document: { text: "---", kind: "document", stmt: true },
  },
};
export { yamlParser };
export const yaml = lezerLanguage(yamlParser as never, yamlTable);

export { yamlEs } from "./spanish";
