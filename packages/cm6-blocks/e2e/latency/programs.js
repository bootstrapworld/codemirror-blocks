// The programs the latency measurements run on: like what a student writes, with other names and numbers in each part, so that no two
// top-level blocks are the same.
const chunks = {
  scheme: [
    (i) => `; the area of a shape, number ${i}
(define (area-${i} w h)
  (if (> w h)
      (* w h ${i})
      (+ (* w w) (/ h 2))))`,
    (i) => `(define speed-${i} (+ ${i} (* 2 (sqrt ${i + 3}))))`,
    (i) => `(define (next-x-${i} world key)
  (cond
    [(string=? key "left") (- (posn-x world) ${i})]
    [(string=? key "right") (+ (posn-x world) ${i})]
    [(and (> (posn-x world) 640) (not (= ${i} 0))) 0]
    [else (posn-x world)]))`,
    (i) => `(define-struct player-${i} (x y score))`,
    (i) => `(define (draw-${i} w)
  (place-image
    (circle ${(i % 30) + 5} "solid" "red")
    (posn-x w)
    (posn-y w)
    (rectangle 640 480 "solid" "white")))`,
    (i) => `(area-${i} ${i} (speed 10 20))`,
  ],
  python: [
    (i) => `# the area of a shape, number ${i}
def area_${i}(w, h):
    if w > h:
        return w * h * ${i}
    else:
        return w * w + h / 2`,
    (i) => `speed_${i} = ${i} + 2 * sqrt(${i + 3})`,
    (i) => `def next_x_${i}(world, key):
    if key == "left":
        return world.x - ${i}
    elif key == "right":
        return world.x + ${i}
    for item in [1, 2, ${i}]:
        world.x = world.x + item
        print("moved", item, world.x)
    return world.x`,
    (i) => `class Player_${i}:
    def __init__(self, x, y):
        self.x = x
        self.y = y
        self.score = ${i}

    def win(self, points):
        self.score += points
        return self.score > 100`,
    (i) => `names_${i} = ["ann", "bob", "cy", str(${i})]`,
    (i) => `print(area_${i}(${i}, speed(10, 20)))`,
  ],
  javascript: [
    (i) => `// the area of a shape, number ${i}
function area${i}(w, h) {
  if (w > h) {
    return w * h * ${i};
  } else {
    return w * w + h / 2;
  }
}`,
    (i) => `let speed${i} = ${i} + 2 * Math.sqrt(${i + 3});`,
    (i) => `function nextX${i}(world, key) {
  if (key === "left") {
    return world.x - ${i};
  }
  for (let j = 0; j < ${i}; j++) {
    world.x = world.x + j;
    console.log("moved", j, world.x);
  }
  return world.x;
}`,
    (i) =>
      `const player${i} = { x: ${i}, y: 20, name: "ann", score: [1, 2, ${i}] };`,
    (i) => `button${i}.addEventListener("click", (event) => {
  player${i}.x = event.x + ${i};
  draw(player${i});
});`,
    (i) => `console.log(area${i}(${i}, speed(10, 20)));`,
  ],
  pyret: [
    (i) => `# the area of a shape, number ${i}
fun area${i}(w :: Number, h :: Number) -> Number:
  if w > h:
    (w * h) * ${i}
  else:
    (w * w) + (h / 2)
  end
where:
  area${i}(1, 2) is 2
end`,
    (i) => `speed${i} = ${i} + num-sqrt(${i + 3})`,
    (i) => `fun next-x${i}(world, key):
  ask:
    | key == "left" then: world.x - ${i}
    | key == "right" then: world.x + ${i}
    | otherwise: world.x
  end
end`,
    (i) => `data Player${i}:
  | player${i}(x :: Number, y :: Number)
  | nobody${i}
end`,
    (i) => `names${i} = [list: "ann", "bob", "cy", num-to-string(${i})]`,
    (i) => `print(area${i}(${i}, speed(10, 20)))`,
  ],
};

/** a program of about `lines` lines; for a language without parts of its own, `sample` over and over */
function program(lang, lines, sample) {
  const own = chunks[lang];
  if (!own) {
    const s = sample.trimEnd() + "\n";
    return s.repeat(Math.max(1, Math.round(lines / s.split("\n").length)));
  }
  const out = [];
  let n = 0;
  for (let i = 1; n < lines; i++) {
    const t = own[(i - 1) % own.length](i);
    out.push(t);
    n += t.split("\n").length;
    if (i % 2 === 0) {
      out.push("");
      n++;
    }
  }
  return out.join("\n") + "\n";
}

/** one block with `depth` blocks inside each other, between a few small ones */
function deep(lang, depth) {
  const call = { scheme: (x) => `(f ${x} 1)` }[lang] ?? ((x) => `f(${x}, 1)`);
  let e = "7";
  for (let i = 0; i < depth; i++) e = call(e);
  return program(lang, 10) + e + "\n" + program(lang, 10);
}

/** one list of `n` numbers, ten on a line, between a few small blocks */
function longList(lang, n) {
  const sep = lang === "scheme" ? " " : ", ";
  const rows = [];
  for (let i = 0; i < n; i += 10)
    rows.push(
      Array.from({ length: Math.min(10, n - i) }, (_, k) => 1000 + i + k).join(
        sep
      )
    );
  const body = rows.join(sep.trimEnd() + "\n  ");
  const list = {
    scheme: `(define data (list\n  ${body}))`,
    python: `data = [\n  ${body}]`,
    javascript: `let data = [\n  ${body}];`,
    pyret: `data-list = [list:\n  ${body}]`,
  }[lang];
  return program(lang, 10) + list + "\n" + program(lang, 10);
}
module.exports = { program, deep, longList };
