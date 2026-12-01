/*
 * EDIT BENCH (CPU time): `view.dispatch` of one character at the start / middle / end of a 5,000-line Scheme document.
 *   npx esbuild scripts/edit-bench.ts --bundle --platform=node --format=cjs --loader:.css=text --external:jsdom --external:typescript \
 *     --outfile=scripts/edit-bench.build.cjs && node --expose-gc scripts/edit-bench.build.cjs [--place start] [--edits 200]
 * Prints one JSON line: per place, the median / p95 of the CPU time (user+system, ms) of one dispatch. Runs on any version.
 */
import { installDom } from "./parse-fuzz";
import { createLezerBlockEditor } from "../src/lezer-view";
import { LANGS } from "../spec/steps";
import { mulberry32 } from "../spec/soak-gen";

const arg = (k: string, d: string): string => {
  const i = process.argv.indexOf(`--${k}`);
  return i >= 0 ? process.argv[i + 1] : d;
};
const lines = +arg("lines", "5000");
const edits = +arg("edits", "200");
const only = arg("place", "");
const rnd = mulberry32(7);
const out: string[] = [];
let i = 0;
while (out.length < lines) {
  const k = Math.floor(rnd() * 3);
  if (k === 0)
    out.push(
      `(define (function-number-${i} first-arg second-arg)`,
      `  (+ first-arg (* second-arg ${i}) (helper-${i} first-arg)))`
    );
  else if (k === 1)
    out.push(
      `(define (classify-number-${i} number-in)`,
      `  (cond [(< number-in ${i}) "small number ${i}"]`,
      `        [(= number-in 0) 'zero-value]`,
      `        [else (list number-in ${i} (classify-number-${i} (- number-in 1)))]))`
    );
  else
    out.push(
      `; a note about the value number ${i}`,
      `(define value-${i} (if (> ${i} 3) ${i} (- ${i})))`
    );
  i++;
}
const text = out.slice(0, lines).join("\n") + "\n";
const pct = (a: number[], p: number): number =>
  a.slice().sort((x, y) => x - y)[
    Math.min(a.length - 1, Math.floor(p * a.length))
  ];
const cpu = (): number => {
  const u = process.cpuUsage();
  return (u.user + u.system) / 1000;
};
const where = (frac: number): number =>
  Math.max(
    text.indexOf(
      "(define",
      Math.floor(text.length * frac) - (frac === 1 ? 400 : 0)
    ),
    0
  ) + 8;

console.error = () => {};
installDom();
const host = document.body.appendChild(document.createElement("div"));
const ed = createLezerBlockEditor(host, text, {
  ...LANGS.scheme.opts,
  freezeTrees: false,
  detectStale: process.argv.includes("--detect"),
} as never);
if (arg("mode", "blocks") !== "blocks")
  ed.setMode(arg("mode", "blocks") as never); // (--mode text|structured)
const res: Record<string, unknown> = {};
for (const [place, frac] of [
  ["start", 0],
  ["middle", 0.5],
  ["end", 1],
] as const) {
  if (only && only !== place) continue;
  const pos = where(frac);
  const a: number[] = [];
  const wall: number[] = [];
  for (let e = 0; e < edits + 20; e++) {
    const t = cpu();
    const w = performance.now();
    ed.view.dispatch({
      changes: e % 2 ? { from: pos, to: pos + 1 } : { from: pos, insert: "q" },
    });
    if (e >= 20) {
      a.push(cpu() - t);
      wall.push(performance.now() - w);
    }
  }
  res[place] = {
    p50: +pct(a, 0.5).toFixed(2),
    p95: +pct(a, 0.95).toFixed(2),
    wall50: +pct(wall, 0.5).toFixed(2),
  };
}
// eslint-disable-next-line no-console
console.log(JSON.stringify(res));
process.exit(0);
