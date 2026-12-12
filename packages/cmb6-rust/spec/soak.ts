// rust for the soak runner of @bootstrapworld/cm6-blocks (`npm run soak`)
import type { SoakLanguage } from "../../cm6-blocks/spec/soak-language";
import { int, pick, type Rnd } from "../../cm6-blocks/spec/soak-random";

const NAMES = ["a", "b", "total", "item", "x"];
const FNS = ["f", "g", "run", "step"];
const TYPES = ["i32", "u8", "String", "Vec<i32>", "&str", "(i32, bool)"];

// (forms of the constructs sample that the generator below does not make)
const RARE_TOP = [
  "use std::collections::{HashMap, HashSet as Set};",
  "use super::*;",
  "use crate::shapes::Shape;",
  "static mut COUNT: u32 = 0;",
  "type Table<T> = HashMap<String, T>;",
  "pub(crate) struct Pair(i32, pub String);",
  "trait Area: Clone {\n    fn area(&self) -> f64;\n}",
  "fn longest<'a>(a: &'a str, b: &'a str) -> &'a str {\n    a\n}",
  "async fn fetch(url: &str) -> Result<String, Error> {\n    let body = get(url).await?;\n    Ok(body)\n}",
];
const RARE_STATEMENTS = [
  "'outer: for (i, s) in items.iter().enumerate() {\n    break 'outer;\n}",
  "let q = Point { x: 5, ..origin };",
  "let grid = [[0u8; 4]; 2];",
  "let v: Vec<_> = (0..N).map(|n| n * n).collect();",
  "unsafe {\n    COUNT += 1;\n}",
  "if let Shape::Rect { w, h } = s {\n    total += w * h;\n}",
  "match *self {\n    Shape::Rect { w, .. } => w,\n    Shape::Circle(_) => 0.0,\n    _ => (a + b) * 2.0,\n}",
  "let x = async { get().await };",
];

