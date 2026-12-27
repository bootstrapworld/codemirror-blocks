// CSS blocks from @lezer/css. Raw trees: spec/constructs.test.ts.
import { parser } from "@lezer/css";
import type { SyntaxNode } from "@lezer/common";
import cssCss from "./css.css";
import { namedColors } from "./colors";
import { styleRows } from "./rows";
import {
  lezerLanguage,
  BlockTable,
  lineSeparator,
  statementsCss,
} from "@bootstrapworld/cm6-blocks";
import { damaged, explainComment } from "./comments";
import { semicolonChanges, terminator } from "./css-semicolons";

export const cssTable: BlockTable = {
  lang: "css",
  syntax: {
    pairs: { quotes: "'\"" },
    blockComment: ["/*", "*/"],
    strings: "\"'",
    multiline: "",
  },
  adjustChanges: semicolonChanges,
  damaged,
  explain: explainComment,
  terminator,
  css: statementsCss + cssCss,
  nodes: styleRows,
  runs: { KeyframeList: { row: "Frame", end: "Block" } },
  opaque: [
    "ScopeStatement",
    "FontFeatureStatement",
    "IfExpression",
    "BracketedValue",
    "BracedValue",
  ],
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
export const cssParser = parser;
export const css = lezerLanguage(parser as never, cssTable);
