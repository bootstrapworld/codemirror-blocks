// Scheme as the demo page and the fuzzers of @bootstrapworld/cm6-blocks see it (listed in cm6-blocks/spec/languages.ts)
import type { LanguageEntry } from "../../cm6-blocks/spec/language-entry";
import { schemeParser, schemeTable, schemeEs } from "../src";
import { soak } from "./soak";

export const scheme: LanguageEntry = {
  id: "scheme",
  name: "Scheme",
  parser: schemeParser,
  table: schemeTable,
  spoken: { es: schemeEs },
  soak,
  sample: `(define (square x) (* x x))
(define (fact n)
  (if (<= n 1)
      1
      (* n (fact (- n 1)))))
(define (grade score)
  (cond [(>= score 90) "A"]
        [(>= score 80) "B"]
        [else "C"]))
(fact 5)
(square (fact 3))
`,
  constructs: `; a small program with comments
(define (f x) (+ x 1))
(define xs (list 1 2 3))
(define sq (lambda (x) (* x x)))
(define (show s) (display (string-append "n=" (number->string s))))
(define (grade score)
  (cond [(>= score 90) "A"]
        [else "C"]))
(let ([a 1] [b 2]) (+ a b))
(define v #(1 2 3))
(define c #\\a)
(and #t #f)
'(1 2 3)
(quote x)
`,
  steps: {
    start: [
      "(define x 5)\n(f 1 2)\n(if (> x 1) 2 3)",
      "(define (sq x) (* x x))\n(sq 3)\n(cond [(= x 2) 3] [else 4])\n42",
      "(a b c)\n(d)\n(e (f g) (h i))",
    ],
    snippets: ["7", "(g 1)", "x", '"s"', "(define y 2)"],
    words: [
      "(",
      ")",
      " ",
      "\n",
      "x",
      "12",
      "(f ",
      "define",
      '"',
      "[",
      "]",
      "; c\n",
      "if",
    ],
  },
  fuzz: {
    comments: { line: ";", open: "#|", close: "|#" },
    openers: ["#|", '"', "(", "[", "(define (f x"],
    tokens: [
      "(",
      ")",
      "[",
      "]",
      '"',
      "'",
      ";",
      "#|",
      "|#",
      "#;",
      " ",
      "\n",
      "\n  ",
      "x",
      "(f x)",
      "\\",
    ],
  },
};
