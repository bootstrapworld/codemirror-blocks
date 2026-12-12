// C# for the soak runner of @bootstrapworld/cm6-blocks (`npm run soak`)
import type { SoakLanguage } from "../../cm6-blocks/spec/soak-language";
import { int, pick, type Rnd } from "../../cm6-blocks/spec/soak-random";

const NAMES = ["a", "b", "total", "item", "speed"];
const FNS = ["F", "G", "Run", "Jump"];
const TYPES = [
  "int",
  "float",
  "bool",
  "string",
  "int[]",
  "int?",
  "Vector3",
  "List<int>",
  "List<List<string>>",
];

// (forms of the constructs sample that the generator below does not make)
const RARE_TOP = [
  "/* a tour of the forms */",
  "using System.Collections.Generic;",
  "using static System.Math;",
  "using Vec = UnityEngine.Vector3;",
  "namespace School.Demo\n{\n    public struct Point\n    {\n        public int x;\n    }\n}",
  "delegate void Handler(int code);",
];
const RARE_MEMBERS = [
  "public const int Limit = 8;",
  "public static event Action<int> Scored;",
  "public Base(int x) : base()\n{\n    Score = x;\n}",
  "#region methods\nvoid F() {}\n#endregion",
  "public virtual double Area() => 0.0;",
  'public override string ToString()\n{\n    return $"{Name}: {Score:N0}";\n}',
  "async Task Wait(int ms = 100, params int[] rest)\n{\n    await Task.Delay(ms);\n}",
  "void Run(ref int count)\n{\n    count++;\n}",
];
const RARE_STATEMENTS = [
  "switch (s)\n{\n    case State.Jump when count > 1:\n        break;\n    case Enemy e:\n        break;\n}",
  'var word = count switch\n{\n    1 => "one",\n    _ => "many",\n};',
  "Check(out var r, ref count, retry: true);",
  "try\n{\n    Close();\n}\ncatch (ArgumentException e) when (count > 0)\n{\n    throw;\n}",
  "using (var reader = new StreamReader(path))\n{\n    reader.ReadLine();\n}",
  "lock (this)\n{\n    count++;\n}",
  "list.Sort((p, q) => p.CompareTo(q));",
  "var kind = typeof(Rigidbody);",
  "var zero = default(int);",
  "bool ok = o is not null && o is Player p;",
  'word ??= "none";',
  "/* note */",
];

