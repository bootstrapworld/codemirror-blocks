# Experiment: structured text mode (the middle state of the mode button)

Status: scoped, not started. Base: `experiment/cm6-next` (the immutable-tree stack is merged; state-addressed queries exist).

## What it is

The mode button gets three states:

| State                | What the user sees                                   | What runs                                                                                  |
| -------------------- | ---------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| **text**             | CodeMirror's ordinary editor                         | only the language's highlighting; no tree work, no filters (today's "text" mode)           |
| **structured** (new) | the same text view, but it knows the program's shape | the Lezer tree, our node model, caret filters, structural keys and edits, no block widgets |
| **blocks**           | the program drawn as blocks over the text            | everything (today's "blocks" mode)                                                         |

Structured mode is the point where text editing and structure editing meet: the user types text, and the editor keeps the program well formed and can move, select and edit by node. Switching between any two states keeps the document, history, selection and folds (the spike showed a Compartment swap keeps them).

## What we have to build on

- `modeField` (`src/mode-state.ts`) holds `"blocks" | "text"` plus `entryDoc` for the net-zero undo rule. `switchMode(on: boolean)` (`lezer-view.ts`) reconfigures one Compartment with `blockExtension` or `[]`.
- The tree, node model and comment attachment are already built per state; the stack made them pure, so a _proposed_ edit can be queried (`posOf/rangeOf/nodeAt/parentOf/slotOf/placeOf(ed, state, …)`) before it is accepted.
- Block-mode keyboard navigation, selection, delete/cut/copy/paste, drag-move and the `describe`/label strings already exist, written against focused block elements.
- The "a program always parses" check exists as the transaction filter (`modeProblem`, the refusal to enter blocks mode on a parse error).

## Design

1. **Mode becomes a three-valued state.** `Mode = "text" | "structured" | "blocks"`. `setMode(mode)` takes all three; `isBlockMode()` stays true only for blocks, so no block-only code path changes. `ed.mode` widens. The old two-state calls (`setMode("text")`, `setMode(false)`) keep their meaning, so the compat mount and the old tests are untouched.
2. **A second Compartment extension, `structuredExtension`**, next to `blockExtension`. Blocks mode includes the structured part (a block editor also wants the caret filters when its text is edited in a box), so the structured extension is the shared layer and `blockExtension` adds widgets on top. That is the main refactor: separating "knows the tree" from "draws the tree".
3. **Caret and selection by node, no DOM per node.** The commands act on the CM selection through the tree: next/previous sibling, into a child, out to the parent, select node, grow/shrink the selection by level. Each is a pure function of `(state, selection) → selection`, built on the state-addressed queries.
4. **Structural edits are text transactions.** Delete, cut, copy, paste, move and "wrap in" run through the same code that block mode uses for the edit itself (spacing, comment attachment, parentheses) and produce a normal text change. Block mode already separates "decide the change" from "focus the block afterward"; only the second half stays block-specific.
5. **Well-formedness while typing.** Typing an opener inserts the pair, a closer steps over its match, delete removes an empty pair whole. A `transactionFilter` rejects or repairs a transaction whose result has error nodes (policy: see "Decisions").
6. **Presentation.** Node-extent and matching-bracket highlight, depth indent guides, the current node's name (breadcrumb or status line), gutter folds on any node (collapsed ids already live in a CM6 field), error marks.
7. **Accessibility.** No treeitem per node here, so the caret announces: on entering a node, a live region says its `describe` string and position (`2 of 5`, level). The label strings already exist.
8. **The button.** `mountModeToggle` (`src/mode.ts`) becomes a three-way control. The old class names and the `.blocks-toggle-btn` hook stay for the blocks/text pair; the new state adds a button or a cycle order (text → structured → blocks) with the same announcements ("Structured Mode Enabled"). The morph animation applies to structured ↔ blocks only.
9. **History across switches.** Today, going text → blocks clears history if the text was edited, because arbitrary text edits can leave a program that does not parse. Structured mode's filter guarantees a parse, so structured → blocks keeps history unless the document was loaded broken. Text → anything keeps today's rule.

## Decisions for the user (before stage B)

1. **Unparseable text in structured mode: refuse, or allow and mark?** Refusing gives the strongest guarantee and a cheap switch to blocks, but makes stepwise repair impossible (the spike's gotcha: a filter makes a broken document un-editable except by one fixing transaction). Allowing and marking keeps typing natural, and blocks mode stays unavailable until the errors are fixed. My lean: allow in the middle of an edit, but never let a _complete_ edit gesture leave an unbalanced program; mark the rest.
2. **Keys.** Share block mode's navigation keys where the meaning is the same (the same arrows with a modifier), or a lighter set for structured mode?
3. **Does structured mode get its own undo grouping** (a structural edit as one history step), or reuse CM's?

## Stages (each ends in a commit and its own tests)

- **A. Three-valued mode, no new behaviour.** `Mode`, `setMode`, the button, the compartment split (`structuredExtension` empty at first), the compat tests green. Tests: `spec/mode.test.ts` extended to all six transitions; every existing e2e still passes.
- **B. Read-only structure.** Node-extent highlight, bracket matching by tree, breadcrumb, folds, error marks, caret announcements. No edits change yet. Tests: jsdom for the decorations, Chromium e2e for the caret and announcements.
- **C. Structural motion and selection.** The pure `(state, selection) → selection` functions and their keymap. Tests: property tests like `spec/state-addressed.test.ts` (three languages × seeds): motion stays inside the program, grow/shrink round-trips.
- **D. Well-formedness while typing.** Pair insertion, step-over, whole-pair delete, the filter. Tests: soak ops for typed text (a new op family in `e2e/soak-run.ts`), plus the parse-fuzzer on structured transactions.
- **E. Structural edits.** Delete/cut/copy/paste/move/wrap through the shared edit code. Tests: reuse the block-mode edit specs against structured mode with the same expected text.
- **F. History across switches and the soak.** The keep-history rule, and the soak gets a mode axis (the sequence generator picks the mode and may switch).

Stages A and B are the spike's question ("does the split work and does the tree show through a plain view?"). C onward only if A and B hold.

## Risks

- **The split of `blockExtension`.** Block mode's code assumes a focused block element in many places (~570 position readers, focus restore, the renderer). Separating the structure layer is the real cost; stage A is built to find out how much leaks.
- **Caret announcements.** Live-region announcements on every caret move can be noisy. Needs a quiet rule (announce on entering a node of a different kind, not each character).
- **Selection across nodes** in a plain contenteditable is CM's, not ours: some selections can end inside a node's text that the tree treats as atomic. Only the structural commands guarantee a whole-node selection.
- **Language coverage.** Scheme, JavaScript, Python each have their own tree shapes and comment rules; the commands must be per-language where the shapes differ, and the soak must cover all three.
- **WebKit/Firefox.** Selection and focus differ; run the soak on WebKit as well as Chromium before calling a stage done.

## Verification plan

Each stage: jest, typecheck, the Chromium e2e, then a paired soak (jsdom 1 h, Chromium 1 h, WebKit 1 h) with fresh seeds; a failure is replayed on the previous stage's tip before it is called a regression.

## Stage A: result

Built on `experiment/cm6-structured-mode`. Jest (all of cm6-blocks): 2184 passed, 102 skipped, 0 failed; typecheck clean; Chromium e2e `morph`, `dialogs`, `motion-sequences` (28) green. `spec/mode.test.ts` gained 14 tests (all six transitions with doc/selection/history, folds through every mode, structured needs no parse, boolean compat, net-zero rule across text and structured, announcements, the cycling button, the plain button).

What changed (about 220 lines added, 40 removed, six source files plus the spec):

- `mode-state.ts`: `Mode = "text" | "structured" | "blocks"`. **entryDoc rule:** set when blocks is left (to text or structured), kept while moving between text and structured, null on entering blocks. Text <-> blocks is exactly as before; edits made over text then structured then blocks count as one stretch of text editing.
- `lezer-view.ts`: `ed.mode` is a `Mode`; `setMode(Mode | boolean)` (`false` is text, `true` is blocks); `setBlockMode` goes through the same path; `isBlockMode()` is true only for blocks; `onModeChange` gets the new value. The Compartment holds `structuredExtension` (empty, wired) for structured, and `blockExtension` (which includes it) for blocks; text holds nothing. `switchMode(to: Mode)`: the parse-error refusal applies only to entering blocks (structured needs no parse in stage A). Announcements: "Text/Structured/Block Mode Enabled".
- `mode.ts`: `mountModeToggle(ed, root, { cycle })`. **Decision:** the existing e2e and tests press the button once from text and expect blocks, so the three-way cycle (text, structured, blocks, text) is opt-in (`cycle: true`; the demo turns it on with `?structured`). Without it the button is the old pair, and structured goes to blocks. Classes `structured`/`text`/`blocks` beside `Editor`; the morph runs for any switch that involves blocks; text <-> structured is at once.

The leak count (the stage's measurement): in `lezer-view.ts`, 17 sites read `isBlockMode()` as a guard and are right for structured unchanged (they mean "blocks only"); no site needed `!isBlockMode()` to be split into text versus structured. Sites that really assumed two modes: 3 bool-to-string mappings (error report, listener call, `mode` getter), `switchMode` itself (boolean parameter, `[]` extension, the announcement text), the `setMode` recorder entry, and the toolbar pane's `aria-hidden` (text only; now not-blocks) in `mode.ts`; outside the library, the demo's first-paint poll (`mode === "text"`; now `!== "blocks"`). So about 6 sites in `lezer-view.ts` and 3 elsewhere. The split of the block layer is cheap so far because structured is empty; the real cost shows when stage B puts decorations in `structuredExtension`.

Surprises: none in the code; the e2e web server needs `CMB6_PORT` when something else holds 8177. The recorded `setMode` action now carries `{ mode }` instead of `{ blocks }` (nothing read the old key). Folds are not touched by the Compartment swap (tested).

## Stage B: result

Jest (all of cm6-blocks): 2205 passed, 102 skipped, 0 failed (21 new in `spec/structured.test.ts`); typecheck clean; Chromium `e2e/structured.e2e.ts` green (breadcrumb, one announcement per kind change, quiet typing, nothing in text mode).

Built (about 505 lines in the new `src/structured.ts`, 83 added in `lezer-view.ts`, 229 in the spec, 70 e2e). Pure functions over a `Host` of the state-addressed queries (`nodeAt/rangeOf/parentOf/slotOf`): `highlightRange`, `pathLabels`, `bracketPairs`, `announcement`, `shouldAnnounce` (the quiet rule), `foldAtLine`/`foldAround`; `structureOf(ed)` binds them for tests. The extension `structuredView(host)` draws them.

- **Scope choice:** presentation is in structured mode ONLY (`extensionOf("structured") = [structuredExtension, structuredPresentation]`); `structuredExtension` itself stays the shared empty layer, so block mode and its tests are unchanged.
- Node highlight `cmb-struct-node` on the innermost node at the caret (the node ending at the caret when none holds it), empty selections only.
- Brackets `cmb-struct-match`: the node's own closer (its last character) and its first matching opener outside its children (so `f(...)` in JS/Python pairs although the node starts at the name); caret before or after either one.
- Breadcrumb: `role=status aria-live=off`, `program > define > call` from the table labels, in a CM bottom panel. Live region (visually hidden, `aria-live=polite`) in the same panel: debounced 150 ms, says `describe`, `n of m` (when the slot has more than one) and `at level L`; silent while the document changes, and for a move to the same kind (`rowKey ?? kind`).
- Folds: **not** the block collapsed-ids field (it is owned by the renderer, which draws blocks); a simple CM replace decoration field (`...` placeholder, click to unfold) with a gutter marker on any line where a multi-line node starts, click toggles; keys are CodeMirror's own foldKeymap: Ctrl-Shift-[ / ] (Cmd-Alt-[ / ] on a Mac) fold / unfold the node around the caret, Ctrl-Alt-[ / ] fold / unfold every outermost multi-line node. Folds are dropped when the mode leaves structured (the field is part of the extension).
- **Fold keys are CM's defaults:** the four `foldKeymap` keys (replacing the earlier `Mod-Alt-[` toggle).
- **Shared with block mode:** the same four keys are aliases there (`foldBlock`/`unfoldBlock` collapse/expand the focused block only; Ctrl-Alt-[ / ] are collapseAll / expandAll), listed in the help dialog from the keys table. Ctrl-Shift-] stays "edit the comment" in block mode, so block unfold is Cmd-Alt-] only.
- Error marks `cmb-struct-error`: the parser's unparsed ranges plus error nodes, found by `errorRangesIn` (binary search to the first root in the viewport; no whole-tree scan); a missing closer (empty range) marks the last character.

Bench (`edit-bench.ts`, new `--mode`, 5000-line Scheme, p95 ms, start/middle/end): text 21.1/13.2/11.8, structured 21.8/14.4/12.9 (about +1 ms, within run noise; p50 +0.3 ms). Decorations are one `nodeAt` plus a few parent steps per selection or doc change.

Surprises: the extension is built before the editor object exists, so the host has `ready()` (a structured-at-startup view draws nothing until its first update); jsdom has empty `visibleRanges`, so errors use `view.viewport`; the parser reports each error twice (range and node), de-duplicated.

Decision for the user: should blocks mode also show the breadcrumb (it is harmless there)? I left it out.

## Stage C: result

Jest (all of cm6-blocks): 2273 passed, 102 skipped, 0 failed (66 new in `spec/structured-motion.test.ts`: 3 languages x 5 seeds x 4 properties, an edge test, 5 key-table tests); typecheck clean; Chromium `e2e/structured-motion.e2e.ts` green (plain arrows still move the caret by character and Shift-Right selects a character; the structural chords select next/previous sibling, into, out, grow, shrink, last, all siblings). Block mode and its tests unchanged.

Built (about 340 lines in the new `src/structured-motion.ts`, 110 in `keys.ts`, 10 in `structured.ts`/`lezer-view.ts`, 285 spec, 66 e2e). Pure functions `(host, state, {anchor, head}) -> {anchor, head} | null` over `nodeAt/rangeOf/parentOf/slotOf` plus `roots`: `nextSibling`, `previousSibling`, `firstChild`, `parent`, `firstSibling`, `lastSibling`, `selectNode`, `grow`, `extendNext`, `extendPrevious`, `selectSiblings`; `wholeNodes` says whether a range is exactly sibling nodes. The result is always whole nodes (range of the first node to range of the last); `null` at an edge (the key is still consumed, nothing happens). Grow/shrink: `historyField` (StateField) holds the selections grow came from; shrink restores the last one exactly; the history is dropped when the document changes or the selection is moved by anything else. The keymap is generated from `STRUCTURED_KEYS` (`keys.ts`), keyed by the same command ids as the block table (`next`, `previous`, `expandOrChild`, `collapseOrParent`, `first`, `last`, `toggleSelection`); the test checks the shared ids exist in `KEYS`.

| command                                                                                                            | block key                                       | structured key (mac / other)                                             | modes                                      |
| ------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------- | ------------------------------------------------------------------------ | ------------------------------------------ |
| `next` / `previous`: next / previous node in document pre-order, skipping what is inside a folded node             | Down / Up                                       | Ctrl-Alt-Down / Up (mac), Ctrl-Alt-PageDown / PageUp (other)             | both                                       |
| `first` / `last`: first node of the document / last visible node                                                   | Home / End                                      | Alt-Home / Alt-End                                                       | both                                       |
| `expandOrChild` / `collapseOrParent`: into the first child / out to the parent                                     | Right / Left, and Ctrl-Alt-Right / Left         | Ctrl-Alt-Right / Left                                                    | both (the chord is an alias in block mode) |
| `toggleSelection`: select the node (structured: the node at the caret, a no-op when it is selected; block: toggle) | Space, and Alt-Space                            | Alt-Space                                                                | both (alias in block mode)                 |
| `grow`: select the parent (a caret or nothing selected first takes the node / block)                               | Alt-=                                           | Alt-=                                                                    | both                                       |
| `shrink`: back to the selection before the last grow, exactly                                                      | Alt--                                           | Alt--                                                                    | both                                       |
| `extendNext` / `extendPrevious`: add the next / previous sibling                                                   | Shift-Ctrl-Alt-Down / Up (or PageDown / PageUp) | Shift-Ctrl-Alt-Down / Up (mac), Shift-Ctrl-Alt-PageDown / PageUp (other) | both                                       |
| `selectSiblings`: all siblings of the node                                                                         | Alt-S                                           | Alt-s                                                                    | both                                       |

**Stage C correction.** The first cut of stage C reused the block command ids `next`, `previous`, `first`, `last` but gave them other meanings (sibling motion, first / last sibling). Block mode's Down / Up go to the next / previous visible block in document pre-order (descending into children, skipping what is inside a collapsed block), and Home / End to the first block and the last visible one. Structured mode now does the same: `visibleNodes` lists the nodes in pre-order by block mode's rule (no error or program node, no attached comment, nothing inside a folded node: the fold is the node's own fold, as the gutter and the fold keys make it), each step selects a whole node, and `spec/structured-motion.test.ts` compares the walk with `nextBlock` / `prevBlock` / `lastBlock` over 3 languages x 8 seeds with random folds (collapsed in the block editor, folded in the structured one). The one difference: a wrapper and its only child of the very same range (Python's expression statement) are one node to the eye here, so the walk lists it once. The plain Up / Down / Home / End stay ordinary caret keys. The old sibling motions (`nextSibling`, `previousSibling`, `firstSibling`, `lastSibling`, exported as `SIBLING_MOTIONS`) are kept as pure functions and are UNBOUND (no key). The structured chords for the other commands are now also accepted in block mode, on the block selection (the set of block ids Space makes; a selected block carries what is inside it): Ctrl-Alt-Right / Left and Alt-Space are aliases of Right / Left / Space; grow selects the parent block (nothing selected: the focused block first), shrink pops a small history of what grow replaced (valid only while the selection is what grow / shrink left), extend adds the neighbouring sibling of the selected siblings (or of the focused block; beeps at an edge or when the selection is not siblings; shrink does not undo it, as in structured mode), select siblings selects all the children of the parent of the focused block. The help dialog lists the block keys including the new ones, and a "Structured mode" section made from `STRUCTURED_KEYS`. Decisions: extend / select siblings are by sibling (all the children of the parent, across slots in block mode; the same slot in structured mode), not by tree order, because "extend by the next node in tree order" would not be whole siblings; structured next / previous recompute the visible list on each key press (linear in the nodes; fine for the experiment, cache it if a huge file is slow); Alt-Space is matched by `code` too (Option-Space types a non-breaking space on a Mac).

Collisions found (the "same key with Alt" rule fails for the four arrows): Alt-Left/Right (cursorSyntaxLeft/Right on non-mac), Alt-Up/Down (moveLineUp/Down), Shift-Alt-Up/Down (copyLine), Mod-Alt-Up/Down (addCursor; Ctrl-Alt on non-mac, so the vertical pair cannot be Ctrl-Alt-arrows there, hence PageDown/PageUp). Alt-Home, Alt-End, Alt-Space, Alt-=, Alt--, Alt-s are free in CM's defaultKeymap and standardKeymap on both platforms (checked by the test, both platforms). Block keys with no structured key: `jumpToRoot` (Shift-,), `readChildren`, `readAncestors`, `enter`, `delete` (text editing owns those; stage E brings structural delete). The help dialog is still block-mode only; `STRUCTURED_KEYS` carries descriptions so a structured section can be added from the same table.

Edge-case decisions: nodes of the identical range (a wrapper and its only child, Python's expression statement) count as one node to the eye: motion starts from the outermost, "out" skips ancestors of equal range, "into" skips children of equal range. `error` nodes are not siblings. A caret between top-level forms (in no node) moves to the next/previous top-level node.

Bench (`edit-bench.ts`, 5000-line Scheme, p95 ms start/middle/end, 200 edits): text 16.5/12.0/10.8, structured 18.7/13.2/11.1 (p50 +0.3 ms): the same gap as stage B, so unchanged (the keymap adds no per-edit work).

Surprises: running playwright with the filter `structured` also matches the worktree directory name, so it ran every e2e (and rewrote tracked screenshots; restored): use `e2e/structured`. The Chromium e2e passed `Alt+Equal` (the Option-key character fallback on a Mac works in CM's keymap).

Decisions for the user: (1) the vertical sibling keys differ by platform on non-mac (PageDown/PageUp) because Ctrl-Alt-Up/Down is addCursor there; say if you prefer one chord everywhere (e.g. Alt-Shift-letters). (2) Should Alt-Up/Down/Left/Right (moveLine, cursorSyntax) be given to the structural motions in structured mode, since cursorSyntax is already tree-like?
