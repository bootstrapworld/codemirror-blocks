// css for the soak runner of @bootstrapworld/cm6-blocks (`npm run soak`)
import type { SoakLanguage } from "../../cm6-blocks/spec/soak-language";
import { int, pick, type Rnd } from "../../cm6-blocks/spec/soak-random";

const NAMES = ["a", "box", "main", "nav", "card"];
const PROPS = ["color", "margin", "width", "display", "font-family", "--gap"];

export const soak: SoakLanguage = {
  snippets: [
    "red",
    "10px",
    "0",
    "#fff",
    '"s"',
    "auto",
    "var(--gap)",
    "color: red",
    "a { color: red }",
  ],
  words: [
    "(",
    ")",
    " ",
    "\n",
    "x",
    "12",
    "{",
    "}",
    ";",
    ":",
    ",",
    '"',
    "/*c*/",
    "@media ",
    ".c ",
    "var(",
  ],
  broken: [
    "a {",
    "a { color: ",
    "@media (",
    "}",
    "a { b: calc(1 + }",
    "/* abc",
    "a, { }",
    "color: red",
    "a { b: 'x }",
  ],
  start: [
    "a {\n  color: red;\n  margin: 0 auto;\n}\n.box > p:hover {\n  width: calc(100% - 10px);\n}\n",
    "/* theme */\n:root {\n  --gap: 4px;\n}\n@media screen and (min-width: 600px) {\n  nav, main {\n    display: flex;\n    transition: opacity 1s, color 2s;\n  }\n}\n",
    '@import url("x.css");\n@keyframes fade {\n  from { opacity: 0 }\n  50% { opacity: 0.5 }\n  to { opacity: 1 }\n}\nh1 { animation: fade 2s ease-in !important; background: rgb(0, 0, 0) }\n',
    'a { color: red; &:hover { color: blue } b: c }\n@font-face { font-family: "A"; src: url(a.woff) }\n',
    "",
  ],
  comment: "/*",
  commentEnd: "*/",
  typed: [
    "(",
    ")",
    "{",
    "}",
    "x",
    " ",
    ";",
    ":",
    "rgb(",
    "a { b: c }\n",
    "color: red;",
    "'a",
    "/* c */",
    "))",
    ".k {",
  ],
  program(rnd: Rnd): string {
    const atom = (): string =>
      pick(rnd, [
        `${int(rnd, 0, 99)}px`,
        String(int(rnd, 0, 9)),
        `${int(rnd, 0, 100)}%`,
        "red",
        "auto",
        "#0af",
        '"s' + int(rnd, 0, 9) + '"',
        "var(--gap)",
      ]);
    const value = (d: number): string => {
      const r = rnd();
      if (d <= 0 || r < 0.55) return atom();
      if (r < 0.65) return `calc(${atom()} + ${value(d - 1)})`;
      if (r < 0.75) return `rgb(${int(rnd, 0, 255)}, ${int(rnd, 0, 255)}, 0)`;
      if (r < 0.82) return `translate(${value(d - 1)})`;
      return `${value(d - 1)} ${value(d - 1)}`;
    };
    const decl = (): string => {
      const values = Array.from({ length: rnd() < 0.15 ? 2 : 1 }, () =>
        value(2)
      ).join(", ");
      return `${pick(rnd, PROPS)}: ${values}${rnd() < 0.08 ? " !important" : ""}`;
    };
    const selector = (): string => {
      const one = () =>
        pick(rnd, ["", ".", "#"]) +
        pick(rnd, NAMES) +
        (rnd() < 0.1 ? ":hover" : "");
      const r = rnd();
      if (r < 0.15) return `${one()}, ${one()}`;
      if (r < 0.25) return `${one()} ${pick(rnd, ["> ", "+ ", ""])}${one()}`;
      return one();
    };
    const indent = (lines: string[]): string[] => lines.map((l) => "  " + l);
    const body = (d: number): string[] => {
      const out: string[] = [];
      const n = int(rnd, 0, 4);
      for (let i = 0; i < n; i++) {
        if (rnd() < 0.1) out.push("/* note */");
        if (d > 0 && rnd() < 0.08) out.push(...rule(d - 1, "&:hover"));
        else out.push(decl() + (i < n - 1 || rnd() < 0.8 ? ";" : ""));
      }
      return out;
    };
    const rule = (d: number, head = selector()): string[] =>
      rnd() < 0.15
        ? [`${head} { ${decl()} }`]
        : [`${head} {`, ...indent(body(d)), "}"];
    const top = (): string[] => {
      const r = rnd();
      if (r < 0.08)
        return [
          `@media (min-width: ${int(rnd, 1, 9)}00px) {`,
          ...indent([...rule(1), ...(rnd() < 0.4 ? rule(1) : [])]),
          "}",
        ];
      if (r < 0.13)
        return [
          `@keyframes ${pick(rnd, NAMES)} {`,
          ...indent([...rule(0, "from"), ...rule(0, "to")]),
          "}",
        ];
      if (r < 0.15) return ['@import "a.css";'];
      return rule(1);
    };
    const out: string[] = [];
    for (let i = int(rnd, 1, 7); i > 0; i--) {
      if (rnd() < 0.2)
        out.push(`/* ${pick(rnd, ["note", "TODO", "a b c"])} */`);
      out.push(...top());
      if (rnd() < 0.15) out.push("");
    }
    return out.join("\n") + (rnd() < 0.7 ? "\n" : "");
  },
};
