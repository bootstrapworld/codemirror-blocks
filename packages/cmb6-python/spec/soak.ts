// python for the soak runner of @bootstrapworld/cm6-blocks (`npm run soak`)
import type { SoakLanguage } from "../../cm6-blocks/spec/soak-language";
import { int, pick, type Rnd } from "../../cm6-blocks/spec/soak-random";
import { NAMES } from "../../cm6-blocks/spec/soak-random";

export const soak: SoakLanguage = {
  snippets: ["1", "g(2)", "x", '"s"', "[1, 2]", "f()", "True", "{1: 2}"],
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
    "lambda",
  ],
  broken: [
    "def f(:",
    "if x",
    "    y = (",
    '"""abc',
    "x = [1,",
    "else:",
    "f(1,",
    "lambda",
    "  stray",
    "x = 'a",
  ],
  start: [
    "x = 1 + 2\nf(x, 3)\nwhile x < 9:\n    x = x + 1\n    g(x)\ny = 2",
    "def f(a, b):\n    y = a\n    return y\nf(1, 2)\n",
    "if x:\n    f(1)\nelif y:\n    g()\nelse:\n    h()\n[1, 2]",
    '# a comment\ntotal = 0\nfor x in [1, 2, 3]:\n    total = total + x\nprint(total, "done")\n',
    "class A:\n    def m(self):\n        return 1\nA().m()\n",
    "limit: int = 3\ndef f(a: int, b, c: str = 2, *d: int) -> str:\n    n: int\n    return a\nf(1, 2)\n",
    "",
  ],
  comment: "#",
  typed: [
    "(",
    ")",
    "[",
    "]",
    "{",
    "}",
    "x",
    " ",
    "f(",
    "1) ",
    "g([1, {1: 2}])\n",
    "f(a, [b",
    "))",
    "'a",
    "# c\n",
  ],
  program(rnd: Rnd): string {
    const atom = (): string =>
      pick(rnd, [
        String(int(rnd, 0, 99)),
        pick(rnd, NAMES),
        '"s' + int(rnd, 0, 9) + '"',
        "True",
        "None",
      ]);
    // (a lambda reaches as far to the right as it can: next to an operator, as a key or before the colon of a header it is not Python
    // unless it is in parentheses, and a program that does not parse is no fair start for the invariants)
    const operand = (d: number): string => {
      const e = expr(d);
      return e.startsWith("lambda") ? `(${e})` : e;
    };
    const expr = (d: number): string => {
      if (d <= 0 || rnd() < 0.3) return atom();
      const r = rnd();
      // (a comment after a comma, or before one, now and then: what comes after it is on the next line)
      const comma = (): string => {
        const r = rnd();
        return r < 0.05 ? ", # c\n  " : r < 0.08 ? " # c\n  , " : ", ";
      };
      const args = (k: number) =>
        Array.from({ length: k }, () => expr(d - 1)).reduce(
          (all, a, i) => (i ? all + comma() + a : a),
          ""
        );
      if (r < 0.4) {
        const star = rnd() < 0.1 ? `*${pick(rnd, NAMES)}` : "";
        const list = args(int(rnd, 0, 3));
        return `${pick(rnd, NAMES)}(${star}${star && list ? ", " : ""}${list})`;
      }
      if (r < 0.58)
        return `${operand(d - 1)} ${pick(rnd, ["+", "-", "*", "<", "=="])} ${operand(d - 1)}`;
      if (r < 0.7) return `[${args(int(rnd, 0, 3))}]`;
      if (r < 0.78) return `{${operand(d - 1)}: ${expr(d - 1)}}`;
      if (r < 0.86)
        return `${pick(rnd, NAMES)}.${pick(rnd, NAMES)}(${args(int(rnd, 0, 2))})`;
      return `lambda ${pick(rnd, NAMES)}: ${expr(d - 1)}`;
    };
    const type = (): string => pick(rnd, ["int", "str", "list[int]", '"T"']);
    // (a starred one has no default)
    const param = (star = ""): string =>
      star +
      pick(rnd, NAMES) +
      (rnd() < 0.3 ? `: ${type()}` : "") +
      (!star && rnd() < 0.2 ? `=${atom()}` : "");
    const block = (d: number, inFn: boolean): string[] =>
      Array.from({ length: int(rnd, 1, 3) }, () => stmt(d, inFn))
        .flat()
        .map((l) => "    " + l);
    const stmt = (d: number, inFn: boolean): string[] => {
      const r = rnd();
      if (d > 0 && r < 0.12) {
        const o = [`if ${operand(2)}:`, ...block(d - 1, inFn)];
        if (rnd() < 0.4) o.push("else:", ...block(d - 1, inFn));
        return o;
      }
      if (d > 0 && r < 0.2)
        return [`while ${operand(2)}:`, ...block(d - 1, inFn)];
      if (d > 0 && r < 0.27)
        return [
          `for ${pick(rnd, NAMES)} in ${operand(1)}:`,
          ...block(d - 1, inFn),
        ];
      if (d > 0 && r < 0.35)
        return [
          `def ${pick(rnd, NAMES)}(${param()}, ${param(rnd() < 0.2 ? "*" : "")})${rnd() < 0.2 ? ` -> ${type()}` : ""}:`,
          ...block(d - 1, true),
        ];
      if (inFn && r < 0.42) return [`return ${expr(2)}`];
      if (r < 0.45)
        return [
          `${pick(rnd, NAMES)}: ${type()}` +
            (rnd() < 0.7 ? ` = ${expr(2)}` : ""),
        ];
      if (r < 0.65) {
        // (now and then to several: `x = y = 5`, `a, b = c = d`)
        const names = (): string =>
          rnd() < 0.1
            ? `${pick(rnd, NAMES)}, ${pick(rnd, NAMES)}`
            : pick(rnd, NAMES);
        const more = rnd() < 0.15 ? `${names()} = ` : "";
        return [`${more ? names() : pick(rnd, NAMES)} = ${more}${expr(3)}`];
      }
      return [expr(3)];
    };
    const out: string[] = [];
    for (let i = int(rnd, 1, 8); i > 0; i--) {
      if (rnd() < 0.2) out.push(`# ${pick(rnd, ["note", "TODO", "a b c"])}`);
      out.push(...stmt(2, false));
      if (rnd() < 0.15) out.push("");
    }
    return out.join("\n") + (rnd() < 0.7 ? "\n" : "");
  },
};