export const soak: SoakLanguage = {
  snippets: [
    "x",
    "42",
    '"s"',
    "true",
    "f(1)",
    "a + b",
    "let y = 1;",
    "return x;",
    "fn g() {}",
    "vec![1, 2]",
    "if a { b() }",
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
    "'a",
    "//c\n",
    "/*c*/",
    "=>",
    "let ",
    ".y",
    "::",
  ],
  broken: [
    "fn f( {",
    "let x = ;",
    "}",
    "match x {",
    '"abc',
    "/* abc",
    "a + )",
    "struct { x }",
    "if { else",
  ],
  start: [
    'use std::fmt;\n\n#[derive(Debug)]\nstruct Point {\n    x: i32,\n    y: i32,\n}\n\nfn main() {\n    let mut p = Point { x: 1, y: 2 };\n    p.x += 3;\n    println!("{}", p.x);\n}\n',
    "// shapes\nenum Shape {\n    Empty,\n    Square(f64),\n}\n\nimpl Shape {\n    fn area(&self) -> f64 {\n        match self {\n            Shape::Empty => 0.0,\n            Shape::Square(s) if *s > 0.0 => s * s,\n            _ => 0.0,\n        }\n    }\n}\n",
    "trait Named {\n    fn name(&self) -> String;\n}\n\nmod util {\n    pub fn clamp<T: Ord>(v: T, lo: T, hi: T) -> T {\n        if v < lo {\n            lo\n        } else if v > hi {\n            hi\n        } else {\n            v\n        }\n    }\n}\n",
    "const N: usize = 4;\nfn run(items: &[u8]) -> Option<u8> {\n    let mut best = None;\n    for (i, x) in items.iter().enumerate() {\n        while i > N {\n            break;\n        }\n        best = Some(*x);\n    }\n    let Some(b) = best else { return None; };\n    let f = |n| n + b;\n    Some(f(1)?)\n}\n",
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
    "'a",
    '"',
    "g(1)",
    "let z = 1;",
    "fn h() {}\n",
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
        "'c'",
        name(),
        name(),
        "self.n",
        "Vec::new()",
      ]);
    const expr = (d: number): string => {
      const r = rnd();
      if (d <= 0 || r < 0.5) return atom();
      if (r < 0.6)
        return `${expr(d - 1)} ${pick(rnd, ["+", "-", "*", "<", "==", "&&"])} ${atom()}`;
      if (r < 0.68)
        return `${pick(rnd, FNS)}(${Array.from({ length: int(rnd, 0, 3) }, () => expr(d - 1)).join(", ")})`;
      if (r < 0.72) return `${name()}.len()`;
      if (r < 0.75) return `${name()}[${expr(d - 1)}]`;
      if (r < 0.79) return `vec![${atom()}, ${atom()}]`;
      if (r < 0.82) return `(${atom()}, ${atom()})`;
      if (r < 0.85) return `&${pick(rnd, ["", "mut "])}${name()}`;
      if (r < 0.87) return `${atom()} as i64`;
      if (r < 0.9) return `|v| v + ${atom()}`;
      if (r < 0.93) return `P { x: ${expr(d - 1)}, y: ${atom()} }`;
      if (r < 0.96) return `if ${name()} { ${atom()} } else { ${atom()} }`;
      return `${name()}?`;
    };
    const indent = (lines: string[]): string[] => lines.map((l) => "    " + l);
    const statement = (d: number): string[] => {
      if (rnd() < 0.08) return pick(rnd, RARE_STATEMENTS).split("\n");
      const r = rnd();
      if (r < 0.2)
        return [
          `let ${pick(rnd, ["", "mut "])}${name()}${rnd() < 0.3 ? ": " + type() : ""} = ${expr(2)};`,
        ];
      if (r < 0.3) return [`${name()} ${pick(rnd, ["=", "+="])} ${expr(2)};`];
      if (r < 0.38) return [`println!("{}", ${expr(1)});`];
      if (r < 0.45) return [`${pick(rnd, FNS)}(${expr(1)});`];
      if (r < 0.5) return [`return ${expr(1)};`];
      if (r < 0.54 || d <= 0) return ["// note"];
      if (r < 0.66)
        return [
          `if ${expr(1).replace(/^(P \{|if |\|).*/, "x")} {`,
          ...indent(body(d - 1)),
          ...(rnd() < 0.4 ? ["} else {", ...indent(body(d - 1)), "}"] : ["}"]),
        ];
      if (r < 0.74)
        return [
          `for ${name()} in 0..${int(rnd, 1, 9)} {`,
          ...indent(body(d - 1)),
          "}",
        ];
      if (r < 0.8)
        return [`while ${name()} < 3 {`, ...indent(body(d - 1)), "}"];
      if (r < 0.9)
        return [
          `match ${name()} {`,
          ...indent([
            `0 => ${expr(1)},`,
            ...(rnd() < 0.5 ? ["1 | 2 => {", ...indent(body(d - 1)), "}"] : []),
            `_ => ${atom()}${rnd() < 0.8 ? "," : ""}`,
          ]),
          "}",
        ];
      return ["loop {", ...indent([...body(d - 1, false), "break;"]), "}"];
    };
    const body = (d: number, tail = true): string[] => {
      const out: string[] = [];
      for (let i = int(rnd, 0, 3); i > 0; i--) out.push(...statement(d));
      if (tail && rnd() < 0.25) out.push(expr(1).replace(/^(if |\|).*/, "x"));
      return out;
    };
    const top = (): string[] => {
      if (rnd() < 0.15) return pick(rnd, RARE_TOP).split("\n");
      const r = rnd();
      if (r < 0.1)
        return [
          "struct P {",
          ...indent(["x: i32,", "y: " + type() + ","]),
          "}",
        ];
      if (r < 0.15)
        return ["enum E {", ...indent(["A,", `B(${type()}),`]), "}"];
      if (r < 0.2) return ["use std::collections::HashMap;"];
      if (r < 0.24) return [`const N: i32 = ${int(rnd, 0, 9)};`];
      const params = Array.from(
        { length: int(rnd, 0, 2) },
        (_, i) => `${NAMES[i]}: ${type()}`
      ).join(", ");
      const fn = [
        `fn ${pick(rnd, FNS)}(${params})${rnd() < 0.3 ? " -> " + type() : ""} {`,
        ...indent(body(2)),
        "}",
      ];
      if (r < 0.34) return ["impl P {", ...indent(fn), "}"];
      if (r < 0.38) return ["#[test]", ...fn];
      return fn;
    };
    const out: string[] = [];
    for (let i = int(rnd, 1, 5); i > 0; i--) {
      if (rnd() < 0.2) out.push(`// ${pick(rnd, ["note", "TODO", "a b c"])}`);
      out.push(...top());
      if (rnd() < 0.25) out.push("");
    }
    return out.join("\n") + (rnd() < 0.7 ? "\n" : "");
  },
};
