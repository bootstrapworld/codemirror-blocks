/*
 * INDEX BENCH: the id index, before and after the persistent index (stage 2b). Prints one JSON object.
 *
 *   npx esbuild scripts/index-bench.ts --bundle --platform=node --format=cjs --loader:.css=text --external:jsdom --external:typescript \
 *     --outfile=scripts/index-bench.build.cjs && node --expose-gc scripts/index-bench.build.cjs [--lines 5000] [--edits 200] [--mem 500]
 *
 * Runs on any version of the editor (it uses `ed.view`, `ed.roots()`, `ed.doc.byId`, `ed.stats()`).
 *   latency:  `view.dispatch` of one character (insert, delete again) at the start / middle / end, p50 / p95 / max in ms
 *   lookup:   the FIRST `byId` look-up after such an edit, and a burst of 1,000 more look-ups of live ids
 *   work:     per edit: nodes in the roots that the edit copied or made (objects that are not in the state before), and the index inserts
 *             (before: one per node when the index is made; after: the counters of `ed.stats()`)
 *   memory:   heap (after gc) after the build; the heap that each state holds when the last 50 / 500 states are kept alive (the undo
 *             history does this), with and without a look-up in each; the heap of the index alone
 */
import { installDom } from "./parse-fuzz";
import { createBlockEditor } from "../src/editor/lezer-view";
import { LANGS } from "../spec/steps";
import { mulberry32 } from "../spec/soak-gen";
import { walk } from "../src/model/doc";
import type { BNode } from "../src/model/types";

const arg = (k: string, d: string): string => {
  const i = process.argv.indexOf(`--${k}`);
  return i >= 0 ? process.argv[i + 1] : d;
};
const lines = +arg("lines", "5000");
const edits = +arg("edits", "200");
const memN = +arg("mem", "500");
const rnd = mulberry32(7);
const gc = (globalThis as unknown as { gc: () => void }).gc;
if (!gc) throw new Error("run with node --expose-gc");
const heap = (): number => {
  gc();
  gc();
  return process.memoryUsage().heapUsed;
};

