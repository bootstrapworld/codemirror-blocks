// Rust as the demo page and the fuzzers of @bootstrapworld/cm6-blocks see it (listed in cm6-blocks/spec/languages.ts)
import type { LanguageEntry } from "../../cm6-blocks/spec/language-entry";
import { rustParser, rustTable, rustEs } from "../src";
import { soak } from "./soak";

export const rust: LanguageEntry = {
  id: "rust",
  name: "Rust",
  parser: rustParser,
  table: rustTable,
  spoken: { es: rustEs },
  draw: { order: 1, times: 89, plus: 59, chance: 1 / 8 },
  soak,
  sample: `// a point on a plane
use std::fmt;

#[derive(Debug, Clone)]
struct Point {
    x: i32,
    y: i32,
}

fn distance(a: &Point, b: &Point) -> i32 {
    let dx = a.x - b.x;
    let dy = a.y - b.y;
    dx * dx + dy * dy
}

fn main() {
    let mut total = 0;
    for i in 0..10 {
        total += i;
    }
    match total {
        0 => println!("none"),
        n if n > 5 => println!("big: {}", n),
        _ => (),
    }
}
`,
  constructs: `//! a tour of the forms
use std::collections::{HashMap, HashSet as Set};

const LIMIT: usize = 8;
static mut COUNT: u32 = 0;
type Table<T> = HashMap<String, T>;

#[derive(Debug, Clone)]
pub struct Point<T> {
    pub x: T,
    y: T,
}

struct Pair(i32, pub String);

enum Shape {
    Empty,
    Circle(f64),
    Rect { w: f64, h: f64 },
}

trait Area: Clone {
    fn area(&self) -> f64;
    fn describe(&self) -> String {
        format!("area {}", self.area())
    }
}

impl Area for Shape {
    fn area(&self) -> f64 {
        match *self {
            Shape::Empty => 0.0,
            Shape::Circle(r) if r > 0.0 => 3.14 * r * r,
            Shape::Circle(_) => 0.0,
            Shape::Rect { w, h } => w * h,
        }
    }
}

mod util {
    use super::*;

    pub(crate) fn longest<'a>(a: &'a str, b: &'a str) -> &'a str {
        if a.len() >= b.len() { a } else { b }
    }
}

async fn fetch(url: &str) -> Result<String, Error> {
    let body = get(url).await?.text().await?;
    Ok(body)
}

fn main() {
    let mut seen = Set::new();
    let squares: Vec<_> = (0..LIMIT).map(|n| n * n).collect();
    'outer: for (i, s) in squares.iter().enumerate() {
        while *s > 100 {
            break 'outer;
        }
        seen.insert(i);
    }
    let Some(first) = squares.first() else { return; };
    if let Some(last) = squares.last() {
        println!("{} {}", first, last);
    } else if seen.is_empty() {
        println!("nothing");
    }
    let origin = Point { x: 0, y: -1 };
    let moved = Point { x: 5, ..origin };
    let grid = [[0u8; 4]; 2];
    unsafe {
        COUNT += grid.len() as u32;
    }
}
`,
  steps: {
    start: [
      "fn f(a: i32) -> i32 {\n    let b = g(a, 1);\n    if b > 0 {\n        h(b);\n    }\n    b\n}\nfn k() {}",
      "struct P {\n    x: i32,\n    y: i32,\n}\nfn m(p: P) {\n    match p.x {\n        0 => f(),\n        _ => g(1, 2),\n    }\n}",
      "use std::fmt;\n// c\nfn main() {\n    let mut v = vec![1, 2];\n    for i in 0..3 {\n        v.push(i);\n    }\n}",
    ],
    snippets: ["fn g() {}", "x", "f(1)", "42", "let a = 1;"],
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
      "//c\n",
      "/*c*/",
    ],
  },
  fuzz: {
    comments: { line: "//", open: "/*", close: "*/" },
    openers: ["/*", '"', 'r#"', "(", "{", "fn f(x: u8) {\n    if x > 0 {"],
    tokens: [
      "(",
      ")",
      "[",
      "]",
      "{",
      "}",
      "<",
      ">",
      '"',
      "'",
      "'a",
      'r#"',
      "/*",
      "*/",
      "//",
      ";",
      ",",
      "::",
      "=>",
      "|",
      "#[",
      "!",
      "?",
      "\n",
      "\n    ",
      " ",
      "let ",
      "else ",
      "fn f() ",
      "x",
    ],
  },
};
