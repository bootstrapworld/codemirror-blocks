// JavaScript as the demo page and the fuzzers of @bootstrapworld/cm6-blocks see it (listed in cm6-blocks/spec/languages.ts)
import type { LanguageEntry } from "../../cm6-blocks/spec/language-entry";
import { javascriptParser, javascriptTable, javascriptEs } from "../src";
import { soak } from "./soak";

export const javascript: LanguageEntry = {
  id: "javascript",
  name: "JavaScript",
  parser: javascriptParser,
  table: javascriptTable,
  spoken: { es: javascriptEs },
  soak,
  sample: `function fact(n) {
  if (n <= 1) {
    return 1;
  } else {
    return n * fact(n - 1);
  }
}
let total = 0;
for (const x of [1, 2, 3]) {
  total = total + fact(x);
}
while (total > 10) {
  total = total - 10;
}
console.log(total, "done");
`,
  constructs: `// a small program with comments
import { readFileSync } from "fs";
const limit = 10;
let names = ["a", "b"];
const point = { x: 1, y: "two" };
class Counter {
  constructor(start) {
    this.n = start;
  }
  inc() {
    this.n += 1;
    return this.n;
  }
}
function fact(n) {
  if (n <= 1) {
    return 1;
  }
  return n * fact(n - 1);
}
const double = (x) => x * 2;
const twice = function (f) { return f; };
for (const name of names) {
  console.log(name, point.x);
}
for (let i = 0; i < 3; i++) {
  total += i;
}
while (!done) {
  done = true;
}
const ok = a && b || !c;
const s = \`hi \${name}\`;
const r = cond ? 1 : 2;
`,
  steps: {
    start: [
      "let x = 1 + 2;\nf(x, 3);\nwhile (x < 9) { x = x + 1; g(x); }",
      "function f(a, b) { return a * b; }\nf(1, 2);\nif (x) { f(1, 2); } else { g(); }",
      "a.b(c);\n[1, 2, 3];\nlet y = 5;",
    ],
    snippets: ["1", "g(2)", "x", '"s"', "[1, 2]"],
    words: [
      "(",
      ")",
      " ",
      "\n",
      "x",
      "12",
      "f(",
      ";",
      "{",
      "}",
      '"',
      "/*",
      "if (a) ",
      "//c\n",
    ],
  },
  fuzz: {
    comments: { line: "//", open: "/*", close: "*/" },
    openers: ["/*", '"', "`", "(", "{", "[", "function f(a, b) "],
    tokens: [
      "(",
      ")",
      "[",
      "]",
      "{",
      "}",
      '"',
      "'",
      "`",
      "/*",
      "*/",
      "//",
      ";",
      "\n",
      "\n  ",
      " ",
      "=>",
      "x",
      "function f(a) ",
      "else ",
      "{}",
    ],
  },
};
