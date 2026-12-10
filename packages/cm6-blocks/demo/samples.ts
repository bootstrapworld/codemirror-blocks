// EXPERIMENT: a larger program per language, with the constructs the tables are checked against.
export const BIG: Record<string, string> = {
  json: `{
  "string": "a \\"quoted\\" word \\u00e9",
  "numbers": [0, -1, 2.5, 6.02e23],
  "booleans": [true, false],
  "nothing": null,
  "empty": { "object": {}, "array": [] },
  "nested": [[1, [2, [3]]], { "a": { "b": { "c": "deep" } } }],
  "a key with spaces": 1
}
`,
  html: `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <title>Constructs</title>
    <style>p { color: teal }</style>
  </head>
  <body>
    <!-- every kind of thing -->
    <h1 id="top" class='big x' data-n=3 hidden>A &amp; B</h1>
    <p>one <b>two</b> <i>three</i> four</p>
    <ul>
      <li><a href="#top">up</a></li>
      <li><br></li>
    </ul>
    <input disabled value="">
    <svg viewBox="0 0 1 1"><path d="M0 0" /></svg>
    <textarea>a < b</textarea>
    <script>if (a < b) f("</p>");</script>
  </body>
</html>
`,
  rust: `//! a tour of the forms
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
  css: `/* a small style sheet with comments */
@import url("fonts.css") screen;
:root {
  --accent: #3366cc;
  --gap: 8px;
}
html, body {
  margin: 0 auto !important;
  font: 14px/1.5 "Open Sans", sans-serif;
}
nav > a:hover, .card h2::after {
  color: var(--accent, black);
  width: calc((100% - var(--gap)) / 2);
  transition: color 0.2s ease, width 1s;
  content: "x";
}
@media screen and (max-width: 600px) {
  body {
    font-size: 12px;
  }
  .card {
    &:focus {
      outline: none;
    }
    background: linear-gradient(to right, red 10%, blue);
  }
}
@keyframes fade {
  from { opacity: 0; }
  50%, 75% { opacity: 0.5; }
  to { opacity: 1; transform: translate(10px, 0) rotate(45deg); }
}
@font-face {
  font-family: "A";
  src: url(a.woff) format("woff");
}
@supports (display: grid) {
  main { display: grid; }
}
`,
  pyret: `# a Pyret program with many forms
include string-dict
import lists as L
data Shape:
  | circle(r :: Number)
  | rect(w :: Number, h :: Number)
sharing:
  method area(self): 0 end
end
fun area(s :: Shape) -> Number:
  doc: "the area of a shape"
  cases (Shape) s:
    | circle(r) => 3 * r * r
    | rect(w, h) => w * h
  end
where:
  area(rect(2, 3)) is 6
end
fun total(l :: List<Shape>) -> Number:
  for fold(acc from 0, s from l): acc + area(s) end
end
x = [list: circle(1), rect(2, 3)]
y = if total(x) > 5: "big" else: "small" end
check:
  total(x) is 9
end`,
  wescheme: `; a WeScheme program with every form
(require (lib "world.rkt"))
(provide distance grade)
(define-struct point (x y))
(define-values (q r) (quotient/remainder 17 5))
#| a block comment |#
(define (distance a b)
  (sqrt (+ (sqr (- (point-x a) (point-x b)))
           (sqr (- (point-y a) (point-y b))))))
(define (grade score)
  (cond [(>= score 90) "A"]
        [(>= score 80) "B"]
        [else "C"]))
(define (describe g)
  (case g
    [("A" "B") 'good]
    [else 'ok]))
(define double (lambda (x) (* x 2)))
(define triple (λ (x) (* x 3)))
(define (area r)
  (let* ([pi 3.14159]
         [sq (* r r)])
    (* pi sq)))
(define (count-up n)
  (local [(define (loop i acc)
            (if (> i n) acc (loop (+ i 1) (+ acc i))))]
    (loop 1 0)))
(define (check x)
  (and (number? x) (or (> x 10) (< x -10)) (not (= x 0))))
(when (check 5) (display "big") (newline))
(unless (check 5) (display "small"))
(begin (display 1) (display 2))
(letrec ([even? (lambda (n) (if (= n 0) #true (odd? (- n 1))))]
         [odd? (lambda (n) (if (= n 0) #false (even? (- n 1))))])
  (even? 10))
'(1 2 3)
\`(a ,(+ 1 2) ,@(list 3 4))
#;(this is skipped)
(distance (make-point 0 0) (make-point 3 4))
(describe (grade 85))
(double 1/2)
(triple #\\a)
`,
  scheme: `; a small program with comments
(define (f x) (+ x 1))
(define xs (list 1 2 3))
(define sq (lambda (x) (* x x)))
(define (show s) (display (string-append "n=" (number->string s))))
(define (grade score)
  (cond [(>= score 90) "A"]
        [else "C"]))
(let ([a 1] [b 2]) (+ a b))
(define v #(1 2 3))
(define c #\\a)
(and #t #f)
'(1 2 3)
(quote x)
`,
  javascript: `// a small program with comments
import { readFileSync } from "fs";
const limit = 10;
let names = ["a", "b"];
const point = { x: 1, y: "two" };
class Counter {
  constructor(start) {
    this.n = start;
  }
  inc() {
    this.n += 1;
    return this.n;
  }
}
function fact(n) {
  if (n <= 1) {
    return 1;
  }
  return n * fact(n - 1);
}
const double = (x) => x * 2;
const twice = function (f) { return f; };
for (const name of names) {
  console.log(name, point.x);
}
for (let i = 0; i < 3; i++) {
  total += i;
}
while (!done) {
  done = true;
}
const ok = a && b || !c;
const s = \`hi \${name}\`;
const r = cond ? 1 : 2;
`,
  python: `# a small program with comments
import os
from math import sqrt
limit = 10
names = ["a", "b"]
point = {"x": 1, "y": "two"}
class Counter:
    def __init__(self, start):
        self.n = start

    def inc(self):
        self.n += 1
        return self.n

def fact(n):
    if n <= 1:
        return 1
    elif n == 2:
        return 2
    else:
        return n * fact(n - 1)

double = lambda x: x * 2
for name in names:
    print(name, point["x"])
while not done:
    done = True
ok = a and b or not c
s = f"hi {name}"
r = 1 if cond else 2
total = [i * 2 for i in range(3)]
t = (1, 2)
`,
};
