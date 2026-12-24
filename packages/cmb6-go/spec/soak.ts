// go for the soak runner of @bootstrapworld/cm6-blocks (`npm run soak`)
import type { SoakLanguage } from "../../cm6-blocks/spec/soak-language";
import { int, pick, type Rnd } from "../../cm6-blocks/spec/soak-random";

const NAMES = ["a", "b", "total", "item", "x"];
const FNS = ["f", "g", "run", "step"];
const TYPES = [
  "int",
  "string",
  "bool",
  "float64",
  "[]int",
  "map[string]int",
  "*P",
  "chan int",
  "error",
];

// (forms of the constructs sample that the generator below does not make)
const RARE_TOP = [
  "type Named interface {\n\tfmt.Stringer\n}",
  "type Table = map[string]int",
  "type Number interface {\n	~int | ~float64\n}",
  "func Sum[T Number](values ...T) (total T, err error) {\n	for _, v := range values {\n		total += v\n	}\n	return\n}",
  "type Rect struct {\n	W, H float64\n	*Rect\n}",
];
const RARE_STATEMENTS = [
  "for {\n	continue\n}",
  "outer:\nfor x > 0 {\n	break outer\n}",
  "switch x {\ncase 3, 4:\n	fallthrough\ndefault:\n	break\n}",
  "goto done",
  "names = append(names, names...)",
  "total++ /* c */",
  // (an error check: drawn as a rail, and an ordinary `if` again once it does more)
  "if err != nil {\n	return err\n}",
  "if err := run(); err != nil {\n	return 0, err\n}",
];

