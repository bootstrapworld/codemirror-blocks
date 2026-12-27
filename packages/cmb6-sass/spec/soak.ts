// sass for the soak runner of @bootstrapworld/cm6-blocks (`npm run soak`)
import type { SoakLanguage } from "../../cm6-blocks/spec/soak-language";
import { int, pick, type Rnd } from "../../cm6-blocks/spec/soak-random";

const NAMES = ["a", "box", "main", "nav", "card"];
const PROPS = ["color", "margin", "width", "display", "font-family", "--gap"];
const VARS = ["$x", "$gap", "$color", "$n"];

export const soak: SoakLanguage = {
  snippets: [
    "red",
    "10px",
    "0",
    "$x",
    '"s"',
    "$gap * 2",
    "var(--gap)",
    "color: red;",
    "$x: 1px;",
    "@include m($x);",
    "a { color: red }",
  ],
  words: [
    "(",
    ")",
    " ",
    "\n",
    "x",
    "$x",
    "{",
    "}",
    ";",
    ":",
    ",",
    '"',
    "/*c*/",
    "// c\n",
    "@if ",
    "@else ",
    "#{",
    "&",
  ],
  broken: [
    "a {",
    "a { color: ",
    "@if $x {",
    "@mixin m($a",
    "}",
    "a { b: calc(1 + }",
    "/* abc",
    "$m: (a: 1, ",
    ".a-#{$x { }",
    "a { b: 'x }",
  ],
  start: [
    "$gap: 4px;\n.card {\n  margin: $gap * 2;\n  &:hover {\n    color: red;\n  }\n}\n",
    "@mixin m($a, $b: 1px) {\n  width: $a;\n  @content;\n}\n.x {\n  @include m(2px, $b: 3px) {\n    top: 0;\n  }\n}\n",
    '@use "sass:math";\n$sizes: (small: 1px, large: 2px);\n@each $n, $s in $sizes {\n  .m-#{$n} {\n    margin: math.div($s, 2);\n  }\n}\n',
    "@function f($n) {\n  @if $n > 1 {\n    @return $n;\n  } @else if $n == 1 {\n    @return 0;\n  } @else {\n    @return -$n;\n  }\n}\n",
    "%base { top: 0 } // c\n.a { @extend %base; font: { family: serif; size: 1px } }\n",
    "",
  ],
  comment: "//",
  typed: [
    "(",
    ")",
    "{",
    "}",
    "x",
    " ",
    ";",
    ":",
    "$",
    "rgb(",
    "a { b: c }\n",
    "$x: 1;",
    "'a",
    "/* c */",
    "// c\n",
    "@include m;",
    "@else { }",
  ],
  program(rnd: Rnd): string {
    const variable = (): string => pick(rnd, VARS);
    const atom = (): string =>
      pick(rnd, [
        `${int(rnd, 0, 99)}px`,
        String(int(rnd, 0, 9)),
        `${int(rnd, 0, 100)}%`,
        "red",
        "auto",
        "#0af",
        `"s${int(rnd, 0, 9)}"`,
        variable(),
        variable(),
        "#{$x}",
      ]);
    const value = (d: number): string => {
      const r = rnd();
      if (d <= 0 || r < 0.5) return atom();
      if (r < 0.62) return `${atom()} ${pick(rnd, ["+", "*", "-"])} ${atom()}`;
      if (r < 0.7) return `(${value(d - 1)})`;
      if (r < 0.8) return `f(${value(d - 1)}, ${atom()})`;
      if (r < 0.88) return `calc(${atom()} + ${atom()})`;
      return `${atom()} ${atom()}`;
    };
    const test = (): string =>
      `${variable()} ${pick(rnd, ["==", "!=", ">", "<="])} ${int(rnd, 0, 9)}`;
    const selector = (): string => {
      const one = (): string =>
        pick(rnd, ["", ".", "#", "%"]) +
        pick(rnd, NAMES) +
        (rnd() < 0.1 ? ":hover" : rnd() < 0.1 ? "-#{$n}" : "");
      return rnd() < 0.15 ? `${one()}, ${one()}` : one();
    };
    const indent = (lines: string[]): string[] => lines.map((l) => "  " + l);
    const block = (head: string, lines: string[]): string[] => [
      `${head} {`,
      ...indent(lines),
      "}",
    ];
    const line = (): string => {
      const r = rnd();
      if (r < 0.15) return `${variable()}: ${value(1)};`;
      if (r < 0.25) return `@include ${pick(rnd, NAMES)}(${value(1)});`;
      if (r < 0.3) return `@include ${pick(rnd, NAMES)};`;
      if (r < 0.35) return `@extend .${pick(rnd, NAMES)};`;
      const values = rnd() < 0.15 ? `${value(1)}, ${value(1)}` : value(2);
      return `${pick(rnd, PROPS)}: ${values};`;
    };
    const statement = (d: number): string[] => {
      const r = rnd();
      if (d <= 0 || r < 0.6) return [line()];
      if (r < 0.75) return block(pick(rnd, ["&:hover", "> a", ".b"]), body(d));
      if (r < 0.85) {
        const lines = block(`@if ${test()}`, body(d));
        if (rnd() < 0.5) return lines;
        return [
          ...lines.slice(0, -1),
          ...block(rnd() < 0.4 ? `} @else if ${test()}` : "} @else", body(d)),
        ];
      }
      if (r < 0.93) return block(`@each ${variable()} in a, b, $x`, body(d));
      return block(`@for $n from 1 through ${int(rnd, 2, 9)}`, body(d));
    };
    const body = (d: number): string[] => {
      const out: string[] = [];
      for (let i = int(rnd, 0, 3); i > 0; i--) {
        if (rnd() < 0.1) out.push(pick(rnd, ["// note", "/* note */"]));
        out.push(...statement(d - 1));
      }
      return out;
    };
    const top = (): string[] => {
      const r = rnd();
      if (r < 0.2) return [`${variable()}: ${value(2)};`];
      if (r < 0.27) return [`$map: (a: ${value(1)}, "b": ${atom()});`];
      if (r < 0.37)
        return block(`@mixin ${pick(rnd, NAMES)}($a, $b: ${atom()})`, [
          ...body(2),
          "@content;",
        ]);
      if (r < 0.45) return block("@function f($a)", [`@return ${value(2)};`]);
      if (r < 0.5) return ['@use "sass:math";'];
      return block(selector(), body(2));
    };
    const out: string[] = [];
    for (let i = int(rnd, 1, 6); i > 0; i--) {
      if (rnd() < 0.2) out.push(`// ${pick(rnd, ["note", "TODO", "a b c"])}`);
      out.push(...top());
      if (rnd() < 0.15) out.push("");
    }
    return out.join("\n") + (rnd() < 0.7 ? "\n" : "");
  },
};
