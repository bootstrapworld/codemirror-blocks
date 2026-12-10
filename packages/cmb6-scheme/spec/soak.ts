// scheme for the soak runner of @bootstrapworld/cm6-blocks (`npm run soak`)
import type { SoakLanguage } from "../../cm6-blocks/spec/soak-language";
import { int, pick, type Rnd } from "../../cm6-blocks/spec/soak-random";
import { NAMES } from "../../cm6-blocks/spec/soak-random";

export const soak: SoakLanguage = {
  snippets: ["7", "(g 1)", "x", '"s"', "(define y 2)", "(f)", "#t", "'(1 2)"],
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
    "'",
    "#;",
  ],
  broken: [
    "(define (f x",
    "(f 1 2",
    ")",
    '"unclosed',
    "[1 2)",
    "#;",
    "'",
    "(a . )",
    "(if",
    "#|",
  ],
  start: [
    "(define x 5)\n(f 1 2)\n(if (> x 1) 2 3)",
    "(define (sq x) (* x x))\n(sq 3)\n(cond [(= x 2) 3] [else 4])\n42",
    "(a b c)\n(d)\n(e (f g) (h i))",
    "; a comment\n(define (fact n)\n  (if (<= n 1)\n      1\n      (* n (fact (- n 1)))))\n(fact 5)\n",
    "(let ([a 1] [b 2]) (+ a b))\n(lambda (x) x)\n'(1 2 3)\n",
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
  ],
  program(rnd: Rnd): string {
    const atom = (): string =>
      pick(rnd, [
        String(int(rnd, 0, 99)),
        pick(rnd, NAMES),
        '"s' + int(rnd, 0, 9) + '"',
        "#t",
        "#f",
        "'a",
      ]);
    const expr = (d: number): string => {
      if (d <= 0 || rnd() < 0.3) return atom();
      const r = rnd();
      const args = (k: number) =>
        Array.from({ length: k }, () => expr(d - 1)).join(" ");
      if (r < 0.45)
        return `(${pick(rnd, NAMES)} ${args(int(rnd, 0, 3))})`.replace(
          " )",
          ")"
        );
      if (r < 0.55) return `(if ${args(3)})`;
      if (r < 0.62)
        return `(cond [${expr(d - 1)} ${expr(d - 1)}] [else ${expr(d - 1)}])`;
      if (r < 0.7) return `(lambda (${pick(rnd, NAMES)}) ${expr(d - 1)})`;
      if (r < 0.78)
        return `(let ([${pick(rnd, NAMES)} ${expr(d - 1)}]) ${expr(d - 1)})`;
      if (r < 0.84) return `'(${args(int(rnd, 1, 3))})`;
      return `(${pick(rnd, ["+", "-", "*", "<", "="])} ${args(2)})`;
    };
    const forms: string[] = [];
    for (let i = int(rnd, 1, 8); i > 0; i--) {
      if (rnd() < 0.2) forms.push(`; ${pick(rnd, ["note", "TODO", "a b c"])}`);
      forms.push(
        rnd() < 0.35
          ? `(define ${pick(rnd, NAMES)} ${expr(3)})`
          : rnd() < 0.5
            ? `(define (${pick(rnd, NAMES)} ${pick(rnd, NAMES)}) ${expr(3)})`
            : expr(4)
      );
      if (rnd() < 0.15) forms.push("");
    }
    return forms.join("\n") + (rnd() < 0.7 ? "\n" : "");
  },
};
