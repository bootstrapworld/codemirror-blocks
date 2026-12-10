// Python as the demo page and the fuzzers of @bootstrapworld/cm6-blocks see it (listed in cm6-blocks/spec/languages.ts)
import type { LanguageEntry } from "../../cm6-blocks/spec/language-entry";
import { pythonParser, pythonTable, pythonEs } from "../src";
import { soak } from "./soak";

export const python: LanguageEntry = {
  id: "python",
  name: "Python",
  parser: pythonParser,
  table: pythonTable,
  spoken: { es: pythonEs },
  soak,
  sample: `def fact(n):
    if n <= 1:
        return 1
    else:
        return n * fact(n - 1)

total = 0
for x in [1, 2, 3]:
    total = total + fact(x)
while total > 10:
    total = total - 10
print(total, "done")
`,
  constructs: `# a small program with comments
import os
from math import sqrt
limit = 10
names = ["a", "b"]
point = {"x": 1, "y": "two"}
class Counter:
    def __init__(self, start):
        self.n = start

    def inc(self):
        self.n += 1
        return self.n

def fact(n):
    if n <= 1:
        return 1
    elif n == 2:
        return 2
    else:
        return n * fact(n - 1)

double = lambda x: x * 2
for name in names:
    print(name, point["x"])
while not done:
    done = True
ok = a and b or not c
s = f"hi {name}"
r = 1 if cond else 2
total = [i * 2 for i in range(3)]
t = (1, 2)
`,
  steps: {
    start: [
      "x = 1 + 2\nf(x, 3)\nwhile x < 9:\n    x = x + 1\n    g(x)\ny = 2",
      "def f(a, b):\n    y = a\n    return y\nf(1, 2)\n",
      "if x:\n    f(1)\nelif y:\n    g()\nelse:\n    h()\n[1, 2]",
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
      ":",
      "    ",
      "\n    ",
      '"',
      "#c\n",
      "if a:\n    b",
    ],
  },
  fuzz: {
    comments: { line: "#", open: '"""', close: '"""' },
    openers: ['"""', '"', "(", "[", "{", "def f(x):\n    if x:"],
    tokens: [
      "(",
      ")",
      "[",
      "]",
      "{",
      "}",
      '"',
      "'",
      '"""',
      "#",
      ":",
      "\n",
      "\n    ",
      "\n  ",
      "\n\t",
      "    ",
      " ",
      "else:",
      "def f(x):",
      "return ",
      "\\\n",
      "x",
    ],
  },
};