function program(n: number): string {
  const out: string[] = [];
  let i = 0;
  while (out.length < n) {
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
  return out.slice(0, n).join("\n") + "\n";
}
const pct = (a: number[], p: number): number =>
  a.slice().sort((x, y) => x - y)[
    Math.min(a.length - 1, Math.floor(p * a.length))
  ];
const text = program(lines);
const open = (): ReturnType<typeof createBlockEditor> => {
  const host = document.body.appendChild(document.createElement("div"));
  return createBlockEditor(host, text, {
    ...LANGS.scheme.opts,
    freezeTrees: false,
    detectStale: false, // (the detector is for tests: the bench measures what a page pays)
  });
};
const where = (frac: number): number =>
  Math.max(
    text.indexOf(
      "(define",
      Math.floor(text.length * frac) - (frac === 1 ? 400 : 0)
    ),
    0
  ) + 8;
const count = (rs: readonly BNode[]): number => {
  let n = 0;
  for (const r of rs) walk(r, () => n++);
  return n;
};
const sum = (s: Record<string, number>, keys: string[]): number =>
  keys.reduce((a, k) => a + (s[k] ?? 0), 0);
const WORK = [
  "indexSets",
  "indexDeletes",
  "indexRootInserts",
  "indexStateInserts",
  "indexNodesVisited",
];

function main(): void {
  console.error = () => {};
  installDom();
  const out: Record<string, unknown> = {};
  let ed = open();
  if (process.argv.includes("--build-only")) {
    // eslint-disable-next-line no-console
    console.log(JSON.stringify({ heapAfterBuildMB: heap() / 1048576 }));
    process.exit(0);
  }
  if (process.argv.includes("--growth")) {
    // the heap that 200 edits at each place leave behind in a live editor (the undo history and the rest of what an edit keeps)
    const h0 = heap();
    const res: Record<string, number> = {};
    for (const [place, frac] of [
      ["start", 0],
      ["middle", 0.5],
      ["end", 1],
    ] as const) {
      const at = where(frac);
      const a = heap();
      for (let e = 0; e < 200; e++)
        ed.view.dispatch({
          changes: e % 2 ? { from: at, to: at + 1 } : { from: at, insert: "q" },
        });
      res[place + "KBPerEdit"] = (heap() - a) / 1024 / 200;
    }
    // eslint-disable-next-line no-console
    console.log(JSON.stringify({ h0MB: h0 / 1048576, ...res }));
    process.exit(0);
  }
  const total = count(ed.roots());
  out.nodes = total;
  out.roots = ed.roots().length;
  // (a live id of the state that the editor shows: a node of a random root)
  const liveId = (): number => {
    const rs = ed.roots();
    const r = rs[Math.floor(rnd() * rs.length)];
    return r.slots[0]?.nodes[0]?.id ?? r.id;
  };

  const latency: Record<string, number[]> = {};
  const first: Record<string, number[]> = {};
  const burst: Record<string, number[]> = {};
  const copied: Record<string, number[]> = {};
  const inserts: Record<string, number[]> = {};
  for (const [place, frac] of [
    ["start", 0],
    ["middle", 0.5],
    ["end", 1],
  ] as const) {
    const pos = where(frac);
    latency[place] = [];
    first[place] = [];
    burst[place] = [];
    copied[place] = [];
    inserts[place] = [];
    for (let e = 0; e < edits; e++) {
      const prev = new Set(ed.roots());
      const w0 = sum(ed.stats() as never, WORK);
      let t = performance.now();
      ed.view.dispatch({
        changes:
          e % 2 ? { from: pos, to: pos + 1 } : { from: pos, insert: "q" },
      });
      latency[place].push(performance.now() - t);
      const w1 = sum(ed.stats() as never, WORK);
      copied[place].push(count(ed.roots().filter((r) => !prev.has(r))));
      // the first look-up after the edit
      const probe = liveId();
      t = performance.now();
      ed.doc.byId.get(probe);
      first[place].push(performance.now() - t);
      const size = (ed.doc.byId as Map<number, BNode>).size;
      // 1,000 look-ups of live ids (the ids are drawn before the timer starts)
      const probes = Array.from({ length: 1000 }, liveId);
      t = performance.now();
      for (let k = 0; k < 1000; k++) ed.doc.byId.get(probes[k]);
      burst[place].push(performance.now() - t);
      const w2 = sum(ed.stats() as never, WORK);
      // before: the index of the state is one Map with one entry per node (made at the first look-up); after: the counters
      inserts[place].push(w2 > 0 || w1 > 0 ? w2 - w0 : size);
    }
  }
  const row = (a: Record<string, number[]>, f: (x: number[]) => unknown) =>
    Object.fromEntries(Object.entries(a).map(([k, v]) => [k, f(v)]));
  const med = (a: number[]): number => pct(a, 0.5);
  out.latency = row(latency, (a) => ({
    p50: pct(a, 0.5),
    p95: pct(a, 0.95),
    max: Math.max(...a),
  }));
  out.firstLookup = row(first, (a) => ({
    p50: pct(a, 0.5),
    p95: pct(a, 0.95),
    max: Math.max(...a),
  }));
  out.burst1000 = row(burst, (a) => ({
    p50: pct(a, 0.5),
    p95: pct(a, 0.95),
  }));
  out.nodesCopiedOrMadePerEdit = row(copied, med);
  out.indexInsertsPerEdit = row(inserts, med);
  const s = ed.stats() as unknown as Record<string, number>;
  out.counters = Object.fromEntries(
    Object.entries(s).filter(([k]) => k.startsWith("index"))
  );
  ed.destroy();

  // the heap of the index alone, for the state the editor shows
  ed = open();
  const h0 = heap();
  ed.doc.byId.get(ed.roots()[0].id); // (before: makes the whole Map; after: makes the roots of the state by id and the map of one root)
  const h1 = heap();
  out.indexHeapAfterOneLookupKB = (h1 - h0) / 1024;
  let idMapKB: number | null = null;
  try {
    const { IdMap } = require("../src/model/persistent-index");
    const g0 = heap();
    const m = IdMap.empty.batch((b: { set(k: number, v: number): void }) => {
      for (let i = 1; i <= total; i++) b.set(i, i);
    });
    const g1 = heap();
    idMapKB = (g1 - g0) / 1024;
    if (!m.size) throw new Error("x");
  } catch {
    /* before the change: no such file */
  }
  out.idMapOfAllNodesKB = idMapKB;
  out.heapAfterBuildMB = heap() / 1048576;

  // the heap of the states of the undo history: the last N states kept, with and without a look-up in each (edits at the end copy few
  // roots, so the index is most of what a state holds; at the start every root after the edit is copied)
  const perState: Record<string, number> = {};
  for (const [place, frac, n] of [
    ["end", 1, 50],
    ["end", 1, memN],
    ["start", 0, 50],
  ] as const) {
    for (const lookup of [false, true]) {
      ed.destroy();
      ed = open();
      const at = where(frac);
      const run = (keep: boolean): number => {
        const kept: unknown[] = [];
        for (let e = 0; e < n; e++) {
          ed.view.dispatch({
            changes:
              e % 2 ? { from: at, to: at + 1 } : { from: at, insert: "q" },
          });
          if (lookup) ed.doc.byId.get(ed.roots()[0].id);
          if (keep) kept.push(ed.view.state);
        }
        const h = heap();
        kept.length = 0;
        return h;
      };
      const lastOnly = run(false);
      const all = run(true);
      perState[`${place}Last${n}${lookup ? "WithLookup" : "NoLookup"}KB`] =
        (all - lastOnly) / n / 1024;
    }
  }
  out.heapPerStateKB = perState;
  // eslint-disable-next-line no-console
  console.log(JSON.stringify(out));
  ed.destroy();
  process.exit(0);
}
main();
