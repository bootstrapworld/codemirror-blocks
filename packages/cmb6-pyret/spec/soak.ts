// pyret for the soak runner of @bootstrapworld/cm6-blocks (`npm run soak`)
import type { SoakLanguage } from "../../cm6-blocks/spec/soak-language";
import { int, pick, type Rnd } from "../../cm6-blocks/spec/soak-random";
import { NAMES } from "../../cm6-blocks/spec/soak-random";

export const soak: SoakLanguage = {
  snippets: [
    "1",
    "g(2)",
    "x",
    '"s"',
    "[list: 1, 2]",
    "f()",
    "true",
    "{a: 1}",
    "x = 2",
    "x + 1",
    "import m as n",
    "t = table: a row: 1 end",
  ],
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
    "if a:",
    "else:",
    "where:",
    "|",
    "=>",
    "::",
    "[list: ",
    '"',
    "# c\n",
    "#|",
    " + ",
  ],
  broken: [
    "fun f(:",
    "if x:",
    "fun f(x): x",
    '"abc',
    "[list: 1,",
    "else:",
    "f(1,",
    "end",
    "data D: | a",
    "x = ",
    "#| open",
  ],
  start: [
    "x = 1 + 2\nf(x, 3)\nwhen x < 9:\n  g(x)\nend\ny = 2",
    "fun f(a, b):\n  y = a\n  y + b\nwhere:\n  f(1, 2) is 3\nend\nf(1, 2)\n",
    "if x:\n  f(1)\nelse if y:\n  g()\nelse:\n  h()\nend\n[list: 1, 2]",
    "# a comment\ndata Shape:\n  | circle(r :: Number)\n  | square(s :: Number)\nend\nfun area(sh): cases (Shape) sh: | circle(r) => r * r | square(s) => s * s end end\n",
    "check:\n  1 + 1 is 2\n  f(2) is 3\nend\nlam(x): x + 1 end\n",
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
    "g([list: 1, {a: 2}])\n",
    "f(a, [list: b",
    "end",
    "'a",
    "# c\n",
  ],
  program(rnd: Rnd): string {
    const atom = (): string =>
      pick(rnd, [
        String(int(rnd, 0, 99)),
        pick(rnd, NAMES),
        '"s' + int(rnd, 0, 9) + '"',
        "true",
        "false",
      ]);
    const expr = (d: number): string => {
      if (d <= 0 || rnd() < 0.3) return atom();
      const r = rnd();
      const args = (k: number) =>
        Array.from({ length: k }, () => expr(d - 1)).join(", ");
      if (r < 0.4) return `${pick(rnd, NAMES)}(${args(int(rnd, 0, 3))})`;
      if (r < 0.58)
        return `${expr(d - 1)} ${pick(rnd, ["+", "-", "*", "<", "=="])} ${atom()}`;
      if (r < 0.7) return `[list: ${args(int(rnd, 0, 3))}]`;
      if (r < 0.78) return `{a: ${expr(d - 1)}, b: ${atom()}}`;
      if (r < 0.86)
        return `${pick(rnd, NAMES)}.${pick(rnd, NAMES)}(${args(int(rnd, 0, 2))})`;
      return `lam(${pick(rnd, NAMES)}): ${expr(d - 1)} end`;
    };
    const block = (d: number, inFn: boolean): string[] =>
      Array.from({ length: int(rnd, 1, 3) }, () => stmt(d, inFn))
        .flat()
        .map((l) => "  " + l);
    const stmt = (d: number, inFn: boolean): string[] => {
      const r = rnd();
      if (d > 0 && r < 0.12) {
        const o = [`if ${expr(2)}:`, ...block(d - 1, inFn)];
        if (rnd() < 0.4) o.push("else:", ...block(d - 1, inFn));
        o.push("end");
        return o;
      }
      if (d > 0 && r < 0.2)
        return [`when ${expr(2)}:`, ...block(d - 1, inFn), "end"];
      if (d > 0 && r < 0.3)
        return [
          `fun ${pick(rnd, NAMES)}(${pick(rnd, NAMES)}, ${pick(rnd, NAMES)}):`,
          ...block(d - 1, true),
          "end",
        ];
      if (d > 0 && r < 0.36)
        return [
          `data ${pick(rnd, ["Shape", "Tree", "Opt"])}:`,
          `  | a`,
          `  | b(${pick(rnd, NAMES)} :: Number)`,
          "end",
        ];
      if (d > 0 && r < 0.42) return ["check:", ...block(d - 1, inFn), "end"];
      if (d > 0 && r < 0.45)
        return [
          `import ${pick(rnd, NAMES)} as ${pick(rnd, NAMES)}`,
          `t = table: a, b :: Number`,
          `  row: ${atom()}, ${atom()}`,
          `  row: ${atom()}, ${atom()}`,
          "end",
        ];
      if (d > 0 && r < 0.48)
        return [
          `data ${pick(rnd, ["Shape", "Tree", "Opt"])}:`,
          `  | a with:`,
          `    m(self): ${atom()} end`,
          `sharing:`,
          `  n(self): ${atom()} end`,
          "end",
        ];
      if (r < 0.52) return [`${expr(2)} is ${atom()}`];
      if (d > 0 && r < 0.6) {
        const n = (): string => pick(rnd, NAMES);
        return pick(rnd, [
          [`include from G: *, type ${n()}, data D hiding (${n()}) end`],
          [`provide: ${n()}, ${n()} as ${n()} end`],
          ["provide-types *"],
          [`let ${n()} = ${atom()}, var ${n()} = ${expr(1)}: ${expr(1)} end`],
          [`spy "s": ${n()}, ${n()}: ${expr(1)} end`],
          [`select ${n()}, ${n()} from t end`],
          [`sieve t using ${n()}: ${expr(2)} end`],
          [`order t: ${n()} ascending, ${n()} descending end`],
          [`transform t using ${n()}: ${n()}: ${expr(1)} end`],
          [`extend t using ${n()}: ${n()} :: Number: ${expr(1)} end`],
          [
            "load-table: a, b",
            `  source: csv-table(${atom()})`,
            `  sanitize b using ${n()}`,
            "end",
          ],
          ["reactor:", `  init: ${atom()},`, `  on-tick: ${n()}`, "end"],
        ]);
      }
      if (r < 0.7) return [`${pick(rnd, NAMES)} = ${expr(3)}`];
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
