# Immutable tree, stage 1 (branch `experiment/cm6-immutable-tree`, 2026-11-30)

Part of the CM6 experiment (see [cm6-direct-tree.md](cm6-direct-tree.md), 'Editor state in CM6 state'). Question: can the tree
`StateField` of `src/lezer-view.ts` be PURE, that is, can `field.update(value, tr)` leave every node that the previous value can reach exactly
as it was, so that a transaction that CodeMirror computes and a filter drops (or a test that computes `state.update(...).state` and throws it
away) cannot corrupt the live tree? Stage 1 keeps the shape of a node (absolute `from`/`to`, parent pointers, the ~336 readers of `.from`)
and changes only who owns the objects. Stage 2 (not done) would change the shape.

## What changed

- **Copy instead of move.** An edit gives the new value copies (same `id`, new object, `cloneTree` in `src/lezer.ts`) of
  - the roots AFTER the edit, with their offsets shifted by the edit (this replaces `shiftTree`, which rewrote the old nodes);
  - the touched roots: the old root is copied first, and `reconcile.ts` and the anchors then lay the new parse over THE COPY (the old
    objects are no longer moved into the new tree). If `reconcile` bails out, the copy is dropped with the old root, as before;
    and SHARES the roots before the edit (nothing about them changes). `shiftTree` is only left for the anchors inside a private copy.
- **The program node and its roots slot are a handle, not a part of a state.** A root's `parent`/`slot` always point at the editor's one
  program node and its one `roots` slot; `rootsSlot.nodes` and `program.to` are accessors that read the current state's roots and the length
  of the current text. That is what lets two states share a root without rewriting its parent. (Nothing writes them any more: `install` is gone.)
- **`byId` is per state.** `doc.byId` is a getter: the index of the state that the view holds, made when it is first asked for and kept on
  that state in a `WeakMap` (never a shared mutable `Map`). The `aliveIds` facet reads the index of the state it is asked about.
- **`curDoc` is gone.** The text is `view.state.doc` (as one string, cached while the document object is the same).
- **The page is patched after the state is taken, not while it is made.** The renderer's `apply`, `refresh`, `forget`, `renumberSlot` calls
  that `field.update` used to make are collected as closures on the new value (`patches`, a chain; the slot list that a patch reads is
  copied when the patch is made, because the later patches of the same list come after it) and made by a ViewPlugin (`patchPage`) when the view
  updates, before CodeMirror draws. A transaction that is dropped leaves the page alone (`spec/state-purity.test.ts`). When a reconcile
  bails out, the patches made for that root are dropped with it.
- **Nodes are found by id.** The renderer keys its elements, its marks (`marked`, and the plain `selection`/`folded` sets of a renderer with
  no editor) by id; `nodeOf(el)` and `selected()` ask the editor's store (`resolve(id, state?)`, `roots()`); the drawn nodes (for
  `refreshComments`) are found by walking the roots that have an element, not by looking at every node. `RootWidget.eq` compares ids and
  builds an element from the CURRENT node when it has none.
- **What a caller holds across an edit is a snapshot.** A node (or slot) held across an edit that moves its block is the old copy, with the
  old offsets. Every public method of the editor takes the current ones: before a call, each node, slot, array of them or plain object of them
  among the arguments is replaced by `current(n)` (the node of the current tree with the same id, found through its root: O(size of that
  root)), and `ed.latest(x)` does the same for a caller that wants the current version (the insert box of `interact.ts` uses it for its slot).
  `alive` / `lastFocused` / the focus snapshots use `current` too. A node that is gone stays what it was (`live` still throws for it).
- **Test aids.** `freezeTrees` (an option, off by default; on in `spec/steps.ts`, `spec/helpers.ts` and the compat mount, so in nearly every
  test and in the soak): every node, slot and list of a state is `Object.freeze`d when the state is made, so a stray write throws where it
  is made. `treeOf(ed, state)` gives the roots of any state; `snapshot(roots)` (spec/helpers.ts) is the structural snapshot used by the tests.
- **Fewer WeakMaps.** `sources`/`keys`/`dirty` of `lezer.ts` are plain fields of the node (`src`, `rowKey`, `errored`): a WeakMap entry per
  copied node would have cost more than the copy.

## Tests

`spec/state-purity.test.ts` (22 tests) is turned around: it still computes a state with `state.update(...)` and drops it, and now asserts
that the live tree, the page and the editor are as they were, and that the next real edit reads the live tree. New: an applied transaction
leaves the state before it as it was (roots after the edit are copies with the same ids; roots before it are the same objects); frozen
nodes throw; and a seeded random test (3 languages x 6 seeds x 40 rounds) that applies random edits through dropped and applied
transactions and re-checks, every round, the snapshot of EVERY state it has seen. The jest suite is 2099 passed (was 2078).

Tests that had pinned the old semantics were changed, not weakened: they now compare ids where they compared objects across an edit
(`spec/lezer-view.test.ts`, `reuse.test.ts`, `selection.test.ts`, `comment-audit.test.ts`), and the compat layer's `wrap` updates the node
its cached wrapper holds.

## Timing and memory

`npm run bench:tree -w @bootstrapworld/cm6-blocks` (`scripts/tree-bench.ts`): a Scheme document of 5,000 lines (243 KB, 2,482 roots,
35,648 nodes) in jsdom, 200 single-character edits (insert, delete, insert, ...) at the start, the middle and the end, each one `view.dispatch`
through the real editor (parse, tree update, widgets, patches, jsdom's DOM). Three runs of each on a quiet machine (the range of the three
in brackets), nodes not frozen. Before = the commit that the branch was cut from (6eecfb3b + the bench).

| edit at                                | before p50 / p95 (ms)               | after p50 / p95 (ms)                           | after / before (p50, p95) |
| -------------------------------------- | ----------------------------------- | ---------------------------------------------- | ------------------------- |
| start                                  | 10.7 (10.6-11.0) / 12.9 (12.6-13.5) | 14.8 (14.3-16.0) / 19.1 (18.5-19.8)            | 1.4x, 1.5x                |
| middle                                 | 8.8 (8.4-9.3) / 10.1 (9.5-10.7)     | 9.5 (9.3-9.7) / 11.1 (10.8-11.3)               | 1.1x, 1.1x                |
| end                                    | 7.9 (7.7-8.1) / 8.9 (8.4-8.9)       | 8.1 (7.9-8.2) / 9.3 (9.0-9.4)                  | 1.0x, 1.05x               |
| first `doc.byId` look-up after an edit | 0.00 / 0.00                         | 2.7 / 4.8 (the index of the new state is made) | n/a                       |

