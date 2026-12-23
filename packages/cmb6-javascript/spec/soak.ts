// javascript for the soak runner of @bootstrapworld/cm6-blocks (`npm run soak`)
import type { SoakLanguage } from "../../cm6-blocks/spec/soak-language";
import { int, pick, type Rnd } from "../../cm6-blocks/spec/soak-random";
import { NAMES } from "../../cm6-blocks/spec/soak-random";

export const soak: SoakLanguage = {
  snippets: ["1", "g(2)", "x", '"s"', "[1, 2]", "f()", "true", "{a: 1}"],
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
    "`",
    "=>",
  ],
  broken: [
    "function f(",
    "if (x) {",
    '"abc',
    "}",
    "let = ;",
    "a +",
    "[1, 2",
    "f(1,",
    "/* open",
    "`tpl ${",
  ],
  start: [
    "let x = 1 + 2;\nf(x, 3);\nwhile (x < 9) { x = x + 1; g(x); }",
    "function f(a, b) { return a * b; }\nf(1, 2);\nif (x) { f(1, 2); } else { g(); }",
    "a.b(c);\n[1, 2, 3];\nlet y = 5;",
    '// a comment\nfor (const x of [1, 2, 3]) {\n  total = total + x;\n}\nconsole.log(total, "done");\n',
    "class A {\n  m() {\n    return 1;\n  }\n}\nnew A().m();\n",
    "",
  ],
  comment: "//",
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
    "g([1, {a: 2}]);",
    "f(a, [b",
    "}}",
    "'a",
    "// c\n",
  ],
  program(rnd: Rnd): string {
    const atom = (): string =>
      pick(rnd, [
        String(int(rnd, 0, 99)),
        pick(rnd, NAMES),
        '"s' + int(rnd, 0, 9) + '"',
        "true",
        "null",
      ]);
    const expr = (d: number): string => {
      if (d <= 0 || rnd() < 0.3) return atom();
      const r = rnd();
      // (a value spread, or a comment after a comma or before one, now and then: what comes after a line comment is on the next line)
      const comma = (): string => {
        const r = rnd();
        if (r < 0.05) return ", // c\n  ";
        return r < 0.07 ? " // c\n  , " : r < 0.1 ? " /* c */, " : ", ";
      };
      const args = (k: number) =>
        Array.from(
          { length: k },
          () => (rnd() < 0.05 ? "..." : "") + expr(d - 1)
        ).reduce((all, a, i) => (i ? all + comma() + a : a), "");
      if (r < 0.4) return `${pick(rnd, NAMES)}(${args(int(rnd, 0, 3))})`;
      if (r < 0.55)
        return `${expr(d - 1)} ${pick(rnd, ["+", "-", "*", "<", "==="])} ${expr(d - 1)}`;
      if (r < 0.65) return `[${args(int(rnd, 0, 3))}]`;
      if (r < 0.72) return `{a: ${expr(d - 1)}, b: ${expr(d - 1)}}`;
      if (r < 0.8)
        return `${pick(rnd, NAMES)}.${pick(rnd, NAMES)}(${args(int(rnd, 0, 2))})`;
      if (r < 0.88) {
        // (an arrow's body that starts with a brace is a block, not an object)
        const b = expr(d - 1);
        return `(${pick(rnd, NAMES)}) => ${b.startsWith("{") ? `(${b})` : b}`;
      }
      return `${expr(d - 1)} ? ${expr(d - 1)} : ${expr(d - 1)}`;
    };
    const stmt = (d: number, inFn: boolean): string => {
      const r = rnd();
      const body = (): string =>
        `{\n${Array.from({ length: int(rnd, 1, 3) }, () => "  " + stmt(d - 1, inFn).replace(/\n/g, "\n  ")).join("\n")}\n}`;
      if (d > 0 && r < 0.12)
        return `if (${expr(2)}) ${body()}${rnd() < 0.4 ? ` else ${body()}` : ""}`;
      if (d > 0 && r < 0.2) return `while (${expr(2)}) ${body()}`;
      if (d > 0 && r < 0.27)
        return `for (const ${pick(rnd, NAMES)} of ${expr(1)}) ${body()}`;
      if (d > 0 && r < 0.35)
        return `function ${pick(rnd, NAMES)}(${pick(rnd, NAMES)}, ${rnd() < 0.2 ? "..." : ""}${pick(rnd, NAMES)}) ${bodyFn(d - 1)}`;
      if (inFn && r < 0.42) return `return ${expr(2)};`;
      if (r < 0.62) {
        const word = pick(rnd, ["let", "const", "var"]);
        // (now and then more variables, on lines of their own or not, with a comment after the comma or not)
        const more = Array.from(
          { length: rnd() < 0.15 ? int(rnd, 1, 2) : 0 },
          () =>
            pick(rnd, [", ", ",\n  ", ", // c\n  ", " /* c */, "]) +
            pick(rnd, NAMES) +
            (word === "const" || rnd() < 0.7 ? ` = ${expr(2)}` : "")
        );
        return `${word} ${pick(rnd, NAMES)} = ${expr(3)}${more.join("")};`;
      }
      if (r < 0.7) return `${pick(rnd, NAMES)} = ${expr(2)};`;
      // (a statement that starts with a brace is a block, not an object)
      const e = expr(3);
      return e.startsWith("{") ? `(${e});` : `${e};`;
    };
    const bodyFn = (d: number): string =>
      `{\n${Array.from({ length: int(rnd, 1, 3) }, () => "  " + stmt(d, true).replace(/\n/g, "\n  ")).join("\n")}\n}`;
    const out: string[] = [];
    for (let i = int(rnd, 1, 8); i > 0; i--) {
      if (rnd() < 0.2) out.push(`// ${pick(rnd, ["note", "TODO", "a b c"])}`);
      out.push(stmt(2, false));
      if (rnd() < 0.15) out.push("");
    }
    return out.join("\n") + (rnd() < 0.7 ? "\n" : "");
  },
};
