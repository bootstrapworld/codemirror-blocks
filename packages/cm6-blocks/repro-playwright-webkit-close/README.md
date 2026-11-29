# WebKit `context.close()` hang after a real mouse drag (NOT reproduced)

Soak, `CMB6_SOAK_BROWSER=webkit`: about 6 closes in 12,700 never return. These scripts try to reproduce it outside the soak.

- `repro.mjs [drag|selected] N`: a bare `contenteditable` page, press on text, drag to a gap, no release, `context.close()` (10 s bound). 1,600 closes: 0 hangs.
- `demo.mjs [text|block] N [release]`: the same on the demo page (`CMB6_PORT=8415 node ../e2e/serve.js`), pressing past the blocks on a line or on a block. 800 closes: 0 hangs.
- The soak replay (`--replay-seed 3505899 --steps 25..60`, raw `context.close()`) closed in 4 to 30 ms, 70 of 70 runs, also under full CPU load. In that replay step 24 (`dragSelection`) pressed on a block (`blocks-node`), not on a text line, so it is not the earlier program.

The rate (about 0.05%) is too low for these loops to settle it; the cause stays unknown. Not shown to be the editor (the bare page behaves the same).
