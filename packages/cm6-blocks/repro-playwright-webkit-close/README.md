# WebKit `context.close()` hang after a real mouse drag (NOT reproduced)

Soak, `CMB6_SOAK_BROWSER=webkit`: about 6 closes in 12,700 never return. These scripts try to reproduce it outside the soak.

- `repro.mjs [drag|selected] N`: a bare `contenteditable` page, press on text, drag to a gap, no release, `context.close()` (10 s bound). 1,600 closes: 0 hangs.
- `demo.mjs [text|block] N [release]`: the same on the demo page (`CMB6_PORT=8415 node ../e2e/serve.js`), pressing past the blocks on a line or on a block. 800 closes: 0 hangs.
- The soak replay (`--replay-seed 3505899 --steps 25..60`, raw `context.close()`) closed in 4 to 30 ms, 70 of 70 runs, also under full CPU load. In that replay step 24 (`dragSelection`) pressed on a block (`blocks-node`), not on a text line, so it is not the earlier program.

The rate (about 0.05%) is too low for these loops to settle it; the cause stays unknown. Not shown to be the editor (the bare page behaves the same).

## 2026-12-09: reproduced, by sequence (not by page)

The soak now writes every sequence whose `context.close()` did not return in 10 s to `<out>/hangs.jsonl` (`e2e/soak-run.ts`, `noteHang`; `CMB6_SOAK_CLOSE_MS` changes the bound). On macOS 27.2.1, Playwright 1.65.0 (webkit-2388), 11 workers, 23 of 2,646 sequences hung (0.9%, not 0.05%). Findings:

- **Deterministic, alone.** 20 of the 23 hang again when replayed by themselves (`CMB6_SOAK_BROWSER=webkit npm run soak -- --replay hang-seed-1681.json --out /tmp/x`; a hang shows as a `hangs.jsonl` in the working directory). It is not load. Shrunk by removing steps: `hang-seed-1681.json` is 3 steps (a structured move, a `resize`, two key chords that grow the selection), `hang-seed-124.json` 4, `hang-seed-552.json` 4, `hang-seed-2071.json` a few. Every one has a `resize` and a later selection-growing key; none needs a mouse. Each step alone, and pairs of them, do not hang.
- **Never returns** (90 s bound tried). Playwright sends `Playwright.deleteContext` and WebKit never answers; `page.close()` hangs the same way.
- **Not the page's state at the close.** Going to `about:blank`, emptying the body, destroying the editor, collapsing the selection or blurring first changes nothing. A bare `contenteditable` page and the bare demo page, with the same resize and a selection (30 and 12 closes per variant), do not hang.
- **What `sample` shows during a hang:** the UI process is idle in its event loop; the page's web content process is idle but for periodic layout from timers. Neither is spinning, so it looks like a wait between the two.
- **Not the dispatched-selection change** (9fbdeb71): the same hangs with that extension off.

Not settled: what the sequences share beyond a resize followed by a selection that grows; why the rate was 0.05% before (a newer macOS or WebKit build is the likely difference). The bounded close in the soak is still the right handling. If someone wants to report it to Playwright, `hang-seed-1681.json` is the smallest case, but it needs our demo page.

## 2026-12-09, later: a standalone repro (`minimal.mjs`), and what it needs

`minimal.mjs` hangs 5 of 5 (build the demo first). Playwright 1.65.2 (webkit-2388) and 1.66.0-alpha (webkit-2405, WebKit 27.2) both hang, so upgrading does not help. In the protocol log every command is answered up to `Playwright.deleteContext`.

Needed, each found by removing it: a CodeMirror selection set before and after a viewport resize, a key press before the resize (Shift is enough), then a DOM selection across lines (`collapse` + `extend`), CodeMirror's dispatch for it, and about 300 ms of busy main thread before the close (idle `waitForTimeout` is not enough). With `Selection`'s methods stubbed, or `view.dispatch` stubbed at the end, the close returns. Not enough: no focus, scrolling, aria-live, animations or CSS; a bare `contenteditable`; a static copy of the editor's DOM and CSS with the same selection. The cause is inside WebKit and not visible from here.
