// C++ for the soak runner of @bootstrapworld/cm6-blocks (`npm run soak`)
import type { SoakLanguage } from "../../cm6-blocks/spec/soak-language";
import { int, pick, type Rnd } from "../../cm6-blocks/spec/soak-random";

const NAMES = ["a", "b", "total", "item", "x"];
const FNS = ["f", "g", "run", "step"];
const TYPES = ["int", "double", "string", "vector<int>", "std::string", "auto"];

// (forms of the constructs sample that the generator below does not make)
const RARE_TOP = [
  "/* a tour of the forms */",
  "#ifndef QUIET\n#endif",
  "typedef unsigned long long Big;",
  "class Shape {\npublic:\n    virtual ~Shape() {}\n    static int count;\n    friend std::ostream& operator<<(std::ostream& os, const Shape& s);\n};",
  "class Square : public Shape {\npublic:\n    double area() const override { return side; }\n};",
];
const RARE_STATEMENTS = [
  "bool done = false;",
  'std::cout << x << "\\n";',
  "for (int i = 0; i < 3; ++i) {\n    if (i == 1) continue;\n}",
  "b = sizeof(int);",
  "b = (int) PI;",
  "int* many = new int[LIMIT];",
  "delete[] many;",
  "/* note */",
];

export const soak: SoakLanguage = {
  snippets: [
    "x",
    "42",
    '"s"',
    "'c'",
    "true",
    "f(1)",
    "a + b",
    "int y = 1;",
    "return x;",
    "void g() {}",
    "cout << x << endl;",
    "#include <vector>",
    "if (a) { b(); }",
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
    "<<",
    "int ",
    ".y",
    "::",
    "<",
    ">",
    "#",
  ],
  broken: [
    "void f( {",
    "int x = ;",
    "}",
    "switch (x) {",
    '"abc',
    "/* abc",
    "a + )",
    "class { int }",
    "if ( { else",
    "#include",
  ],
  start: [
    '#include <iostream>\n#include <vector>\n#define N 10\nusing namespace std;\n\nint main() {\n    vector<int> v;\n    for (int i = 0; i < N; i++) {\n        v.push_back(i);\n    }\n    int total = 0;\n    for (const auto& x : v) total += x;\n    cout << "total " << total << endl;\n    return 0;\n}\n',
    "// shapes\nclass Shape {\npublic:\n    Shape(double s) : side(s) {}\n    virtual double area() const { return side * side; }\nprivate:\n    double side;\n};\n\nstruct Point {\n    int x = 0;\n    int y;\n};\n",
    "enum class Color { Red, Green = 2 };\n\nnamespace util {\ntemplate <typename T>\nT biggest(T a, T b) {\n    return a > b ? a : b;\n}\n}\n",
    "void run(int* p, int& r, const std::string& s) {\n    int a[3] = {1, 2, 3};\n    switch (r) {\n    case 1:\n        break;\n    default:\n        r = *p + a[0];\n    }\n    while (r > 0) { r--; }\n    do { ++r; } while (r < 3);\n    if (s.size() > 0) {\n        delete p;\n    } else if (!p) {\n        throw std::runtime_error(s);\n    }\n    int n, m;\n    std::cin >> n >> m;\n}\n",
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
    "<<",
    "#include <a>",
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
        name(),
        name(),
        "this->n",
        "nullptr",
        "std::endl",
      ]);
    const expr = (d: number): string => {
      const r = rnd();
      if (d <= 0 || r < 0.5) return atom();
      if (r < 0.6)
        return `${expr(d - 1)} ${pick(rnd, ["+", "-", "*", "<", "==", "&&"])} ${atom()}`;
      if (r < 0.68)
        return `${pick(rnd, FNS)}(${Array.from({ length: int(rnd, 0, 3) }, () => expr(d - 1)).join(", ")})`;
      if (r < 0.72) return `${name()}.size()`;
      if (r < 0.76) return `${name()}[${atom()}]`;
      if (r < 0.79) return `(${expr(d - 1)})`;
      if (r < 0.82) return `${name()}->next`;
      if (r < 0.85) return `${pick(rnd, ["!", "-", "*", "&"])}${name()}`;
      if (r < 0.88) return `static_cast<int>(${atom()})`;
      if (r < 0.91) return `new Node(${atom()})`;
      if (r < 0.94) return `[&](int v) { return v + ${atom()}; }`;
      if (r < 0.97) return `${name()} ? ${atom()} : ${atom()}`;
      return `${name()}++`;
    };
    const indent = (lines: string[]): string[] => lines.map((l) => "    " + l);
    const statement = (d: number): string[] => {
      if (rnd() < 0.09) return pick(rnd, RARE_STATEMENTS).split("\n");
      const r = rnd();
      if (r < 0.18)
        return [
          `${pick(rnd, ["", "const "])}${type()} ${name()}${rnd() < 0.8 ? " = " + expr(2) : ""};`,
        ];
      if (r < 0.22)
        return [
          pick(rnd, [
            "int a, b = 2;",
            "int v[3] = {1, 2};",
            "vector<int> w{1, 2};",
            "Dog d(1, x);",
            "int* p = &x;",
          ]),
        ];
      if (r < 0.3) return [`${name()} ${pick(rnd, ["=", "+="])} ${expr(2)};`];
      if (r < 0.33) return [`*${name()} ${pick(rnd, ["=", "+="])} ${expr(1)};`];
      if (r < 0.38) return [`cout << ${atom()} << ${atom()} << endl;`];
      if (r < 0.4) return [`cin >> ${name()} >> ${name()};`];
      if (r < 0.45) return [`${pick(rnd, FNS)}(${expr(1)});`];
      if (r < 0.5) return [`return ${expr(1)};`];
      if (r < 0.54 || d <= 0) return ["// note"];
      if (r < 0.66)
        return [
          `if (${expr(1)}) {`,
          ...indent(body(d - 1)),
          ...(rnd() < 0.4 ? ["} else {", ...indent(body(d - 1)), "}"] : ["}"]),
        ];
      if (r < 0.74)
        return [
          rnd() < 0.6
            ? `for (int i = 0; i < ${int(rnd, 1, 9)}; i++) {`
            : `for (auto& e : ${name()}) {`,
          ...indent(body(d - 1)),
          "}",
        ];
      if (r < 0.8)
        return [`while (${name()} < 3) {`, ...indent(body(d - 1)), "}"];
      // (in braces: the grammar reads no range-based `for` right after a `case`)
      if (r < 0.9)
        return [
          `switch (${name()}) {`,
          "case 1: {",
          ...indent([...body(d - 1), "break;"]),
          "}",
          "default:",
          ...indent(["break;"]),
          "}",
        ];
      if (r < 0.95)
        return [
          "try {",
          ...indent(body(d - 1)),
          "} catch (const std::exception& e) {",
          "}",
        ];
      return ["do {", ...indent(body(d - 1)), `} while (${name()});`];
    };
    const body = (d: number): string[] => {
      const out: string[] = [];
      for (let i = int(rnd, 0, 3); i > 0; i--) out.push(...statement(d));
      return out;
    };
    const top = (): string[] => {
      if (rnd() < 0.14) return pick(rnd, RARE_TOP).split("\n");
      const r = rnd();
      if (r < 0.08)
        return ["struct P {", ...indent(["int x;", type() + " y = 0;"]), "};"];
      if (r < 0.16)
        return [
          "class C : public B {",
          "public:",
          ...indent([
            "C(int v) : x(v) {}",
            "int get() const { return x; }",
            "virtual void draw() = 0;",
          ]),
          "private:",
          ...indent(["int x;"]),
          "};",
        ];
      if (r < 0.2) return ["enum E { A, B = 2 };"];
      if (r < 0.26)
        return [
          pick(rnd, [
            "#include <iostream>",
            '#include "a.h"',
            "#define N 10",
            "#define SQ(x) ((x) * (x))",
            "#pragma once",
            "using namespace std;",
            "using Name = std::string;",
          ]),
        ];
      const params = Array.from(
        { length: int(rnd, 0, 2) },
        (_, i) => `${pick(rnd, ["int", "const string&", "T"])} ${NAMES[i]}`
      ).join(", ");
      const fn = [
        `${pick(rnd, ["void", "int", "T", "int*"])} ${pick(rnd, FNS)}(${params}) {`,
        ...indent(body(2)),
        "}",
      ];
      if (r < 0.32) return ["template <typename T>", ...fn];
      if (r < 0.36) return ["namespace util {", ...fn, "}"];
      return fn;
    };
    const out: string[] = [];
    for (let i = int(rnd, 1, 5); i > 0; i--) {
      if (rnd() < 0.2) out.push(`// ${pick(rnd, ["note", "TODO", "a b c"])}`);
      out.push(...top());
      if (rnd() < 0.25) out.push("");
    }
    const text = out.join("\n");
    // (a directive ends with its line)
    return text + (rnd() < 0.7 || /#[^\n]*$/.test(text) ? "\n" : "");
  },
};
