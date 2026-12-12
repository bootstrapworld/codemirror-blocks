// java for the soak runner of @bootstrapworld/cm6-blocks (`npm run soak`)
import type { SoakLanguage } from "../../cm6-blocks/spec/soak-language";
import { int, pick, type Rnd } from "../../cm6-blocks/spec/soak-random";

const NAMES = ["a", "b", "total", "item", "x"];
const FNS = ["f", "g", "run", "step"];
const TYPES = [
  "int",
  "double",
  "boolean",
  "String",
  "int[]",
  "ArrayList<Integer>",
  "List<List<String>>",
];

// (forms of the constructs sample that the generator below does not make)
const RARE_TOP = [
  "/** a tour of the forms */\npublic interface Shape extends Comparable<Shape> {\n    int SIDES = 4;\n    double area();\n}",
  "/* note */",
];
const RARE_MEMBERS = [
  "protected static final int LIMIT = 8, OTHER[] = {1, 2};",
  "static {\n    init();\n}",
  "public P(int x, String... rest) {\n    super();\n    this.x = x;\n}",
];
const RARE_STATEMENTS = [
  "try (Scanner in = new Scanner(file)) {\n    in.next();\n} catch (IOException | RuntimeException e) {\n    throw e;\n}",
  "names.sort((p, q) -> p.compareTo(q));",
  "names.forEach(System.out::println);",
  "if (o instanceof String t && t.length() > 0) {\n    total++;\n}",
  'assert t != null : "no text";',
  "outer: for (;;) {\n    break outer;\n}",
  "synchronized (this) {\n    x += 1;\n}",
  "/* note */",
];

