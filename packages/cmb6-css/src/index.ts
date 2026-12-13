// CSS blocks from @lezer/css. Raw trees: spec/constructs.test.ts.
import { parser } from "@lezer/css";
import type { SyntaxNode } from "@lezer/common";
import cssCss from "./css.css";
import { namedColors } from "./colors";
import {
  lezerLanguage,
  BlockRow,
  BlockTable,
  lineSeparator,
  statementsCss,
} from "@bootstrapworld/cm6-blocks";
import { semicolonChanges, terminator } from "./semicolons";

const leaf = (kind: string, label: string): BlockRow => ({
  kind,
  label,
  leaf: true,
});
const list = (name: string, take: string[] | "*") => ({
  name,
  kind: "list" as const,
  take,
});
const one = (name: string, take: string[]) => ({
  name,
  kind: "one" as const,
  take,
});

// (a selector is one block, read and edited as its text: the space in `a b` is the combinator, so its parts cannot be moved about)
const selectorNodes = [
  "TagSelector",
  "NamespacedTagSelector",
  "NestingSelector",
  "UniversalSelector",
  "ClassSelector",
  "IdSelector",
  "PseudoClassSelector",
  "AttributeSelector",
  "ChildSelector",
  "DescendantSelector",
  "SiblingSelector",
];
// (a query is one block too: `screen and (min-width: 600px)`)
const queryNodes = [
  "KeywordQuery",
  "FeatureQuery",
  "BinaryQuery",
  "ComparisonQuery",
  "UnaryQuery",
  "ParenthesizedQuery",
  "SelectorQuery",
  "StyleQuery",
  "CallQuery",
  "PseudoQuery",
];
const rows = (names: string[], row: BlockRow): Record<string, BlockRow> =>
  Object.fromEntries(names.map((n) => [n, row]));

const declaration: BlockRow = {
  kind: "declaration",
  label: "declaration",
  describe: "set ${property} to ${value.spaced}",
  openList: true,
  slots: [one("property", ["#0"]), list("value", "*")],
};
const call: BlockRow = {
  kind: "call",
  label: "function call",
  describe: "${func} of ${args.spaced}",
  slots: [one("func", ["#0"]), list("args", "*")],
};
const media = (keyword: string, label: string): BlockRow => ({
  kind: "at-rule",
  label,
  keyword,
  describe: `${label} \${query} with \${body.length|item|items}`,
  slots: [list("query", "*"), list("body", ["Block"])],
});

