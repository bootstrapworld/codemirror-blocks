// WeScheme as the demo page and the fuzzers of @bootstrapworld/cm6-blocks see it (listed in cm6-blocks/spec/languages.ts)
import type { LanguageEntry } from "../../cm6-blocks/spec/language-entry";
import {
  weschemeParser,
  weschemeTable,
  weschemeEs,
  weschemePlt,
  weschemeClassroom,
} from "../src";
import { soak } from "./soak";

export const wescheme: LanguageEntry = {
  id: "wescheme",
  name: "WeScheme",
  parser: weschemeParser,
  table: weschemeTable,
  spoken: {
    es: weschemeEs,
    "en-x-plt": weschemePlt,
    "en-x-class": weschemeClassroom,
  },
  draw: { order: 100, times: 31, plus: 17, chance: 0.5, from: "scheme" },
  soak,
  sample: `(define-struct point (x y))
(define (distance a b)
  (sqrt (+ (sqr (- (point-x a) (point-x b)))
           (sqr (- (point-y a) (point-y b))))))
(define (grade score)
  (cond [(>= score 90) "A"]
        [(>= score 80) "B"]
        [else "C"]))
(let ([p (make-point 3 4)]
      [q (make-point 0 0)])
  (distance p q))
(case (grade 85)
  [("A" "B") 'good]
  [else 'ok])
`,
  constructs: `; a WeScheme program with every form
(require (lib "world.rkt"))
(provide distance grade)
(define-struct point (x y))
(define-values (q r) (quotient/remainder 17 5))
#| a block comment |#
(define (distance a b)
  (sqrt (+ (sqr (- (point-x a) (point-x b)))
           (sqr (- (point-y a) (point-y b))))))
(define (grade score)
  (cond [(>= score 90) "A"]
        [(>= score 80) "B"]
        [else "C"]))
(define (describe g)
  (case g
    [("A" "B") 'good]
    [else 'ok]))
(define double (lambda (x) (* x 2)))
(define triple (λ (x) (* x 3)))
(define (area r)
  (let* ([pi 3.14159]
         [sq (* r r)])
    (* pi sq)))
(define (count-up n)
  (local [(define (loop i acc)
            (if (> i n) acc (loop (+ i 1) (+ acc i))))]
    (loop 1 0)))
(define (check x)
  (and (number? x) (or (> x 10) (< x -10)) (not (= x 0))))
(when (check 5) (display "big") (newline))
(unless (check 5) (display "small"))
(begin (display 1) (display 2))
(letrec ([even? (lambda (n) (if (= n 0) #true (odd? (- n 1))))]
         [odd? (lambda (n) (if (= n 0) #false (even? (- n 1))))])
  (even? 10))
'(1 2 3)
\`(a ,(+ 1 2) ,@(list 3 4))
#;(this is skipped)
(distance (make-point 0 0) (make-point 3 4))
(describe (grade 85))
(double 1/2)
(triple #\\a)
`,
  steps: {
    start: [
      "(define x 5)\n(f 1 2)\n(if (> x 1) 2 3)",
      "(define-struct p (x y))\n(define (sq x) (* x x))\n(cond [(= x 2) 3] [else 4])\n42",
      "(let ([a 1] [b 2]) (+ a b))\n(case x [(1 2) 'a] [else 'b])\n(a b c)",
    ],
    snippets: ["7", "(g 1)", "x", '"s"', "(define y 2)", "[a 1]"],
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
      "#|",
      "λ",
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
