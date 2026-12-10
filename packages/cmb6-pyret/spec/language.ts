// Pyret as the demo page and the fuzzers of @bootstrapworld/cm6-blocks see it (listed in cm6-blocks/spec/languages.ts)
import type { LanguageEntry } from "../../cm6-blocks/spec/language-entry";
import { pyretParser, pyretTable, pyretEs } from "../src";
import { soak } from "./soak";

export const pyret: LanguageEntry = {
  id: "pyret",
  name: "Pyret",
  parser: pyretParser,
  table: pyretTable,
  spoken: { es: pyretEs },
  draw: { order: 3, times: 53, plus: 7, chance: 0.2 },
  soak,
  sample: `include gdrive-sheets
fun fact(n :: Number) -> Number:
  doc: "the factorial of n"
  if n <= 1:
    1
  else:
    n * fact(n - 1)
  end
where:
  fact(0) is 1
  fact(5) is 120
end

data Shape:
  | circle(radius :: Number)
  | rect(w :: Number, h :: Number)
end

fun area(s :: Shape) -> Number:
  cases (Shape) s:
    | circle(r) => 3 * r * r
    | rect(w, h) => w * h
  end
end

total = for fold(acc from 0, x from [list: 1, 2, 3]):
  acc + fact(x)
end

check:
  area(rect(2, 3)) is 6
  total is 9
end
`,
  constructs: `# a Pyret program with many forms
include string-dict
import lists as L
data Shape:
  | circle(r :: Number)
  | rect(w :: Number, h :: Number)
sharing:
  method area(self): 0 end
end
fun area(s :: Shape) -> Number:
  doc: "the area of a shape"
  cases (Shape) s:
    | circle(r) => 3 * r * r
    | rect(w, h) => w * h
  end
where:
  area(rect(2, 3)) is 6
end
fun total(l :: List<Shape>) -> Number:
  for fold(acc from 0, s from l): acc + area(s) end
end
x = [list: circle(1), rect(2, 3)]
y = if total(x) > 5: "big" else: "small" end
check:
  total(x) is 9
end`,
  steps: {
    start: [
      "x = 1 + 2\nf(x, 3)\nwhen x < 9:\n  g(x)\nend\ny = 2",
      "fun f(a, b):\n  y = a\n  y + b\nwhere:\n  f(1, 2) is 3\nend\nf(1, 2)\n",
      "if x:\n  f(1)\nelse if y:\n  g()\nelse:\n  h()\nend\n[list: 1, 2]",
    ],
    snippets: ["1", "g(2)", "x", '"s"', "[list: 1, 2]", "x = 2"],
    words: [
      "(",
      ")",
      " ",
      "\n",
      "x",
      "12",
      "f(",
      ":",
      "end",
      "fun f(x):",
      "where:",
      '"',
      "# c\n",
    ],
  },
  fuzz: {
    comments: { line: "#", open: "#|", close: "|#" },
    openers: ["#|", '"', "(", "[", "{", "fun f(x):\n  if x:"],
    tokens: [
      "(",
      ")",
      "[",
      "]",
      "{",
      "}",
      '"',
      "'",
      "#",
      "#|",
      "|#",
      ":",
      "::",
      "\n",
      "\n  ",
      " ",
      "end",
      "else:",
      "fun f(x):",
      "lam(x):",
      "x",
      "| ",
    ],
  },
};
