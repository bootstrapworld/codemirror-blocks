// wescheme for the soak runner of @bootstrapworld/cm6-blocks (`npm run soak`)
import type { SoakLanguage } from "../../cm6-blocks/spec/soak-language";
import { int, pick, type Rnd } from "../../cm6-blocks/spec/soak-random";
import { NAMES } from "../../cm6-blocks/spec/soak-random";

export const soak: SoakLanguage = {
  snippets: [
    "7",
    "(g 1)",
    "x",
    '"s"',
    "(define y 2)",
    "(f)",
    "#t",
    "'(1 2)",
    "[a 1]",
    "1/2",
    "#\\a",
    "(let ([a 1]) a)",
    "(cond [x 1] [else 2])",
    "(define-struct p (x y))",
    "3d-point",
  ],
  words: [
    "(",
    ")",
    " ",
    "\n",
    "x",
    "12",
    "(f ",
    "define",
    "define-struct",
    "lambda",
    "λ",
    '"',
    "[",
    "]",
    "{",
    "}",
    "; c\n",
    "#| c |#",
    "#;",
    "else",
    "'",
    "`",
    ",@",
    "1/2",
    "#\\a",
    "...",
    "3d",
  ],
  broken: [
    "(define (f x",
    "(f 1 2",
    ")",
    '"unclosed',
    '"bad\\q"',
    "[1 2)",
    "#;",
    "'",
    "`",
    "(cond [",
    "(let ([x",
    "#|",
    "(define-struct p (x",
  ],
  start: [
    "(define x 5)\n(f 1 2)\n(if (> x 1) 2 3)",
    "(define-struct point (x y))\n(define (norm p)\n  (sqrt (+ (sqr (point-x p)) (sqr (point-y p)))))\n",
    '(define (grade s)\n  (cond [(>= s 90) "A"]\n        [(>= s 80) "B"]\n        [else "C"]))\n(case (grade 85) [("A" "B") \'good] [else \'ok])\n',
    "; a comment\n(let* ([a 1] [b (+ a 1)]) (local [(define c 3)] (+ a b c)))\n(λ (x) x)\n",
    "#| block |#\n(when (> x 1) (display x) (newline))\n(unless done (begin 1 2))\n#;(skipped)\n(and a (or b c))\n",
    '(define-values (q r) (quotient/remainder 7 2))\n(require (lib "x.rkt"))\n(provide f)\n\'(1 "two" #\\3 3d-pt)\n`(a ,b ,@c)\n',
    "",
  ],
  comment: ";",
  typed: [
    "(",
    ")",
    "[",
    "]",
    "{",
    "}",
    '"',
    "x",
    " ",
    "(f ",
    "1) ",
    "(define (g x) (+ x 1))",
    "(a (b",
    "))",
    '"s',
    "; c\n",
    "'",
    "#;",
  ],
  program(rnd: Rnd): string {
    const NAME = [...NAMES, "x?", "a->b", "3d-pt", "set-x!", "λ-f"];
    const atom = (): string =>
      pick(rnd, [
        String(int(rnd, 0, 99)),
        "-" + int(rnd, 1, 9) + "." + int(rnd, 0, 9),
        `${int(rnd, 1, 9)}/${int(rnd, 2, 9)}`,
        pick(rnd, NAME),
        pick(rnd, NAME),
        '"s' + int(rnd, 0, 9) + '"',
        '"a\\n b"',
        "#t",
        "#f",
        "#true",
        "#\\" + pick(rnd, ["a", "b", "space", "1"]),
        "'a",
        "...",
      ]);
    const br = (open: string, close: string, inner: string): string =>
      `${open}${inner}${close}`;
    const sq = (inner: string): string =>
      rnd() < 0.5 ? br("[", "]", inner) : br("(", ")", inner);
    const expr = (d: number): string => {
      if (d <= 0 || rnd() < 0.25) return atom();
      const r = rnd();
      const args = (k: number) =>
        Array.from({ length: k }, () => expr(d - 1)).join(" ");
      if (r < 0.28)
        return `(${pick(rnd, NAME)} ${args(int(rnd, 0, 3))})`.replace(
          " )",
          ")"
        );
      if (r < 0.36) return `(if ${args(3)})`;
      if (r < 0.43)
        return `(cond ${sq(`${expr(d - 1)} ${expr(d - 1)}`)} ${sq(`else ${expr(d - 1)}`)})`;
      if (r < 0.48)
        return `(case ${expr(d - 1)} ${sq(`(${atom()} ${atom()}) ${expr(d - 1)}`)} ${sq(`else ${expr(d - 1)}`)})`;
      if (r < 0.55)
        return `(${pick(rnd, ["lambda", "λ"])} (${pick(rnd, NAME)}${rnd() < 0.4 ? " " + pick(rnd, NAME) : ""}) ${expr(d - 1)})`;
      if (r < 0.63)
        return `(${pick(rnd, ["let", "let*", "letrec"])} (${sq(`${pick(rnd, NAME)} ${expr(d - 1)}`)}${rnd() < 0.4 ? " " + sq(`${pick(rnd, NAME)} ${expr(d - 1)}`) : ""}) ${expr(d - 1)})`;
      if (r < 0.67)
        return `(local [(define ${pick(rnd, NAME)} ${expr(d - 1)})] ${expr(d - 1)})`;
      if (r < 0.71) return `(begin ${args(int(rnd, 1, 3))})`;
      if (r < 0.77)
        return `(${pick(rnd, ["and", "or"])} ${args(int(rnd, 0, 3))})`.replace(
          " )",
          ")"
        );
      if (r < 0.82)
        return `(${pick(rnd, ["when", "unless"])} ${args(int(rnd, 2, 3))})`;
      if (r < 0.88) return `'(${args(int(rnd, 1, 3))})`;
      if (r < 0.92)
        return (
          "`(" + atom() + " ," + pick(rnd, NAME) + " ,@" + pick(rnd, NAME) + ")"
        );
      return `(${pick(rnd, ["+", "-", "*", "<", "="])} ${args(2)})`;
    };
    const forms: string[] = [];
    for (let i = int(rnd, 1, 8); i > 0; i--) {
      const c = rnd();
      if (c < 0.12) forms.push(`; ${pick(rnd, ["note", "TODO", "a b c"])}`);
      else if (c < 0.17) forms.push(`#| ${pick(rnd, ["note", "a\nb"])} |#`);
      else if (c < 0.2) forms.push(`#;${expr(1)}`);
      const r = rnd();
      forms.push(
        r < 0.25
          ? `(define ${pick(rnd, NAME)} ${expr(3)})`
          : r < 0.45
            ? `(define (${pick(rnd, NAME)} ${pick(rnd, NAME)}) ${expr(3)})`
            : r < 0.52
              ? `(define-struct ${pick(rnd, NAME)} (${pick(rnd, NAME)} ${pick(rnd, NAME)}))`
              : r < 0.56
                ? `(define-values (${pick(rnd, NAME)} ${pick(rnd, NAME)}) ${expr(2)})`
                : r < 0.6
                  ? `(${pick(rnd, ["require", "provide"])} ${pick(rnd, NAME)})`
                  : expr(4)
      );
      if (rnd() < 0.15) forms.push("");
    }
    return forms.join("\n") + (rnd() < 0.7 ? "\n" : "");
  },
};
