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
