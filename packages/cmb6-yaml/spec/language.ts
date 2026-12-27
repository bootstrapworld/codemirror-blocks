// YAML as the demo page and the fuzzers of @bootstrapworld/cm6-blocks see it (listed in cm6-blocks/spec/languages.ts)
import type { LanguageEntry } from "../../cm6-blocks/spec/language-entry";
import { yamlParser, yamlTable, yamlEs } from "../src";
import { soak } from "./soak";

export const yaml: LanguageEntry = {
  id: "yaml",
  name: "YAML",
  parser: yamlParser,
  table: yamlTable,
  spoken: { es: yamlEs },
  draw: { order: 16, times: 131, plus: 67, chance: 1 / 12 },
  soak,
  sample: `# the fruit stand
name: Fruit stand
open: true
owner:
hours:
  from: 9
  to: 17
  closed: [Sunday, Monday]
fruit:
  - kind: apple
    price: 0.5
  - kind: pear
    price: 0.75 # each
sign: |
  Fresh fruit,
    every day!
`,
  constructs: `%YAML 1.2
---
# what every job has
base: &base
  image: node:22
  retries: 3
  env: { CI: true, LEVEL: 0x1F, NAME: "a \\"b\\"" }

jobs:
  test:
    <<: *base
    steps:
      - name: Check out
        uses: actions/checkout@v4
      - name: Test # all of them
        run: |
          npm ci
            npm test

          echo 'done'
      - - nested
        - list
      -
        name: on a line of its own
  about: >-
    lines that are
    read as one
  plain: words that
    go on
  nothing: ~
  empty:
  none: null
  tagged: !!str 5
  file: !include other.yml
  set: !!set
    a:
    b:

list:
- 1
- -2.5e3
- .inf
- 'it''s'
- [a, [b], {c: d, e}, f: g]
? [a, long key]
: value
? |
  a key of lines
: - 1
  - 2
...
---
- another
- document
`,
  steps: {
    start: [
      "a: 1\nb:\n  c: x\n  d:\n    - 1\n    - e: 2\n      f: 3\n# about g\ng: [h, {i: j}]\n",
      "- a\n- b: 1\n  c: |\n    text\n      more\n- - d\n  - e\n",
      "x: &a\n  y: 1\nz: *a\nt: >\n  one\n\n  two\nu: !v 3\n",
    ],
    item: "- w",
    snippets: ["k: 1", "v", "- i", '"s"', "[1, 2]", "m:\n  n: 1\n  o: 2"],
    words: [
      ":",
      ": ",
      "- ",
      " ",
      "\n",
      "\n  ",
      "x",
      '"',
      "[",
      "}",
      "#c\n",
      "|",
    ],
  },
  fuzz: {
    comments: { line: "#", open: "#", close: "\n" },
    openers: ['"', "'", "[", "{", "{a: ", "|\n", "? "],
    tokens: [
      ":",
      ": ",
      "- ",
      "? ",
      " ",
      "  ",
      "\n",
      "\n  ",
      "\n- ",
      '"',
      "'",
      "[",
      "]",
      "{",
      "}",
      ",",
      "#",
      " # c\n",
      "|",
      ">-\n",
      "&a ",
      "*a",
      "!t ",
      "---\n",
      "...\n",
      "%",
      "x",
      "1",
    ],
  },
};