The worst edit (the very first, JIT warm-up) is 142-149 ms after and 154-161 ms before. Heap after the load and after the 600 edits (gc
before each reading): 60.6 -> 194.6 MB before, 57.3 -> 197.5 MB after (growth 134 -> 140 MB; most of the growth is the same before and
after, so it is not the trees: it is jsdom and CodeMirror's history). An edit at the start now allocates a copy of every node after it:
about 35,000 nodes (an object, a slot object and a list per slot each), which the old code only moved. A first version of the copy (a
spread of the node, a WeakMap entry per node for the adapter's marks) made the start edit 2.2x worse at p95; moving the marks into the node
and making every copy one shape brought it to 1.5x. With the nodes frozen (what the tests run) the start edit is about 20% slower again.

Checks run on the final code: `npx tsc --noEmit` clean; eslint and prettier on the changed files clean; jest `packages/cm6-blocks`
2099 passed, 102 skipped (the skips are the old ones); `npm run fuzz:parse` 60 s, seed 3, 2,796 edits, 0 escaped; the jsdom soak
(`--jsdom --hours 0.25 --fresh`, with every state frozen): 13,960 sequences, 0 crashes, 34 failures of 3 signatures, all of the form 'consistency
at the initial state: its DOM is not what a fresh drawing gives' for JavaScript programs with comments; the smallest example of each (seeds
11130, 10574, 15682) fails the same way on the commit the branch was cut from, so they are not new; Chromium (`e2e/`, the whole suite, port 8430):
399 passed, 5 skipped (the old skips) in 7.9 minutes; the first run had one failure, a regression of this branch that the e2e suite caught (`soak-regressions` seed 500200: a block that an anchor moved to another root was not found by `current`), fixed in f0b2fdcc. A short Chromium soak (`--e2e`, 7 minutes): 1,416 sequences, 0 crashes, 4 failures, all of the same 'consistency at the initial state' signature as in jsdom (seed 189 and the others: a JavaScript program with comments).

## What still writes to a node (and why it is allowed)

Every write below is to a node that no published state can reach yet:

| where                                                                  | what                                                             | why it is safe                                                            |
| ---------------------------------------------------------------------- | ---------------------------------------------------------------- | ------------------------------------------------------------------------- |
| `lezer.ts` `build`, `fill`, `blanks`, groups, comments                 | `parent`, `slot`, `slots[i].nodes.push`, `src`, `rowKey`         | building a fresh tree                                                     |
| `lezer.ts` `adoptMeta`                                                 | `src`, `errored` of the old node                                 | called by `reconcile` on the private copy                                 |
| `reconcile.ts` `reconcile`, `reconcileSlot`, `reconcileRange`, `adopt` | `from`, `to`, `keywordTo`, `brackets`, `parent`, `slot`, `nodes` | the old side is the private copy (`copyOf`), the new side is a fresh tree |
| `lezer-view.ts` `shiftTree` (in `inner`)                               | `from`, `to`, `keywordTo` of an anchor                           | the anchor is a node of the private copy                                  |
| `lezer-view.ts` `relink`                                               | `parent`, `slot`                                                 | after a bail-out, on the fresh tree                                       |
| `lezer-view.ts` `advance`/`create`                                     | `parent`, `slot` of a fresh root                                 | before the state is returned (and frozen, when `freezeTrees` is on)       |

Things that are not nodes but are still written while `field.update` runs (none of them can corrupt a tree; they are listed because the
goal said 'pure'): `stats.*` counters; the `copies` map (local); the `PatchList` links are cleared after the plugin has made their patches (so
that the chain does not hold every state there was); `created` (the state the editor was made with, until it has a view); the string cache of
the current document (`docStr`); the `strays` and `hash.ts` WeakMaps (caches keyed by node, valid for their key).

## What stage 1 does not do (stage 2)

1. **Offsets are still absolute.** An edit near the start copies every root after it (all the nodes of the document, 45k to 100k objects):
   the cost is linear in the document, as `shiftTree` was, with an allocation per node on top. Relative offsets (a node holds its length and
   its distance from the parent's start; `from` is computed from a cursor) would let the roots after the edit be SHARED, and the copy would
   be the path from the edited root to the top.
2. **Parent pointers and slot objects are still in the nodes**, which is why a root can only be shared by pointing it at one live handle,
   and why the roots slot is read through an accessor: an old state seen through its root's `slot.nodes` shows the CURRENT roots. Without
   parent pointers (a parent is found from the cursor that got to the node) the program node can be an ordinary part of a state.
3. **The id index is made whole per state, when asked** (one `Map` insert per node; see the table above for what that costs). A persistent
   map from id to node (or ids that say which root they are in, and a per-root index kept with the root) would make a look-up O(log n) and
   would be shared between states.
4. **Callers still hold node objects.** The `current` normalisation of every method is a patch over that: a node you hold is a snapshot of one
   state. Stage 2 should hand out ids or handles (a state + an id), and make the renderer's marks, the focus bookkeeping (`lastNode`, the
   snapshots with their `Step.owner`) and the widgets ids only.
5. **The undo history and the soak's `ed.stats()` counters** are as before.
6. The older direct-tree editor in `view.ts` and `doc.ts` (`removeNode`, `replaceNode`, `insertNode`, `settle`, `shift` on a `Doc`) is NOT the
   field's path: `lezer-view.ts` only imports `walk` from `doc.ts`, and edits there are text changes dispatched to the view, so nothing in the
   field calls them. They are left as they are (they edit a `Doc` in place by design, and `spec/view.test.ts` tests them).

## Verdict

Stage 1 does what it was for: `field.update` writes to no node that the previous value can reach, a transaction that is computed and dropped
leaves the tree, the index and the page alone, and that is checked (22 tests, 240 random rounds that re-check every state they have seen, and
frozen nodes in nearly every other test and in the soak, which would throw at a stray write). It costs, on a 5,000-line document, 1.5x at p95
for an edit at the start (19 ms against 13 ms), 1.1x in the middle and nothing at the end, well inside the 2x that would have stopped it, and
the first look-up of a node by id after an edit pays 3 ms for the index of the new state.

Is it worth keeping? As a step, yes; on its own, only if you want the guarantee. What it buys today is a guarantee that no path in our code
needs (no code path makes a dropped state: see the 2026-11-29 note in cm6-direct-tree.md) plus a page that is patched after the view has the state
and tests that fail loudly on a stray write. What it costs is not the milliseconds but the contract: a node you hold across an edit is now a
snapshot (the old offsets), the public methods paper over that by looking the current node up by id (`current`, O(size of a root), or
O(nodes) for a block that an anchor moved to another root), and any caller that reads `.from` of a held node after an edit gets the old number
(it was updated in place before). Six tests that compared node objects across an edit were changed to compare ids. The copy is the same big-O as
the shift it replaces, but it does not get better by itself: the win that makes the cost worth paying (roots after the edit shared, not copied)
needs the stage 2 shape. So: keep the branch as the base of stage 2, and merge it alone only if the guarantee, or the frozen-node checks in the
soak, is wanted for its own sake.

## A stage 1 regression the soak found, and its fix

Paired jsdom soaks (seeds 9700000.., 6,840 sequences each) gave 0 failures on the base (cm6-next 9bdca0a6) and 10 on stage 1 (e57a9c52), of two
signatures, `consistency @ initial: root #: its DOM is not what a fresh drawing gives`, seeds 9701702 and 9701538, and the earlier 11130, 10574 and
15682 (all JavaScript programs with comments). The cause was in none of the places suspected (widgets, `eq`, patches, `adoptMeta`): the failure is at
the START, with no step. The programs have CR LF line breaks. CodeMirror reads CR LF as one break, so the document's own string (`doc.toString()`),
which is what the nodes' offsets are of, is shorter than the string that was passed in. Stage 1 replaced `curDoc` (set to the document's string by the
field's `create`) by `curText()`, which before the view exists returned the string that was passed in, so a comment's attachment (`commentOf`,
which slices the text between two nodes) was decided on the wrong offsets while the first drawing was made. Smallest case (shrunk from 19 KB by line):

    var json = new needle.get(url, {parse: false})\r\n    // title of all the posts.\r\n    .pipe(new JSONStream.parse('posts.*.title'));\r

(the `pipe` literal got `blocks-has-comment` in the live drawing and not in the fresh one). Fix: `create` keeps the document's string
(`createdText`), and `curText()` returns it until the view exists. All 24 records of the failing run pass on the fixed code and on the base (run in a
temporary worktree of 9bdca0a6, removed). Tests: `spec/soak-regressions.test.ts` (seeds 9701702, 9701538 and 9724451, with the editor options of the records) and
`spec/lezer-view.test.ts` ('a document with CR LF line breaks', JavaScript and Python).

After the fix: all 34 records of the final failing run pass (jsdom replay). My own short jsdom soak in this worktree (seeds 9700000.., 0.25 h, 3 workers,
3,360 sequences, the stage 2a build with the detector on): 0 consistency failures; 1 failure of another kind, found by the detector (seed 9700348, `a stale node`
in `collapseAll`: it walked the roots of the state it started in while a root's focus change wrote an open box; it now looks each root up by id when its turn
comes; test in `soak-regressions`). It is a smaller soak than the base's 26,960 sequences, so it says the regression is gone for those seeds, not more.

# Stage 2a: ids and handles (branch `experiment/cm6-immutable-ids`, 2026-11-30)

Stage 1 made a node held across an edit a SNAPSHOT, and papered over it at the door: every public method replaced its node and slot arguments by
the current ones (`current`). That left the editor's own bookkeeping holding snapshots. Stage 2a removes the snapshot contract from the inside:
whatever the editor keeps across an update is an id (a slot: owner id + name), and it is looked up in the CURRENT state when it is used.
The shape of a node is unchanged (stage 2b would do that).

## The inventory

| #   | site                                                                                                      | what was held                                                                                    | replaced by                                                                                                                                                                                          |
| --- | --------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | `lezer-view.ts` `lastNode` (set on `focusin`, read by `lastFocused`)                                      | the node that last had the focus                                                                 | `lastId`; `lastFocused()` is `byId(lastId)` (null when it is gone)                                                                                                                                   |
| 2   | `Snap.node` (the focus snapshot taken before every doc-changing dispatch)                                 | the focused node                                                                                 | `Snap.id`; the path for the undo history is computed when the snapshot is taken (`Snap.path`)                                                                                                        |
| 3   | `Snap.sel`, `Snap.folded` (outermost selected / collapsed blocks)                                         | `{ node, place }`                                                                                | `{ id, place }`                                                                                                                                                                                      |
| 4   | `Step.owner` of a `place` (the path that finds a neighbour when a block is gone)                          | the owner node of each level                                                                     | `Step.ownerId`; `resolvePlace`, `carryMarks`, `restoreFocus` look it up with `byId`                                                                                                                  |
| 5   | `dispatchTransactions`: `hadFocus` (a comment that had the focus)                                         | the node, read after `v.update`                                                                  | its id and kind, looked up after the update                                                                                                                                                          |
| 6   | `alive`, `live`, `focusedPath`                                                                            | `current(n)` (walked the held node's parents)                                                    | `byId(n.id)`; `live` also says (under `detectStale`) when it is handed a node that is not the current object                                                                                         |
| 7   | `interact.ts` edit boxes: `Log.target`, the closures of `editLeaf`, `editAll`, `editComment`, `insertBox` | the block (and, for `insertBox`, the slot and the anchor) of the box, kept while the box is open | `Held` (`ed.hold`: id, kind, place) and `SlotHeld` (`ed.holdSlot`: owner id, kind, slot name); looked up by `ed.held` / `ed.heldSlot` at commit, at check, and by `ed.focusHeld` when the box closes |
| 8   | `interact.ts` help dialog (`back`)                                                                        | the node the help was opened from                                                                | `Held`, `ed.focusHeld`                                                                                                                                                                               |
| 9   | `interact.ts` `focusSoon` (retry timers, up to 5 x 30 ms)                                                 | the node to focus                                                                                | `Held`                                                                                                                                                                                               |
| 10  | `interact.ts` mouse drag: `Drag.node`, `Drag.group`, `Drag.target`                                        | the dragged node, the moved group, the last drop target                                          | `nodeId`, `group: number[]` (resolved at the drop and at each ghost / class update); `target` was written and never read: removed                                                                    |
| 11  | `interact.ts` template drag (`TDrag`), `targetAt`                                                         | (the target slot of the last move is used in the same call that finds it)                        | nothing to hold; `targetAt` / `isInside` take the dragged id                                                                                                                                         |
| 12  | `search.ts` dialog `back`                                                                                 | the node to give the focus back to                                                               | `Held`; a block that is gone gets no focus (as before: the editor's last block or the text)                                                                                                          |
| 13  | `ed.act` (the activity log's target)                                                                      | read `target.kind/from/to` of whatever it was given                                              | `logTarget`: the current node, or (a page's node that is gone) the values it had when it went (read on purpose)                                                                                      |
| 14  | public methods: `fresh` / `current`                                                                       | (the stage 1 normalisation, reached by the editor's own calls too)                               | kept, for a page and a test only: the editor's own code (`interact.ts`, `search.ts`) now calls the raw object, which takes nodes as given                                                            |
| 15  | `renderer.has` / `element` with a node, in the drag                                                       | the dragged and group nodes                                                                      | `renderer.elementOf(id)`                                                                                                                                                                             |

15 sites, 11 groups of code. The hard ones: **7** (five closures per box, and the box can outlive its block: what is typed has nowhere to go, the
focus has to land near where the block was) and **2 to 4** (the snapshot: its `place` was built from the PARENT CHAIN OF A GONE NODE, which is a read of a
superseded node by definition; it is now built when the snapshot is taken, from ids). **10** was easy once `Drag.target` turned out to be dead.

### What is NOT converted, and why

- `RootWidget.node` (`view.ts`): a part of the state's decorations. CodeMirror may keep an old widget for a new decoration (`eq` is true), so the node it holds
  can be a snapshot; it reads only `id` (`eq`, `updateDOM`, `toDOM` through `renderer.has` / `live`, which are by id).
- The `PatchList` closures (`field.update`): hold the nodes of the state they were made for, and run in the view update that takes that state. A
  second state in the same update would run them with a state's nodes that is no longer the last one; they read ids and the nodes they were
  made with, not the offsets of anything older. (Not detected as a read of a stale node: they run before the new state is marked.)
- `field.update` / `reconcile` locals (`reconciled`, `bailed`, `kept`): the private copy and the new tree of one update.
- `strays` (lezer-view.ts) and `hash.ts` WeakMaps: caches keyed by the node object, valid for exactly that object (a node is never written to).
- A renderer with no store (the checker's fresh drawing, unit tests): keeps the node it was built for, by design.
- `view.ts` / `doc.ts` (the older direct-tree editor): not the field's path; not touched.
- Reading a node a PAGE gives that is gone: `focusNode(gone)` finds its neighbour from the gone node's own `place`, and `ed.act(.., gone, ..)` logs its
  last values. Both are reads of a superseded node, done on purpose under `allowStale`; they are the documented answer for "a page holds a node that
  an edit removed".

## The detector

`detectStale: true` (needs `freezeTrees`; on in `spec/helpers.ts`, `spec/steps.ts`, the compat mount, and in the Chromium run through
`CMB_DETECT=1` in `e2e/playwright.config.ts`, which sets `localStorage.cmbDetectStale` that `demo/demo.ts` reads):
when the state is made, `from`, `to` and `parent` of each of its nodes are turned into accessors (the values are kept in the closure; a write throws,
as a frozen node's does); when the view has taken a later state (the `patchPage` plugin), every node of a root that the later state does not hold is added to a
`WeakSet` `superseded`. A read of one of those three properties of a node in that set throws `a stale read: kind#id.key` (and records the message and
the stack in the exported `staleReads`) unless it is inside `allowStale(fn)`. Off, nothing changes (no accessors, no set, no plugin work).
The public methods run their argument normalisation inside `allowStale`, and `ed.latest` is the way for a test to ask for the current node.
The editor's own code is given a RAW object (`attachInteraction(raw)`): without the normalisation, a node the editor itself kept would reach a method
as a snapshot, and either throw (a read) or fail `live`'s identity check, instead of being quietly replaced.

The jest suite with the detector on found, in the editor: nothing more than the sites above once those were converted (its first run: 499 failures,
nearly all from `alive` / `current` / `placeOf` of the focus snapshot and the edit box; the second run, after 1-6: 61, from the box, the drag, the `act` target
and `say`; the third, 5, all in tests). In the tests it found six places that held a node across an edit and read it (`snapshot()` of a
state that was replaced on purpose, `last.from` of the old state in `state-purity`, `c.to` after a paste in `comment-audit`, `one.from` in `hash-cut-paste-define`):
they now read before the edit, or use `ed.latest`, or `allowStale`.

One thing that is NOT a finding but a limit: the detector sees `from`, `to` and `parent` only; a read of `slots`, `nodes` or `value` of a snapshot
(structure that does not change for the same id unless the block's content does) goes unseen, and a stale node whose id is still alive keeps
`slots` that are the old copy's. `live` and `focusNode` compare the object with the current one by id, which covers what is passed through them.

## Decisions for "the node is gone" (each was a stale object before, and now `byId` gives null)

- Edit box, `check` (is the text refused?) of a block that is gone: no message. Commit: not reached, `dead()` closes the box first (as before).
- Edit box closed, block gone: the focus goes to the neighbour at the place the block had (`focusHeld`), as `focusNode` of a gone node did.
- Comment box on a host that is gone: nothing is written. Insertion box whose slot's owner is gone: throws the same `no longer in the tree` error (it lands in `lastError`).
- A box's log entry (`ed.act`) when its block is gone: target null (before: the stale object's old numbers).
- Drag: block gone at the drop: the log target is null; a drop of a group with a block gone is refused (`drop-refused`, as `moveNodes` refused a gone node); a trash drop takes only those still drawn.
- Search dialog and help: a block gone gets no focus on close / the nearest block (search: the editor's last block, as before).
- `lastFocused()` is null when the block is gone (before: the stale object came back).
- `collapseAll`: a root that is gone by its turn is skipped.

## Checks run on the final code

`npm run typecheck` clean; eslint (0 errors) and prettier on the changed files; jest `packages/cm6-blocks` 2105 passed, 102 skipped (parent branch: 2099; +4
regression and CR LF tests, +2 from the later records); the parse fuzzer 60 s (seed 3): 2,303 edits, run on the stage 2a build (its summary table lists
failures of the fuzzer's own known classes; none is a crash); Chromium, the whole suite with the detector on (`CMB_DETECT=1`, port 8450): 399 passed, 5 skipped. No timing or
benchmark number was taken or is to be trusted (the machine was loaded all along: load average 20+).

## Verdict

For the editor's own code the snapshot contract is gone: every piece of bookkeeping that outlives an update keeps an id (or a `Held` / `SlotHeld`), the editor
calls a raw object that does not normalise, and the detector, on in jest, the soak and Chromium, found no read of a superseded node besides the sites listed
(and `collapseAll`'s loop, found by the soak). What is left, by design: the public methods normalise by id (a page may hold a node), `focusNode(gone)` and
`ed.act(gone)` read a gone node on purpose, and the detector cannot see reads of `slots` / `value` of a snapshot, nor code paths no test or soak reaches.

# Stage 2b: a persistent id index (branch `experiment/cm6-immutable-index`, 2026-11-30)

## Plan (written before the code)

Before: `doc.byId` was a whole `Map<id, node>` made per state when first asked (one insert per node: about 35,000 for a 5,000-line document), kept
in a `WeakMap` by state; the `aliveIds` facet read the same map. The point of the stage is that an edit should not pay for the whole document.
Facts that decide the shape: ids come from one global counter (`nextId`), so the ids of a root are NOT a range; a root that an edit only
shifts is COPIED (new objects, same ids), so a map from id to NODE has to change for every node after the edit (as much work as the copy itself),
whereas a map from id to ROOT ID does not change at all for a copied root, and a root's id is the same in all its copies. So: (1) each state
holds `ids`, a persistent map (a 16-way trie, `src/persistent-index.ts`) from node id to the id of the root that holds it; an edit changes it only
for the roots that are rebuilt or reconciled (old ids that went out, new ones that came in); (2) the node is found in the state's own root, in a
map of that root's nodes made lazily and kept with the root object (a shared root shares it, a copy builds its own when asked); (3) the roots of a
state by root id are made once per state when it is first asked (O(roots), not O(nodes)). Rejected: a persistent id -> node map (every copied
root needs new entries: no cheaper than before, and a trie insert costs more than a `Map.set`); id ranges per root (ids are not contiguous);
one `Map` per state copied from the state before (O(document) per edit).

## Design as built

- `src/persistent-index.ts` (162 lines, own unit tests): `IdMap`, a persistent 16-way trie from a non-negative integer to a number. `batch(f)` changes
  many keys with the arrays that the batch made itself written in place (a transient), so the first state and a rebuilt root cost one write per key,
  not a path copy per key. A map made from another shares every array that the change did not touch.
- A state (`LState`) holds two of them. `ids`: node id -> id of the root that holds it. `ranks`: root id -> place in `roots`.
- `field.update`: the ids of the old roots that were dropped or read again come out (only entries that still point at that root: an anchor can have
  moved a node to another root), the ids of the rebuilt and reconciled roots go in; a root that is kept or only COPIED to shift it has the same ids and the same
  root id, so it costs nothing. `ranks` changes for roots whose place changed: none after an edit inside a root, the roots after it when a root is added or removed.
- Look-up of id X in a state: `ids.get(X)` (gone: null, nothing else looked at) -> root id -> `ranks.get` -> `roots[rank]` (checked; if the check ever failed, a
  map of the state's roots is the fallback, and `indexStatesBuilt` counts it: it is 0 in the property test and in the bench) -> the node in that root: a
  search of the root (a root is a few nodes), and past 64 nodes a `Map` of the root's nodes, cached on the root object (a `WeakMap`, so a shared root shares it and a
  copy builds its own when asked).
- `doc.byId` is now a small view (`get`, `has`, `size`) over that look-up; it is no longer a map of all the nodes. `aliveIds` is `ids.has`.

Why this and not the others. A persistent id -> NODE map: an edit COPIES every root after it (same ids, new objects), so every node of those roots would need
a new entry: as much work as the copy, and a trie insert costs more than `Map.set`. Id ranges per root: ids come from one global counter and a rebuilt or reconciled
root mixes old and new ids, so they are not contiguous. A per-state `Map` copied from the state before: O(document) per edit. A `Map` of the state's roots by id made per
state (first built version of this stage): 2,482 inserts per state on the first look-up, it was 75% of the remaining work, hence `ranks`.
Ids are unique because the tree is (the property test checks it on every state), and the correctness of the shared maps is by the rule (b): a state holds its own `ids`
and `ranks`, and these are never written to, so an old state, or a state computed and dropped, answers for its own nodes.

## Tests

`spec/persistent-index.test.ts` (6): the trie against a `Map`, every version kept, keys beyond 32 bits, sharing. `spec/state-purity.test.ts` (+18: 3 languages x 6 seeds):
random edits, applied and dropped, 40 per run; every state seen so far, every 5 edits and at the end, agrees with a walk of its roots (same nodes by identity, null for every id
that was ever alive and is not in that state, ids unique), `indexStatesBuilt` stays 0, and `checkLezerEditor` is clean (which now checks `ids.size` against the tree). The
anchor-moved-to-another-root case is covered by `soak-regressions` (seed 500200) in the whole jest run.

## Work counts (5,000 lines, 35,648 nodes, 2,482 roots; `scripts/index-bench.ts`, 200 one-character edits at each place, a look-up after each)

| per edit, median           | before (76a4d9d4) | after |
| -------------------------- | ----------------- | ----- |
| index entries made, start  | 35,651            | 815   |
| index entries made, middle | 35,649            | 838   |
| index entries made, end    | 35,651            | 820   |

("Made" = before: the entries of the whole `Map`, made at the first look-up of the state; after: trie writes + deletes + nodes looked at while searching roots, over the edit and
1,001 look-ups. The edit's own part is about 95 sets and 94 deletes; the rest is the look-ups' search of a root: 0.75 node per look-up here, because the bench looks up the first
child of a random root: a deep node of a big root costs up to 64 visits, or a root map once.) Nodes copied or made by an edit are the same before and after (35,650 / 17,495 / 55 at
start / middle / end: stage 1's copies, which this stage does not change). Counters: `indexSets`, `indexDeletes`, `indexLookups`, `indexNodesVisited`, `indexRootsBuilt`,
`indexRootInserts`, `indexStatesBuilt`, `indexStateInserts` in `ed.stats()`.

## Time and memory (before 76a4d9d4 vs after; median of 3 runs each, interleaved, `node --expose-gc`, jsdom, no browser)

The machine was NOT quiet: the soak that was running had ended, but other processes of another worktree were still using several cores (load average 11 to 14 during the runs). Timings
are therefore indicative, and differences under about 20% are noise.

| measure                                                                          | before                                             | after                                                               | after/before                                                      |
| -------------------------------------------------------------------------------- | -------------------------------------------------- | ------------------------------------------------------------------- | ----------------------------------------------------------------- |
| edit latency, start p50 / p95 (ms)                                               | 20.6 / 34.1                                        | 16.5 / 23.0                                                         | 0.80 / 0.67                                                       |
| edit latency, middle p50 / p95 (ms)                                              | 12.7 / 14.7                                        | 11.6 / 14.5                                                         | 0.91 / 0.99                                                       |
| edit latency, end p50 / p95 (ms)                                                 | 8.7 / 9.8                                          | 9.0 / 9.8                                                           | 1.03 / 1.01                                                       |
| first look-up after an edit, middle p50 (ms)                                     | 2.72                                               | 0.0023                                                              | 0.001                                                             |
| first look-up after an edit, end p50 (ms)                                        | 2.79                                               | 0.0043                                                              | 0.002                                                             |
| first look-up after an edit, start p50 (ms)                                      | 0.0013 (the index is already made inside the edit) | 0.0032                                                              | 2.5 (worse, microseconds)                                         |
| 1,000 look-ups after an edit, p50 (ms)                                           | 0.05 to 0.11                                       | 0.29 to 0.38                                                        | 3 to 7 (WORSE)                                                    |
| index heap of one state, after one look-up (KB)                                  | 1,800                                              | 16 (the trie of one state: 353 KB for all 35,648 keys, built alone) | 0.01                                                              |
| heap kept per state, edit at the end, look-up in each, last 50 / 500 states (KB) | 2,040 / 2,080                                      | 293 / 298                                                           | 0.14                                                              |
| heap kept per state, edit at the end, no look-up                                 | 289 / 294                                          | 291 / 298                                                           | 1.01                                                              |
| heap kept per state, edit at the start (50 states), KB                           | 11,600                                             | 9,870                                                               | 0.85 (the start edit also built the index inside the edit before) |
| heap after building the document (MB, fresh process)                             | 57.14                                              | 58.09                                                               | 1.02 (+0.95 MB: `ids` and `ranks` of the first state)             |
| heap growth per edit in a live editor: start / middle / end (KB)                 | 1,051 / 312 / 3.0                                  | 1,042 / 321 / 3.0                                                   | 0.99 / 1.03 / 1.0                                                 |

What got worse: (1) a burst of look-ups is 3 to 7 times slower per look-up (about 0.3 microsecond instead of 0.05: a trie walk of about 5 levels, a rank, and a search of a root
instead of one `Map.get`); (2) the first state costs 0.95 MB more (the trie); (3) the middle-edit growth per edit is 3% higher (a few arrays of the trie per edit); (4) code: +162 lines of
new file and about +200 net in `lezer-view.ts`. A full-bench "heap after build" of 292 vs 355 MB (taken after the latency phase, in the same process) was NOT reproduced by a fresh-process
build or by the per-edit growth above; it is not explained and is not used. The per-state heap of 290 KB at an end edit is the rest of a state (roots array, decorations, tree), not the index.

## Checks run on the final code

`npm run typecheck` clean; eslint (0 errors) and prettier on the changed files; jest `packages/cm6-blocks` 2128 passed, 102 skipped (parent 2104: +6 unit, +18 property tests); the parse
fuzzer 60 s (seeds 5 and 9: 3,288 and 1,764 edits; the table lists the fuzzer's own known classes, no crash); Chromium, the whole suite with the detector on (`CMB_DETECT=1`, port 8471, run on the final code):
399 passed, 5 skipped (same as the parent).

## Verdict

The look-up half of the goal is met: an edit does O(changed roots) index work (about 190 trie writes where it did 35,650 map inserts, 0.5% of the work), a look-up of a gone id costs one
trie walk, and a state that nobody asks costs a few KB instead of 1.8 MB when it is asked. The price is a slower look-up in a hot loop (microseconds in total), 0.95 MB at the start and ~160 lines of
a data structure. The benefit is real only where the first look-up after an edit was paid (it was: `aliveIds` when an id set is non-empty, focus restore, `byId`): 2.7 ms at middle and end edits in
a 5,000-line document, and 1.7 MB per state kept (the undo history keeps them). It does NOT touch the larger cost of an edit near the start: stage 1's copy of every root after the edit (35,650 nodes, about 1 MB
of heap per edit), which only a shape change (stage 2c: offsets relative to the parent) can remove. Keep it if documents of thousands of lines matter; for small documents it buys nothing measurable.

## The collapse family (seeds 9716810, 9719473, 9727446)

A one-hour soak of the branch (43,080 sequences) found 3 more detector failures, all `a stale read: .parent` in a collapse step: the fix for `collapseAll` was
too narrow. The pattern is one: code takes nodes from the state, then MOVES THE FOCUS (`focusNode`, `el.focus()`), which blurs an open edit box, which writes its
text, which replaces the nodes, and the code goes on with the old ones. Fixed everywhere found, by looking the block up again by id after the focus change:
`collapse` (it went on walking `f.parent` after `focusNode`; the walk is done first, by id), `focusSoon`, `editLeaf`, `editAll`, the click handler, and the four
collapse / expand keys (they keep the root's id). The paste, replace and insert methods returned the block they had just focused, which can be a new copy after the
box was written: they now return the current one (`focusFound`). Regression tests for the three seeds in `spec/soak-regressions.test.ts` (each fails without the fix).
jest: 2107 passed, 102 skipped. A 20-minute jsdom soak of the result (seeds 9700000.., 8 workers): 16,680 sequences, 0 failures (it ends before seed 9716810, and
9727446 lies beyond: those two are covered by their regression tests only). Rule for new code: after anything that can move the focus or dispatch, nothing is read
from a node taken before it. (Correction to the 'Checks run' paragraph above: the whole-suite number before this fix was 2103 passed, not 2105.)

## Stage 2a: the edit slowdown (branch `experiment/cm6-immutable-perf`, 2026-11-30)

Measured earlier: a start-of-document edit of a 5,000-line (35,648-node) Scheme document in jsdom was 33% slower at p50 and 67% at p95 on the stage 2a tip than on
stage 1, a middle edit 28% slower. Finding: **the cost is the detector being ON in the bench, not anything stage 2a adds to the path with it off.**
`scripts/index-bench.ts` opens the editor with `LANGS.scheme.opts` (spec/steps.ts), which since stage 2a sets `detectStale: true`. With the detector on, the update
listener ran `supersede`, which walks every node of every root that the edit dropped and adds it to a WeakSet: an edit near the start drops (copies) every root, so 35,650
WeakSet inserts per edit.

**Bisect** (new bench `scripts/edit-bench.ts`; CPU time = `process.cpuUsage()` user+system around one `view.dispatch`; detector off; median of 5 interleaved runs of 100 edits after
20 warm-up edits; one 10-way interleave in one session on a loaded machine, load average 6 to 9; p50 ms):

| commit             | start | middle | end |
| ------------------ | ----- | ------ | --- |
| e57a9c52 (stage 1) | 17.0  | 10.5   | 8.9 |
| d8fbb50e ids       | 17.4  | 10.5   | 8.9 |
| 17fe2a0b           | 17.1  | 10.4   | 8.9 |
| a2c3eeed           | 17.0  | 10.4   | 8.8 |
| df643f49           | 17.5  | 10.4   | 8.9 |
| 3a2ae6ad           | 17.3  | 10.5   | 9.0 |
| 40a756b3           | 17.2  | 10.3   | 9.0 |
| 76a4d9d4           | 17.4  | 10.5   | 8.9 |
| 7679dd9e           | 17.2  | 10.5   | 8.8 |
| 5b7dc69a (2a tip)  | 17.0  | 10.3   | 8.9 |

No commit adds time with `detectStale` off (all within 3%, which is noise; the p95 column moves by more than that from run to run under load and is not used). The accessors are installed
only under `freezeTrees && detectStale` (`freezeRoots`); `spec/state-purity.test.ts` now pins that with the detector off the fields are plain data properties (no getter).

**Profile** (`node --cpu-prof`, 200 start edits, self time of the whole run, ms): stage 1: iterate 836, cloneTree 583, walk 179. Tip, detector off: iterate 831, cloneTree 616,
walk 185 (the same). Tip, detector on: an anonymous function (the `supersede` walk callback, `superseded.add`) 1144 and walk 540 (up from 185), GC 498 (up from 212); total 6.4 s against 4.4 s.

**Fix.** With the detector on, a node is superseded when its ROOT is: `supersede` adds the dropped roots only (O(roots)), and `watchStale(n, root)` asks `superseded.has(root)`.
(A node belongs to one root, so this says what the per-node mark said.) Detector on, start edit: 22.6 -> 17.4 ms p50, middle 13.2 -> 10.6, end unchanged (the profile: `supersede` 91 ms
of 4.6 s). Same session, 5 interleaved runs, CPU p50 ms (start / middle / end): stage 1 17.0 / 10.5 / 8.9; tip, off 17.2 / 10.3 / 9.0; tip, on 22.6 / 13.2 / 9.1; fixed, on 17.4 / 10.6 / 9.0;
fixed, off 17.4 / 10.5 / 9.0. Caveat: a loaded machine (a soak ran beside it), so only differences above 10% mean anything.

# Stage 2d: relative offsets at root granularity (branch `experiment/cm6-immutable-offsets`, 2026-11-30)

## Plan (written from reading the code, before the numbers)

Stage 1 copies every root after an edit, because a node holds ABSOLUTE `from` / `to` and the roots after the edit move. Stage 2d takes the root's start
out of its nodes: the cost of an edit that does not change the number of roots should no longer depend on how many roots lie after it.

**The contract (read this).** A node's `from`, `to` and `keywordTo` are, for a node of a published root, `offset in the root + start of the root`, and
the start is read **in the state the view holds**. A node's absolute position is therefore defined only for a node of that state. This is stage 2a's
contract (a node of a state the view no longer holds is a stale read) made precise: the position of a node that is in two states (a root that an edit
did not touch is now SHARED, whatever lies before it) is the position it has in the state that is asked. Reading a node's position in another state is
done with `inState(ed, state, fn)` (tests and tools); reading it with no `inState` gives the held state's number, which for a root that the held
state does not have is the last start that was read for it (what a stale snapshot has always given), or throws under the detector.

**Data structure.** `src/persistent-starts.ts`: `Starts`, a persistent sequence of numbers with prefix sums (an AVL tree by position, sizes and sums in
each node, `join`-based split and concat). Entry i is the distance from the start of root i-1 to the start of root i (entry 0: the start of root 0), so
the start of root i is the sum of the first i+1 entries, in O(log n). An edit inside root j changes the entry of root j+1 (and j's own, when the edit is
in the gap before it): `splice(at, del, entries)` is O(log n + entries) new tree nodes, and the old `Starts` is untouched. Where a root IS in the
sequence comes from the stage 2b `ranks` (root id -> position); `LState` gets `starts` and a `stamp`.

**Storage and accessors.** `BlockNode` (`src/node.ts`) is the one shape of a node; `f`, `t`, `kt` hold the offsets, `from` / `to` / `keywordTo` are
accessors on the prototype (the ~570 readers in `src/` are not touched). A node has `ro`: null while it is BUILT (a parse in progress, a private copy that
a reconcile works on, a made-up stray comment, a node of the direct-tree editor): then `f`, `t`, `kt` are absolute and the accessors are plain reads. When
`field.update` publishes a root, `relativize(root, start, holder)` subtracts the start from every node and points `ro` at one `RootRef` (shared by the
nodes of that root: the root's id and object, the editor's `StartHolder`, and a cache of `{stamp, start}`). A read is: `ro`, compare the cache's stamp with
the stamp of the state held, add. On a miss: `ranks.get(id)`, check `roots[rank] === root`, `starts.startOf(rank)`, O(log n). The cache is a number
(never the state: a root that lives for a thousand edits must not keep a state alive).

**What `field.update` does.** Kept roots (before and after the edit) are shared as they are; a touched root is copied (`cloneTree`, now only for touched roots,
and in ABSOLUTE offsets, a private copy), reconciled or rebuilt as before, all in absolute offsets, and made relative at the end. The new `starts` is the old one
with the stretch between the first and the last root that is not the same object spliced (plus the first root after it, whose distance from the one before
changed), each new entry computed from the roots' new starts: a kept root's is its old start mapped through the change, any other root's is its absolute `from`.
`shiftTree` is left for the anchors inside a private copy.

**Explicit starts, and where I deviated.** The brief asked that `field.update` use explicit state-based functions where it reads positions of the state it is
building, never a global. What it reads falls in two kinds: (1) nodes of the OLD state (`rs[m].from` of the binary searches, `copyOf`, `indexOf`, the
mapped `from0` / `to0`); (2) nodes of the NEW state, which are all in absolute offsets until the last step, so they need no start. For (1) I did not thread a
`Starts` through the ~30 reads: `advance` runs with the editor's `forced` state set to `v`, the state it is made from (restored in a `finally`, so a
transaction that is dropped, or that throws, leaves the view's own state as it was; `spec/state-purity.test.ts` pins it, with the property tests). The
reads of kept roots' new positions are explicit (`mapPos(old start)`). The cost of this choice: a read of a kept root's position that is MEANT to be the new
one, made inside `advance` before the end, would silently give the old one; there is none (checked by reading every use of `.from` / `.to` in `advance`, and by the
property test below), but nothing stops a future one.

## Absolute positions held anywhere (the table)

| holder                                                                          | what it holds                                               | in stage 2d                                                                                                                                              |
| ------------------------------------------------------------------------------- | ----------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `BNode.from`, `to`                                                              | offsets                                                     | relative to the root (`f`, `t`), accessors add the root's start                                                                                          |
| `BNode.keywordTo`                                                               | offset                                                      | relative (`kt`), accessor                                                                                                                                |
| `Slot.pieces`                                                                   | a flag, not an offset                                       | nothing to do; `render.ts` computes the pieces' ranges from the owner's and the children's accessors, each time                                          |
| `src` (source text), `rowKey`, `errored` (`dirty`)                              | strings and a flag                                          | no offsets                                                                                                                                               |
| the stray comments of an all-"one" owner (`strays`, made-up nodes with `id` -1) | absolute `from` / `to`, and `at` = the owner's `from`       | they stay ABSOLUTE (`ro` null); a cached list is used only while `at === owner.from`, so a moved owner recomputes it                                     |
| `Step` / `Held` / `Snap.place`                                                  | owner id, slot name, index, count                           | no offsets                                                                                                                                               |
| `Snap.pos`, `Snap.boxPos`                                                       | document positions (CodeMirror's)                           | unchanged: CodeMirror positions, mapped through the changes at the boundary                                                                              |
| widget decorations (`LState.decos`)                                             | document positions                                          | unchanged: CodeMirror's `DecorationSet`, mapped by `tr.changes`; added for rebuilt roots from their absolute `from` / `to` before they are made relative |
| `LState.errs`, the Lezer `tree`, `fragments`                                    | document positions                                          | unchanged (Lezer's and the parser's, not the nodes')                                                                                                     |
| `commentOf`, `ownerOf`, `groupOf`, `tailOf`, `lastBlockIn`, `blockAt`           | nothing held: derived from the nodes and the text each time | read in the held state; run from the page's handlers and the view's updates, never inside `field.update`                                                 |
| search matches (`search.ts`: `key: node.from`)                                  | a number, per query                                         | recomputed per query from the held state                                                                                                                 |
| `activity.ts` log targets (`{kind, from, to}`)                                  | numbers copied when the entry is made                       | unchanged                                                                                                                                                |
| `ReconcileEnv`, `reconciled`, `bailed`, `from0`/`to0`                           | numbers of the OLD state, read before the edit              | read with `forced = v`; absolute private copies                                                                                                          |
| the renderer's elements                                                         | no offsets (`data-id`, `data-slot`, `data-index`)           | none                                                                                                                                                     |

## Risks (what could be wrong, and what looks at it)

1. A node of a state that was made and never held (`state.update(...).state`) is read with no `inState`: it gives the held state's number for a shared root,
   and the number it was published with for a root of its own. Looked at by: `spec/state-purity.test.ts` and `spec/relative-offsets.test.ts`, which read every state
   they keep through `inState`. Not detectable by the stale-read detector (the root is not superseded).
2. A root's start changes between two reads inside one handler (an edit between them): a handler that holds a node and reads its position twice around a
   dispatch now gets two different numbers for a root that is shared (before: the same old number, from a stale copy). Stage 2a's rule (read nothing from a node
   taken before something that can dispatch) is what keeps this out; the detector no longer throws for it, because the root is not superseded.
3. The cache on `RootRef` is a write to an object that two states share. It is a pure cache (keyed by the state's stamp), never read for anything else.
4. `Starts` entries are computed from the first and last roots that are not the same object. A kept root that is between two touched ones is recomputed
   (correct, O(roots between)); that two kept roots with nothing between them are never separated by a change is the invariant of `affected` (a change makes
   its neighbours touched). The property test checks every node of every state against a fresh parse.
5. `ranks` (stage 2b) is still rewritten for every root after a root that is ADDED or REMOVED (one trie write per root after it): an edit that changes the
   number of roots near the start is not O(log n) yet. Measured below.

## Tests

`spec/persistent-starts.test.ts` (4): the sequence against an array through 600 random splices, every version kept and checked again, balance and sums
checked, sharing, `range`. `spec/relative-offsets.test.ts` (22: 3 languages x 6 seeds x 40 rounds, and 4 targeted ones): after random edits, applied and dropped,
the position the editor reports for EVERY node of EVERY state it has kept (read with `inState`) equals the position in a fresh parse of that state's text (when
neither has a Lezer error node), and for every node the text between its offsets is the source it was built from (always: also for texts with errors). The targeted
ones: a root grows, shrinks, is inserted and deleted at the start, in the middle and at the end; roots merge and split; edits in the gaps and in comments; a CR LF
document. (Checked that it can fail: with the entry of the first root after the changed stretch left out of the splice, 8 of the 22 fail.) `spec/state-purity.test.ts`
(42, was 42) is changed where it said what it must say differently: states are read with `inState` (`snapshotIn`), the root after an edit is now THE SAME OBJECT, and
the detector's 'off' test looks for an instance accessor on `parent` (the positions are prototype accessors now).

## Checks run on the final code

jest `packages/cm6-blocks`: 2159 passed, 102 skipped (parent 2133 / 102: +4 +22 new tests); `npm run typecheck -w @bootstrapworld/cm6-blocks` clean; eslint and prettier
on the changed files clean; `npm run fuzz:parse -- --seconds 60 --seed 3`: 2,796 edits, 0 escaped in the three languages; Chromium, the whole suite with the detector on
(`CMB_DETECT=1`, port 8502): 399 passed, 5 skipped (same as the parent).

## Numbers

Parent = 19dc10b5 (temporary worktree `off-parent`, removed afterwards), mine = the tip. 5,000-line Scheme document, 35,648 nodes, 2,482 roots, jsdom, detector off, nodes
not frozen; `scripts/index-bench.ts` and `scripts/offsets-bench.ts`; median of 5 runs, the parent's and mine run one after the other, five rounds, in one session.
**Caveat: the machine was not quiet.** The load average was 2.4 to 3.2 at the start of most runs (other applications of the user's, which I could not stop) and rose to 6.8
and 10.9 during two of the ten pairs; those two pairs are in the medians. Differences under about 10% are not to be trusted; the start / middle copy counts and the heap are
counts, not timings.

| measure                                                       | parent (19dc10b5)     | stage 2d                       | note                                                           |
| ------------------------------------------------------------- | --------------------- | ------------------------------ | -------------------------------------------------------------- |
| edit, start: p50 / p95 / max (ms)                             | 11.35 / 15.26 / 152.6 | 9.20 / 10.98 / 151.8           | 0.81x / 0.72x (max: the first, warm-up edit)                   |
| edit, middle: p50 / p95 / max                                 | 9.09 / 10.21 / 17.1   | 8.43 / 9.30 / 10.8             | 0.93x / 0.91x                                                  |
| edit, end: p50 / p95 / max                                    | 7.73 / 8.57 / 9.8     | 8.42 / 9.13 / 15.7             | **1.09x / 1.07x (worse)**                                      |
| nodes copied or made per edit: start / middle / end           | 35,650 / 17,495 / 55  | 32 / 42 / 33                   | counts                                                         |
| heap kept per state, edit at the START (50 states), KB        | 9,866                 | 693                            | (the mutable base: 680)                                        |
| heap kept per state, edit at the END (50 / 500 states), KB    | 293 / 298             | 289 / 289 (294 with a look-up) | the rest of a state (roots array, decorations, index)          |
| heap after building the document (MB, in the bench's process) | 226.7                 | 233.2                          | taken after the latency phase: only comparable with each other |
| 1,000 id look-ups after an edit, p50 (ms)                     | 0.288 / 0.276 / 0.257 | 0.250 / 0.241 / 0.234          | the look-up path is the same; noise                            |
| time to build the editor (parse, tree, first draw), ms        | 134.2                 | 140.6                          | +4.8%                                                          |
| 1,000,000 reads of `node.from` in a loop (ms)                 | 10.3                  | 19.8                           | **1.9x (worse): 10 ns to 20 ns a read**                        |
| one pass reading from, to, keywordTo of every node (ms)       | 1.16                  | 1.57                           | **1.35x (worse)**                                              |
| the same pass right after an edit at the start (ms)           | 1.25                  | 2.13                           | **1.7x (worse): every root's start is asked again, once**      |
| edit that ADDS or removes a root at the start, CPU p50 / p95  | 7.77 / 40.9           | 4.21 / 13.9                    | 0.54x / 0.34x                                                  |
| the same in the middle                                        | 3.92 / 11.7           | 3.51 / 21.4                    | p95 is noisy (two loaded runs)                                 |
| the same at the end                                           | 2.26 / 5.95           | 2.89 / 6.86                    | 1.28x (worse)                                                  |

(The root add/remove edits are CPU time of a dispatch that inserts `(x)` + a line break and takes it out again, so they are not comparable with the one-character rows.)

What got worse, and by how much: (1) a position read is twice as slow in a hot loop (10 to 20 ns): the accessor, the stamp compare through the holder's closure and the
`view.state.field(...)` it calls, and one add; a pass over every node costs 35% more, 70% more right after an edit (a start per root is looked up again, about 150 ns each, 2,482
roots). (2) An edit at the END is about 0.7 ms (9%) slower: nothing is saved there (the stage 1 copy was 55 nodes), and the edit reads positions of old roots hundreds of times
inside `field.update` and `fromTree`'s keepers, each through the accessor; the profile (600 end edits) has `startOf` and the `from` getter at about 0.4 ms an edit that the parent
does not have, and the rest the same (Lezer's `iterate` is 40% of both). Priming every root's cache at the start of an edit from one walk of the starts did not help (tried, taken out).
(3) The build is 5% slower (every node's position is computed once while the first state is made). (4) Code: +150 lines of data structure, a class for a node, `forced` / `inState`, and a
detector that is a little less precise (below).

## What the detector sees now

`from`, `to`, `keywordTo` of a node of a root that the held state does not have (a dropped root: its copy was replaced) throw under `detectStale`, as before, through
`StartHolder.gone` (the root's cache stamp is old and the state's `ranks` do not have this object). `parent` still has the instance accessor. What it no longer throws for: a node of a
root that is in both the old and the new state (shared), which has a position in the held state; the number it gives is the new one. A node of a state that was made and never held is not
detected at all (see risk 1).

## Verdict

It works, and the claim of the stage holds: an edit near the start no longer copies the document. Nodes copied per start edit 35,650 -> 32, heap kept per state after a start edit 9.9 MB
-> 0.69 MB (the mutable base was 0.68 MB), start edit p50 -11% and p95 -28% (and a root-adding edit at the start about half the CPU), correctness proved by the
property test and by the whole jest, fuzzer and Chromium suites (the detector on). The prices: every position read costs twice as much (10 -> 20 ns) and the first read of a root after an edit
costs a rank look-up and a walk of the starts (a full pass over the document right after an edit: 1.25 -> 2.13 ms); an edit at the end of the document is about 9% slower (0.7 ms of 8 ms); the
contract is looser (a node's position is the one in the held state, so a handler that reads a node's position around a dispatch can see it change, and the detector does not
catch that); and a position of a node of a never-held state is wrong silently unless it is read with `inState`. The gain is real for large documents edited near the start, in time (2 ms) and a
lot in memory (the undo history keeps a state per edit: 9.2 MB less each); for a small document, or edits near the end, it is a small loss with no gain. Worth keeping if documents of thousands of
lines and long histories matter, which is what the earlier stages were for.

The remaining O(roots) work in an edit: `fromTree` visits every top-level child of the Lezer tree, `field.update` walks `roots` for the prefix/suffix and the keepers, `freezeRoots` freezes a new array,
the `ranks` map is rewritten for every root after one that is added or removed. That is what makes the edit at the end cost 8 ms: the numbers above are dominated by the parse and by CodeMirror, not by the tree.

## What stage 2c (no parent pointers) would still need

A shared root's `parent` and `slot` point at the editor's ONE program node and its ONE `roots` slot, a handle that reads `roots` and the length of the text from the held state. That is still
what makes sharing sound, and still what ties a root to an editor. Without parent pointers a node's parent is found from a cursor (root, path), which also removes `current()`'s walk up the
parents, `relink`, and the instance accessor on `parent` that the detector installs. It would need: a `Cursor` (root, path of slot index and child index) as the editor's way of holding a place
instead of a node; `owner` of a `Slot` and `slot` of a node replaced by it (~120 readers of `.parent`, `.slot`, `.slot.owner` in `src/`); the program as a real part of the state (its slot's `nodes`
read from the state). A position read would then be computed from the cursor too, which is where the root pointer `ro` and its reference could go.

# Stage 2c: pure, immutable state (branch `experiment/cm6-immutable-parents`, 2026-11-30)

## Design

- **The program node is part of the state.** `LState.prog` is a small node made with each state (O(1): one node, one slot whose `nodes` is the state's frozen roots array,
  `t` = the text's length). The editor's live handle (`program`, `rootsSlot` with accessors onto the current roots) is gone: `ed.doc.program` is a getter for the held state's.
- **A root has no `parent` and no `slot`** (both null). The place of a node is found from the STATE: `parentOf`, `slotOf`, `placeOf(state, node|id)` -> `{rank, root, path of (slot index, index)}`.
  The roots' place is the stage 2b `ranks`; below a root the path is read from the root's own links. An old state keeps answering with its own roots (`programOf(old).slots[0].nodes === treeOf(old)`).
- **Pointers INSIDE a root are kept, on purpose.** Choice by cost: a per-root id -> (parent, slot) map would be one entry per node, built for every parsed or copied root, about doubling the heap of a root,
  to hold a fact that never changes after the root is published (the root is frozen, its interior is the same object graph in every state that shares it). That is as pure as the `slots` arrays themselves.
  What was impure was the ROOT's pointer to a live, mutable handle; that one is gone. So: ~120 readers were NOT all rewritten; the ~75 sites that can meet a root go through `parentOfN` / `slotOfN`
  (the held-state convenience over `parentOf` / `slotOf`; a root's answer is the held state's program) and the renderer's `slotOf` hook; the rest read `.parent` / `.slot` of a node inside a root as before.
- **State-addressed positions.** `posOf`, `rangeOf`, `nodeAt(state, pos)` are functions of (state, node) over the persistent `starts` and `ranks`; no global and no `inState`.
- **`advance` no longer reads the held state.** It read the old roots' positions through `forced = v`; now it reads them by rank in `v` (`fromAt`/`toAt`/`oldFrom`, with the starts cached per call, which
  keeps the root binary searches O(log n)); `cloneTree` takes the root's start; `drawn` compares the relative `f`/`t`. A read of a published node's position from the held state while a state is being made THROWS
  (`advancing` in the holder), so the 2d risk ('nothing stops a future one') is now closed.
- Readers changed: `lezer-view.ts` (75 sites, mostly mechanical), `interact.ts` (`nextBlock`/`prevBlock` take the roots; 9 sites), `render.ts` (3, through `slotOf`), `lezer.ts` (`removeChanges`, `cloneTree`),
  `checkLezerEditor`, 6 spec files (a root's `.slot`/`.parent` -> `ed.doc.program.slots[0]` / `ed.slotOfNode`), and one e2e line.

## Tests

`spec/state-addressed.test.ts` (12): for every state seen in 30 random edits per seed, 3 languages: applied, made and dropped, and made from an OLD state (not the held one),
`parentOf/slotOf/placeOf/posOf/rangeOf/nodeAt` agree with a brute-force walk of that state's roots, `nodeAt` at EVERY position, and (without Lezer errors) with a fresh parse, all WITHOUT `inState`; then every old state is
asked again after all the edits and answers the same. Mutate-checked (an off-by-one in `toAt` fails 32 tests; in `rangeOf`/`nodeAt` all 12). Jest 2171 passed / 102 skipped (parent 2159 + 12), typecheck, eslint, prettier, parse fuzzer 60 s (0 escaped), Chromium e2e with `CMB_DETECT=1`: 399 passed / 5 skipped.

## Numbers (5,000 lines, median of 3 interleaved runs, quiet machine, detector off; parent 9634c273 vs this)

|                                                 | parent              | 2c                  |
| ----------------------------------------------- | ------------------- | ------------------- |
| edit p50 start / middle / end (ms)              | 9.25 / 8.42 / 8.52  | 9.06 / 8.23 / 8.32  |
| edit p95 start / middle / end                   | 11.28 / 9.67 / 9.34 | 10.69 / 9.21 / 9.28 |
| heap per kept state, start edit / end edit (KB) | 692 / 289           | 693 / 289           |
| 1M `.from` reads (ms)                           | 19.7                | 19.5                |
| build (ms)                                      | 139.5               | 142.9               |
| root-adding edit p50 start / middle / end       | 3.95 / 3.75 / 3.01  | 4.59 / 3.63 / 2.83  |

(A first version of `advance` that asked `starts.startOf` at every probe of the root binary searches cost +1 ms per edit, 12%; the per-call cache removed it.)

## Still impure or global

- `.from` / `.to` / `.keywordTo` of a published node (and `ed.parentOfNode`, `ed.slotOfNode`, `byId`, `ed.roots()`) are conveniences over THE STATE THE VIEW HOLDS (or the one `inState` puts forward): the accessor must read a state from somewhere, and 570 readers use it. The pure ones are the exported state-addressed functions.
  Removing the accessor would mean `posOf(state, n)` at every one of those readers; not done.
- Parent/slot pointers inside a root (above). A node of a replaced root is still caught by the stale-read detector (on `parent` and on the position).
- The `patches` chain, `stats`, the `strays`/`hash` caches and the string cache of the held document: unchanged from 2d.

## Verdict

The state is now pure in the sense that matters for sharing: no node of a state points at anything outside its root, a state's program node and its roots belong to that state, `advance` is a function of `(v, tr)` and enforces it, and a position or place of
any state is answered from that state alone. It costs nothing measurable (numbers above are within noise, build +2%). It is not the literal 'no pointers at all': that would double per-root memory for no change in behaviour.
