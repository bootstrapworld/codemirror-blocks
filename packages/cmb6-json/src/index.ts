// JSON blocks from @lezer/json: objects, their properties, arrays and values. JSON has no comments, and a document is one value.
import { parser } from "@lezer/json";
import jsonCss from "./json.css";
import {
  lezerLanguage,
  BlockRow,
  BlockTable,
  statementsCss,
} from "@bootstrapworld/cm6-blocks";

const leaf = (label: string, dataType: string): BlockRow => ({
  kind: "literal",
  label,
  leaf: true,
  dataType: dataType as never,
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

export const jsonTable: BlockTable = {
  lang: "json",
  noComments: true,
  syntax: { pairs: { quotes: '"' }, strings: '"', multiline: "" },
  css: statementsCss + jsonCss,
  nodes: {
    Number: leaf("number", "number"),
    String: leaf("string", "string"),
    True: leaf("boolean", "boolean"),
    False: leaf("boolean", "boolean"),
    Null: { kind: "literal", label: "null", leaf: true },
    PropertyName: { kind: "literal", label: "property name", leaf: true },
    Object: {
      kind: "object",
      label: "object",
      describe: "object with ${body.length|property|properties}",
      slots: [list("body", "*")],
    },
    Array: {
      kind: "array",
      label: "array",
      describe: "array of ${body.length|item|items}",
      slots: [list("body", "*")],
    },
    Property: {
      kind: "property",
      label: "property",
      describe: "${name}: ${value.describe}",
      slots: [one("name", ["#0"]), one("value", ["#1"])],
    },
  },
  blank: '"..."',
  separators: { body: ", " },
  // (members that stand on lines of their own are joined by a comma and a line break)
  separatorFor: (slot, text) => {
    if (slot.name !== "body" || !slot.nodes.length) return undefined;
    const at = slot.nodes[0].from;
    const before = text.slice(text.lastIndexOf("\n", at - 1) + 1, at);
    return /\S/.test(before) ? ", " : ",\n" + before;
  },
  templates: {
    object: { text: "{}", kind: "object" },
    array: { text: "[]", kind: "array" },
    string: { text: '"text"', kind: "literal" },
    number: { text: "0", kind: "literal" },
    boolean: { text: "true", kind: "literal" },
    null: { text: "null", kind: "literal" },
    property: { text: '"${name|key}": ${value|0}', kind: "property" },
  },
};
export { parser as jsonParser };
export const json = lezerLanguage(parser as never, jsonTable);

export { jsonEs } from "./spanish";
