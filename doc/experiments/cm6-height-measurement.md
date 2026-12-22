# Keeping CodeMirror's heights and viewport in step with the block widgets

Date: 2026-12-13. A design study: nothing on `master` changed. The spike code is on the local branch `spike/estimated-height` (not for merging;
it holds every switch named below). The probe scripts are under [cm6-height-measurement/](cm6-height-measurement/).

## Short answer

The frame waits treat a symptom. **CodeMirror is wrong mostly because we tell it nothing about the roots it has not drawn.** Every undrawn root counts as one text line
(about 20 px) in its height map, while a drawn root is 5 to 6 times taller (107 to 146 px on average). On top of that, its height map
**keeps a line's old height** through a decoration change of the same length. So a collapse or an expand of roots outside the viewport never
reaches it. The measure loop then has to discover the truth a viewport at a time, and on a long document it gives up. That is where
"Measure loop restarted" and "Viewport failed to stabilize" come from, and most of the machinery in `lezer-view.ts` follows from them.

A second finding changes how to read the soak's counters. **Most "stale" readings, and about 90 % of the height repairs, come from an
editor that is not on screen at all** (0 px high, below a narrow zoomed window). CodeMirror deliberately measures nothing there, and our check
reads the page anyway (section 5). That, and not the `contentDOMWidth` quirk, is the brief's "still stale after a narrow resize at a high
devicePixelRatio". The "B reads before the page settles" inference holds only for a minority: 15 of B's 55 stale readings were transient,
against 5 of A's 36.