export const soak: SoakLanguage = {
  snippets: [
    "x",
    "42",
    '"s"',
    "true",
    "F(1)",
    "a + b",
    "int y = 1;",
    "return x;",
    "void G() {}",
    "new int[3]",
    "if (a) { B(); }",
    "x++;",
    "public int N { get; set; }",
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
    "=>",
    "int ",
    ".y",
    ":",
    ">>",
    "else ",
  ],
  broken: [
    "void F( {",
    "int x = ;",
    "}",
    "switch (x) {",
    '"abc',
    "/* abc",
    "a + )",
    "class { x }",
    "if { else",
    '$"{x',
  ],
  start: [
    'using UnityEngine;\n\npublic class Point : MonoBehaviour\n{\n    private int x;\n    public float speed = 5f;\n\n    public Point(int x)\n    {\n        this.x = x;\n    }\n\n    void Update()\n    {\n        var p = new Point(1);\n        p.x += 3;\n        Debug.Log($"{p.x}");\n    }\n}\n',
    "// shapes\ninterface IShape\n{\n    double Area();\n}\n\nclass Square : IShape\n{\n    public double Side { get; set; }\n\n    public double Area() => Side * Side;\n}\n",
    "class Util\n{\n    static T Largest<T>(List<T> list) where T : IComparable\n    {\n        T best = list[0];\n        foreach (T item in list)\n        {\n            if (item.CompareTo(best) > 0)\n            {\n                best = item;\n            }\n            else if (item == null) continue;\n        }\n        return best;\n    }\n}\n",
    'class Run : MonoBehaviour\n{\n    int[,] grid = new int[3, 4];\n\n    IEnumerator Go(int n)\n    {\n        switch (n)\n        {\n            case 1:\n            case 2:\n                n++;\n                break;\n            default:\n                n = -n;\n                break;\n        }\n        try\n        {\n            do\n            {\n                n--;\n            } while (n > 0);\n        }\n        catch (Exception e)\n        {\n            throw;\n        }\n        finally\n        {\n            n = 0;\n        }\n        string s = n > 0 ? "a" : "b";\n        button.onClick.AddListener(() => Go(1));\n        yield return null;\n    }\n}\n\nenum Color\n{\n    Red,\n    Green,\n}\n',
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
    "G(1)",
    "int z = 1;",
    "void H() {}\n",
    "// c",
    "/* c */",
    "))",
    "if (x) {",
    "[SerializeField] ",
    "#if X\n",
  ],
  program(rnd: Rnd): string {
    const name = () => pick(rnd, NAMES);
    const type = () => pick(rnd, TYPES);
    const atom = (): string =>
      pick(rnd, [
        String(int(rnd, 0, 99)),
        "1.5f",
        '"s' + int(rnd, 0, 9) + '"',
        '$"n {a}"',
        "true",
        "'c'",
        "null",
        name(),
        name(),
        "this.n",
        "new List<int>()",
        "Vector3.zero",
      ]);
    const expr = (d: number): string => {
      const r = rnd();
      if (d <= 0 || r < 0.48) return atom();
      if (r < 0.58)
        return `${expr(d - 1)} ${pick(rnd, ["+", "-", "*", "<", "==", "&&", "??"])} ${atom()}`;
      if (r < 0.66)
        return `${pick(rnd, FNS)}(${Array.from({ length: int(rnd, 0, 3) }, () => expr(d - 1)).join(", ")})`;
      if (r < 0.7) return `${name()}.Count`;
      if (r < 0.73) return `${name()}?.Length`;
      if (r < 0.76) return `${name()}[${expr(d - 1)}]`;
      if (r < 0.79) return `new[] { ${atom()}, ${atom()} }`;
      if (r < 0.82) return `new P(${atom()}, ${atom()})`;
      if (r < 0.84) return `new P { X = ${atom()} }`;
      if (r < 0.86) return `(${expr(d - 1)})`;
      if (r < 0.88) return `!${name()}`;
      if (r < 0.9) return `(int)${name()}`;
      if (r < 0.91) return `v => v + ${atom()}`;
      if (r < 0.93) return `(${name()} is Enemy)`;
      if (r < 0.94) return `(${name()} as Enemy)`;
      if (r < 0.97) return `${name()} ? ${atom()} : ${atom()}`;
      return `GetComponent<Rigidbody>()`;
    };
    const indent = (lines: string[]): string[] => lines.map((l) => "    " + l);
    /** a value that can stand where a condition or an argument does */
    const value = (d: number) => expr(d).replace(/^v => .*/, "x");
    const statement = (d: number): string[] => {
      if (rnd() < 0.12) return pick(rnd, RARE_STATEMENTS).split("\n");
      const r = rnd();
      if (r < 0.2)
        return [
          `${rnd() < 0.3 ? "var" : type()} ${name()}${rnd() < 0.2 ? " = 1, " + pick(rnd, NAMES) : ""}${rnd() < 0.8 ? " = " + expr(2) : ""};`,
        ];
      if (r < 0.3) return [`${name()} ${pick(rnd, ["=", "+="])} ${expr(2)};`];
      if (r < 0.37) return [`Debug.Log(${value(1)});`];
      if (r < 0.44) return [`${pick(rnd, FNS)}(${value(1)});`];
      if (r < 0.48) return [`${name()}${pick(rnd, ["++", "--"])};`];
      if (r < 0.51) return [`return ${value(1)};`];
      if (r < 0.53) return ["yield return null;"];
      if (r < 0.56 || d <= 0) return ["// note"];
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
      if (r < 0.77)
        return [
          `foreach (${rnd() < 0.5 ? "var" : type()} ${name()} in ${name()}) {`,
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
          ...indent([
            "case 0:",
            ...indent(body(d - 1)),
            ...indent(["break;"]),
            "default:",
            ...indent(body(d - 1)),
            ...indent(["break;"]),
          ]),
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
      if (rnd() < 0.18) return pick(rnd, RARE_MEMBERS).split("\n");
      const r = rnd();
      const mod = () =>
        pick(rnd, ["", "public ", "private ", "static ", "[SerializeField] "]);
      if (r < 0.22)
        return [
          `${mod()}${type()} ${name()}${rnd() < 0.4 ? " = " + value(1) : ""};`,
        ];
      if (r < 0.28) return [`public ${type()} ${name()} { get; private set; }`];
      if (r < 0.31) return [`public ${type()} ${name()} => ${value(1)};`];
      const params = Array.from(
        { length: int(rnd, 0, 2) },
        (_, i) => `${type()} ${NAMES[i]}`
      ).join(", ");
      if (r < 0.37) return [`P(${params}) {`, ...indent(body(1)), "}"];
      const head = `${mod()}${rnd() < 0.5 ? "void" : type()} ${pick(rnd, FNS)}(${params})`;
      if (r < 0.41)
        return [`abstract ${head.replace("[SerializeField] ", "")};`];
      if (r < 0.45) return [`${head} => ${value(1)};`];
      return [`${head} {`, ...indent(body(2)), "}"];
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
      if (rnd() < 0.15) return pick(rnd, RARE_TOP).split("\n");
      const r = rnd();
      if (r < 0.1) return ["using UnityEngine;"];
      if (r < 0.18) return ["enum E {", ...indent(["A,", "B,"]), "}"];
      if (r < 0.26) return ["interface I {", ...indent(["int F(int a);"]), "}"];
      if (r < 0.32) return ["namespace N {", ...indent(["class C {}"]), "}"];
      return [
        `${pick(rnd, ["", "public "])}class P${pick(rnd, ["", " : MonoBehaviour", " : Q, I", "<T>"])} {`,
        ...indent(members()),
        "}",
      ];
    };
    const out: string[] = [];
    for (let i = int(rnd, 1, 4); i > 0; i--) {
      if (rnd() < 0.2) out.push(`// ${pick(rnd, ["note", "TODO", "a b c"])}`);
      out.push(...top());
      if (rnd() < 0.25) out.push("");
    }
    return out.join("\n") + (rnd() < 0.7 ? "\n" : "");
  },
};