export const soak: SoakLanguage = {
  snippets: [
    "x",
    "42",
    '"s"',
    "true",
    "nil",
    "f(1)",
    "a + b",
    "y := 1",
    "return x",
    "func g() {}",
    "[]int{1, 2}",
    "<-ch",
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
    ",",
    '"',
    "`",
    "'a'",
    "//c\n",
    "/*c*/",
    ":=",
    "<-",
    "var ",
    ".y",
    ":",
  ],
  broken: [
    "func f( {",
    "x := ",
    "}",
    "switch x {",
    '"abc',
    "/* abc",
    "a + )",
    "var ( x",
    "if { else",
  ],
  start: [
    'package main\n\nimport (\n\t"fmt"\n\t"strings"\n)\n\ntype Point struct {\n\tX, Y int\n\tName string `json:"n"`\n}\n\nfunc (p *Point) Add(d int) {\n\tp.X += d\n}\n\nfunc main() {\n\tp := &Point{X: 1, Y: 2}\n\tp.Add(3)\n\tfmt.Println(strings.Repeat("-", p.X))\n}\n',
    '// shapes\ntype Shape interface {\n\tArea() float64\n}\n\nfunc total(shapes []Shape) (sum float64) {\n\tfor _, s := range shapes {\n\t\tsum += s.Area()\n\t}\n\treturn\n}\n\nfunc kind(v any) string {\n\tswitch t := v.(type) {\n\tcase int, bool:\n\t\treturn "plain"\n\tcase string:\n\t\treturn t\n\tdefault:\n\t\treturn ""\n\t}\n}\n',
    "func worker(id int, jobs <-chan int, out chan<- int) {\n\tdefer wg.Done()\n\tfor {\n\t\tselect {\n\t\tcase j, ok := <-jobs:\n\t\t\tif !ok {\n\t\t\t\treturn\n\t\t\t}\n\t\t\tout <- j * id\n\t\tcase <-quit:\n\t\t\treturn\n\t\t}\n\t}\n}\n",
    'const (\n\tA = iota\n\tB\n)\n\nvar scores = map[string]int{\n\t"a": 1,\n\t"b": 2,\n}\n\nfunc run() error {\n\ts := make([]int, 0, 10)\n\tfor i := 0; i < 10; i++ {\n\t\ts = append(s, i)\n\t}\n\tif v, ok := scores["a"]; ok && v > 0 {\n\t\tgo func() {\n\t\t\tprint(s[1:], s[:2])\n\t\t}()\n\t} else {\n\t\tpanic("no")\n\t}\n\treturn nil\n}\n',
    "",
  ],
  comment: "//",
  typed: [
    "(",
    ")",
    "{",
    "}",
    "[",
    "x",
    " ",
    ";",
    ",",
    ":",
    '"',
    "`",
    "g(1)",
    "z := 1",
    "func h() {}\n",
    "// c",
    "/* c */",
    "))",
    "if x {",
  ],
  program(rnd: Rnd): string {
    const name = () => pick(rnd, NAMES);
    const type = () => pick(rnd, TYPES);
    const atom = (): string =>
      pick(rnd, [
        String(int(rnd, 0, 99)),
        "1.5",
        '"s' + int(rnd, 0, 9) + '"',
        "true",
        "nil",
        "'c'",
        name(),
        name(),
        "p.n",
      ]);
    const expr = (d: number): string => {
      const r = rnd();
      if (d <= 0 || r < 0.5) return atom();
      if (r < 0.6)
        return `${expr(d - 1)} ${pick(rnd, ["+", "-", "*", "<", "==", "&&"])} ${atom()}`;
      if (r < 0.7)
        return `${pick(rnd, FNS)}(${Array.from({ length: int(rnd, 0, 3) }, () => expr(d - 1)).join(", ")})`;
      if (r < 0.74) return `len(${name()})`;
      if (r < 0.77) return `${name()}[${expr(d - 1)}]`;
      if (r < 0.8) return `${name()}[${pick(rnd, ["1:", ":2", "1:2", ":"])}]`;
      if (r < 0.83) return `[]int{${atom()}, ${atom()}}`;
      if (r < 0.86) return `map[string]int{"k": ${atom()}}`;
      if (r < 0.88) return `&P{x: ${expr(d - 1)}, y: ${atom()}}`;
      if (r < 0.9) return `make(chan int, ${int(rnd, 0, 3)})`;
      if (r < 0.92) return `func(v int) int { return v + ${atom()} }`;
      if (r < 0.94) return `-${name()}`;
      if (r < 0.96) return `<-${name()}`;
      if (r < 0.98) return `(${expr(d - 1)})`;
      return `${name()}.(int)`;
    };
    // (a condition: a composite literal's `{` would be read as the body's)
    const cond = (): string =>
      `${name()} ${pick(rnd, ["<", ">", "==", "!="])} ${atom()}`;
    const indent = (lines: string[]): string[] => lines.map((l) => "\t" + l);
    const statement = (d: number): string[] => {
      if (rnd() < 0.08) return pick(rnd, RARE_STATEMENTS).split("\n");
      const r = rnd();
      if (r < 0.12) return [`${name()} := ${expr(2)}`];
      if (r < 0.17)
        return [`var ${name()} ${type()}${rnd() < 0.4 ? " = " + atom() : ""}`];
      if (r < 0.24) return [`${name()} ${pick(rnd, ["=", "+="])} ${expr(2)}`];
      if (r < 0.28) return [`${name()}++`];
      if (r < 0.34) return [`fmt.Println(${expr(1)})`];
      if (r < 0.39) return [`${pick(rnd, FNS)}(${expr(1)})`];
      if (r < 0.43) return [`return ${expr(1)}`];
      if (r < 0.46) return [`ch <- ${expr(1)}`];
      if (r < 0.49) return [`defer ${pick(rnd, FNS)}()`];
      if (r < 0.52) return [`go ${pick(rnd, FNS)}(${atom()})`];
      if (r < 0.55 || d <= 0) return ["// note"];
      if (r < 0.67)
        return [
          `if ${rnd() < 0.2 ? "err := g(); " : ""}${cond()} {`,
          ...indent(body(d - 1)),
          ...(rnd() < 0.4 ? ["} else {", ...indent(body(d - 1)), "}"] : ["}"]),
        ];
      if (r < 0.76)
        return [
          pick(rnd, [
            `for i := 0; i < ${int(rnd, 1, 9)}; i++ {`,
            `for _, v := range ${name()} {`,
            `for ${cond()} {`,
            "for {",
          ]),
          ...indent(body(d - 1)),
          "}",
        ];
      if (r < 0.86)
        return [
          `switch ${rnd() < 0.7 ? name() + " " : ""}{`,
          `case ${atom()}, ${atom()}:`,
          ...indent(body(d - 1)),
          ...(rnd() < 0.5 ? ["default:", ...indent(body(d - 1))] : []),
          "}",
        ];
      if (r < 0.9)
        return [
          "select {",
          `case ${name()} := <-ch:`,
          ...indent(body(d - 1)),
          "case ch <- 1:",
          "}",
        ];
      if (r < 0.95) return ["go func() {", ...indent(body(d - 1)), "}()"];
      return ["{", ...indent(body(d - 1)), "}"];
    };
    const body = (d: number): string[] => {
      const out: string[] = [];
      for (let i = int(rnd, 0, 3); i > 0; i--) out.push(...statement(d));
      return out;
    };
    const top = (): string[] => {
      if (rnd() < 0.12) return pick(rnd, RARE_TOP).split("\n");
      const r = rnd();
      if (r < 0.08)
        return ["type P struct {", ...indent(["x int", "y " + type()]), "}"];
      if (r < 0.12)
        return [
          "type S interface {",
          ...indent(["Area() float64", `Name(n int) ${type()}`]),
          "}",
        ];
      if (r < 0.22) return [`const N = ${int(rnd, 0, 9)}`];
      if (r < 0.26)
        return ["var (", ...indent(["u int", `w = ${atom()}`]), ")"];
      const params = Array.from(
        { length: int(rnd, 0, 2) },
        (_, i) => `${NAMES[i]} ${type()}`
      ).join(", ");
      const result =
        rnd() < 0.3 ? " " + pick(rnd, ["int", "(int, error)"]) : "";
      const receiver = r < 0.36 ? "(p *P) " : "";
      return [
        `func ${receiver}${pick(rnd, FNS)}(${params})${result} {`,
        ...indent(body(2)),
        "}",
      ];
    };
    const out: string[] = rnd() < 0.3 ? ["package main", ""] : [];
    // (imports come before everything else)
    if (rnd() < 0.15) out.push('import "fmt"');
    else if (rnd() < 0.1)
      out.push("import (", ...indent(['"os"', 'm "math"']), ")");
    for (let i = int(rnd, 1, 5); i > 0; i--) {
      if (rnd() < 0.2) out.push(`// ${pick(rnd, ["note", "TODO", "a b c"])}`);
      out.push(...top());
      if (rnd() < 0.25) out.push("");
    }
    return out.join("\n") + (rnd() < 0.7 ? "\n" : "");
  },
};