Recommendation, in order (details in [Recommendation](#recommendation)):

1. **Skip the check while `!view.inView`** (public API, a one-line guard in `runGutterCheck` and `afterRepair`). It removes most of the false
   work and makes the counters mean something before anything else is judged by them.
2. **Upgrade `@codemirror/view` to 6.44.3** (the range in `package.json` allows it; only the lockfile holds 6.43.15). It fixes the
   `contentDOMWidth` quirk and has CodeMirror re-read line heights after any DOM mutation in the content, our own blocks included.
3. **Give CodeMirror a height model of the roots** (approach A below): `RootWidget.estimatedHeight` from the last measured height per
   root and collapse state, **together with** writing the heights of undrawn roots into the height map when a collapse or expand changes them, with
   the scroll anchor kept. Report the carried-over height upstream; a plain-CodeMirror reproduction is below.
4. **Then measure again** with the existing counters plus a count of measure-loop give-ups, and remove the detectors that no longer fire.
   Do not remove the frame waits first: they are cheap, they do avoid the transient readings, and they are the safety net while 1 to 3 land.

Keep what we have until step 3 is measured. A different scheduler (approach C) would only make the same guesses tidier.

## What was checked, and how

Each claim is marked **[source]** (read in `node_modules/@codemirror/view/dist/index.js`, 6.43.15, or in 6.44.3 from `npm pack`),
**[run]** (measured in Chromium with Playwright, from the demo page, built from this worktree), or **[soak]** (the soak's Chromium engine).

### 1. How CodeMirror estimates a root it has not drawn

- **[source]** A root is an _inline_ `Decoration.replace` over several lines, so the height map holds it as one `HeightMapText` line whose
  whole length is "collapsed". Its estimate is `max(widgetHeight, heightForLine(length − collapsed)) + breaks × lineHeight`
  (`HeightMapText.updateHeight`), and `widgetHeight` is the widget's `estimatedHeight`, or `oracle.lineHeight` when that is −1
  (`NodeBuilder.point`). `RootWidget` defines no `estimatedHeight`, so **every undrawn root is one line high**.
- **[run]** The demo's big documents, 1100 × 800, every root drawn once by scrolling through (probe 1):

  |                     | roots | estimate / root | real / root | content height before → after |
  | ------------------- | ----- | --------------- | ----------- | ----------------------------- |
  | Scheme (2751 lines) | 1250  | 23.4 px         | 139.2 px    | 29 269 → 173 993              |
  | JavaScript (2821)   | 940   | 23.0 px         | 107.3 px    | 21 647 → 100 894              |
  | Python (2773)       | 1155  | 26.1 px         | 145.8 px    | 18 091 → 101 058              |

  Real height over (source lines × line height), median (p10 to p90): Scheme 3.5 (2.5 to 4.3), JavaScript 1.8 (1.7 to 2.5),
  Python 1.75 (1.6 to 3.4). A block is far from one line, but quite predictable from its own source lines.

### 2. A decoration change does not reach an undrawn line

- **[source]** `HeightMap.applyChanges` rebuilds the changed range with `NodeBuilder` and calls `replace`. `HeightMapText.replace`
  keeps the **old height** when the new range is a single text line whose length is within 10 characters of the old one
  (`node.height = this.height`). A root whose decoration changed (a collapse, an edit box) is exactly that.
- **[run]** Reproduced in **plain CodeMirror, no block code** ([repro-height.ts](cm6-height-measurement/repro-height.ts)): 400 lines,
  lines 300 to 305 replaced by a widget with `estimatedHeight` 500, outside the viewport. The decoration is then replaced by one whose
  estimate is 50, then 900:

  |                                    | inline `Decoration.replace` | `block: true` |
  | ---------------------------------- | --------------------------- | ------------- |
  | `lineBlockAt(300).height` at first | 500                         | 500           |
  | after the estimate changed to 50   | **500**                     | 50            |
  | after it changed to 900            | **500**                     | 900           |

  Identical on 6.43.15 and 6.44.3. This is a small, reportable upstream issue: an inline widget's new estimate should replace the
  carried-over height when the widget heights differ.

- **[run]** What it does to us (probe 3, Scheme, 900 × 700, every root measured, scrolled to the middle, then collapse all):
  CodeMirror's content height right after the collapse is **168 209 px; the real one is 35 032**. After expand all it holds 39 479 against
  173 993. Python: 97 604 against 35 837. The undrawn roots keep the heights they had.

### 3. Why the measure loop gives up on a collapse of everything

- **[run]** Every measure round during that collapse (probe 4), without and with the spike:

  | round | without (viewport, content height)  | with estimates and seeding          |
  | ----- | ----------------------------------- | ----------------------------------- |
  | 1     | 27972–28748, 172 405                | 55750–55750 (empty), 37 506         |
  | 2     | 27972–29086, 171 270                | 53493–55750, scroll 86 997 → 36 948 |
  | 3     | 27972–29408, 170 350                | (heights only)                      |
  | 4     | 27972–29640, 169 626                | 0–1588, scroll → 0                  |
  | 5     | 27972–29854, 169 046                | (heights only)                      |
  | 6     | (heights only)                      | settled                             |
  | 7     | viewport moved again → **gives up** |                                     |

  Without the spike, each round finds the drawn roots much shorter than the map said, so the viewport needs more lines. The next ones
  are again 5 times shorter than their stale heights, so it grows by a little each round. `measureRequests` was 0 in every round: our
  own requests are **not** what restarts the loop. With the heights written in first, the loop converges, but this first version lost the
  scroll position. The spike now keeps it (`anchor`: a `scrollIntoView` effect to the line that was at the top, with its offset).

- **[run]** Collapse all, then expand all, from the middle and from the bottom of the document, with and without every root measured
  first; Scheme, JavaScript and Python; 200, 600 and about 3000 lines; Chromium (probe 7, 72 measure calls per row). WebKit on this Mac gave
  the same results for the 3000-line runs, number for number (the user agent was checked: same fonts, same discrete outcomes):

  | spike switches        | give-ups (7 rounds) | mean rounds | gutter numbers off on frame 2 |
  | --------------------- | ------------------- | ----------- | ----------------------------- |
  | none (today's code)   | **14**              | 4.07        | 0                             |
  | `est` (estimate only) | 15                  | 4.29        | **92** (2 runs, up to 185 px) |
  | `est,seed`            | 0                   | 3.72        | 0                             |
  | `est,seed,anchor`     | **0**               | **3.46**    | 0                             |

  Even a 200-line document (about 90 roots) makes today's loop give up on a collapse all. In these runs today's machinery hides that
  completely: no gutter number was off on frame 2 and no viewport was undrawn, with or without the spike. **The estimate alone makes
  things worse.** An undrawn root that keeps a stale height is still wrong, and now the drawn ones are not. It only works together with the seeding.

- **[source]** At the 7th round (`i > 5`) `EditorView.measure` breaks **before** making that round's update. The heights it just
  read stay in the map, but no plugin (the gutter) and no draw sees them. Pending `measureRequests` stay in the array and
  `measureScheduled` is reset to −1: they are **not dropped**, as the brief says, but wait for the next `requestMeasure` from anyone. In this
  editor someone calls it within a frame almost always, so the practical risk is the dropped update, not the requests.

### 4. Other claims of the brief

- **`contentDOMWidth` quirk: confirmed [source], fixed upstream.** 6.43.15 assigns `this.contentDOMWidth = domRect.width` before
  comparing `contentWidth` with it. 6.44.0 (2026-11-25) keeps `oldContentWidth` and compares with that ("Fix an issue where the editor could
  miss changes in its width and fail to properly update estimated content height", changelog). [run] I could not make it show: a resize from
  1100 to 275 or 220 px at devicePixelRatio 1, 2.5 and 3.5 with wrapping on, Scheme and Python, gave 0 stale lines in 60 frames on
  both versions. The oracle's line length followed the width on 6.43.15 too, because new line heights make `mustRefreshForHeights`
  refresh it anyway (probe 5). The soak's narrow-window cases turn out to be something else (section 5: an editor out of view). The
  upgrade fixes the code path anyway, but **it is not the cause of the "still stale" cases**.
- **"refresh" is cheaper than it looks [source, run].** `mustMeasureContent = "refresh"` re-reads the text metrics, but the height
  map is rebuilt from estimates only when `oracle.refresh` reports a changed line height (more than 0.3 px) or a changed wrapping, that is on a
  zoom or a font change. A refresh at the same zoom left all 173 993 px in place (probe 3). On a zoom, though, every off-screen root
  goes back to one line, so the estimates of approach A matter there too.
- **6.44.0 re-measures after any DOM mutation [source].** 6.43.15 already calls `requestMeasure()` after a mutation that changes no
  text, but re-reads line heights only when the content's total height changed. 6.44 also sets `mustMeasure` in `processRecords` for
  **any** observed record. CodeMirror observes the content with `subtree: true, attributes: true`, so a mutation **inside our widgets**
  (collapse classes, an edit box, a drop gap's class) counts. After the upgrade, our private `mustMeasureContent` write is redundant
  for every height change that comes with a DOM change. It stays needed only for changes with no mutation (a font that loads, a
  rewrap, a CSS state).

### 5. The "B reads before the page settles" inference

Measured on the spike branch with an `observe` switch. When the check finds stale heights, it does **not** repair at once: it reads the page
again on each of the next 4 frames and records when the stale reading went away on its own, and whether a CodeMirror measure had run in
between. 1800 sequences per side, seeds 1 to 1800 for both, Chromium, the soak's own mix (long documents, wrapping, zoom, touch, drags),
run one after the other on this machine:

|                                                         | A (today: 1 frame, then a keyed `requestMeasure`) | B (`requestMeasure` at once) |
| ------------------------------------------------------- | ------------------------------------------------- | ---------------------------- |
| failures                                                | 0                                                 | 0                            |
| checks                                                  | 47 176                                            | 71 987                       |
| stale readings (`staleTrue`)                            | 54                                                | 72                           |
| observed (the first of a run of stale readings)         | 36                                                | 55                           |
| healed with no repair, by frame 1 / 2 / 3 / 4           | 0 / 1 / 2 / 2                                     | 7 / 4 / 4 / 0                |
| of the healed, after a CodeMirror measure               | 5 of 5                                            | 13 of 15                     |
| **still stale after 4 frames**                          | **29** (81 %)                                     | **38** (69 %)                |
| of those, over 20 px off / line wrapping on             | 26 / 26                                           | 32 / 34                      |
| of those, gone when the zoom scale is taken out         | 0                                                 | 0                            |
| repairs / of which changed no height (`falsePositives`) | 18 / 16                                           | 17 / 15                      |
| capped / gutter redraws                                 | 471 / 618                                         | 884 / 826                    |

**The inference holds only in part, and it is not the main story.**

- B does find transient readings that A does not: 15 against 5. They heal within 1 to 3 frames, nearly always after a CodeMirror measure. So
  B reads **before CodeMirror's own next measure has caught up**. That is a narrower thing than "before the page settles", and it
  accounts for about half of B's extra findings. The other half are extra sightings of the persistent cases below (B checks 50 % more often).
- **Most stale readings, on both sides, are not about timing at all.** They persist for 4 frames, they are tens of pixels off, they
  happen with line wrapping on, and the repair (a forced `"refresh"` re-measure) **changes nothing** in 16 of 18 (A) and 15 of 17 (B)
  cases: CodeMirror reads the same heights again.
- **What they are [soak, run]: an editor nobody can see.** A third run of A reported each persistent case with its details through
  `console.error`; it was stopped after 1122 sequences, with 9 cases, on seeds 111, 162, 346, 572, 706, 746, 782, 903 and 1044. Eight of those (all but 706) are
  seeds the full A run listed as persistent too. All 9 are in a window 200 to 275 px wide at devicePixelRatio 2 to 4. 6 are
  in **text mode** (plain wrapped text, CodeMirror holding 20 or 39 px where the page shows 39 to 78), so they are not about blocks
  at all. Seeds 782 (Rust, blocks) and 903 (Pyret, text) replayed with more detail: `view.inView` was **false**, and the editor's
  scroller was **0 px high, below the bottom of the window** (top 251 in a window 200 high; top 363 in 267): the toolbar fills the
  narrow, zoomed window. [source] `ViewState.measure` returns at once when `!this.inView && !inWindow(view.dom)`, so CodeMirror measures
  nothing, by design. Our check reads the page anyway, calls it stale, "repairs" it, finds nothing changed, and retries.
  This is also the brief's "narrow window at devicePixelRatio 2.5 to 4, heals in 0.1 to 0.6 s" (its section 3, item 4). Those cases heal when the window grows
  again, not when the width quirk is fixed.
- **Consequence:** a check that skips an editor that is not in view (`view.inView` is public) removes about 80 % of the stale readings and
  about 90 % of the height repairs on both sides, with no visible change: nobody sees the line numbers of an editor 0 px high.
- So the frame waits are worth keeping (they avoid about 10 transient repairs per 1800 sequences at no cost), but neither side
  repairs the persistent cases, and no scheduling change will. **Nothing in the original A/B data said that these repairs were useless; the
  observation does.**

### 6. Where the repairs actually go [soak]

In the A run above (1800 sequences): 47 176 checks, 54 stale readings, **18** height repairs (16 of which changed nothing), **618
gutter-only redraws**, 471 refused by the cap of two. The 2026-12-07 A/B shows the same ratio: 484 to 609 gutter redraws against 4 to 130
repairs. **About 95 % of what the check repairs is the gutter alone**: CodeMirror's heights are right, its gutter was not redrawn. The dropped update of a measure loop that gave up (section 3) is one
known way to get there. Our own private writes to the height map (`feedUnmeasured`, the seeding) are another, since no update follows them.

## The approaches

Each one names what it would remove from `lezer-view.ts`. Present today:

| piece                                                                                    | what it does                             | private CodeMirror members it uses                   |
| ---------------------------------------------------------------------------------------- | ---------------------------------------- | ---------------------------------------------------- |
| `remeasureHeights`                                                                       | makes CodeMirror re-read heights         | `viewState.mustMeasureContent`                       |
| `afterMeasure`                                                                           | runs after an update or measure          | `updateState`                                        |
| `remeasureLater`                                                                         | re-read after an edit                    | (via `remeasureHeights`)                             |
| `checkGutterLater` / `runGutterCheck` / `afterRepair` / `retryCheckLater` / `judgeLater` | compare and repair                       | gutter plugin's `syncGutters`, `viewState.viewports` |
| `checkDrawnLater` / `redrawIfUndrawn` / `viewportUndrawn`                                | redraw an undrawn viewport               | `docView.lineAt`                                     |
| `feedUnmeasured`                                                                         | heights of drawn lines no viewport holds | `viewState.heightMap.updateHeight`, `heightOracle`   |
| `fixGaps` / `fixGutterMin`                                                               | spacer heights, gutter min-height        | `viewState.viewports`                                |
| the cap and the token bucket                                                             | loop protection                          |                                                      |

### A. Tell CodeMirror the truth: a height model of the roots

**Idea.** CodeMirror is built to work from good estimates; we give it the worst possible one. (1) `RootWidget.estimatedHeight` returns the
last measured height of that root's line, keyed by id and collapse state (learned from the `ResizeObserver` we already have on every drawn root).
For a root never drawn it returns its source lines × line height × the running average ratio of the roots measured so far. (2) Where heights
of undrawn roots change with no text change (collapse, expand, collapse all, a mode switch), write the new estimates into the height map
with the same private call `feedUnmeasured` uses, and keep the scroll anchor. The public way, once upstream (section 2) is fixed, is a
`RootWidget.eq` that includes the collapse state: CodeMirror would then take the new estimate itself.

**Symptoms.**

- _Line numbers beside the wrong blocks after a collapse or a scroll_: the measure loop no longer has to discover each root's height, so it
  stops giving up on big collapses ([run], probe 7: 14 give-ups in 72 collapse/expand calls → 0, mean rounds 4.07 → 3.46; expand all
  gets the exact content height at once). Fewer dropped updates should mean fewer gutter-only redraws; that part is not measured yet.
- _Viewport moved but old lines still on the page_, _`posAtCoords` exception in `scanTile`_: both follow a measure loop that gave up
  (soak seeds 604247, 4303813, 8705528, 10121 in the comments). They should become rare. Measure before deleting `checkDrawnLater` and
  `redrawIfUndrawn`.
- _Scroll bar and scroll position_: right from the first draw ([run]: initial content height 110 744 px with the spike against 29 269
  without, for a real 142 000 to 174 000; Python 90 282 against 18 091 for 96 000 to 101 000).
- _Heights that change after drawing, or with no document change, inside the viewport_: **not addressed**. The root observer and a
  re-measure stay.

**Removes, if the measurements agree:** `checkDrawnLater`, `redrawIfUndrawn`, `viewportUndrawn` (`docView.lineAt`), most uses of
`syncGutters`, probably the token bucket. Adds a private `heightMap.updateHeight` call in one more place, until upstream takes the fix.

**Costs.** About 100 lines (the spike's estimate, seeding and anchoring are about 95). Performance: one `Map` lookup and one `lineAt` per root when the map is
built, and a loop over the roots on collapse all (1250 roots, under a millisecond in the probes). No effect on accessibility or the drag
layer.

**Main risk.** A wrong estimate shows as a jumping scroll, and a seeding that moves the content above the scroll position must keep the
anchor: the first version lost it (scroll 86 997 → 0 in probe 4), and `anchor` fixes that. The estimate **without** the seeding is a regression:
gutter numbers off by up to 556 px on frame 2 after a collapse all (probe 2, Scheme at the bottom; probe 7, JavaScript), because the drawn
roots are then right while the undrawn ones keep stale heights. The two parts must land together. **Cheapest experiment that would prove it wrong:** the spike with anchoring added, run on the
soak-regression seeds and on 1000 soak sequences against the same seeds without it. If the counts of "Viewport failed to stabilize" and
"Measure loop restarted", of `gutterSyncs` and of `repairs` do not fall by at least half, the premise is wrong and the frame waits are
not treating what I think they treat. The soak needs a counter for the first two first: they are `console.warn`, and its "exception"
invariant only looks at `console.error`, so today **no soak has ever counted a give-up**.

### B. Heights that only change through an editor update

**Idea.** Stop heights changing behind CodeMirror's back. Most of this is done already: a hovered gap grows through a pseudo-element out
of the flow (`core.css`, after the 412-repair hover loop). What is left: during a **touch drag every gap in the program grows to 44 px**
(`.blocks-touch-drag .blocks-gap { min-width: 44px; min-height: 44px }`), which changes the height of every root, drawn or not, with no
change CodeMirror can see. The drop gap that opens under the pointer and the focus outline are smaller cases. Hit areas can grow invisibly
(`::before` with a negative inset) and drop indicators can be overlays; the drop line in `drop-line.ts` already is one.

**Symptoms.** Removes the causes of seeds 7000562 (hover flip), 9057 and 1252 (a frame without a gap's space after a drop) rather than
catching them. Does nothing for the undrawn roots (section 1), the measure loop or the viewport.

**Removes:** probably `remeasureLater` (its only job is the frame after a drop) and the token bucket, after a soak. Nothing private.

**Costs.** CSS and the drag layer's hit testing (larger invisible targets must still be what `elementFromPoint` finds). A touch drag
without layout growth looks different: the gaps cannot all open; one could open near the finger as an overlay. Small to medium.

**Main risk.** Some affordance really needs space: a drop gap that pushes the blocks apart shows _where_ the block will go. **Cheapest
experiment:** count the root `ResizeObserver` callbacks per cause in a soak (tag them with the last pointer, focus or drag event within 50 ms).
If fewer than a third of the stale readings follow such an event, this approach is worth little on its own.

### C. One scheduler for all post-update work

**Idea.** Replace the separate flags and timers (`remeasureLater`, `checkGutterLater`, `afterRepair`, `checkDrawnLater`, the retry and
judge timers, `redrawIfUndrawn`'s microtask) with one state machine. Inputs: CodeMirror updates and the root observer. Each frame it runs
inside CodeMirror's own measure: read (compare), write (gaps, gutter minimum), then at most one re-measure request. It acts only after a
"settled" signal: a frame with no root resize and no update.

**Symptoms.** Same coverage as today, by construction. Its value is fewer moving parts, one place to put loop protection, and no
double waits.

**Removes:** the timers and most flags; keeps every private call.

**Costs.** A rewrite of about 500 lines that the soak has tuned seed by seed; each of those seeds has to pass again. No effect on
performance, accessibility or dragging.

**Main risk.** It encodes the same guesses in a tidier shape: CodeMirror is still told nothing (sections 1 and 2), so it still gives up,
and the scheduler still repairs afterwards. The "settled" signal also needs the inference of section 5 to hold. **Cheapest experiment:**
section 5's measurement is that experiment's first half, and it already weakens the idea. Only 5 (A) to 15 (B) of 1800 sequences' stale readings
were transient, so a perfect "settled" signal would save about 10 repairs per 1800 sequences. The second half would be the scheduler behind a
flag, compared on the same seeds; it is not worth building for that gain.

### D. Our own gutter, positioned from the page

**Idea.** In block mode, draw the line numbers ourselves from the drawn lines' positions (`.cm-line` offsets) instead of CodeMirror's height map:
one absolutely positioned number per drawn root, updated by the root observer and by updates. Text mode keeps CodeMirror's `lineNumbers()`.

**Symptoms.** Line numbers can no longer disagree with their blocks, whatever the height map holds: that is about 95 % of today's repairs
(section 6). The viewport symptoms (undrawn lines, `posAtCoords`) are untouched, and so is the scroll height.

**Removes:** `gutterStale`, the private `syncGutters`, `fixGutterMin`, and part of the reason for `fixGaps` (a spacer that is off then moves
lines and numbers together).

**Costs.** A gutter is not just numbers: the page's own gutters (`extensions`) and CodeMirror's gutter API would no longer line up with ours in
block mode. That is a public behaviour change for pages that add gutter markers. Accessibility: CodeMirror's gutter is `aria-hidden`, and ours would be too.
Medium size. The gutter must scroll and stick like CodeMirror's.

**Main risk.** It hides a wrong height map instead of fixing it: the scroll height, the viewport and `posAtCoords` still use the map.
**Cheapest experiment:** in a soak, count the line-number invariant failures and `gutterSyncs` that happen while `heightsStale()` is
false. If they are rare, the own gutter buys little beyond what the frame waits already give.

### E. No virtualisation below a size

**Idea.** CodeMirror 6 has no public "draw everything" switch (no `viewportMargin` as in CodeMirror 5). Its private `viewState.printing`,
which it sets for a print, makes the viewport the whole document. Below a size, set it.

**[run] Cost** (probe 6, Chromium, 900 × 700; a two-frame wait is about 33 ms):

| document                      | draw everything         | DOM nodes    | edit, 2 frames | collapse all, 2 frames |
| ----------------------------- | ----------------------- | ------------ | -------------- | ---------------------- |
| Scheme 375 lines, 170 roots   | 64 ms (virtualised: 33) | 6 564 (286)  | 34 ms (34)     | 33 ms (33)             |
| Python 373 lines, 155 roots   | 56 ms (32)              | 6 822 (528)  | 35 ms (35)     | 34 ms (33)             |
| Scheme 2751 lines, 1250 roots | 425 ms (34)             | 48 252 (286) | 67 ms (33)     | 85 ms (35)             |
| Python 2773 lines, 1155 roots | 392 ms (34)             | 50 822 (528) | 75 ms (34)     | 91 ms (34)             |

**Symptoms.** Below the cutoff every line is drawn and measured: no estimates, no gaps, no undrawn viewport, no lines outside a viewport.
Heights changed after drawing still need the observer and a re-measure; the gutter can still miss an update.

**Removes** below the cutoff: nothing that can be deleted, since documents above it still need everything. That is its weakness.

**Costs.** Free to about 400 lines, about 35 to 60 ms per edit at 3000 lines (too much for the documents we care about). It relies on a private flag
whose meaning is "printing" (CodeMirror resets it 500 ms after a print), so it is fragile in its own way.

**Main risk.** It hides the bugs from the soak's short documents and leaves them in the long ones, where the soak finds most of them already
(the long-document seeds of the comments). **Cheapest experiment:** none needed to reject it as the main approach. As a complement, a soak with
the cutoff at 500 lines would show whether the short-document failures were ever height bugs.

### F. Fix CodeMirror upstream, or carry a patch

Three concrete items, in order of value:

1. **Take 6.44.3** ([source]; no report needed): the width quirk (section 4), re-measure after any content mutation (section 4), "measure
   requests from the previous state are cleared up by `setState`" (6.44.3). The range `^6.43.15` already allows it, so it is a lockfile change plus a soak.
2. **Report the carried-over height** (section 2): plain-CodeMirror reproduction ready. The fix is probably one condition in
   `HeightMapText.replace` (do not keep the old height when `widgetHeight` changed). Until it lands, it could be a 3-line `patch-package` patch, but the
   seeding of approach A gets the same result without patching.
3. **Ask for a public "content heights changed"** (`viewState.mustMeasureContent` / `setMustMeasure` as API) for widgets whose height changes
   with no DOM mutation. After item 1 this is the only remaining use of `mustMeasureContent`, and a request with a clear use case.

The give-up of the measure loop (section 3) is by design: an upstream change there is unlikely, and with item 2 and approach A we should not
reach it.

**Costs and risks.** Item 1 changes a lot of CodeMirror at once (6.44.0 is a long changelog). **Cheapest experiment:** the soak-regression browser tests and a
1000-sequence soak on 6.44.3 against the same seeds on 6.43.15.

### Rejected without a spike: one block widget (`block: true`) per root

It would make the public API carry estimates and their changes (the plain reproduction shows `block: true` picks up a new estimate).
But it changes what a root is to CodeMirror: no `.cm-line` (every `:scope > .cm-line` query here, `posAtDOM`, the cursor beside a root, the
"one root per line" rule), and no line numbers by default (it would need `lineNumberWidgetMarker`). Approach A gets the estimates without that.

## Recommendation

**Guard the check with `view.inView`, do F1, then A, then measure; keep the rest of today's code until the counters say otherwise.**

- The `inView` guard is not one of the approaches; it is a fix to the instrument. 29 of 36 (A) and 38 of 55 (B) stale readings, and 16 of
  18 repairs, were an editor that CodeMirror does not measure because nobody can see it. Every comparison of approaches by `heightStats()`
  is skewed by them until they are gone.
- F1 is a lockfile change that fixes a real (if not yet observed) width bug and makes the private `mustMeasureContent` write redundant for
  every height change that comes with a DOM change.
- A is the only approach that attacks the main cause: CodeMirror's height map is wrong for everything not drawn (sections 1 to 3), by
  a factor of 5 to 6 and after every collapse. It is small, keeps the drag layer and accessibility as they are, and its failure would
  show in the counters the soak already totals.
- B is worth doing for the touch drag alone (every gap in the program grows), independently of A.
- C is a cleanup to consider **after** A and B, once fewer cases remain to schedule. Before that it would rewrite tuned code without changing what it
  reacts to.
- D treats the most frequent repair (the gutter) but hides rather than fixes the map. Revisit it if, after A, gutter redraws are still most
  of the repairs.
- E is cheap for small programs and useless for the large ones we care about.

The frame waits themselves: the A/B of 2026-12-07 and section 5 say they cost little and avoid repairs. Keep them until A has shown which detectors still fire.

## Built (2026-12-13)

The guard, F1 and A were built on this branch, in that order. The soak runs are all 1,800 Chromium sequences on the same seeds
(`--batches 300 --field-min 0 --fresh --seed 1`), against soak A of section 6.

|                             | soak A        | `inView` guard | + 6.44.3 | + height model |
| --------------------------- | ------------- | -------------- | -------- | -------------- |
| failures                    | 0             | 0              | 0        | 0              |
| stale readings              | 54            | **0**          | 0        | 1              |
| repairs (changed nothing)   | 18 (16)       | **0**          | 0        | 1 (0)          |
| checks skipped, out of view |               | 408            | 421      | 406            |
| measure loops that gave up  | (not counted) | (not counted)  | 10       | **4**          |

- **The guard** (`9ab334d8`). Every stale reading and every repair in that soak came from an editor out of view. The repair path is
  nearly idle now: what is left for it to do is the gutter, which is synced, not repaired.
- **The give-up counter** (`45d7dbf9`). The soak runner counts CodeMirror's `console.warn` give-ups (`giveUps`).
- **6.44.3** (`b9042baa`). It does not change collapse-all: the probe gave up 14 times in 72 calls, as on 6.43.15, in the same Scheme
  cases. It did break something silently. 6.44 added `hasGap` to the private `MeasuredHeights`, so `feedUnmeasured`'s object made the
  call throw, and its `catch` hid that. The browser suite and the soak passed regardless. Fixed in `643b625e`:
  - one helper builds the object;
  - a refusal is counted (`privateFailures`);
  - a jest test makes the real call (`spec/height-map-private.test.ts`), with a root that spans lines. A one-line widget is not in
    the map, and a plain-text gap never calls `hasGap`.
- **The height model** (`cfa8e213`). The spike's way of seeding (heights written into the map with `updateHeight`) failed in the soak
  in three ways, all from writing outside CodeMirror's update cycle:
  1. Written after the collapse's transaction, or when the collapse changed nothing, the map moved under spacers that no update drew
     again (seed 1076).
  2. Written before it, the update saw no change of the total height. So it did not make its viewport lines again, and `lineBlockAt`
     and the gutter answered from old tops (seed 663, 24 px).
  3. Anchored on the top line, the scroll put back after the focus had brought the focused root into view took the root off the page
     (`e2e/ported/collapse-all-focus`).

  What was built does no writing of heights. A collapse replaces no decoration (`RootWidget.eq` is by id), so CodeMirror keeps each
  line's node with the widget height it had when it was made. For each root whose height the collapse changes and that is not drawn,
  the node gets the estimate as `widgetHeight` and is marked `outdated`. The measure the collapse asks for anyway estimates it again
  from that, as a change of heights inside CodeMirror's own cycle, which draws everything else from it. The anchor stays, on the
  focused block when there is one.

  Probe (72 calls per engine): 14 give-ups → 0 in Chromium and WebKit, 4.07 → 3.36 rounds, no number off its block, top line kept in
  43 (Chromium) and 35 (WebKit) of 72. `e2e/height-model` fails without the model in Scheme and passes with it.

Still private: `widgetHeight` and `outdated` on the map's nodes and the branch layout `nodeAt` walks. `privateFailures` counts a node
that is not laid out that way, and the soak shows it. The 4 give-ups left were not looked at.

### Later the same day: `feedUnmeasured` removed, frame waits kept

**`feedUnmeasured` is gone.** It gave CodeMirror the heights of drawn lines that belong to no viewport (an empty line beside the
viewport the selection keeps after an undo). CodeMirror 6.44.0 measures those lines itself ("Avoid continuing with stale height
data…", and the `gaps` of its measured heights). With it switched off, `soak-regressions` seed 4800132 (WebKit) fails 10 in 10 on
6.43.15 ("the line at 8418 is 19.5 px high, CodeMirror holds 25.5") and passes 10 in 10 on 6.44.3. Seed 5002643 passes 6 × 6 on 6.44.3.
`estimatedHeight` has nothing to do with it: those lines are text, not widgets. One private call fewer: `viewState.heightMap.updateHeight`.

**The frame waits stay.** `remeasureLater`, `afterRepair`, `checkGutterLater` and `checkDrawnLater` wait a frame, then a keyed
`requestMeasure`. Two replacements were tried, on the same seeds (1,800 sequences per engine):

|                                               | A: frame, then measure (kept) | B: measure at once (from a microtask) | C: a measure round that only waits, then the measure |
| --------------------------------------------- | ----------------------------- | ------------------------------------- | ---------------------------------------------------- |
| failures, Chromium / WebKit                   | 0 / 0                         | 0 / 0                                 | 0 / not run                                          |
| height checks, Chromium                       | 45,815                        | 69,758                                | 70,787                                               |
| stale reads (all repaired), Chromium / WebKit | 1 / 2                         | 18 / 16                               | 5 / –                                                |
| refused by the cap, Chromium                  | 471                           | 897                                   | 943                                                  |
| measure loops that gave up, Chromium          | 4                             | 4                                     | 5                                                    |

B is the 2026-12-07 result again, so the out-of-view guard did not change it: the check reads before CodeMirror's own next measure
and repairs what that measure would have put right. C keeps the timing but not the cost. A measure round is not an idle wait: CodeMirror
reads the lines in it, and what it finds sets off more checks. A frame is the cheaper wait.

A request made during CodeMirror's measure loop (our update listener runs inside it) adds a round to that loop. That is a second reason
not to call `requestMeasure` straight from the listener.

### Six more workarounds removed; the height code moved to `src/heights.ts`

Each workaround written for 6.43 was switched off in a copy of the demo and run against the soak-regressions, height, line-number and
collapse tests (98), on 6.44.3 and on 6.43.15. All passed with any one of them off, on both versions. The only failure was seed 4800132 on
6.43.15, which was `feedUnmeasured`'s. So the recorded sequences no longer reproduce what these workarounds were added for, on either
version: the tests are no evidence either way, and the soak had to decide.

| Soak (1,800 sequences per engine, same seeds)      | Chromium                                            | WebKit                                                                   |
| -------------------------------------------------- | --------------------------------------------------- | ------------------------------------------------------------------------ |
| all seven off (the six below and the gutter check) | 0 failures                                          | 1 failure: seed 546, line numbers 66 px off after a measure loop gave up |
| the six off, the gutter check on                   | 0 failures; stale heights found 1 time (baseline 1) | 0 failures; stale heights found 3 times (baseline 2)                     |

Seed 546 failed 3 in 3 replays with the gutter check off and passed 3 in 3 with it on. Removed: the "refresh" re-measure after a resize
(6.44.0 fixed "the editor could miss changes in its width"), `fixGaps`, `fixGutterMin`, `remeasureLater` (marked "STILL NEEDED" on 6.43),
`checkDrawnLater` and `redrawIfUndrawn` with the private `docView.lineAt`. `lezer-view.ts` lost 250 lines and 8 of its 15
`requestAnimationFrame` calls.

The rest of the height code (counters, re-measure, gutter check, estimate model, the observer of drawn roots) moved to `src/heights.ts`
(`createHeights(host)`); `lezer-view.ts` reaches it through `remeasure`, `checkLater`, `checkAfresh`, `afterResize`, `seed`, `attach`
and `destroy`.

Private CodeMirror state still used, all but one in `heights.ts`:

| What                                         | Where                                                       | Why                                                                                  | Way out                                                                   |
| -------------------------------------------- | ----------------------------------------------------------- | ------------------------------------------------------------------------------------ | ------------------------------------------------------------------------- |
| `updateState`                                | `afterMeasure`, `interact.ts`, one place in `lezer-view.ts` | not dispatching inside an update                                                     | none public                                                               |
| `viewState.mustMeasureContent`               | `remeasure`                                                 | re-read the line heights after a change CodeMirror cannot see                        | not tried: whether `requestMeasure()` alone is enough on 6.44             |
| `viewState.viewports`                        | `heightsStale`                                              | compare only the lines CodeMirror measures (the selection's extra viewport included) | not tried: `view.viewport` alone                                          |
| the gutter plugin's `syncGutters`            | the gutter check's redraw                                   | the gutter after a measure loop gave up (seed 546)                                   | an upstream report: a loop that gives up leaves the gutter on old heights |
| height-map nodes' `widgetHeight`, `outdated` | `seed`                                                      | estimates of undrawn roots after a collapse                                          | upstream: `HeightMapText.replace` keeps the old height                    |

**Tried 2026-12-14.** `viewState.viewports` → `view.viewport`: 0 failures in 1,800 sequences per engine, stale heights found 0 and 1
times, so it was replaced. `mustMeasureContent` → a plain `requestMeasure()`: 2 failures in Chromium (seeds 545 and 1270, roots in the
viewport with no element after a measure loop gave up), 6 in 6 on replay with that change alone. The flag stays. CodeMirror 6.44 sets
it itself when its observer sees the content change (`processRecords`), but not for every change our blocks make.

## The measure loop's give-ups (2026-12-14)

The soak still saw CodeMirror's measure loop give up ("Viewport failed to stabilize") about 4 times in 1,800 sequences per engine. A
give-up is a `console.warn`, no failure, so the soak only counted them. It now writes each one to `giveups.jsonl` with the seed, the step
and the whole sequence, which `e2e/soak-run.ts` can replay. Each give-up below was replayed with every round of the loop logged (the
viewport before and after, the heights that changed, and what started the loop).

| Seed | Engine              | Language           | Step                         | What started the loop                                                                        |
| ---- | ------------------- | ------------------ | ---------------------------- | -------------------------------------------------------------------------------------------- |
| 479  | Chromium            | WeScheme, wrapping | 5, collapse all (Ctrl-Alt-[) | `collapseAll` → `seed` → `lineBlockAtHeight`, a measure forced in the middle of the collapse |
| 545  | Chromium            | SQL, wrapping      | 4, a scroll                  | the scroll                                                                                   |
| 546  | Chromium and WebKit | WeScheme           | 7, Space                     | the scroll that follows                                                                      |
| 1270 | Chromium and WebKit | Python             | 5, copy and paste into a gap | the scroll to the pasted block                                                               |
| 1536 | WebKit              | CSS                | 15, move up                  | the scroll that follows                                                                      |
| 439  | WebKit              | WeScheme           | 11, first block, then unfold | "Measure loop restarted"; does not give up on replay, in either build                        |

**Two causes, both ours.**

1. **The collapse measured before it seeded** (seed 479). `seed` read the line at the top of the scroller with `view.lineBlockAtHeight`.
   That call measures first whenever a measure is pending, and the collapse's is. So CodeMirror measured right after the collapse,
   before `seed` had given the roots it does not draw their collapsed heights. Every new viewport held roots at their old, expanded height
   (459 px where they now measure 28). It found the truth one viewport at a time and ran out after 7 rounds. The line is now read from the
   lines CodeMirror last laid out (`view.viewportLineBlocks`), which measures nothing, so the seed comes first.
2. **The estimates of roots not yet drawn were 2 to 3.5 times too high** (seeds 545, 546, 1270 and 1536: a long scroll, by the user or by
   the editor bringing a block into view). Each new strip of the document was nothing like its estimate (114 px where it measured
   33; 191 where it measured 24, 0 or 276). CodeMirror moved the viewport after each strip and ran out of rounds. These are our own
   `estimatedHeight`s, from the model in `heights.ts`, and the model had two faults:
   - **A line can hold more than one root**: a comment after a statement, or statements CodeMirror draws on one line. `learn` gave each root
     the whole line's height. That is right for the root's own estimate, because CodeMirror takes the highest widget on a line, but it
     skewed the ratio of height to source lines. In seed 1270 a one-line, 7-character root was learned at 1,157 px, the ratio came out at
     5.3 where single roots give 1.7 to 3, and every root not yet drawn was estimated 3 times too high. Shared lines are now left out of
     the fit.
   - **Source lines are the wrong unit in WeScheme and SQL.** A one-line root of many blocks stacks them: a 228-character WeScheme line
     of 59 blocks is 784 px tall. Measured roots, each counted once, from the demo samples and soak programs (1,000 px wide, no wrapping):

     | Language   | Roots | Source lines × mean ratio (before)        | Source lines × a + blocks × b (now) |
     | ---------- | ----- | ----------------------------------------- | ----------------------------------- |
     | WeScheme   | 546   | 2.63× off (median), 68% off by 2× or more | 1.29×, 16%                          |
     | SQL        | 222   | 1.82×, 48%                                | 1.24×, 7%                           |
     | Scheme     | 117   | 1.26×, 0%                                 | 1.17×, 0%                           |
     | JavaScript | 85    | 1.12×, 0%                                 | 1.12×, 0%                           |
     | Python     | 56    | 1.04×, 2%                                 | 1.11×, 2%                           |

     The estimate is now a least-squares fit of the height on the source lines (times the line height) and the blocks, without a constant,
     kept as five running sums. It falls back to the source lines alone until 4 roots are measured, or if the fit gives a negative weight.
     The block count is cached per node (`WeakMap`: an edited root is a new node).

**What a user sees.** A give-up drops the update of the loop's last round. Each give-up was replayed with the page read when the warning
came, one frame later, and two frames later:

| Seed | Engine           | When the warning comes                                                            | One frame later          | Two frames later   |
| ---- | ---------------- | --------------------------------------------------------------------------------- | ------------------------ | ------------------ |
| 479  | Chromium         | 25 lines drawn of the 29 in CodeMirror's viewport; 3 line numbers off their lines | all drawn, numbers right | the same           |
| 545  | Chromium         | 16 lines drawn, 8 of them outside the viewport                                    | the same                 | drawn again, right |
| 546  | Chromium, WebKit | 11 line numbers off their lines                                                   | the same                 | numbers right      |
| 1270 | Chromium         | 12 lines drawn, 5 in the viewport; 11 line numbers off                            | the same                 | drawn again, right |
| 1536 | WebKit           | nothing wrong found                                                               | nothing                  | nothing            |

So a user can see a flicker: for one or two frames (17 to 33 ms) line numbers sit beside the wrong blocks, or part of the strip on screen
is missing. Then CodeMirror's next measure, and the gutter check for the numbers, set it right. Nothing stays wrong: the soak's invariants,
read once the step has settled, never failed on a give-up. In WebKit, seeds 479 and 545 did not give up on replay, and 546 gave up as in Chromium, with
the same glitch.

**After the fixes** (the anchor read, shared lines left out of the fit, the two-term fit): every give-up that replays is gone.
Seeds 479, 545, 546 and 1270 replay 2 times in 2 in Chromium without one, 546 and 1270 likewise in WebKit, and 1536 in WebKit. The same
soak (seed 1, 1,800 sequences per engine):

|                     | Chromium before | Chromium after | WebKit before | WebKit after |
| ------------------- | --------------- | -------------- | ------------- | ------------ |
| failures            | 0               | 0              | 0             | 0            |
| give-ups            | 4               | 1              | 4             | 0            |
| heights found stale | 1               | 2              | 1             | 2            |
| gutter redraws      | 612             | 605            | 613           | 617          |
| refused by the cap  | 469             | 469            | 516           | 506          |

Jest: 3,772 passed. Browser suite: 436 passed.

**Two more causes, found from the give-ups left** (seeds 1123 and 1202):

3. **The model outlived the layout it learned** (seed 1123, JavaScript). The sequence resized the editor narrow with wrapping on, and the
   model learned one-line roots of up to 520 px there, at a line height of 14. When the editor was made wider (line height 19.5, which
   rebuilt CodeMirror's map), every root it had not drawn was estimated from those: 95 px where they measure about 34. Separately, an
   estimate reaches CodeMirror only when it builds a line, so the roots it built before anything was measured kept that first guess.
   The model now records the layout it learned at (the line height, and the width in steps of 5% when lines wrap). On a change it forgets
   what it learned, and every root CodeMirror does not draw gets a new estimate (`seed`): at once, then again when the fit has 4 roots
   and 16. That runs in a task of its own (`setTimeout`). Done inside the ResizeObserver callback, the seed's scroll changed the watched
   elements before the observer had delivered, and Chromium logged "ResizeObserver loop completed with undelivered notifications".
4. **CodeMirror dropped the drag's classes** (seed 1202, CSS, a long press). This is a bug a user can see. A drag puts
   `blocks-dragging` and `blocks-touch-drag` on `.cm-editor` with `classList`. When CodeMirror's own classes change, as when the editor takes
   the focus, it writes the whole `class` attribute again, and ours went. So the gaps a finger's drag grows to 44 px shrank back 23 ms after
   they grew, with the finger still down. The roots changed height twice in that time, 3 times their height and back, and the measure loop
   ran out. The classes now also come through `EditorView.editorAttributes`, as a function that keeps those the editor has when CodeMirror
   writes (`lezer-view.ts`). A new test in `e2e/touch.e2e.ts` focuses the editor in the middle of a finger's drag: it fails without this and
   passes with it. Two smaller guards came with it. Heights measured during a drag are not learned. When a finger's drag ends, the roots
   CodeMirror does not draw get their estimates again (`ed.reseedHeights`, from `clearDrag` and `tdone`): it measured the lines it drew at
   the grown size, and kept those heights for the ones it no longer draws.

Every seed that gave up (479, 545, 546, 1123, 1202, 1270, 1536, 1741) replays without a give-up in Chromium and in WebKit, 1202 three
times in 3. The same soak (seed 1, 1,800 sequences per engine), from the first fixes to all of them:

|                     | Chromium, first fixes | Chromium, all | WebKit, first fixes | WebKit, all |
| ------------------- | --------------------- | ------------- | ------------------- | ----------- |
| failures            | 0                     | 0             | 0                   | 0           |
| give-ups            | 1                     | 1             | 0                   | 0           |
| heights found stale | 2                     | 2             | 2                   | 2           |
| gutter redraws      | 605                   | 607           | 617                 | 611         |
| refused by the cap  | 469                   | 478           | 506                 | 512         |

(A run between these, with the fix for 1123 but not for 1202, gave up twice in Chromium, on 1202 and 1741, and never in WebKit.) Jest:
3,772 passed. Browser suite: 437 passed.

**A give-up can leave the page empty (2026-12-22).** "Nothing stays wrong", above, was true of the seeds looked at then, not in general. In
soak seed 7800484 (Scheme, long, wrapped lines) the loop spent six rounds learning heights, corrected the scroll position in the last of them,
and so chose a new viewport in the round it gives up in. It draws nothing then. The page kept the lines of the viewport before, all of them off
the screen, and the editor was empty until the next scroll or edit: a later measure finds the viewport right and has nothing to report.
`checkDrawnLater` and `redrawIfUndrawn`, removed on 2026-12-13, were for this. One of them is back, in a smaller form without private fields
(`drawViewport` in `heights.ts`): when a measure's update is over and a line of `viewportLineBlocks` is not on the page, an update of nothing
draws it, in the same frame. The soak counts these (`redraws`). `e2e/undrawn-viewport.e2e.ts` makes the loop give up on purpose, so it does not
depend on the heights of one program.

**Still open.** Seed 1741 (HTML, a text edit at step 13) gave up in Chromium in the last two soaks, and never on replay: in every replay,
in both engines, each loop settled within its rounds. It depends on timing, and none of the four causes above applies to the one run
traced. Seed 439 in WebKit ("Measure loop restarted" after an unfold) is the same. The estimates still miss by 1.1 to 1.3 times at the
median, and a long jump into roots never drawn can still run the loop out. Two ideas left untried: learn the fit per kind of root (a
comment, a definition, a statement), and make a far jump with `scrollIntoView` to a measured target rather than by setting `scrollTop`.

## Reproducing

- Probes: `node doc/experiments/cm6-height-measurement/probeN.cjs [chromium|webkit]` with `NODE_PATH=node_modules` and the demo served on
  127.0.0.1:8181 (`npm run build:dev -w @bootstrapworld/cm6-blocks`, then any static server on `packages/cm6-blocks/demo`). Probes 2 to 4 need
  the spike branch, with `localStorage.cmbSpike` set to `est`, `est,seed` or nothing. The repro needs only `@codemirror/view` and `@codemirror/state`.
- Section 5: on the spike branch, build the demo with `--define:CMB_SPIKE='"observe"'` (A) or `'"B,observe"'` (B), then
  `npm run soak -w @bootstrapworld/cm6-blocks -- --e2e --batches 300 --field-min 0 --fresh --seed 1 --no-build --out <dir>`. The `obs*`
  counters are in `<dir>/progress-chromium.json` under `heights`. Add `detail` (`"observe,detail"`) and `--shrink-runs 0` to have each
  persistent case reported as a failure with its details; `--replay <seed> --no-build --out <dir>` replays one.
