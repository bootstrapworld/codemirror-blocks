// JSON as the demo page and the fuzzers of @bootstrapworld/cm6-blocks see it (listed in cm6-blocks/spec/languages.ts)
import type { LanguageEntry } from "../../cm6-blocks/spec/language-entry";
import { jsonParser, jsonTable, jsonEs } from "../src";
import { soak } from "./soak";

export const json: LanguageEntry = {
  id: "json",
  name: "JSON",
  parser: jsonParser,
  table: jsonTable,
  spoken: { es: jsonEs },
  draw: { order: 5, times: 71, plus: 13, chance: 1 / 8 },
  soak,
  sample: `{
  "name": "fruit-stand",
  "open": true,
  "owner": null,
  "fruit": [
    { "kind": "apple", "price": 0.5 },
    { "kind": "pear", "price": 0.75 }
  ],
  "hours": { "from": 9, "to": 17 }
}
`,
  constructs: `{
  "string": "a \\"quoted\\" word \\u00e9",
  "numbers": [0, -1, 2.5, 6.02e23],
  "booleans": [true, false],
  "nothing": null,
  "empty": { "object": {}, "array": [] },
  "nested": [[1, [2, [3]]], { "a": { "b": { "c": "deep" } } }],
  "a key with spaces": 1
}
`,
  steps: {
    start: [
      '{"name": "x", "tags": [1, 2], "on": true}',
      '{\n  "a": {\n    "b": null\n  },\n  "c": []\n}\n',
      '[\n  1,\n  "two",\n  {}\n]',
    ],
    snippets: ["1", '"s"', "[]", '{"a": 1}', "null"],
    words: ["{", "}", "[", "]", ",", ":", '"', " ", "\n", "x", "1"],
  },
  fuzz: {
    // (JSON has no comments: what is typed here is a mistake)
    comments: { line: "//", open: "/*", close: "*/" },
    openers: ['"', "{", "[", '{"a": ', "/*"],
    tokens: [
      "{",
      "}",
      "[",
      "]",
      ",",
      ":",
      '"',
      "\\",
      " ",
      "\n",
      "\n  ",
      "1",
      "true",
      "null",
      '"k": 1',
      "[]",
    ],
  },
};
