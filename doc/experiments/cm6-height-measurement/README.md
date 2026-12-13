# Probes of cm6-height-measurement.md

Throwaway Playwright scripts (2026-12-13), kept so that the numbers of the report can be produced again. They read CodeMirror's private
members (`viewState`, `measure`, `heightOracle`) on purpose: that is what they measure.

Setup, from the repository root:

1. Check out the spike branch `spike/estimated-height`: probes 2 to 4 and 7 use its switches, set per page with `localStorage.cmbSpike`
   (`""`, `"est"`, `"est,seed"`, `"est,seed,anchor"`). On `master` they run, but every configuration is "none".
2. Build the demo: `npx esbuild packages/cm6-blocks/demo/demo.ts --bundle --format=iife --loader:.css=text --outfile=packages/cm6-blocks/demo/demo.js`.
   Probe 7 reads `demo/_vseed/` (a copy of `index.html` and that `demo.js`; `DEMO=<dir>` picks another). Probe 5 reads `demo/_v643/` and
   `demo/_v6443/`: the second built with `--alias:@codemirror/view=<unpacked @codemirror/view 6.44.3>` and `NODE_PATH=node_modules`.
   Probe 6 reads `demo/_v643/`.
3. Serve `packages/cm6-blocks/demo` on 127.0.0.1:8181 (any static server; not 8177, the dev server's port).
4. `NODE_PATH=node_modules node doc/experiments/cm6-height-measurement/probeN.cjs [chromium|webkit]`.

| script                          | what it measures                                                                                                                                                                                                                                                                                                                        |
| ------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| probe1                          | CodeMirror's estimate of each undrawn root against its real height (every root drawn by scrolling)                                                                                                                                                                                                                                      |
| probe2                          | estimate on/off: 40 random scroll jumps (gutter misalignment on frames 2 and 3, undrawn viewport, drift), collapse/expand, measure rounds                                                                                                                                                                                               |
| probe3                          | a `"refresh"` re-measure at the same zoom; collapse all / expand all: content height right after, against the real one                                                                                                                                                                                                                  |
| probe4                          | each measure round of a collapse all: flags, viewport, pending requests, content height, scroll position                                                                                                                                                                                                                                |
| probe5                          | a resize to 275 / 220 px at devicePixelRatio 1, 2.5 and 3.5 with wrapping: stale lines per frame, the oracle's line length; 6.43.15 vs 6.44.3                                                                                                                                                                                           |
| probe6                          | no virtualisation (`viewState.printing`): cost of drawing everything, of an edit and of a collapse all                                                                                                                                                                                                                                  |
| probe7                          | collapse all / expand all from the middle and the bottom, per spike configuration: rounds, give-ups, frame-2 misalignment, undrawn viewport                                                                                                                                                                                             |
| repro-height.ts + run-repro.cjs | plain CodeMirror, no block code: a widget's new `estimatedHeight` does not reach an undrawn line (inline replace), does for `block: true`. Bundle with `NODE_PATH=node_modules npx esbuild repro-height.ts --bundle --format=iife --outfile=<demo>/_repro/repro.js`, add an `index.html` that loads it, run `node run-repro.cjs _repro` |

`*.jsonl`: the raw output of the runs the report quotes.