export const soak: SoakLanguage = {
  snippets: [
    "x",
    "42",
    '"s"',
    "true",
    "f(1)",
    "a + b",
    "int y = 1;",
    "return x;",
    "void g() {}",
    "new int[3]",
    "if (a) { b(); }",
    "x++;",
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
    "'c'",
    "//c\n",
    "/*c*/",
    "->",
    "int ",
    ".y",
    ":",
    ">>",
    "else ",
  ],
  broken: [
    "void f( {",
    "int x = ;",
    "}",
    "switch (x) {",
    '"abc',
    "/* abc",
    "a + )",
    "class { x }",
    "if { else",
  ],
  start: [
    "import java.util.*;\n\npublic class Point {\n    private int x;\n    private int y;\n\n    public Point(int x, int y) {\n        this.x = x;\n        this.y = y;\n    }\n\n    public static void main(String[] args) {\n        Point p = new Point(1, 2);\n        p.x += 3;\n        System.out.println(p.x);\n    }\n}\n",
    "// shapes\ninterface Shape {\n    double area();\n}\n\nclass Square implements Shape {\n    double side;\n\n    public double area() {\n        return side * side;\n    }\n}\n",
    "class Util {\n    static <T extends Comparable<T>> T largest(ArrayList<T> list) {\n        T best = list.get(0);\n        for (T item : list) {\n            if (item.compareTo(best) > 0) {\n                best = item;\n            } else if (item == null) continue;\n        }\n        return best;\n    }\n}\n",
    'class Run {\n    int[][] grid = new int[3][4];\n\n    void go(int n) throws Exception {\n        switch (n) {\n            case 1:\n            case 2:\n                n++;\n                break;\n            default:\n                n = -n;\n        }\n        try {\n            do {\n                n--;\n            } while (n > 0);\n        } catch (Exception e) {\n            throw e;\n        } finally {\n            n = 0;\n        }\n        String s = n > 0 ? "a" : "b";\n        Runnable r = () -> go(1);\n    }\n}\n\nenum Color {\n    RED,\n    GREEN;\n}\n',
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
    "'c'",
    '"',
    "g(1)",
    "int z = 1;",
    "void h() {}\n",
    "// c",
    "/* c */",
    "))",
    "if (x) {",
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
        "'c'",
        "null",
        name(),
        name(),
        "this.n",
        "new ArrayList<>()",
      ]);
    const expr = (d: number): string => {
      const r = rnd();
      if (d <= 0 || r < 0.5) return atom();
      if (r < 0.6)
        return `${expr(d - 1)} ${pick(rnd, ["+", "-", "*", "<", "==", "&&"])} ${atom()}`;
      if (r < 0.68)
        return `${pick(rnd, FNS)}(${Array.from({ length: int(rnd, 0, 3) }, () => expr(d - 1)).join(", ")})`;
      if (r < 0.73) return `${name()}.size()`;
      if (r < 0.77) return `${name()}[${expr(d - 1)}]`;
      if (r < 0.8) return `new int[] {${atom()}, ${atom()}}`;
      if (r < 0.83) return `new P(${atom()}, ${atom()})`;
      if (r < 0.86) return `(${expr(d - 1)})`;
      if (r < 0.88) return `!${name()}`;
      if (r < 0.9) return `(int) ${name()}`;
      if (r < 0.92) return `v -> v + ${atom()}`;
      if (r < 0.94) return `${name()} instanceof String`;
      if (r < 0.97) return `${name()} ? ${atom()} : ${atom()}`;
      return `${name()}.length`;
    };
    const indent = (lines: string[]): string[] => lines.map((l) => "    " + l);
    /** a value that can stand where a condition or an argument does */
    const value = (d: number) => expr(d).replace(/^v -> .*/, "x");
    const statement = (d: number): string[] => {
      if (rnd() < 0.09) return pick(rnd, RARE_STATEMENTS).split("\n");
      const r = rnd();
      if (r < 0.2)
        return [
          `${type()} ${name()}${rnd() < 0.2 ? ", " + pick(rnd, NAMES) : ""}${rnd() < 0.8 ? " = " + expr(2) : ""};`,
        ];
      if (r < 0.3) return [`${name()} ${pick(rnd, ["=", "+="])} ${expr(2)};`];
      if (r < 0.37) return [`System.out.println(${value(1)});`];
      if (r < 0.44) return [`${pick(rnd, FNS)}(${value(1)});`];
      if (r < 0.48) return [`${name()}${pick(rnd, ["++", "--"])};`];
      if (r < 0.52) return [`return ${value(1)};`];
      if (r < 0.55 || d <= 0) return ["// note"];
      if (r < 0.66)
        return [
          `if (${value(1)}) {`,
          ...indent(body(d - 1)),
          ...(rnd() < 0.4 ? ["} else {", ...indent(body(d - 1)), "}"] : ["}"]),
        ];
      if (r < 0.72)
        return [
          `for (int i = 0; i < ${int(rnd, 1, 9)}; i++) {`,
          ...indent(body(d - 1)),
          "}",
        ];
      if (r < 0.76)
        return [
          `for (${type()} ${name()} : ${name()}) {`,
          ...indent(body(d - 1)),
          "}",
        ];
      if (r < 0.8)
        return [`while (${name()} < 3) {`, ...indent(body(d - 1)), "}"];
      if (r < 0.83)
        return ["do {", ...indent(body(d - 1)), `} while (${value(1)});`];
      if (r < 0.9)
        return [
          `switch (${name()}) {`,
          ...indent(
            rnd() < 0.6
              ? [
                  "case 0:",
                  ...indent(body(d - 1)),
                  ...indent(["break;"]),
                  "default:",
                  ...indent(body(d - 1)),
                ]
              : [
                  `case 1, 2 -> ${pick(rnd, FNS)}();`,
                  "default -> {",
                  ...indent(body(d - 1)),
                  "}",
                ]
          ),
          "}",
        ];
      if (r < 0.95)
        return [
          "try {",
          ...indent(body(d - 1)),
          "} catch (Exception e) {",
          ...indent(body(d - 1)),
          ...(rnd() < 0.3 ? ["} finally {", ...indent(body(d - 1))] : []),
          "}",
        ];
      return ["{", ...indent(body(d - 1)), "}"];
    };
    const body = (d: number): string[] => {
      const out: string[] = [];
      for (let i = int(rnd, 0, 3); i > 0; i--) out.push(...statement(d));
      return out;
    };
    const member = (): string[] => {
      if (rnd() < 0.12) return pick(rnd, RARE_MEMBERS).split("\n");
      const r = rnd();
      const mod = () => pick(rnd, ["", "public ", "private ", "static "]);
      if (r < 0.25)
        return [
          `${mod()}${type()} ${name()}${rnd() < 0.4 ? " = " + value(1) : ""};`,
        ];
      const params = Array.from(
        { length: int(rnd, 0, 2) },
        (_, i) => `${type()} ${NAMES[i]}`
      ).join(", ");
      if (r < 0.32) return [`P(${params}) {`, ...indent(body(1)), "}"];
      const head = `${mod()}${rnd() < 0.5 ? "void" : type()} ${pick(rnd, FNS)}(${params})`;
      if (r < 0.37) return [`abstract ${head};`];
      return [
        ...(rnd() < 0.1 ? ["@Override"] : []),
        `${head} {`,
        ...indent(body(2)),
        "}",
      ];
    };
    const members = (): string[] => {
      const out: string[] = [];
      for (let i = int(rnd, 0, 3); i > 0; i--) {
        if (rnd() < 0.2) out.push(`// ${pick(rnd, ["note", "TODO", "a b c"])}`);
        out.push(...member());
        if (rnd() < 0.25) out.push("");
      }
      return out;
    };
    const top = (): string[] => {
      if (rnd() < 0.1) return pick(rnd, RARE_TOP).split("\n");
      const r = rnd();
      if (r < 0.1) return ["import java.util.ArrayList;"];
      if (r < 0.18) return ["enum E {", ...indent(["A,", "B;"]), "}"];
      if (r < 0.26) return ["interface I {", ...indent(["int f(int a);"]), "}"];
      return [
        `${pick(rnd, ["", "public "])}class P${pick(rnd, ["", " extends Q", " implements I, J", "<T>"])} {`,
        ...indent(members()),
        "}",
      ];
    };
    // (a package comes before everything else)
    const out: string[] = rnd() < 0.15 ? ["package school.demo;", ""] : [];
    for (let i = int(rnd, 1, 4); i > 0; i--) {
      if (rnd() < 0.2) out.push(`// ${pick(rnd, ["note", "TODO", "a b c"])}`);
      out.push(...top());
      if (rnd() < 0.25) out.push("");
    }
    return out.join("\n") + (rnd() < 0.7 ? "\n" : "");
  },
};
