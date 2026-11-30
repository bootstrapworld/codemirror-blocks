/*
 * OFFSETS BENCH (stage 2d): what reading a position costs, and what building the editor costs. Prints one JSON object. Runs on any version.
 *
 *   npx esbuild scripts/offsets-bench.ts --bundle --platform=node --format=cjs --loader:.css=text --external:jsdom --external:typescript \
 *     --outfile=scripts/offsets-bench.build.cjs && node --expose-gc scripts/offsets-bench.build.cjs [--lines 5000]
 *
 *   build:      ms for `createLezerBlockEditor` of the big document (parse, tree, first draw), median of 5
 *   read1M:     ms for 1,000,000 reads of `node.from` over the nodes of the document (the same nodes in a loop: the hot case)
 *   passAll:    ms to read from, to and keywordTo of every node of the document once
 *   passAfter:  the same, right after an edit at the start (every root's start is asked again in the new state)
 *   rootEdit:   ms (CPU, p50 / p95) of an edit that adds a root (`(x)` + a line break) and one that takes it out again, at the start / middle / end
 */
import { installDom } from "./parse-fuzz";
import { createLezerBlockEditor } from "../src/lezer-view";
import { LANGS } from "../spec/steps";
import { walk } from "../src/doc";
import type { BNode } from "../src/types";

const arg = (k: string, d: string): string => {
  const i = process.argv.indexOf(`--${k}`);
  return i >= 0 ? process.argv[i + 1] : d;
};
const lines = +arg("lines", "5000");
function program(n: number): string {
  const out: string[] = [];
  let i = 0;
  while (out.length < n) {
    const k = i % 3;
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
  return out.slice(0, n).join("\n") + "\n";
}
const text = program(lines);
const med = (a: number[]): number =>
  a.slice().sort((x, y) => x - y)[a.length >> 1];
const open = (): ReturnType<typeof createLezerBlockEditor> => {
  const host = document.body.appendChild(document.createElement("div"));
  return createLezerBlockEditor(host, text, {
    ...LANGS.scheme.opts,
    freezeTrees: false,
    detectStale: false,
  });
};
function main(): void {
  console.error = () => {};
  installDom();
  const out: Record<string, unknown> = {};
  const builds: number[] = [];
  let ed = open();
  ed.destroy();
  for (let i = 0; i < 5; i++) {
    const t = performance.now();
    ed = open();
    builds.push(performance.now() - t);
    if (i < 4) ed.destroy();
  }
  out.buildMs = med(builds);
  const nodes: BNode[] = [];
  for (const r of ed.roots()) walk(r, (n) => nodes.push(n));
  out.nodes = nodes.length;
  const reads: number[] = [];
  let sink = 0;
  for (let rep = 0; rep < 5; rep++) {
    const t = performance.now();
    for (let k = 0; k < 1_000_000; k++) sink += nodes[k % nodes.length].from;
    reads.push(performance.now() - t);
  }
  out.read1MMs = med(reads);
  const pass = (): number => {
    const t = performance.now();
    for (const r of ed.roots())
      walk(r, (n) => {
        sink += n.from + n.to + (n.keywordTo ?? 0);
      });
    return performance.now() - t;
  };
  const all: number[] = [];
  for (let i = 0; i < 7; i++) all.push(pass());
  out.passAllMs = med(all);
  const after: number[] = [];
  for (let i = 0; i < 7; i++) {
    ed.view.dispatch({
      changes: i % 2 ? { from: 8, to: 9 } : { from: 8, insert: "q" },
    });
    after.push(pass());
  }
  out.passAfterEditMs = med(after);
  const rootEdit: Record<string, unknown> = {};
  for (const [place, frac] of [
    ["start", 0],
    ["middle", 0.5],
    ["end", 1],
  ] as const) {
    const at =
      Math.max(
        text.indexOf(
          "\n(define",
          Math.floor(text.length * frac) - (frac === 1 ? 400 : 0)
        ),
        0
      ) + 1;
    const ts: number[] = [];
    for (let i = 0; i < 100; i++) {
      const c0 = process.cpuUsage();
      ed.view.dispatch({
        changes:
          i % 2 ? { from: at, to: at + 4 } : { from: at, insert: "(x)\n" },
      });
      const c = process.cpuUsage(c0);
      ts.push((c.user + c.system) / 1000);
    }
    ts.sort((a, b) => a - b);
    rootEdit[place] = { p50: ts[50], p95: ts[95] };
  }
  out.rootEdit = rootEdit;
  out.sink = sink > 0;
  // eslint-disable-next-line no-console
  console.log(JSON.stringify(out));
  ed.destroy();
  process.exit(0);
}
main();
