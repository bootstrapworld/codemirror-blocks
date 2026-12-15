/*
 * TREE BENCH: how long does one edit take through the real editor (field.update), on a Scheme document of about 5,000 lines?
 *
 *   npm run bench:tree -- [--lines 5000] [--edits 200] [--seed 7]
 *
 * 200 single-character edits (insert a character, then delete it again: the text returns to what it was) at the START, the MIDDLE and
 * the END of the document, dispatched on the view; the time is that of `view.dispatch` (parse, tree update, widgets, DOM). Prints p50 /
 * p95 / max per place, and the heap growth over the whole run (after gc). jsdom, no browser, so the DOM cost is jsdom's.
 */
import { installDom } from "./parse-fuzz";
import { createBlockEditor } from "../src/editor/lezer-view";
import { LANGS } from "../spec/steps";
import { mulberry32 } from "../spec/soak-gen";
import { walk } from "../src/model/doc";

const arg = (k: string, d: string): string => {
  const i = process.argv.indexOf(`--${k}`);
  return i >= 0 ? process.argv[i + 1] : d;
};
const lines = +arg("lines", "5000");
const edits = +arg("edits", "200");
const rnd = mulberry32(+arg("seed", "7"));
const gc = (globalThis as unknown as { gc?: () => void }).gc;
const MB = (n: number): string => (n / 1048576).toFixed(1);

/** a Scheme program of `n` lines: small definitions of a few lines each */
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

function main(): void {
  const realError = console.error;
  console.error = () => {};
  installDom();
  const text = program(lines);
  const host = document.body.appendChild(document.createElement("div"));
  const t0 = performance.now();
  const ed = createBlockEditor(host, text, {
    ...LANGS.scheme.opts,
    freezeTrees: false, // (freezing is for tests: it costs a pass over the new nodes)
  });
  const load = performance.now() - t0;
  if (gc) gc();
  const heap0 = process.memoryUsage().heapUsed;
  const rows: string[] = [];
  const all: Record<string, number[]> = {};
  for (const [place, frac] of [
    ["start", 0],
    ["middle", 0.5],
    ["end", 1],
  ] as const) {
    const times: number[] = [];
    // a position inside a symbol of a top-level form near the place: the start of a line that begins with "(define"
    let pos = text.indexOf(
      "(define",
      Math.floor(text.length * frac) - (frac === 1 ? 400 : 0)
    );
    pos = Math.max(pos, 0) + 8;
    for (let e = 0; e < edits; e++) {
      // (even: insert a character; odd: delete it again, so the text returns to what it was)
      const a = performance.now();
      ed.view.dispatch({
        changes:
          e % 2 ? { from: pos, to: pos + 1 } : { from: pos, insert: "q" },
      });
      times.push(performance.now() - a);
    }
    all[place] = times;
    rows.push(
      `${place.padEnd(7)} n=${times.length}  p50 ${pct(times, 0.5).toFixed(2)}  p95 ${pct(times, 0.95).toFixed(2)}  max ${Math.max(...times).toFixed(2)} ms`
    );
  }
  // the first look-up of a node by id after an edit (the index of a state is made when it is asked for: `doc.byId`), and of the roots' nodes
  {
    const idx: number[] = [];
    const pos = text.indexOf("(define", Math.floor(text.length / 2)) + 8;
    for (let e = 0; e < 40; e++) {
      ed.view.dispatch({
        changes:
          e % 2 ? { from: pos, to: pos + 1 } : { from: pos, insert: "q" },
      });
      const a = performance.now();
      ed.doc.byId.get(1);
      idx.push(performance.now() - a);
    }
    rows.push(
      `byId    n=${idx.length}  p50 ${pct(idx, 0.5).toFixed(2)}  p95 ${pct(idx, 0.95).toFixed(2)}  max ${Math.max(...idx).toFixed(2)} ms (first byId look-up after an edit; the one before the change had no index to build)`
    );
  }
  let nodes = 0;
  for (const r of ed.roots()) walk(r, () => nodes++);
  rows.push(`${nodes} nodes in the tree`);
  if (ed.view.state.doc.toString() !== text)
    throw new Error("the text did not return to what it was");
  if (gc) gc();
  const heap1 = process.memoryUsage().heapUsed;
  console.error = realError;
  console.log(
    `scheme, ${lines} lines, ${(text.length / 1024).toFixed(0)} KB, ${ed.roots().length} roots; load ${load.toFixed(0)} ms`
  );
  for (const r of rows) console.log(r);
  console.log(
    `heap after load ${MB(heap0)} MB, after ${edits * 3} edits ${MB(heap1)} MB (growth ${MB(heap1 - heap0)} MB)${gc ? "" : " (no --expose-gc: not collected)"}`
  );
  ed.destroy();
  process.exit(0);
}
main();