export const cssTable: BlockTable = {
  lang: "css",
  syntax: {
    pairs: { quotes: "'\"" },
    blockComment: ["/*", "*/"],
    strings: "\"'",
    multiline: "",
  },
  adjustChanges: semicolonChanges,
  terminator,
  css: statementsCss + cssCss,
  nodes: {
    ...rows(selectorNodes, leaf("selector", "selector")),
    ...rows(queryNodes, leaf("query", "condition")),
    PropertyName: { ...leaf("literal", "property"), dataType: "symbol" },
    ValueName: { ...leaf("literal", "keyword value"), dataType: "symbol" },
    VariableName: { ...leaf("literal", "variable"), dataType: "symbol" },
    NumberLiteral: { ...leaf("literal", "number"), dataType: "number" },
    StringLiteral: { ...leaf("literal", "string"), dataType: "string" },
    ColorLiteral: { ...leaf("literal", "color"), dataType: "color" },
    // (`red`: see `kindOf`)
    ColorName: { ...leaf("literal", "color"), dataType: "color" },
    CallLiteral: { ...leaf("literal", "address"), dataType: "string" },
    Callee: { ...leaf("literal", "function name"), dataType: "symbol" },
    KeyframeName: { ...leaf("literal", "animation name"), dataType: "symbol" },
    NamespaceName: { ...leaf("literal", "namespace name"), dataType: "symbol" },
    KeyframeSelector: leaf("selector", "animation step"),
    AtKeyword: leaf("keyword", "at-rule name"),
    Important: leaf("keyword", "important"),
    BinOp: leaf("operator", "operator"),
    Comment: { ...leaf("comment", "comment"), topLevelOnly: true },
    RuleSet: {
      kind: "rule",
      label: "style rule",
      describe: "style ${selectors} with ${body.length|item|items}",
      slots: [
        { ...list("selectors", "*"), required: true },
        list("body", ["Block"]),
      ],
    },
    Declaration: declaration,
    // (commas: each run of values between them is a group, a value on its own is itself)
    ListDeclaration: {
      ...declaration,
      kind: "comma-declaration",
      describe: "set ${property} to ${value}",
      groups: {
        slot: "value",
        row: "ValueGroup",
        sep: ",",
        after: ":",
        bare: true,
      },
    },
    CallExpression: call,
    ListCall: {
      ...call,
      kind: "comma-call",
      describe: "${func} of ${args}",
      groups: {
        slot: "args",
        row: "ValueGroup",
        sep: ",",
        within: "ArgList",
        bare: true,
      },
    },
    ValueGroup: {
      kind: "group",
      label: "group",
      describe: "${value.spaced}",
      slots: [list("value", "*")],
    },
    BinaryExpression: {
      kind: "binary",
      label: "operation",
      describe: "${parts.spaced}",
      slots: [list("parts", "*")],
    },
    ParenthesizedValue: {
      kind: "paren",
      label: "parentheses",
      describe: "${parts.spaced} in parentheses",
      slots: [list("parts", "*")],
    },
    MediaStatement: media("@media", "media rule"),
    SupportsStatement: media("@supports", "supports rule"),
    KeyframesStatement: {
      kind: "at-rule",
      label: "animation",
      keyword: "@keyframes",
      describe: "animation ${name} with ${body.length|step|steps}",
      slots: [one("name", ["KeyframeName"]), list("body", ["KeyframeList"])],
    },
    // (the grammar has no node for a step of an animation: see `runs`)
    Frame: {
      kind: "frame",
      label: "animation step",
      describe: "step ${selectors} with ${body.length|item|items}",
      slots: [
        { ...list("selectors", ["KeyframeSelector"]), required: true },
        list("body", ["Block"]),
      ],
    },
    ImportStatement: {
      kind: "at-rule",
      label: "import",
      keyword: "@import",
      describe: "import ${source}[?query: for ${query}]",
      slots: [one("source", ["#0"]), list("query", "*")],
    },
    CharsetStatement: {
      kind: "at-rule",
      label: "character set",
      keyword: "@charset",
      describe: "character set ${value}",
      slots: [one("value", ["#0"])],
    },
    NamespaceStatement: {
      kind: "at-rule",
      label: "namespace",
      keyword: "@namespace",
      describe: "namespace ${value.spaced}",
      slots: [list("value", "*")],
    },
    AtRule: {
      kind: "at-rule",
      label: "at-rule",
      describe:
        "${name} rule[?query: ${query}][?body: with ${body.length|item|items}]",
      slots: [
        one("name", ["AtKeyword"]),
        list("query", "*"),
        list("body", ["Block"]),
      ],
    },
  },
  runs: { KeyframeList: { row: "Frame", end: "Block" } },
  opaque: [
    "ScopeStatement",
    "FontFeatureStatement",
    "IfExpression",
    "BracketedValue",
    "BracedValue",
  ],
  blank: "__",
  separators: {
    selectors: ", ",
    query: ", ",
    value: " ",
    args: " ",
    parts: " ",
    roots: "\n",
  },
  kindOf: (n: SyntaxNode, text: string) =>
    n.name === "ValueName" &&
    namedColors.has(text.slice(n.from, n.to).toLowerCase())
      ? "ColorName"
      : n.name === "Declaration" && n.getChild(",")
        ? "ListDeclaration"
        : n.name === "CallExpression" && n.getChild("ArgList")?.getChild(",")
          ? "ListCall"
          : undefined,
  separatorFor: (slot, text) => {
    if (
      (slot.owner.kind === "comma-declaration" && slot.name === "value") ||
      (slot.owner.kind === "comma-call" && slot.name === "args")
    )
      return ", ";
    return lineSeparator(" ")(slot, text);
  },
  statementSlots: ["body", "roots"],
  templates: {
    rule: {
      text: "${selector|div} {\n  ${property|color}: ${value|red};\n}",
      kind: "rule",
      stmt: true,
    },
    declaration: {
      text: "${property|color}: ${value|red}",
      kind: "declaration",
      stmt: true,
    },
    media: {
      text: "@media (min-width: ${width|600px}) {\n  ${selector|div} {}\n}",
      kind: "at-rule",
      stmt: true,
    },
    keyframes: {
      text: "@keyframes ${name|fade} {\n  from {}\n  to {}\n}",
      kind: "at-rule",
      stmt: true,
    },
    function: { text: "${name|rgb}(0 0 0)", kind: "call" },
    number: { text: "10px", kind: "literal" },
    color: { text: "#336699", kind: "literal" },
    string: { text: '"text"', kind: "literal" },
  },
};
export { parser as cssParser };
export const css = lezerLanguage(parser as never, cssTable);

export { cssEs } from "./spanish";
export { semicolonChanges } from "./semicolons";
