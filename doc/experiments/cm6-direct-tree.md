# Experiment: blocks on CodeMirror 6, without React, by direct edits of one tree

Status: STOPPED on 2026-11-15 at 21:05, after about 50 minutes of a 3 h 45 min
time box, because the account's usage limit was nearly spent (the owner asked for
a stop with enough left to write this). Nothing here is adopted. It is a working
core with tests, not an editor: there is no keyboard handling, no demo page, and
it has never run in a real browser.

- Branch: `experiment/cm6-direct-tree` (local only, not pushed), made from local
  `master` at `5e8faa4a`.
- Worktree: `.claude/worktrees/cm6-direct` (its own `node_modules`).
- Package: `packages/cm6-blocks` (private, added to the workspaces).
- Commits: `2a681381` (scaffold, contract), `f2aca45e` (model, renderer),
  `4f1eead9` (CodeMirror 6 view, typed text, undo), then this document.
- Run: `npx jest packages/cm6-blocks` (104 tests, about 6 s) and
  `npx tsc --noEmit -p packages/cm6-blocks`, from the worktree root.

It follows [cm6-lezer-spike.md](cm6-lezer-spike.md), which found CodeMirror 6
feasible and ended: "if the CM6 rewrite happens, an imperative in-house renderer
fits it better than React".

## The question

Today every block edit prints text, parses the WHOLE document again, reconciles
the new tree with the old one (`patchAst`), and then React reconciles the
drawing. At 3000 lines, parse-and-patch alone is about 400 ms per edit
([profile-large-doc.md](profile-large-doc.md)).

Can the editor keep ONE tree for the life of the document, change it in place
with a few explicit operations that each say exactly what changed, and patch the
text, the positions and the page for that change only: no whole reparse, no tree
diff, no virtual DOM? WeScheme only.

## Answer so far

Yes for the core, with numbers, and with three caveats that a next session should
look at first (see "What to do next").

| Measure (jsdom, not a browser)                           | Result                      |
| -------------------------------------------------------- | --------------------------- |
| Build the tree, 3000 lines / 14,001 nodes                | 28 ms                       |
| One operation, model only, same document                 | 0.24 ms median, 0.64 ms max |
| One operation through CodeMirror 6, 750 roots            | 0.47 ms median              |
| A typed edit between roots, through CodeMirror 6         | 0.40 ms median              |
| Create the editor, 750 roots / 1,476 lines               | 59 ms                       |
| Elements created for one insert into a 100-argument call | 2 (the block and one gap)   |

These are about a thousand times under today's 400 ms, but they are NOT a like
for like comparison: jsdom has no layout or paint, and today's figure is from a
real browser. The honest claim is that the model, text and DOM bookkeeping stop
being the cost; whether CodeMirror 6's own layout work stays small with thousands
of widgets is not measured.

## The design

Everything is in `packages/cm6-blocks/src` (1,977 lines). Nothing imports React,
CodeMirror 5, `@bootstrapworld/codemirror-blocks` or `@bootstrapworld/wescheme`.

- `types.ts`: the contract. A `BNode` is mutable and keeps its `id` for life. It
  has `from`/`to` offsets and `slots`: named places for children, each "one"
  (always exactly one node: deleting it leaves a blank `...`) or "list". A
  `TreeChange` is insert, remove or replace. `TextSource` is anything with
  `length` and `slice` (a string, or a CodeMirror `Text`), so the editing path
  never builds the whole document as a string.
- `wescheme.ts`: WeScheme text to nodes using only the vendored LEXER
  (`packages/wescheme/src/reader/lex.js`), not `sexpParser.ts` / `parseNode.ts`,
  which import the editor and React. Kinds: literal, blank, call, define,
  lambda, if, cond, clause, unknown, error. A node's range is exactly its source
  text. Comments stay in the text; no node holds them. Quote forms, vectors and
  the like are opaque "unknown" nodes holding their text.
- `doc.ts`:
  - `insertNode`, `removeNode`, `replaceNode`: each makes ONE text change, fixes
    every other node's positions (`shift`), and returns
    `{ text: TextChange, tree: TreeChange }`. The rest of the text is never
    rewritten, so the author's layout and comments survive an edit elsewhere.
  - `settle`: in Scheme the text decides the kind (inserting into `()` makes a
    call; a call whose head becomes `define` is a definition). After an
    operation it reads again ONLY the node whose content changed, and its
    ancestors while their reading changes, and swaps in the fresh node where the
    shallow shape differs. Cost is the size of the nodes re-read.
  - `reparseChange`: for changes no operation made (typing, paste, undo, redo).
    It reads again only the top-level forms the change touches, keeps the old
    node OBJECTS for forms whose text did not change (so their ids and DOM
    survive), and makes one "error" root, shown as plain text, where the text
    does not parse.
  - `checkDoc`: the oracle (below).
- `render.ts`: `Renderer` draws a node as plain DOM with the roles and aria
  attributes today's blocks have, and `apply(change)` patches the page for one
  `TreeChange`: the new element and one gap go in, later siblings get their
  `aria-posinset`, ancestors whose spoken label changed get a new `aria-label`.
  Elements the change does not touch are never rebuilt or moved.
- `view.ts`: `createBlockEditor(parent, text, language)`. One
  `Decoration.replace` widget per top-level form. The widget hands CodeMirror the
  renderer's own element every time, so CodeMirror never builds block DOM. The
  decoration set is mapped through changes and adjusted by an effect; it is never
  rebuilt from the tree. An operation is one transaction and one undo step.

### Order of work for one operation

tree changed and positions fixed, then `settle`, then the renderer patches the
page, then ONE CodeMirror dispatch carrying the text change and the decoration
effect. By the time CodeMirror asks a widget for its element, the element is
already right. The other order would let CodeMirror draw from a tree that is
about to change.

Changes that are not ours are handled in the view's `dispatchTransactions`
option, where transactions are final (a transaction extender or filter can run
for a transaction that is then dropped). The decoration changes go in one extra
effects-only transaction passed to the same `view.update`, so CodeMirror never
draws new text with old decorations.

### The oracles

This is what made it safe to move fast, and what a next session should keep:

- `checkDoc`: a fresh parse of the text equals the live tree, node by node,
  ranges included.
- a fresh `Renderer` drawing of the tree equals the live DOM (`isEqualNode`).
- `checkEditor`: both, plus every root has exactly one decoration at exactly its
  range, and none without a root.

Fuzzers assert them after every step: model 300 seeds x 40 operations; renderer
200 x 30; typed edits mixed with operations 200 x 30 (also run once at 4,000
seeds: 95,752 edits, 22,615 operations, clean); the whole editor 100 x 30 mixing
operations, typed edits, undo and redo. A failure prints its seed and log.

## What was learned

1. **Direct edits work, and the tree never has to be diffed.** The three
   operations plus `settle` and `reparseChange` kept the tree equal to a fresh
   parse through every fuzzer.
2. **The text deciding the kind is the real complication,** not positions.
   `settle` replaced 379 nodes in the 12,000-operation model fuzzer (151 of them
   roots). A language whose node kinds do not depend on neighbours would need
   much less of it.
3. **CodeMirror 6 still drops keyboard focus, even with the DOM reused.** An
   operation inside the focused block, in its parent, or in a later root: no
   rebuild and no focus loss. But an edit at or before the focused root's LINE
   makes CodeMirror build a new line element and move our element into it, and a
   moved element loses focus. In the editor fuzzer, 314 of 1,618 steps that began
   with a focused block needed focus given back. So the restore step is
   mandatory, as the earlier spike said; reusing the DOM reduces how often it
   runs, it does not remove it. It is one small function here (snapshot the
   focused node and its path before, give focus back after), which is far less
   than today's focus code, but it is a permanent part of the design.
4. **Undo gives new nodes.** Undoing an operation is a text change that is not
   ours, so the forms it touches are read again and get new ids and elements;
   forms outside it keep theirs. Focus then goes to the node at the same place.
   Making undo exact would need operations that can be inverted and tied to the
   history, which was not tried.
5. **CodeMirror 6 specifics that mattered** (view 6.43):
   - It offers ANY old widget element of the same class to a non-equal widget
     through `updateDOM`. Returning true always would show the wrong block;
     `RootWidget.updateDOM` returns true only for its own element.
   - `view.dispatch(tr1, tr2)` is NOT the several-transactions form;
     `dispatch([tr1, tr2])` is.
   - `Decoration.replace` mapping at its edges (an insert at `from` goes before,
     at `to` goes after) matches `shift` in `doc.ts`.
   - A `transactionExtender` or filter is the wrong place to change the tree.
6. **The vendored lexer can hang.** `packages/wescheme/src/reader/lex.js` never
   returns on some texts: a lone `.` or `..` inside a list (for example
   `[d (.\n\n. . (d fine)))]`), and some texts with `|` (seen: parsing `x|` and
   then `(a #|`). The fuzzers avoid `|` and lone dots. Today's editor guards part
   of this in `sexpParser.ts` (`maskMultilineBarSymbols`); this experiment does
   not. This matters to the CURRENT editor too if it can reach the lexer with
   such text: worth a test on master.

## What is not done

- No keyboard navigation, no editing by hand, no drop targets wired up, no drag,
  no selection, no search, no toolbar. The `Renderer` draws gaps and can map an
  element back to its node or gap (`nodeOf`, `gapOf`), and the editor has
  `insert` / `remove` / `replace` / `focusNode`, but nothing listens to keys or
  the mouse.
- No demo page and no bundle, so no bundle size. `package.json` has `build` and
  `serve` scripts for esbuild that expect a `demo/demo.ts` that was never
  written.
- Never run in a real browser: no layout, no real focus or selection, no paint
  timing, no screenreader. `atomicRanges` is provided but only its set was
  checked.
- Comments are not blocks. They stay in the text and are hidden wherever a root
  widget covers them.
- Only a few WeScheme forms have their own kind; the rest are "unknown" lists or
  opaque text.
- Prettier was not run on the package, and ESLint was not checked for it.

## Known weak points in what exists

- **Positions are absolute**, so `shift` walks every node after a change: 0.24 ms
  at 14,000 nodes, but it grows with the document. Offsets relative to the
  parent would make it proportional to depth.
- **`settle` replaces whole subtrees.** Children whose shape did not change are
  not reused, so a focused block inside one loses its element.
- **A broken document is expensive at the break.** While the text does not parse
  and the user types next to the break, each keystroke parses the rest of the
  document (to see whether a typed `"` pairs with a later one).
- **Operations do not look at the text around them.** A replaced atom directly
  followed by a comment (`#t;c`) is not separated, and an operation next to an
  error root holding a quote, `#`, `;` or a prefix mark can change how its
  neighbour is read. The fuzzers avoid both; the editor allows them.
- The relaxed check used while the document has an error root cannot see a root
  that sits inside a comment.

## What to do next (in this order)

1. **A demo page and a real browser.** Write `demo/demo.ts` (create the editor on
   a WeScheme program, a button for block mode), bundle with esbuild, and with
   Playwright measure on 3000 lines: time to first draw, time per operation
   including layout, and how many widgets CodeMirror builds while scrolling. This
   is the one measurement that can still sink the idea. Record the bundle size
   against today's 400 KB (React) and 215 KB (Preact).
2. **Focus in a real browser.** Repeat the focus cases of `spec/view.test.ts`
   (operation inside, in the parent, in a later root, in an earlier root on the
   same line, undo) with real focus, and check the restore is not visible as a
   flicker or announced twice by a screenreader.
3. **Keyboard and editing** in `src/interact.ts`: arrow keys through the tree,
   Delete, Enter to edit a literal in place, insert at a gap, all through the
   three operations. This is where it becomes clear whether the small API is
   enough.
4. **Guard the lexer** against the hanging inputs before anyone types into it.
5. Only then: relative offsets, exact undo, comments as nodes, a second language
   (which would also test whether `settle` can be skipped for languages whose
   kinds do not depend on neighbours).

## How the work was done

The design and the contract (`types.ts`) were written first; three Sonnet agents
then built the model, the renderer (in parallel, on separate files) and the
CodeMirror 6 layer against it, each with a seeded fuzzer and an oracle as part of
its brief. Their reports were checked by running the suite and the typecheck
here; the code itself was not read line by line.

## Second idea: take the tree from CodeMirror 6's own Lezer parser

Asked by the owner after the first stop: could the blocks be built from the
Lezer tree CodeMirror 6 already makes, so that any language with a Lezer grammar
gets blocks without work on that language's parser? Does a language then reduce
to a table and a handful of rules?

Reasoning before trying it (not yet tested when this was written):

- Lezer would REPLACE the per-language reader (`wescheme.ts`), `settle` (an
  incremental parser already notices when the text changes what a form is),
  `reparseChange` (it already reads again only what changed: the earlier spike
  measured 0.6 ms per edit at 5,000 lines) and the "error root" (it always
  returns a tree, with error nodes). `NodeWeakMap` in `@lezer/common` can attach
  data to tree nodes that survives the reuse of unchanged subtrees, which is how
  unchanged blocks could keep their identity and DOM.
- It would KEEP the renderer, the three operations and the oracles.
- It would NOT give, for free:
  - meaning. A Lezer tree is concrete: node types and positions, no named slots,
    and wrappers and punctuation among the children. A per-language table has to
    say which node types are blocks, which children are slots, which are lists,
    and what each is called aloud. Every node as a block works but is noisy.
  - writing. Lezer parses; it does not print. Inserting or deleting a block needs
    the language's separators (commas, semicolons, and indentation in Python).
    Moving existing source text is mostly generic.
  - every language. The older stream modes give tokens, not structure.

### What was tried, and what it showed

(the Lezer attempt writes its findings below as it goes)

- 2026-11-15, step 1 (grammar). `cm6-lezer-scheme-common-lang` 0.1.2 exists and
  installs (ESM+CJS, exports `parser`, `schemeLanguage`, `scheme()`). It is a
  broad Guile/Racket-ish s-expression grammar; its tree is deeply wrapped
  (`Form > Datum > List > ParenList > ListContent > Datum > AtomLike > Symbol`),
  separates `[...]` (`BracketList`) from `(...)`, and tokenises `define` as its
  own type but `if`/`lambda`/`cond` as plain `Symbol`. Usable as is.
  `@codemirror/lang-lisp` and `lezer-scheme` do not exist on npm. `@lezer/javascript`,
  `@lezer/python` installed. Code: `src/lezer.ts` (198 lines, the one adapter).
- 2026-11-15, Scheme (`src/lang-scheme.ts`, 38 lines). One rule (16 lines):
  "a list whose first symbol is define/lambda/if/cond, with the arity wescheme
  asks for, is that form; a list inside a cond is a clause". Against `wescheme`
  on 11 programs without comments, kinds, slot names, shapes and ranges are
  identical except one: a special form of the wrong arity (`(if 1 2)`) is an
  "unknown" list in wescheme and a call here (nothing in the table says "unknown"
  for it). Lost: comments only (they were never nodes).
- 2026-11-15, JavaScript (`src/lang-javascript.ts`, 37 lines, no rules). All 8
  programs come out as expected; nothing lost (`=`, `:`, `.`, brackets, `;` are
  treated as punctuation). Compromises: `let`/`const`/`var` are all drawn as
  `let` (the keyword is static in the table); a function with no body or an `if`
  with a bare statement (no Block) is not handled.
- 2026-11-15, Python (`src/lang-python.ts`, 39 lines, one rule of 5 lines: the
  separator of a `body` list is newline plus the indentation of its first
  statement). 7 programs fine; `elif`/`else` branches arrive as one flat list
  `rest` (test, body, body...), because the table cannot say "pair these up".
- 2026-11-15, renderer: no change needed for JS or Python (it draws any kind,
  keyword, and slots; the only special case is `call` + `func`). Snapshot in
  `spec/lezer.test.ts`.
- 2026-11-15, IDENTITY (most important): in a 300-statement JS program a one
  character edit in the middle, reparsed incrementally in 1.7 ms (3.9 ms for a
  full parse; small text, so only the ratio means anything), leaves 3 of 6 `Tree`
  objects shared by identity, and 0 of the 300 top-level statements are `Tree`
  objects at all: Lezer packs them in `TreeBuffer`s, which have no identity.
  `NodeWeakMap` set on the old statements was found on the new ones for 222 of
  300 (it keys buffers by position), and for 0 of those that are Trees. The 78
  that are not found are the ones in the buffer that was rebuilt. So block identity
  cannot ride on Lezer: unchanged blocks must be found by range matching, as
  `reparseChange` does today (or by a table-driven comparison of old and new
  block trees).
- 2026-11-15, editing: insert and remove in a list slot, done as a text change from
  node ranges plus the table's separator, then reparse: correct for Scheme call
  args, JS call args, JS block statements and Python body statements (4 cases).
  Python needed the indentation rule (5 lines). Not covered: inserting into an
  EMPTY list (where it goes after `(` needs a rule per language), and printing a
  node that was never parsed (the adapter prints parsed nodes from their remembered
  source; a constructed node would need a template per kind).

| language   | grammar source                     | table lines | rules (count, lines) | what the table could not express                                            | what was lost |
| ---------- | ---------------------------------- | ----------- | -------------------- | --------------------------------------------------------------------------- | ------------- |
| Scheme     | cm6-lezer-scheme-common-lang 0.1.2 | 38          | 1, 16                | head-symbol decides kind (that is the rule); wrong-arity forms as "unknown" | comments      |
| JavaScript | @lezer/javascript                  | 37          | 0, 0                 | let/const/var; if without braces; empty-list insertion                      | nothing       |
| Python     | @lezer/python                      | 39          | 1, 5                 | pairing elif tests with bodies; empty-body insertion                        | nothing       |

Answer to the owner. Evidence: for three languages, a table of 37-39 lines plus
one 198-line generic adapter produced the expected blocks, exact ranges, nothing
lost but comments, and correct text edits; Scheme needed one 16-line rule, Python
one 5-line rule, JavaScript none; the renderer did not change. Also evidence: the
Lezer tree cannot carry block identity (statements live in buffers), so the
incremental part (`reparseChange` or similar) stays. Judgement: yes, a language
is mostly a table plus a handful of small rules, for languages whose grammar
already says what we want; the open cost is in what these tests did not touch
(printing new nodes, empty lists, error recovery quality, slot semantics such as
elif pairs, and the accessibility wording), which I expect to be where each
language's real work goes.

## Where to pick up (written 2026-11-15, when the usage limit stopped the work)

The owner's direction after the Lezer result: "Let's see how far we can push it!
I'm not as concerned with micro-compatibility with the CM5 version right now: it
should work similarly, but need not work identically." Nothing below is started.

1. **Make Lezer the source of the tree in the editor.** Today `view.ts` runs on
   the hand-written `wescheme.ts` with `settle` and `reparseChange`. Replace
   that path: CodeMirror's incremental Lezer tree is read through
   `lezerLanguage(parser, table)`, and after each transaction the block tree is
   rebuilt only for the top-level nodes whose range changed, keeping the old
   `BNode` objects for the rest by range matching (Lezer gives no identity for
   statements: see the identity finding above). `settle` should then not be
   needed. Keep `checkEditor` and the fuzzers as the oracle.
2. **A demo page and a real browser**: `demo/demo.ts` with a language picker
   (Scheme, JavaScript, Python), bundled with esbuild; Playwright for time to
   first draw, time per edit with layout at 3000 lines, focus cases, and the
   bundle size against 400 KB (React) / 215 KB (Preact) today.
3. **Keyboard and editing** (`src/interact.ts`): arrow keys through the tree,
   Delete, Enter to edit a leaf in place, typing at a gap, all as text changes
   computed from node ranges and the table's separators.
4. **What the tables do not yet cover**: writing a node that was never parsed (a
   block from a toolbar), inserting into an empty list, broken input, slot
   meaning the grammar does not give (`elif` pairs), words for screenreaders.
   Each of these says how much a language really costs beyond its table.
5. Guard or replace the vendored WeScheme lexer's hanging inputs (only matters
   if `wescheme.ts` is kept; with Lezer it is not used).

## Pushing it further (2026-11-15, late)

Owner's direction: see how far it goes; need not match CM5 exactly. Order of work:
the Lezer editor, a demo page, keyboard and mouse, real-browser measurements, then
what the tables cannot do yet. Running table (evidence = a test or measurement;
"judgement" = mine):

| step             | done? | lines added                                                         | what it showed                                                                                         | what did not work                                         |
| ---------------- | ----- | ------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ | --------------------------------------------------------- |
| 1 Lezer editor   | yes   | `src/lezer-view.ts` 464, spec 231, +25 in lezer.ts/render.ts/tables | see below                                                                                              | see below                                                 |
| 2 demo page      | yes   | demo.ts 110, index.html 36, css +45, e2e smoke                      | runs in Chromium for all three languages                                                               | bundle is bigger than React's 400 KB (below)              |
| 4 real browser   | yes   | measure.e2e.ts 150, keys.e2e.ts 100                                 | numbers below; every key works in Chromium in all 3 languages                                          | Scheme edits cost about 4x JS/Python (cause not isolated) |
| 3 keys and mouse | yes   | interact.ts 260, spec 190, +3 table lines                           | every key works in jsdom for all three languages with only `insertText` / `removeNode` / `replaceText` | not tried in a real browser yet; see below                |

### Step 1: `createLezerBlockEditor` (`src/lezer-view.ts`)

- Design: one `StateField` holds the Lezer tree (incremental reparse with
  `TreeFragment.applyChanges`/`addTree`, no @codemirror/language), the block roots
  and the root decorations. Every document-changing transaction runs the same path;
  block edits (`insertText`, `removeNode`, `replaceText`) are plain text changes from
  `insertChange`/`removeChange` dispatched as one-undo-step transactions. No `settle`,
  no own-operation path. `view.ts` is untouched. `RootWidget` is reused by import.
- Evidence: `npx jest packages/cm6-blocks` 136 tests; fuzzer (60 seeds x 25 steps per
  language, random text edits including broken syntax, inserts, removes, undo, redo)
  with `checkLezerEditor` after every step: live blocks == fresh parse (kinds, slots,
  values, ranges), decorations == roots, live DOM == fresh drawing. Also run once at
  800 seeds x 25 steps per language (20,000 steps each), clean.
- Finding 1 (important): reusing an old root because its range (mapped) and text are
  unchanged is NOT safe. The fuzzer found two ways a root with identical range and
  text parses differently: (a) it contains a Lezer error node, whose recovery depends
  on text outside it (zero-width error nodes move); (b) text AFTER it changes what is
  inside it (Python: an inconsistent dedent after a `while` adds an error node at the
  end of its body). The rule now used: keep a root only if its key (table row) is the
  same, it contains no error node, and no change touches it or either neighbour
  (changes in the gap between two roots affect both). So an edit rebuilds 2 or 3
  roots, not 1. Cost: slightly more rebuilding; benefit: the oracle is clean.
- Finding 2: aria-posinset/setsize of root elements change when roots are inserted or
  removed; kept roots need `renderer.renumberSlot` (new, 3 lines in render.ts), called
  whenever the set of roots changes.
- Size of changed roots, measured in the fuzzer (60 seeds x 25 steps, tiny programs):
  rebuilt roots average 5.0 (Scheme), 6.5 (JS), 5.6 (Python) nodes, maximum 36, 43, 38. Per step 2.3 / 2.4 / 2.9 roots were rebuilt. Within a changed root everything is
  rebuilt (no node-level reuse), as the brief said; the focus snapshot is by node,
  falling back to the node at the mapped position.
- Divergence between an incremental and a fresh parse: the checker counts documents
  where the editor equals its OWN incrementally reparsed tree but not a fresh parse
  while Lezer error nodes exist. Count in the fuzz runs: 0 (so in these runs Lezer's
  incremental parse always agreed with a fresh one).
- Caveat (design, not measured): the field mutates BNodes in place (positions of kept
  roots), so a state made by `state.update` and thrown away has already changed them.
- Positions are still absolute; kept roots after an edit are shifted by walking them.
- The tables gained `roots: "\n"` as the separator for top-level insertion and an
  exported `table`/`parser` each (`schemeTable`, `schemeParser`, ...), one line each.

### Step 2: the demo page (`demo/index.html`, `demo/demo.ts`)

- `npm run build -w @bootstrapworld/cm6-blocks` (esbuild, iife, sourcemap, the CSS
  is imported as text and injected) and `build:min`. Output `demo/demo.js` and its map
  are git-ignored. A language picker, a block-mode checkbox, "Load a big document"
  (the sample repeated to about 3000 lines) and "Load the sample"; `window.demo`
  exposes the editor for the browser checks.
- To keep the bundle free of WeScheme's lexer, `makeNode`/`nextId` moved to
  `src/node.ts` (wescheme.ts re-exports them).
- Evidence (opened in Chromium through Playwright, `e2e/smoke.e2e.ts`, no console
  errors): all three languages draw blocks; screenshots in `cm6-direct-tree/screens/`.
- Bundle size, minified, ONE page with all three languages and the editor:
  **444,741 bytes (434 KB), 153,873 bytes (150 KB) gzipped**. Today: 400 KB (React), 215 KB (Preact,
  "lite"). By package (bytes in the minified output): @codemirror/view 152 K,
  @lezer/javascript 78 K, @codemirror/state 47 K, @lezer/python 38 K, @lezer/lr 27 K,
  @codemirror/commands 23 K, our own code 22 K, @lezer/common 21 K,
  @codemirror/language 16 K (pulled in by the grammars), scheme grammar 8 K. So the
  three grammars are about 124 K of the total; with one language the page would be
  about 310 K, and a Scheme-only page about 200 K. Judgement: not smaller than the
  React build for three languages; comparable to Preact for one. The CM5 build also
  carries CodeMirror 5 itself, which this figure for React/Preact may or may not
  include; I did not check what those two numbers contain.
- Layout (judgement, from the screenshots): JS and Python statements stack in a
  column with indented bodies after 45 lines of CSS (`.blocks-block`, `.blocks-body`,
  top-level widgets as blocks). Visible table gaps, not fixed here: JS `for ... of`
  with an array shows `...` for the iterable (the table takes `VariableName#0` only),
  JS assignment hides `=` and a member call shows the object and property as two
  blocks, Python `print(...)` shows `print` as a block.

### Step 3: keyboard and mouse (`src/interact.ts`, wired into the Lezer editor)

- Evidence: `spec/interact.test.ts`, 11 jsdom tests per language (33): click focuses a
  block; ArrowDown/ArrowUp walk every block in document order and stop at the ends;
  ArrowRight goes to the first child, ArrowLeft to the parent (a root stays);
  Delete and Backspace remove a list element; Delete in a "one" slot puts the
  language's blank; Enter edits a leaf in an `<input>` placed in the block (Enter
  commits by replacing the node's text, Escape cancels, the DOM equals a fresh drawing
  afterwards); text that does not parse cleanly (`(((`, `2 +* (`) is accepted and the
  oracle stays clean; Ctrl-] / Ctrl-[ open the box for a sibling after / before; a
  click on a gap opens it there; Ctrl-Z / Ctrl-Shift-Z undo and redo through CodeMirror's
  history; focus lands on a block after a delete. All edits go through the same three
  text-change methods, so each is one undo step. 169 tests in the package pass.
- Blank texts chosen (a `blank` field in each table, one line): Scheme `...`
  (WeScheme's own hole), Python `...` (Ellipsis is a valid expression), JavaScript
  `undefined` (a valid expression; `...` is not). Judgement: for JS a "named hole"
  would be better for a person but is not valid code; deleting an operator of a
  binary expression leaves `a undefined b`, which Lezer reads as an error. Looseness
  is accepted here, as asked.
- Design points worth knowing: widgets tell CodeMirror to ignore events inside them,
  so the keys are handled by one capturing listener on the editor's DOM (the key map
  of CodeMirror never sees them; hence undo and redo are called by hand). The edit box
  is a real `<input>` put INSIDE the block's own element (the root's element for a
  root), never into a CodeMirror line, and it is removed before the change is
  dispatched; blur cancels. Focus is given back to the anchor block before dispatch so
  the editor's focus restore (by mapped position) takes over.
- Not done / known: a blank in a "one" slot that the TEXT lacks (e.g. `(define x)`)
  is zero-width at the end of its owner, so editing it inserts after the closing
  bracket (wrong place); insert into an empty list is not possible (`lastError` is
  set; step 5a); the box for a sibling of a ROOT is inside the root's element, so it
  looks attached to the block rather than between lines.

### Step 4: real Chromium (Playwright, `e2e/measure.e2e.ts`, `e2e/keys.e2e.ts`)

Run: `npx playwright test -c packages/cm6-blocks/e2e/playwright.config.ts` (builds the
minified bundle, serves it on 8177, stops the server at the end). Raw numbers:
`cm6-direct-tree/results.json`, `cm6-direct-tree/keys-results.json`; screenshots of the 3000-line documents in
`cm6-direct-tree/screens/`. One run each, headless Chromium, 1100x800, this laptop: treat as
orders of magnitude, not benchmarks. All of this is measurement unless marked judgement.

|                                                                        | Scheme              | JavaScript         | Python              |
| ---------------------------------------------------------------------- | ------------------- | ------------------ | ------------------- |
| lines / roots / nodes                                                  | 2751 / 1250 / 13750 | 2821 / 940 / 11092 | 2773 / 1155 / 13398 |
| navigation to first blocks in DOM (page clock)                         | 88 ms               | 66 ms              | 70 ms               |
| ... to after first frame                                               | 94 ms               | 72 ms              | 75 ms               |
| create editor (parse + build + first draw)                             | 64 ms               | 43 ms              | 48 ms               |
| root widgets built at load / roots in DOM at once                      | 36 / 15             | 36 / 9             | 60 / 10             |
| one edit (remove a block), sync incl. forced layout, near top / middle | 9.8 / 9.2 ms        | 2.5 / 3.5 ms       | 2.2 / 1.9 ms        |
| same, to after next frame                                              | 16.5 / 16.8 ms      | 16.5 / 16.7 ms     | 16.4 / 16.8 ms      |
| undo, to after next frame                                              | 16.6 / 16.6 ms      | 16.6 / 16.8 ms     | 16.9 / 16.7 ms      |
| scrolling top to bottom: widgets built / max roots in DOM at once      | 1861 / 39           | 1603 / 23          | 1999 / 25           |

- The "to after next frame" figures sit at one 60 Hz frame (16.6 ms): the edit fits
  inside a frame; the sync figure is the real cost. Median of 7 repetitions each.
- Only the viewport is built: 9 to 15 roots of about 1000 at load; scrolling builds
  about 1600 to 2000 widgets over the whole document (a widget is rebuilt when a root
  scrolls back in), never more than 39 roots in the DOM at once. (The earlier worry that
  CodeMirror's layout would not stay small with thousands of widgets did not show.)
- Scheme edits cost about 4x the others. In the editor's own timers (34 reparses,
  includes the focus cases): parse 19 / 36 / 23 ms in total, everything else in the field
  update 296 / 36 / 33 ms. So for Scheme it is not Lezer's parse but our matching and
  building; likely the Scheme kind rule (it walks the list's items for every candidate)
  run for every top-level node on every edit, but I did not profile it. Judgement.
- Focus (a block is focused, then an edit is made; "restores" = times the editor had to
  give focus back; focus was always on a block afterwards, never on the page body):
  - edit inside the focused block's parent: block rebuilt, focus restored to the block at
    the same place, 1 restore (all three languages).
  - edit in a later root, in an earlier root, undo of either: focus untouched, 0
    restores, same block (Scheme and Python). JavaScript: this run is NOT a valid
    test of those cases: only one root in view had a list (`inViewWithLists: 1`), so
    earlier, middle and later were the same root and every case edited it; focus
    held with 0 restores except for the first case (1). Not repeated.
  - removing the focused block: 1 restore (Scheme, Python); 0 in JavaScript (same caveat).
  - Not measured: whether the restore flickers or is announced twice by a screenreader.
- Keyboard in real Chromium (real key presses, all steps passed in all three languages):
  click focuses a block; ArrowDown/ArrowUp/ArrowLeft/ArrowRight move as specified; Enter on
  a leaf shows the box, typing and Enter replace the text (`1` became `77`), Escape cancels;
  Ctrl-] adds a sibling after (`77 55`); Delete and Backspace remove; Ctrl-Z / Ctrl-Shift-Z
  undo and redo and keep focus on a block; a click on a gap opens the box and commits.
  What does not work or is odd: after Delete in JS/Python focus lands on the call's head
  (`g`) rather than the next argument, because the restore picks the deepest node at the
  mapped position; in Scheme it lands on `(g 2)`. Judgement: arguably wrong for JS/Python.
- Bug found by the first run of the measurement and fixed in the script, not the editor:
  using a node object from before an edit (its root had been rebuilt) gave wrong
  ranges and a corrupt document. An API that takes node objects across edits has this
  trap; edits should probably take a (root index, path) or be refused when the node is
  no longer in the tree (not done: `removeNode` does not check `doc.byId`).

### Step 5a: insert into an empty list

- `insertEmptyChange` (lezer.ts, 12 lines, ONE generic rule, 0 lines per language):
  insert before the closing bracket of the owner, padded with a space unless the
  character before is whitespace or an open bracket. Tests (7 cases, jest): Scheme `(f)`
  and `()`, JS `f()`, `{}`, `[]`, Python `f()`, `[]` give `(f 5)`, `(5)`, `f(5);`,
  `{5}`, `[5];`, `f(5)`, `[5]` and pass the oracle. Impossible: a Python body (no closing
  bracket; the insert throws "has no closing bracket"), as is any list whose owner ends
  without a bracket. A real block would also want newlines and indentation inside `{}`;
  not done (a per-language template, see 5b). The keyboard (box on a gap of an empty
  list) now works for the same cases because it calls `insertText`.

### Step 5d: broken input (`spec/broken.test.ts`, measurement)

A five-statement program with a closing bracket missing in the second statement
(`(b 2` / `b(2;` / `b(2`), roots as the adapter gives them:

| language   | roots (good -> broken)                       | what became of the ones after the break                                                                                                                            |
| ---------- | -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Scheme     | 5 -> 2 (`call`, `call` with an error inside) | all three later forms are swallowed as children of the unclosed one: blocks after the break are lost as roots, and the whole tail is drawn inside one broken block |
| JavaScript | 5 -> 5 (one statement has an error inside)   | Lezer recovers at the `;`: all later statements stay clean blocks                                                                                                  |
| Python     | 5 -> 4 (one with an error, one error root)   | one later statement is eaten by the error, two survive                                                                                                             |

Judgement: how much survives is Lezer's grammar and error recovery, not our code; Scheme
(no statement terminator) is the worst case, and a per-language rule that closes an
unbalanced list at the next line starting at column 0 would be needed for it.
The editor itself handles all of these without special code (fuzzer text edits made such
input constantly). Lezer's incremental tree and a fresh parse agreed in every fuzz run.

### Not done in this session

- 5b (templates for blocks that were never parsed, toolbar) and 5c (`describe`
  templates per row): not started. The notes above give the cost of everything else.
- No flicker or screenreader check of the focus restore; no Preact comparison.

## Second round (2026-11-16): bugs, templates, table gaps, describe, comments

Same section style; running table at the end of this round. Evidence = test or measurement.

### A1: stale nodes are refused

- `removeNode`, `replaceText` and `insertText` (checks the slot's owner) now THROW
  `node N (kind) is no longer in the tree`, decided by `doc.byId`; nothing is dispatched.
  Test first (3 failed before, `spec/fixes.test.ts`), passes now in all three languages.
  Throwing, not returning false, so a caller cannot ignore it.

### A2: a missing "one" slot is filled where it belongs

- Before (test failed, 4 of 5 cases): the zero-width blank sat at the owner's END, so
  `return;` + "5" gave `return;5`. Now the blank is placed after what the earlier slots
  hold (else after the keyword, else after the opening bracket), and writing into it adds
  a space where the text would stick together. A table slot may say `before` (the
  connector): JS `let x;` needs `=` before the value (1 field on 1 slot). Tests: JS
  `return;`, `let x;`, Python `return` (nested and top-level) now give `return 5`,
  `let x = 5;`, etc. and the oracle passes.
- Judgement: the connector is the first thing a pure "slots and separators" table could
  not say; it costs one field, but every construct with punctuation between its parts
  (JS `for (x of y)`, Python `x = `) will want one when its part is missing.

### A3: focus after Delete

- Test first (3 failed): focus landed on a parent or the call's head. Now `removeNode`,
  when focus is on the node or inside it, finds the owner again by (range start, kind),
  its slot by name, and focuses the node now at the same index, else the one before,
  else the owner. Same code for every language. Tests: `f(1, g(2), 3)` delete `1`
  -> `g(2)`; delete `3` -> `g(2)`; delete the only argument `4` -> the call (`h()`).
- Side fix found by it: removing the only element of a list left a blank (`(h )`); it
  now also removes the blanks before it on the same line (`(h)`, `h()`), but never a
  line's indentation.

### A4: why Scheme edits cost 4x (profiled, fixed)

- Measured with timers on the 3000-line Scheme document (one inserted space, mean of 20):
  incremental parse 0.6 ms; collecting the top-level candidates (`fromTree` keeping every
  root) **9.2 ms** with the table's `kind` rule, 0.39 ms with the rules removed. The
  JS and Python numbers for the same step: 0.10 and 0.08 ms. So the cost was OURS, in the
  Scheme rule, not the grammar's deep wrapping (a full walk of all 62,001 Lezer nodes is 1.6
  ms; the top-level children walk is 0.05 ms).
- Cause: the "is this a clause of a cond" check climbed four parents and, for a
  top-level form, landed on the program node and asked it for its list items, which scans
  all 1250 children: quadratic per edit. Fix: 1 condition (the parent must be a list) and
  read the head symbol before counting items. Collect now 1.4 ms (the remaining ~1 ms is the
  rule's first-symbol check; a deeper wrap costs about 1 ms per 1250 top-level forms).
- In Chromium (same document): edit near top / middle, synchronous with layout, 9.8 / 9.2
  ms -> 3.0 / 2.5 ms; total time in the field update over the run 296 ms -> 52 ms.
  JS 2.8 / 2.7 ms, Python 2.5 / 1.8 ms. Judgement: a table rule that looks at the tree
  must not walk siblings; this trap is easy to fall into and invisible in small tests.

### A5: the focus cases redone with different roots (Chromium, 3000 lines)

Focus is on the first argument of a call in a root in the middle of the document; "later"
and "earlier" are the nearest roots with a list, 4 or more roots away; restores = times the
editor gave focus back; all cases ended with focus on a block. `cm6-direct-tree/results.json`.

| case                                         | Scheme                     | JavaScript   | Python       |
| -------------------------------------------- | -------------------------- | ------------ | ------------ |
| edit in the focused block's parent           | restored, same place (1)   | 1            | 1            |
| edit in a later root                         | not touched (0)            | 0            | 0            |
| edit in an earlier root                      | 0                          | 0            | 0            |
| undo of an edit in an earlier / a later root | same block, 1 restore each | same, 1 each | same, 1 each |
| remove the focused block                     | next/previous/parent, 1    | 1            | 1            |

- The first version of these cases was wrong for JavaScript (only one root in view had a
  list) and, after fixing that, showed a REAL bug for Python: after undo of an edit above,
  focus was lost (`activeElement` = body). Cause: CodeMirror's undo scrolls to the old
  selection, which for block edits is the top of the document (scroll shift -76,396 px);
  the focused block left the drawn viewport and its element was removed. Fix (in the
  editor's `dispatchTransactions`): after an undo or redo, scroll to the first changed
  position (`scrollIntoView(nearest)`) and restore focus. Now focus survives in all three
  languages (the restore runs once per undo: the element is moved when the line is redrawn).

### B: writing blocks that were never parsed (templates)

Question: does a language stay "a table and a handful of rules" once blocks must be WRITTEN?

- A table gets `templates: { name: { text, kind, stmt? } }` with `${hole}` holes (each
  becomes the table's blank; `${name|text}` shows `text` where the blank is not valid),
  `statementSlots` (which list slots take statements) and `statementSuffix` (JS `;`).
  The editor's `insertTemplate(name, anchor)` writes it after the anchor (or the nearest
  ancestor that sits in a list that takes it: a statement template skips out of an
  argument list; an expression template inside a statement list gets the suffix), indents
  continuation lines to the anchor's line, focuses the first hole and opens its edit box;
  typing a character on a focused hole (blank) starts the box with that character. The
  demo has a toolbar of the language's templates (`mousedown` is prevented so the block
  keeps focus).
- Templates per language: Scheme 11 (variable, function, lambda, call, if-else, cond,
  number, string, boolean, char, symbol), JavaScript 10 (variable, function, call,
  if-else, while, for-of, return, number, string, array), Python 10 (variable, function,
  call, if-else, while, for-in, return, number, string, list). Lines of table: see the
  summary table at the end of this round (about 12 per language, plus 2 to 3 for
  statementSlots / suffix / separator rule).
- Evidence (`spec/templates.test.ts`, 99 tests): every template of every language is
  inserted at (a) top level, (b) after the statement in a function body, (c) after the
  statement in an if body (Scheme: after an argument inside the body, because Scheme has no
  statement lists: the body is one expression); the result has no root with an error
  node, contains a block of the kind the template names, passes `checkLezerEditor`, has the
  first hole focused in its box, and typing replaces the hole. All 290 package tests pass.
  In Chromium (keys.e2e.ts): click a block, click the `if-else` button, type a condition,
  Enter: `(if cond1 ... ...)`, `if (cond1) {...}`, `if cond1:` appear with the right roots.
- Findings (the answer to the question, as far as it goes):
  - Indentation was NOT per-language: one generic rule (indent of the anchor's line, applied
    to the template's continuation lines) plus the one shared `lineSeparator` rule that Python
    already needed, now used by JavaScript too (1 line each in the tables). Nested Python
    bodies work because the indent comes from the line of the anchor statement.
  - The blank is not a universal hole. Python `def ... (...)` and `for ... in` are not valid
    code, so those holes need a placeholder (`${name|func}`): a few characters in 3 templates.
    JavaScript's `undefined` happens to be a valid identifier and expression everywhere used.
  - A hole that is a blank is a LITERAL block in all three languages, which needed the table to
    know it: Python had no node for `...` (added `Ellipsis`, `Boolean`, `None`: 3 lines).
  - Not expressible / not done: a template into an EMPTY Python body (no closing bracket; the
    body of a freshly written `def` is a hole, so it works, but a hand-written `def f():`
    with no statement cannot take one); JS statements land in `{ }` on separate lines only if
    the block was multi-line; Scheme has no loop template (recursion); no template for
    `class`, `import`, lambda/arrow in JS and Python, dict/object (see C). An expression
    template inserted after a statement in Python becomes an expression statement.
    A kind check by the tests is only "a block of that kind exists after", not "exactly this
    block was added".

### C: the table gaps, with a larger program per language (`demo/samples.ts`)

A "constructs" sample per language (comments, imports, classes, strings, nested calls,
lambdas/arrows, list and dict/object literals, return, loops, member access, unary and
boolean operators) was read, the characters no leaf block carried were listed, and the
tables extended until what is left is only keywords drawn by `keyword`. Changes, in table
lines (JS +17, Python +17, Scheme +6) and 25 lines of adapter/renderer:

- generic additions (adapter): `opaque` now works for nodes with children (it only did for
  leaves): a construct we do not model is drawn as its own text, one block, not as noise;
  a slot may carry `before`, now also DRAWN as glue between slots (`=`, `of`, `in`, `.`;
  `Slot.glue`, 5 lines in the renderer); `keyword: "$first"` draws the node's own first word
  (JS `const` / `let`, which were all shown as `let`); `topLevelOnly` rows.
- JavaScript: `=` shown (declarations, assignments), `+=` as `UpdateAssign`, `for (... of ...)`
  now takes the ARRAY or any expression as the iterable, classic `for(;;)`, `class` / class body
  / method, `this`, `true/false`, `null`, unary and logical operators, `x.y` as a member block
  with `.` between, `x[0]` as an index block (a `kind` rule, 3 lines, shared by Python).
  Opaque (one block of plain text): arrow functions, function expressions, template strings,
  `?:`, `import`/`export`, `new`, `await`, `i++`.
- Python: `=`, `in`, `.` shown; `and/or/not/in/is` as operator blocks (a `kind` rule for tokens
  that are also keywords elsewhere, 3 lines), `+=`, `class`, `lambda`, `pass/break/continue`,
  `x.y`, `x[0]`, `...`, `True`, `None`. Opaque: `import`, dict, tuple, comprehensions, `if`-else
  expressions, f-strings, `await`, `yield`. Still flat: `elif`/`else` branches (a list `rest`).
- Scheme: quote, quasiquote, unquote as a block with the mark as its keyword (`'(1 2 3)` used
  to look like an ordinary call: noise), vectors. `let` and `(quote x)` stay ordinary calls;
  its `[a 1]` pairs are call blocks (readable, not named).
- Where the table ends: Scheme 63 lines of file (14 in `nodes`, 11 templates, 1 rule of 15),
  JavaScript 81 (37 `nodes`, 10 templates, 1 rule of 7), Python 73 (32 `nodes`, 10 templates,
  1 rule of 7).
- Still falls through to plain text or noise: comments INSIDE a block are hidden (the
  root's widget covers them; only top-level comments are blocks, see E); JS arrow functions
  and template strings, Python dicts/tuples/comprehensions are one opaque block each; JS
  object methods and getters, destructuring, spread, default parameters, `try/catch`,
  `switch`, `async` (the word is dropped) are read as whatever blocks happen to be inside, or
  as nothing; Python `elif`/`else`, `try/except`, `with`, decorators likewise; the third word
  of `class C(B)` (the base) is dropped from the drawing (the text keeps it). I did not
  measure how many of these a larger real program hits.
- Screenshots retaken from the constructs sample: `cm6-direct-tree/screens/*.png` (top of the document).
- Evidence: package tests 290 pass (two inline snapshots updated because the renderer now
  draws `=` and ids shifted); the earlier fuzzers (60 seeds x 25 steps) still pass.

### D: `describe` templates (spoken labels)

- A row may carry `describe: "call to ${func} with ${args.length|argument|arguments}"`:
  `${slot}` is the slot's content (a leaf's text, else a shortened source), `${slot.length}`
  its count, `|one|many` picks singular or plural, `${value}` the node's own text. 20 lines
  of adapter. Rows without one keep the old default ("call with 1 func, 2 args").
  Cost in table lines (one `describe: "..."` added to an existing row): Scheme 6 rows,
  JavaScript 11, Python 10.
- Bug found on the way: the default label of a leaf was the label of the FIRST row of its
  kind, so every JS/Python name was spoken as "number f". It now uses the row it was built
  from (`keyOfNode`), tested ("a leaf is named by what it is"). The old snapshot showed it.
- Ancestors' labels update: the editor rebuilds a changed root whole, so every label in it
  is new; the test (`spec/describe.test.ts`, 6 tests) deletes an argument and sees the call
  go from "call to g with 3 arguments" to "... 2 arguments" and the enclosing `return g(2,
3)` follow, in all three languages, with the oracle (DOM equals a fresh drawing) clean.
  Labels of blocks OUTSIDE the changed roots do not change, which is right for a root whose
  content did not change.
- Not done: the spoken text is English only; `${slot}` of a compound child is its raw source,
  not its own description (a long argument is cut at 28 characters).

### E: comments

- What each grammar does (evidence, from the raw trees): comments ARE nodes in all three Lezer
  trees: Scheme `LineComment` / `BlockComment` (direct children of the program, also inside
  lists), JavaScript `LineComment` / `BlockComment` (also inside blocks), Python `Comment`.
  The first comparison lost them because the table did not name them.
- Cheap version, done: a comment row marked `topLevelOnly`, so a comment BETWEEN top-level
  statements is a block of its own (italic, grey) in all three languages. Cost: 1 table line
  per language (2 for Scheme and JavaScript, which have two kinds), 1 row flag and 4 lines in
  the adapter's `collect`. It can be edited (Enter), removed, and written around like any root
  (`spec/comments.test.ts`, 9 tests; the fuzzers already throw `; c`, `//c`, `#c` at the text).
- Why only top level: inside a block or list a comment would count as one of its children
  (the `#n` positions and the slots shift: `(define x ; c\n 5)` would read the comment as the
  value). Comments inside a root stay in the text, hidden by the root's widget: a comment in
  the middle of a function body is not drawn. Showing those needs the adapter to look through
  comments when it numbers children, and a place to draw them (a gap-like line): not done.

## Summary of the second round

| step                  | done? | what it showed                                                                              | what did not work                                                   |
| --------------------- | ----- | ------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| A1 stale nodes        | yes   | edits throw `no longer in the tree`, nothing dispatched (test)                              | callers must look nodes up again                                    |
| A2 zero-width blank   | yes   | blank sits where the node would go; `before` connector (1 field)                            | every punctuated construct will want a connector                    |
| A3 focus after Delete | yes   | next/previous/parent, one generic rule (test, all 3 languages)                              |                                                                     |
| A4 Scheme cost        | yes   | OUR rule scanned all roots per root (9.2 ms of collect -> 1.4 ms; browser edit 9.5 -> 3 ms) | the grammar's deep wrapping costs about 1 ms per 1250 forms         |
| A5 JS focus cases     | yes   | valid now; found and fixed: undo scrolled to the top and dropped focus                      |                                                                     |
| B templates           | yes   | 99 tests insert every template at 3 places with no error node                               | blank is not a valid name; empty Python body; no loop in Scheme     |
| C table gaps          | yes   | one larger sample per language; glue words, opaque, class, member                           | a long tail (try/except, switch, dict as pairs, elif pairs, arrows) |
| D describe            | yes   | 27 `describe` strings; ancestors' labels follow (test)                                      | English only; long children cut                                     |
| E comments            | yes   | comments are Lezer nodes; top-level ones are blocks for 1 to 2 lines per language           | comments inside blocks hidden                                       |

Package: 305 jest tests, `tsc` clean; Chromium (`e2e/`): 9 tests pass (smoke, measurements, keys).
Chromium after this round (3000 lines): first blocks in the DOM 80 / 68 / 74 ms (Scheme / JS /
Python); a block edit, synchronous with layout, 3.4 / 2.9, 3.3 / 3.5, 2.9 / 2.6 ms (top / middle);
at most 37 / 22 / 21 roots in the DOM at once. Bundle not re-measured.

### Lines per language (what a language costs now)

| language   | grammar                      | file lines | `nodes` rows                        | rules (lines)                       | templates | describe | what is still not expressible                                                                                                |
| ---------- | ---------------------------- | ---------- | ----------------------------------- | ----------------------------------- | --------- | -------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Scheme     | cm6-lezer-scheme-common-lang | 63         | 14 (plus quote/vector/comment rows) | 1 kind rule (about 18)              | 11        | 6        | wrong-arity special forms as "unknown"; `let` pairs; comments inside forms; no statement/loop templates                      |
| JavaScript | @lezer/javascript            | 81         | 37                                  | 2 (kind rule 7, separator 1 shared) | 10        | 11       | arrow functions, template strings, `?:`, `try`, `switch`, destructuring (opaque or noise); `{}` formatting of an empty block |
| Python     | @lezer/python                | 73         | 32                                  | 2 (kind rule 7, separator shared)   | 10        | 10       | elif/else pairing, dict pairs, comprehensions, `try`, `with`, decorators; empty body; blank as a name                        |

(The `nodes` figure counts the `describe` strings, which sit on the rows. The generic
adapter, editor and keys are about 1,150 lines (`lezer.ts` 326, `lezer-view.ts` 580,
`interact.ts` 247) and are shared.)

### Does a language really reduce to a table and a handful of rules? (revised answer)

Evidence (tests and measurements above):

- READING: yes. Three languages, 63 to 81 lines each, produce blocks with exact ranges, correct
  edits, the oracle clean in the fuzzers, and a larger sample per language drawn with only
  keywords unaccounted for. Each language needed 1 or 2 small rules (a head-symbol rule in
  Scheme; the indentation separator and a `kind` rule for `x[0]`, `for..of`, `+=`, keyword
  operators in JS and Python).
- WRITING: yes, with one more mechanism than reading needed. Templates (about 10 lines per
  language) insert at the top level, in a function body and in an if body for every template
  in every language with no error node; indentation was one generic rule, not per language.
- SPEAKING: yes: one string per row (6 to 11 lines per language).
- EDITING behaviours (delete, focus, undo) needed NO per-language code once written generically.
- The things that were NOT a pure table: a connector between slots (`before`, a field), a
  placeholder where the blank is invalid (`${name|func}`), 1 to 2 `kind` rules per language
  (Lezer node names do not always say what the construct is: `x[0]` vs `x.y`, `for..of` vs
  `for(;;)`, `+=`), and a tree-walking cost trap (the Scheme rule was quadratic).

Judgement (mine, not measured):

- "A table and a handful of rules" is a fair summary for what I tried; the table is the easy
  70 to 80 percent, and the rest is a long tail of constructs (try/catch, switch, decorators,
  destructuring, pairs in dicts and elif chains) where each costs one row, sometimes a rule, and
  where the honest fallback is an opaque block of plain text. I did not measure how large that
  tail is on real programs; a corpus run would settle it.
- The language-specific effort that is NOT in the table is error recovery (Scheme loses everything
  after an unclosed bracket) and what a person wants a block to look like (CSS, wording). Those
  are per language, and not reducible to a table with the present design.
- The risk I would watch: rules and templates that look at the tree or the text are code, and the
  Scheme rule shows they can hide a quadratic cost that small tests do not show.

## Third round: real programs (2026-11-16)

Script: `packages/cm6-blocks/scripts/corpus-lib.ts` (corpus lists and the measures) and
`spec/corpus.test.ts` (gated: `CMB_CORPUS=coverage` measures only, `CMB_CORPUS=full` also
runs the oracle on 30 sampled files and times edits; `CMB_STEP=<label>` names the row written
to `cm6-direct-tree/corpus-results.json`). Files are read where they are; none are copied. Only result
tables (with a few 40-character snippets) are committed.

### Step 1 and 2: corpora and the measure (baseline = the tables at the end of round two)

Found locally (only inside the allowed places):

- Scheme: 11 `.rkt` files in the repo (1,931 lines); 582 programs extracted as string literals
  from the repo's tests and soak generator with a script (1,014 lines: many are one-liners,
  27 contain a Lezer error node because some are intentionally broken). Small corpora.
- JavaScript: 30 own files (3,314 lines, mostly webpack/babel/eslint config and scripts);
  200 non-minified `.js`/`.mjs` files sampled with seed 7 from node_modules (14,733 lines,
  library code); 40 `example/`, `examples/`, `demo/` files from node_modules (758 lines): the
  nearest thing to beginner-style programs.
- Python: 200 files sampled with seed 5 from the standard library of the `python3` here, which is
  Python 3.6 (90,370 lines, tests and idle_test skipped); the 21 `turtledemo` programs (2,429
  lines): beginner-style, the best local match.
- Library code is harder than what students write (decorators, try/except, many classes, nested
  expressions, tricks); the example/turtledemo groups are the closer match but are small.

How coverage is counted (judgement on the method, so read the limits): every non-space,
non-comment character is one of: REAL (a leaf value, a keyword, or punctuation of a block with
slots: the punctuation counts as real whether or not the renderer draws it), OPAQUE (a
recognised node drawn as its own text), or NOT DRAWN: dropped from a block that is drawn (the
`else` of an `if`), outside every block, or STRAY: a block built from inside a construct the
table has no row for (the `x` of `throw x` would show as a block on its own, so it is not
counted as real). A statement is "fully blocks" when none of its characters is opaque or not
drawn, "none" when none is real.

### Result tables (evidence: `cm6-direct-tree/corpus-results.json`, run `CMB_CORPUS=full CMB_STEP=final`)

Coverage = share of non-space, non-comment characters: real blocks / opaque text / not drawn (see the method above and its
limits). Statements = top-level statements fully blocks / partly / not at all (all statements, nested too, in the JSON).
Oracle = `checkLezerEditor` after construction and after 20 random edits (delete a block, insert a template, type text)
in a sample of 30 files (files over 1500 lines left out of this sample; every file of the smaller corpora). Final tables.

| language   | corpus                   | files | lines | coverage real / opaque / not drawn | top-level statements fully / partly / none | oracle failures (files, edits) |
| ---------- | ------------------------ | ----- | ----- | ---------------------------------- | ------------------------------------------ | ------------------------------ |
| Scheme     | scheme-repo-files        | 11    | 1931  | 100 / 0 / 0                        | 100% / 0% / 0%                             | 0 (11, 220)                    |
| Scheme     | scheme-test-literals     | 582   | 1014  | 99.8 / 0 / 0.2                     | 100% / 0% / 0%                             | 0 (30, 600)                    |
| JavaScript | js-repo-own              | 30    | 3314  | 87.8 / 11.3 / 0.9                  | 72% / 28% / 0%                             | 0 (30, 600)                    |
| JavaScript | js-node_modules-library  | 200   | 14733 | 97.7 / 1.2 / 1.1                   | 85% / 15% / 0%                             | 0 (30, 600)                    |
| JavaScript | js-node_modules-examples | 40    | 758   | 96.7 / 3.3 / 0                     | 96% / 4% / 0%                              | 0 (30, 600)                    |
| Python     | py-stdlib-library        | 200   | 90370 | 98.1 / 1.3 / 0.6                   | 69% / 12% / 19%                            | 0 (30, 600)                    |
| Python     | py-turtledemo            | 21    | 2429  | 97.2 / 2.4 / 0.4                   | 73% / 8% / 19%                             | 0 (21, 420)                    |

Before (the tables at the end of round two, same measure, no glue-word credit):

| corpus                   | coverage real / opaque / not drawn | top-level statements fully / partly / none |
| ------------------------ | ---------------------------------- | ------------------------------------------ |
| scheme-repo-files        | 87.3 / 0 / 12.7                    | 87% / 13% / 0%                             |
| scheme-test-literals     | 93.8 / 0 / 6.2                     | 94% / 4% / 2%                              |
| js-repo-own              | 32.4 / 61.8 / 5.8                  | 39% / 48% / 13%                            |
| js-node_modules-library  | 49.8 / 32.7 / 17.4                 | 52% / 35% / 13%                            |
| js-node_modules-examples | 61.4 / 32.7 / 5.9                  | 60% / 40% / 0%                             |
| py-stdlib-library        | 75.7 / 7 / 17.3                    | 39% / 40% / 21%                            |
| py-turtledemo            | 90.2 / 5.3 / 4.5                   | 46% / 35% / 19%                            |

Parse and build blocks per 1000 lines (all rows, `final`): scheme-repo-files 17.9 ms, scheme-test-literals 14.8 ms, js-repo-own 19.1 ms, js-node_modules-library 16 ms, js-node_modules-examples 15.5 ms, py-stdlib-library 13.5 ms, py-turtledemo 12.9 ms (jsdom/node, not a browser). Typed edit in the middle of the largest sampled file (jsdom, field update + CodeMirror update + building the root's DOM): scheme-repo-files: huge-code.rkt 776 lines 0.51 ms, scheme-test-literals: random-sequences-test.ts:1157 11 lines 1.03 ms, js-repo-own: soak.js 713 lines 1.53 ms, js-node_modules-library: core.js 618 lines 108.29 ms, js-node_modules-examples: stream-multiple.js 50 lines 7.82 ms, py-stdlib-library: **init**.py 4006 lines 3.22 ms, py-turtledemo: **main**.py 387 lines 3.62 ms.

Lezer error nodes in files the real language accepts (grammar problems, not ours): JavaScript 0 in all three corpora;
Python 29 error nodes in 10 of the 200 standard-library files and 5 in 3 of the 21 turtledemo files (the examples
seen: `n/6.` a float with a trailing dot, `(yield)` in parentheses, and zero-width errors at line starts that I did
not trace); Scheme: 27 of the 582 test literals have one (some are intentionally broken, some are CSS selectors or
JSON that the tests keep in strings: `[contenteditable=true]`), 0 in the 11 real `.rkt` files.

### The long tail made concrete: top 10 missing node types before and after

- js-node_modules-library, baseline: SwitchBody 10188; Property>Block 9493; ThrowStatement 4401; IfStatement>IfStatement 3871; CallExpression>ParenthesizedExpression 2382; SequenceExpression 2153; IfStatement>ReturnStatement 1775; IfStatement>ThrowStatement 1304; IfStatement>ExpressionStatement 1200; Block>SwitchStatement 1199
- js-node_modules-library, final: ImportGroup 1580; ForStatement>ForOfSpec 540; ImportDeclaration>from 392; ExportGroup 378; FunctionExpression>VariableDefinition 196; ForInSpec 117; ForStatement>ForInSpec 84; CallExpression>super 70; FunctionDeclaration>async 65; ExportDeclaration>from 48
- py-stdlib-library, baseline: TryStatement 107626; DecoratedStatement 41264; RaiseStatement 35866; AssignStatement>ParenthesizedExpression 23078; WithStatement 19078; ClassDefinition>ArgList 11456; ContinuedString 7469; Body>TryStatement 7272; AssignStatement>CallExpression 6982; IfStatement>else 4184
- py-stdlib-library, final: SetExpression 1705; ForStatement>Body 1240; YieldExpression 1091; ReturnStatement>VariableName 1015; ArrayComprehensionExpression>for 456; DictionaryComprehensionExpression 426; ComprehensionExpression 409; MemberExpression>BinaryExpression 323; ArrayComprehensionExpression>in 304; ReturnStatement>CallExpression 249

### The curve: table lines against coverage (strict count: glue words not credited)

JavaScript, library corpus (200 node_modules files; the example and own groups follow the same path, in the JSON):

| step                                                                                | rows added (cumulative) | `nodes` lines | `rules` lines | coverage real / opaque / not drawn | top-level statements fully | all statements fully |
| ----------------------------------------------------------------------------------- | ----------------------- | ------------- | ------------- | ---------------------------------- | -------------------------- | -------------------- |
| baseline (round two)                                                                | 0                       | 37            | 9             | 49.8 / 32.7 / 17.4                 | 52%                        | 32%                  |
| + throw, switch (5 rows)                                                            | 5                       | 42            | 9             | 53.3 / 34.2 / 12.5                 | 52%                        | 35%                  |
| + arrow, function expr, ?:, new, await; braceless if/loops (5 rows, 5 edits)        | 10                      | 47            | 9             | 73.8 / 7.6 / 18.6                  | 59%                        | 55%                  |
| + patterns, try/catch/finally, do, for-in, regexp, sequence (10 rows)               | 20                      | 57            | 10            | 78.7 / 7.6 / 13.7                  | 65%                        | 61%                  |
| + labels, break/continue, class expr/fields, typeof/void (7 rows, 3 rule lines)     | 27                      | 64            | 12            | 88.6 / 7.9 / 3.5                   | 72%                        | 74%                  |
| + import/export, yield, x++, private names, flat binary, multi-declarators (5 rows) | 32                      | 69            | 12            | 97.4 / 1.2 / 1.4                   | 81%                        | 87%                  |

Python, standard library (200 files):

| step                                                                                                                    | rows added (cumulative) | `nodes` lines | `rules` lines | coverage real / opaque / not drawn | top-level statements fully | all statements fully |
| ----------------------------------------------------------------------------------------------------------------------- | ----------------------- | ------------- | ------------- | ---------------------------------- | -------------------------- | -------------------- |
| baseline (round two)                                                                                                    | 0                       | 32            | 8             | 75.7 / 7 / 17.3                    | 39%                        | 58%                  |
| + try, raise, with, decorators (5 rows)                                                                                 | 5                       | 37            | 8             | 86.2 / 7.6 / 6.2                   | 40%                        | 70%                  |
| + else/elif/except keywords, assert, del, global, continued strings (5 rows, 1 rule line)                               | 10                      | 42            | 9             | 90.5 / 7.6 / 1.9                   | 54%                        | 77%                  |
| + dict, tuple, comprehension, conditional, yield (5 rows) and `@before`/`@after` takes (adapter, 12 lines), flat binary | 15                      | 47            | 9             | 98 / 1.3 / 0.7                     | 64%                        | 89%                  |

Python, turtledemo (beginner-style, 21 programs):

| step     | rows added (cumulative) | `nodes` lines | `rules` lines | coverage real / opaque / not drawn | top-level statements fully | all statements fully |
| -------- | ----------------------- | ------------- | ------------- | ---------------------------------- | -------------------------- | -------------------- |
| baseline | 0                       | 32            | 8             | 90.2 / 5.3 / 4.5                   | 46%                        | 78%                  |
| +5 rows  | 5                       | 37            | 8             | 91.9 / 5.5 / 2.6                   | 46%                        | 80%                  |
| +15 rows | 15                      | 47            | 9             | 96.9 / 2.4 / 0.7                   | 59%                        | 88%                  |

Scheme (11 files and 582 literals; tiny corpora): 2 alias rows (`TaggedParenList` for lists whose head the grammar tags, `BracketList` for `[...]` outside a `cond`) took the real files from 87.3% to 100% and the literals from 93.8% to 99.8%.

Reading the curve (evidence from the tables above; interpretation is mine):

- Every step raised "real" coverage; the biggest single steps were turning the opaque rows into real ones (JavaScript
  arrows and functions: +20 points in the library corpus, 5 rows; Python dict/tuple/comprehension/conditional: +7.5
  points, 5 rows) and `try/raise/with/decorator` in Python (+10 points, 5 rows). After about 30 rows in each of JS and
  Python the characters are 98% real; the last 2% and the last fraction of statements are where one row each buys little.
- "Not drawn" fell from 17% to about 1% in both languages. "Fully blocks" for statements is a stricter measure and
  stayed lower (JS library 85% of top-level statements, Python stdlib 69%): the shortfall is imports (opaque by choice;
  they are 19% of Python's top-level statements counted as "none"), template strings, and dropped modifier words.
- The tables grew from 37 to 69 `nodes` lines (JS) and from 32 to 47 (Python): about 1.5 to 2 times, for a coverage
  rise from 50 to 98 and from 76 to 98 percent. Whether that is "a table" is a matter of taste: the rows are still one
  line each, but there are 60 of them and they have to agree on slot positions (`#0`, `#2`).
- Caution about the number: coverage counts characters, and a row that keeps only some words of a construct still
  counts its other characters as real. A block can be "real" while hiding a word (`async`, `static`, `default`,
  `from` in `import`, `else` before the glue credit). The glue-word credit (the row draws `else`, `of`, `extends`
  itself) moves JS library from 97.4 to 97.7, so it is not hiding much. I did not count dropped modifier words
  separately.

### Constructs that need more than a row (what each needs, as far as I can tell)

Done with a mechanism, not a row (cost in lines of adapter or rule):

- Python `a, b = f()` and `for a, b in x`: slots that take by position around a token (`@before:AssignOp`, `@after:in`),
  and type takes tried before positional ones: 12 lines in `lezer.ts`; without it the value of a tuple assignment was
  dropped (`AssignStatement>CallExpression`, 7k characters in the library corpus).
- JavaScript `x[0]`, `for (k in o)` / `for (k of o)` / `for(;;)`, `+=`, object methods in literals, `typeof`/`void`/`in`
  tokens, Python `and/or/not/in/is`, keywords `else/elif/except/finally/as`: a `kind` rule line each (10 lines total):
  Lezer gives these the same node name as a different construct, or leaves the keyword as a bare token.
- Words that the row draws as glue (`else`, `of`, `in`, `extends`, `=`, `.`): a `before` string on the slot (a field,
  not a row), drawn by the renderer when the slot is not empty.

Still not expressible, or only as text (each listed with what it would need):

- Imports (`import {a as b} from "x"`, `from m import a as b`) and template strings with `${}`: kept as opaque text
  (counted as covered-as-text). A real block needs a row per node type and a way to draw a word between two blocks
  (`from`) that is a token of the parent, not a slot: the glue mechanism could do it (`before` on each slot).
- Modifier words before a construct (`async`, `static`, `export default`, `get`/`set`, `await` before `for`): the
  Lezer tree has them as bare tokens that no slot takes. Needs a `modifiers` list on the row: collect tokens in a set
  of names and draw them as keyword text. About 8 lines in the adapter, 1 line per row. Not done; counted as not drawn.
- A named function expression `function f() {}` (the name is dropped: the params slot must come after the name slot in
  draw order but the name is a `VariableDefinition` that is also what params contain): needs a rule that splits by
  position relative to `ParamList`, the same mechanism as `@before`.
- Python `elif`/`else` pairs, `try/except` clauses and dict key/value pairs are flat lists of blocks and keyword
  blocks: readable, but the pairing is not structure. Needs the table to say "pairs" or "groups of n" for a list (an
  adapter feature, about 15 lines, plus renderer support to draw a group).
- Statement groups `a = 1; b = 2` (Python `StatementGroup`), JS comma-separated `let a = 1, b = f()` (done only as a flat
  `rest` list), `with a as b, c as d`: grouping again.
- Comments inside a block: they are Lezer nodes but the numbering of children (`#n`) counts them; they need to be
  filtered out of positions and drawn somewhere. About 10 lines in the adapter; not done.
- Large single roots: a class or module-wide function is ONE root; every edit rebuilds the root (and its two
  neighbours). On the largest JavaScript file sampled (a 618-line class, one root of about 2,000 nodes) one typed
  edit costs about 108 ms in jsdom, of which 6 ms is the incremental parse and block building and the rest is
  building its DOM and CodeMirror's update (jsdom is much slower than a browser; I did not measure the browser).
  Needs node-level reuse inside a root (identity by range matching one level down): a design change, not a row.
- Error recovery: the Python grammar reports errors for `6.` and `(yield)`: not ours to fix in a table.

### Oracle failures found and fixed

- One real bug, found by the first full corpus run on `cow-game.rkt` and `ast-test.rkt` (2 of 11 Scheme files, in the
  template step of the random edits): a template inserted into a node outside the viewport opened its edit box inside a
  detached element, so a stray `<input>` showed up later and the page differed from a fresh drawing. Reduced to a
  600-line test (`spec/templates.test.ts`, "a template inserted outside the viewport leaves no edit box behind"; it
  fails without the one-line fix in `interact.ts`).
- No other failure: 0 of 182 files and 3,640 edits in the final run (plus the earlier baseline run, which had the 2
  failures above). The earlier fuzzers (60 seeds x 25 steps per language) still pass with the grown tables.
- Real programs also made two table changes necessary for the oracle's sake: the test that picks a list slot in
  `lezer-view.test.ts` now skips the new flat `rest` lists; two inline snapshots changed (binary expressions and
  assignments are now flat or list slots).

### Bundle sizes (minified esbuild, `npm run build:min` and `build:min:scheme`; was 444,741 bytes before this round)

- All three languages: 467,454 bytes (456 KB), 161,157 bytes gzipped. React build today 400 KB, Preact 215 KB.
- Scheme only (a second entry, `demo/scheme-only.ts`, with the editor and the Scheme table only): 333,588 bytes (326 KB),
  109,843 bytes gzipped. By package: @codemirror/view 152 KB, state 47 KB, our own code 28 KB, @lezer/lr 27 KB,
  @codemirror/commands 23 KB, @lezer/common 20 KB, @codemirror/language 16 KB, the Scheme grammar 8 KB.
  The estimate in round one ("Scheme alone about 200 KB") was wrong: CodeMirror 6's view alone is about half the bundle.
  Growth over round two for the three-language build: +22.7 KB (rows, glue, templates, describe strings, adapter and the
  edit-box and comment code of the earlier rounds; the grammar packages are unchanged).

### Revised answer: does a language reduce to a table and a handful of rules?

Evidence (the numbers above):

- On real programs, with tables of 47 to 69 `nodes` lines, 9 to 12 lines of rules, about 10 templates and 10 describe
  strings per language, 98 percent of the characters of the Python standard library sample, 97.7 percent of the
  JavaScript library sample and 100 percent of the Scheme files are in real blocks, and 85 percent of JavaScript
  top-level statements and 69 percent of Python's are drawn with no opaque or missing piece (imports are the rest).
  Coverage grew from about 50 percent to 98 percent for JavaScript and 76 to 98 for Python while the tables grew
  about 1.7 times; the growth was steady, one row at a time, with no step that needed a redesign until the last
  few percent.
- Correctness did not depend on the language: the oracle found 0 failures in 3,640 random edits on 182 real files
  across the final tables (and one failure, in generic code, on the way).
- Time is linear and small (13 to 19 ms per 1000 lines to parse and build in node), except that the one-root-per-class
  shape makes a single edit rebuild a whole class (about 108 ms in jsdom for 2,000 nodes).
  Judgement (mine):
- Yes, with a correction to "a handful of rules": about 30 rows per language beyond the first dozen, 10 lines of
  `kind` rules, and four small generic mechanisms (glue words, take-by-position around a token, opaque, top-level-only
  comments). Each of those mechanisms was found by looking at a real program, not by thinking about the language; a
  fourth language would probably need one or two more. The table is the right shape for the first 90 percent; the
  last 10 percent is a long tail whose cost per construct is flat (a row) but whose total is not small, and where
  modifier words, imports, template strings and grouped clauses need design, not rows.
- The corpora are libraries and standard-library code, harder than what students write; the closest local match
  (turtledemo, example folders) got the same or better coverage (97.2 and 96.7 percent). They are small, and no Racket or
  WeScheme student program beyond the repo's own was available, so the Scheme figure says little.
- What these numbers do not show: whether the blocks are the right blocks for a learner (a `rest` list of operators and
  operands is covered but not pleasant), how a screenreader reads a flat list, or how the drawing looks at 98 percent
  coverage (not looked at: no screenshots were retaken this round).

## Fourth round (2026-11-16)

### 1. Bundle, like for like (measurement: esbuild 0.28, `--minify`, one run each; gzip -9)

Entries: `demo/demo.ts` (editor + three languages) and `demo/scheme-only.ts`. "CM6 external" =
`@codemirror/state`, `@codemirror/view`, `@codemirror/commands` marked `--external`. "grammars external" =
also `@lezer/javascript`, `@lezer/python`, `cm6-lezer-scheme-common-lang`.

| build                                         | minified | gzipped | what is in it                                                                                                                                                                 |
| --------------------------------------------- | -------- | ------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| (a) everything, 3 languages                   | 467,454  | 160,845 | all of it                                                                                                                                                                     |
| (b) CM6 external, 3 languages                 | 236,647  | 86,949  | our code 46 K, JS grammar 78 K, Python grammar 38 K, @lezer/lr 27 K, @lezer/common 20 K, @codemirror/language 11 K, Scheme grammar 8 K, @lezer/highlight 5.5 K, style-mod 2 K |
| (c) CM6 external, Scheme only                 | 102,787  | 35,585  | our code 28 K, @lezer/lr 27 K, @lezer/common 20 K, @codemirror/language 11 K, Scheme grammar 8 K, highlight 5.5 K, style-mod 2 K                                              |
| (d) CM6 + all grammars external, Scheme entry | 48,215   | 17,215  | our code 28 K + @lezer/common 19.5 K only                                                                                                                                     |
| (d') same, 3-language entry                   | 66,113   | 21,776  | our code 46 K + @lezer/common 19.5 K                                                                                                                                          |

(a) by package, bytes in the minified output: @codemirror/view 152,289; @lezer/javascript 77,773; @codemirror/state
47,055; our code (src + demo + css text) 45,800; @lezer/python 37,962; @lezer/lr 26,989; @codemirror/commands
23,218; @lezer/common 20,490; @codemirror/language 16,030; Scheme grammar 8,254; @lezer/highlight 5,501;
@marijn/find-cluster-break 2,329; style-mod 2,223; w3c-keyname 1,516. (Our code is 28 K in the Scheme-only entry
and 46 K with the three tables, the 3-language demo page, and the samples.)

`@codemirror/language`: in (d) it is gone, and so is `@lezer/lr` and `@lezer/highlight`. In (c) it is pulled in ONLY by
`cm6-lezer-scheme-common-lang` (its `dist/index.js` imports it for `LRLanguage`/`LanguageSupport`; esbuild's metafile
shows that is the only importer). Our own code imports `@lezer/common` and the grammars' `parser` export only. So a
language-independent core (the code that takes any Lezer `Parser`) is about 48 KB min / 17 KB gz plus `@lezer/common`,
and each language adds its grammar: Python 38 K, JavaScript 78 K (+ @lezer/lr 27 K shared), Scheme 8 K (+ language
11 K and highlight 5.5 K that only this package drags in).

What today's two numbers contain (read from `packages/cmb-toolkit/src/webpack.ts`, `packages/codemirror-blocks/webpack/`
and `src/umd.ts`; nothing was built): `getWebpackBundleConfig` has `externals` for `codemirror`,
`codemirror/addon/search/search` and `.../searchcursor`, mapped to the global `CodeMirror` that the page loads with its
own `<script>`. So CodeMirror 5 is NOT in the 400 KB or 215 KB, as the owner said. React is: `react`, `react-dom`
(about half of the file, per the comment in `umd-lite.config.js`), `react-redux`, `redux`, `redux-thunk`, `reselect`,
`react-modal`, `react-tabs`, `react-codemirror2`, `react-contenteditable`, `classnames`,
`fast-json-stable-stringify` and `pretty-fast-pretty-printer` (`umd.ts` re-exports React and Pretty on the global) are all in
`dependencies` and none is external. The lite build aliases react/react-dom to `preact/compat`. Judgement: the
comparable pair is therefore (b) 237 KB / 87 KB gz for three languages (103 KB / 36 KB Scheme only) against 400 / 215
KB, PLUS CodeMirror 5 on the page on the old side; the other side's CodeMirror 6 view/state/commands (222 KB min) is
what (a) adds back. I did not check whether 400 / 215 are minified-only or gzip, and no `dist/` exists here to
look at. For scale (measured): CodeMirror 5's `lib/codemirror.js` minified with esbuild is 174,153 bytes
(58,029 gz): so "CM5 + the old editor" is roughly 574 KB (React) / 389 KB (Preact), against 467 KB for ours with
everything and 334 KB Scheme-only (a, c with CM6 included). The old figures are the owner's, summed with my CM5
measurement; the sum is a judgement, not a build.

### 2. Node-level reuse (done, 2026-11-16)

Code: `src/reconcile.ts` (128 lines), `adoptMeta` in lezer.ts (8), `Renderer.refresh` (5), about 100 lines in the field
update of lezer-view.ts (including the context guard below), and an option `reconcile: false` that restores the old
rebuild-the-root path, so before and after are measured by the same code.

The rule that settled (judgement about why it is safe; evidence is the oracle runs below). A touched root (a change in
it or in a neighbour, as before) is still built whole from the new Lezer tree: cheap, it makes no DOM. The new tree is then
laid over the old one node by node. An old `BNode` is KEPT where the table row, the kind, keyword, modifier, glue words, slot
shape and (for a leaf) value and data type agree; it then takes ALL the fields of the new node (range, brackets, source text,
error flag). Where they disagree it is replaced. In a list the common prefix and suffix of nodes with the same shape AND the
same source text are paired first, the middle is paired by position (so an edit inside one child recurses into it) and the
rest is inserted or removed, each as a `TreeChange` that the renderer patches at once. So nothing is assumed from "same range
and same text", which rounds one and two found unsafe: a node that is not the same as in a fresh parse is replaced. The
result equals the fresh tree by construction wherever the compared nodes come from the new tree; the old objects survive
where they agree.

Two things the oracle found on the way (both fixed, both with a test or a fuzzer run that fails without the fix):

- The glue word of a LIST slot (`=` of a `let x = ...`) is drawn only while the list has something in it, so a list that
  gains its first element is a different shape (`compatible` says so).
- The old rule for keeping an UNTOUCHED root was unsafe in a way the small fuzz programs never reached. On the 30-line
  constructs sample (seed 74, step 18; it fails the same with `reconcile: false`, so it was there since round two) an edit that
  opened a context (Python `f(` with no `)`) changed how unchanged roots further down read, with the same range and text.
  Guard (lezer-view.ts, about 20 lines): the Lezer error nodes are kept with the state; if the error nodes beyond the last
  touched root are not the old ones (mapped through the change), no root between the first change and the last error node is
  kept without being compared. A document with errors that the edit does not move keeps the fast path. (The first version of
  the guard, "any error after the change", cost 30 ms per edit on a Python document with a persistent indentation error and
  was replaced.) Judgement: this is a heuristic, not a proof (a context change that makes no new error node would slip
  through); evidence is only that 800 seeds x 25 steps x 3 languages x 2 fuzzers are clean.

Oracle: the model fuzzers at 800 seeds x 25 steps per language (20,000 steps each): small programs and a second fuzzer on the
30-line constructs sample (classes, nested bodies): 6 runs, all clean, `divergences from a fresh parse` 0. Corpus
run (`CMB_CORPUS=full CMB_STEP=round4`, 182 real files, 3,640 random edits): 0 oracle failures. Counts in the 800-seed run
(Python, constructs sample): roots reconciled 88,647, kept untouched 226,496, rebuilt whole 50,764 (mean 2.6 nodes).

Measurements. jsdom (node, no layout; `spec/reuse.test.ts`, `CMB_REUSE=1`, median of 9 typed edits; "n" = nodes new in the
tree per edit, from the editor's `stats().nodesRebuilt`):

| document (biggest root)                                         | edit                                   | before: ms / n | after: ms / n                                          |
| --------------------------------------------------------------- | -------------------------------------- | -------------- | ------------------------------------------------------ |
| JS 618-line class (2,028 nodes)                                 | one space inside the class             | 96.9 / 2,624   | 4.7 / 0                                                |
| same                                                            | a character typed at the end of a name | 99.3 / 2,624   | 5.1 / 1                                                |
| Python 4,006-line file (a 4,898-node class, not drawn in jsdom) | one space in it                        | 8.8 / 4,968    | 7.3 / 1,326 (an indentation change: a different shape) |
| same                                                            | a character at the end of a name       | 9.4 / 4,968    | 10.2 / 1                                               |
| Scheme 3000 lines (roots of 15 nodes)                           | char in a name                         | 7.4 / 39       | 6.1 / 1                                                |
| JS 3000 lines (roots of 27 nodes)                               | char in a name                         | 4.5 / 58       | 2.7 / 1                                                |
| Python 3000 lines (roots of 15 to 27 nodes)                     | char in a name                         | 4.6 / 68       | 2.3 / 1                                                |

("Before" is the old path; the new path also WALKS the whole touched root to compare it: 2,624 comparisons for the class.)
Real Chromium with layout (`e2e/reuse.e2e.ts`, same documents, the biggest root scrolled into view, sync = until a forced
layout, median of 9; `cm6-direct-tree/reuse-chromium.json`):

|                                       | before: sync ms (to next frame) | after: sync ms (to next frame) |
| ------------------------------------- | ------------------------------- | ------------------------------ |
| JS 618-line class, space inside it    | 25.8 (29.5)                     | 4.4 (16.6 = one frame)         |
| same, char typed at the end of a name | 26.7 (30.8)                     | 3.8 (16.6)                     |
| Python 4,898-node class, space in it  | 50.1 (54.9)                     | 6.5 (16.6)                     |
| same, char at the end of a name       | 47.5 (52.3)                     | 6.6 (16.6)                     |

Focus (Chromium, same documents): with a block focused elsewhere in the SAME root and a character typed in another leaf of
that root: restores needed 1 -> 0, and the focused block is the same element afterwards (JS and Python). In the 3000-line
focus cases of round two (`cm6-direct-tree/results.json`): "edit in the focused block's parent" went from 1 restore and a new block to
0 restores and the same block, in all three languages; "edit the focused block itself" (its element is replaced) and the
two undo cases still need 1 restore each (an undo is a text change; CodeMirror moves the line, `cm6-direct-tree/results.json`).

What is left of the cost (measurement for the jsdom numbers; the split is my reading): the new tree for the touched root is
still built whole and compared: about 2 microseconds per node (the 4,898-node Python class: about 7 to 10 ms in jsdom, where
nothing is drawn). To make that proportional to the change too, the new tree would have to be built only for the Lezer nodes
that overlap the change (Lezer's own incremental tree already knows which parts are reused), which is a second step; for
the 618-line class the remaining 4 to 5 ms is already below a frame. For Python the safe rule gives reuse
at the leaf and statement level, but an indentation edit changes the shape of the whole block under it (1,326 nodes new in
the 4,898-node class when a space moved a line out of its body): that is the grammar saying the structure changed.

### 3. Constructs that needed more than a row (evidence: `spec/constructs.test.ts`, 14 tests; `spec/comments.test.ts`; the corpus run)

Cheapest first, with lines (table lines are `nodes` rows; adapter lines are in `lezer.ts` unless stated):

| item                                                                          | status                                      | cost                                                                                                                                                                                                                                                                                                                                              |
| ----------------------------------------------------------------------------- | ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| modifier words (`async`, `static`, `get`, `set`)                              | done, JS and Python                         | `modifiers: [...]` on a row (1 field on 8 rows); adapter 6 lines, `BNode.modifier` 1, renderer 5 (a word before the keyword), `compatible` and the checker 1 each                                                                                                                                                                                 |
| `export default`, `export * from`, `export {..} from`                         | done (JS)                                   | 2 rows + 2 `kind` rule lines                                                                                                                                                                                                                                                                                                                      |
| named function expressions keep their name                                    | done (JS)                                   | 1 slot on the row (`@before:ParamList`, the take that Round 3 added); no adapter change                                                                                                                                                                                                                                                           |
| imports as real blocks                                                        | JS done; Python NOT done                    | JS: 5 rows + 3 rule lines (`import a, {b as c} from "x"` is: default names, `* as ns`, the `{...}` group as one text block, the source with a `from` glue; the `{..}` group stays text because `b as c` has no Lezer node). Python: needs `x as y` pairs and dotted module paths, see below                                                       |
| comments inside a block as blocks                                             | done, all three                             | adapter 22 lines (+4 in `describe`, +5 in `insertChange`): a comment is no candidate for numbering, it goes into the nearest list slot without a glue word, in text order; writing after a trailing line comment goes before it, or on a new line                                                                                                 |
| paired clauses: Python `elif`/`else`, `except`/`finally`/`else`; dict entries | done (Python)                               | adapter 55 lines (a `groups` spec on a row: groups started by a bare token, or split by a separator token; built with the same `fill` as any node, `fill`/`blanks` were pulled out of `build1`), 3 rows (`Branch`, `Entry`, 2 `groups` fields), 6 lines of separator rule (a new branch goes on its own line at the indentation of the first one) |
| template strings                                                              | NOT done (stopped, needs a renderer change) | needs text between children: a template string is text with `${...}` holes and Lezer has no node for the text pieces, so a compound node would have to draw `source text between its children` too (a `pieces` field, 20 to 40 lines in the renderer and in the editing code, and a way to edit a text piece). Left as one opaque block           |

Not drawn right, unchanged: JS comma-grouping `let a = 1, b = 2` (flat `rest`), `with a as b`; Python `from x import y as z` and plain
`import`, which remain opaque text (19% of Python top-level statements, 797 of 4,181 in the library sample, are imports).

Corpus re-run (`CMB_CORPUS=full CMB_STEP=round4`, `cm6-direct-tree/corpus-results.json`, row `round4` against row `final`):

| corpus                                                                                                               | real / opaque / not drawn, final -> round4 | top-level statements fully, final -> round4                                                                                             |
| -------------------------------------------------------------------------------------------------------------------- | ------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------- |
| js-node_modules-library                                                                                              | 97.7 / 1.2 / 1.1 -> 98.4 / 1.2 / 0.4       | 1425 -> 1551 of 1,682 (85% -> 92%)                                                                                                      |
| js-repo-own                                                                                                          | 87.8 / 11.3 / 0.9 -> 88.0 / 11.3 / 0.8     | 245 -> 258 of 338                                                                                                                       |
| js-node_modules-examples                                                                                             | 96.7 / 3.3 / 0 (unchanged)                 | 188 -> 189 of 196                                                                                                                       |
| Python (stdlib, turtledemo), Scheme (2 corpora)                                                                      | unchanged                                  | unchanged (the Python gain is not in this measure: branches and entries were counted real before; they are structure now, not coverage) |
| Oracle: 0 failures in 3,640 edits on 182 files. Typed edit on the largest file: JS class 108.3 ms -> 5.6 ms (jsdom). |

### 4. Moving blocks (evidence: `spec/move.test.ts`, 23 tests; `e2e/move.e2e.ts`, 6 Chromium tests, 2 per language)

- Cut, copy and paste: the browser's `copy`, `cut` and `paste` events on the editor (so the real clipboard works, in
  Chromium Ctrl/Cmd-C/X/V with a block focused fire them); copy puts the node's source text, its later lines moved left by the
  indentation of its line; paste writes after the focused block, in the nearest list that holds it (the roots at the end),
  replacing a focused blank; the pasted block is focused. `copyText`, `pasteText` in `lezer-view.ts` (about 45 lines),
  handlers 30 lines in `interact.ts`. Each is one text change; undo takes it back (tested in Chromium: cut, paste, two undos).
- Drag and drop: pointer events (no library, so a pen or a finger work as far as the browser sends pointer events: NOT
  tried on a touch device, and a block has no `touch-action`, so on a touch screen the page scrolls instead): pointer down on a
  block, a 5 px threshold, the gaps widen while dragging (CSS 8 lines), the drop target (a gap, a blank, or the top or bottom 30% of a
  top-level block) is outlined, release calls `moveNode(node, target)`: ONE transaction holding the removal and the
  insertion (so one undo step), both computed from ranges and separators, the indentation of the target's line applied to a multi-line block, no-op
  when dropped where it is, refused (throws, `lastError` set) when the target is inside the block. 110 lines in `interact.ts`,
  45 in `lezer-view.ts`. Real mouse drag in Chromium, all three languages: `3` of `f(1, g(2), 3)` dropped on the first gap
  gives `f(3, 1, g(2))`, drop target outlined during the drag, focus on the moved block, one undo restores.
- Two cosmetic fixes found by the tests, in code that also serves the old edits: removing the LAST statement used to leave an
  extra blank line (it takes its own newline now), and inserting after a statement that already ends in a newline no longer
  adds a second one.
- Not done: multi-selection (cut and drag of several blocks): the clipboard, `moveNode` and the drop code would take a list of
  nodes in one slot and a range, but selecting several blocks has no UI yet. Not tried: a drop between two top-level
  blocks that have no space between them; dragging a block onto a text-only (opaque) block.

### 5. Chromium, round one against now (3000-line documents; `cm6-direct-tree/results.json` now, `cm6-direct-tree/results-round2.json` the end of round two; round one from the table in Step 4 above)

|                                                                   | Scheme         | JavaScript   | Python         |
| ----------------------------------------------------------------- | -------------- | ------------ | -------------- |
| first blocks in the DOM / to after first frame, round one         | 88 / 94        | 66 / 72      | 70 / 75        |
| same, now                                                         | 81 / 86        | 71 / 76      | 76 / 81        |
| create editor (parse + build + first draw), round one / now       | 64 / 58        | 43 / 49      | 48 / 54        |
| one edit, sync with layout near top / middle: round one           | 9.8 / 9.2      | 2.5 / 3.5    | 2.2 / 1.9      |
| round two (after the Scheme fix)                                  | 3.4 / 2.9      | 3.3 / 3.5    | 2.9 / 2.6      |
| now                                                               | 4.3 / 3.6      | 3.0 / 3.3    | 3.1 / 2.3      |
| roots in the DOM at load / at most while scrolling, now           | 14 / 37        | 8 / 22       | 10 / 26        |
| widgets built while scrolling the whole document, round one / now | 1861 / 1955    | 1603 / 1586  | 1999 / 1950    |
| roots / nodes, now                                                | 1,250 / 13,750 | 940 / 11,656 | 1,155 / 13,629 |

Judgement: nothing got slower except Scheme's edit (3.4 -> 4.3 ms near the top, 2.9 -> 3.6: the new comparison pass over the touched root,
the error scan from the first change on, and 15-node roots, so a few tenths of a millisecond each); the numbers are single runs of a
laptop, so differences under a millisecond are noise. The focus cases are in Step 2 above. Screenshots retaken:
`cm6-direct-tree/screens/{scheme,javascript,python}.png` (the constructs sample, with the new blocks: imports, modifier words, comments inside blocks,
branches, entries) and `cm6-direct-tree/screens/toolbar-template.png` (the toolbar after the `if-else` button: the new block with its first hole in an edit box).

### What is not done, and what I would do next

- Python imports (`from a.b import c as d`) are still text: needs `x as y` pairs inside a separator group, with the pair's `as`
  found relative to the pair, not to the whole node (the `@after:` takes look at the first `as` of the node), and a dotted
  module path drawn as one name. About 20 lines of adapter. Template strings: a renderer change (text between children).
- Reconcile still builds the whole new tree of a touched root; making that proportional to the change needs the Lezer tree's
  own reuse information (which subtrees the incremental parse kept) so the adapter builds only the overlapping nodes. The guard for
  context changes is a heuristic.
- Touch: no `touch-action`, no long-press to start a drag; multi-selection; a drop between top-level blocks only works on the 30%
  edges; the keyboard has no cut/paste of a block without the browser's clipboard events (a page that blocks them has no fallback).
- Preact and screen-reader checks (is the focus restore or a drag announced?) are still not made.

## Fifth round (2026-11-16)

Order of work: (1) Space-select and Cmd/Ctrl-Enter, with a parity table against the existing editor; (2) build the new tree only
where the text changed; (3) Python imports; (4) template strings and f-strings; (5) an accessibility check in Chromium; (6) touch.
Evidence = a test or a measurement; "judgement" = mine. Dated bullets are appended as each step lands.

### 1. Selection (Space) and edit-as-text (Cmd-Enter / Ctrl-Enter)

How the existing (CodeMirror 5) editor does them, read from `packages/codemirror-blocks/src/keymap.tsx`, `components/Node.tsx`,
`components/NodeEditable.tsx`, `state/reducers.ts`, `state/actions.ts`, `copypaste.ts`:

- **Space** is "Toggle Selection". The selection is a LIST OF NODE IDS in the store (`state.selections`), any number of blocks. Selecting a block
  puts the block AND ALL ITS DESCENDANTS in the list. If the block is already selected, Space removes it, its descendants and its
  ANCESTORS (so unselecting a child unselects the parents, not the siblings). If the block has a selected ancestor, nothing changes: a beep and
  "This node is already has a selected ancestor". If the block holds selected blocks, those are dropped and it takes over (it and its descendants).
  Every block is drawn `aria-selected="true|false"` (Node.tsx; no `aria-multiselectable` is set). Nothing is announced when a block is
  selected or unselected (the source has `TODO(Emmanuel): announce addition / removal`).
- What clears it: Escape, Ctrl-Escape and Alt-Q ("Clear Selection"); opening an edit box (NodeEditable's mount effect sets it to `[]`); a
  delete, cut or paste (`setSelectedNodeIds([])` after the edit); and the AST reducer drops ids of nodes the new tree no longer has. A click does NOT clear it
  (mousedown only activates the block).
- What it is used for: Delete / Backspace ("Delete Nodes") delete the OUTERMOST selected nodes ("deleted X and Y" is announced); with nothing
  selected they only say "Nothing selected" (they do NOT delete the focused block). Cut takes the outermost selected nodes ("Nothing selected"
  when none; announces "cut ..."); Copy takes them, or the focused block when none is selected (announces "copied ..."); the clipboard text is the nodes
  in document order joined by spaces (a newline after a commented node). Paste on a selected node replaces it. **Drag does NOT use the selection**:
  the drag item is `{ id: props.node.id }`, one block (so "drag moves the selection", as the owner asked, is NOT what the old editor does).
- **Cmd-Enter on a Mac, Ctrl-Enter elsewhere** is "Edit Anything" (`macKeyMap` / `pcKeyMap`, chosen by `mac = ios || /Mac/.test(platform)`, in `utils.ts`;
  Ctrl-Enter does nothing on a Mac and Cmd-Enter nothing elsewhere). It calls `handleMakeEditable`: any block (not only literals; plain Enter edits only
  literals and comment blocks, otherwise it collapses or expands) becomes an editable box holding its source text (`ReplaceNodeTarget.getText`: the range
  of the node in the document), only when the block has no error. The box is a one-line `contentEditable`: Enter (no Shift) is prevented and, through NodeEditable's keydown
  handler, saves by blurring (the value is committed in `handleBlur`, so BLUR ALSO COMMITS); Escape and Alt-Q cancel. There is no multi-line box: a
  multi-line block is shown in a one-line contentEditable, and Shift-Enter (not prevented) adds a line break in it. The committed text goes through
  `edit_replace` and the parse of the whole document; text that does not parse makes the edit fail (`setErrorId`, the box stays open and selected).

What was built here (`src/interact.ts`, `src/lezer-view.ts`, `src/render.ts`, `src/style.css`):

- **Selection** lives in the `Renderer` (a set of `BNode`s), so a node that is removed (`forget`) leaves it, and a kept node (node-level reuse) stays in it. Blocks are
  drawn `aria-selected="true|false"` and `blocks-selected` (orange outline and tint); the tree has `aria-multiselectable="true"`. Rules as in the
  old editor: the block and everything inside it; Space again removes it, what is inside it and its ancestors; a block under a selected one is refused ("This node
  already has a selected ancestor", spoken, no beep: there is no sound here); a block holding selected ones takes them over. Blocks that are NEW inside a selected block
  (an edit made one) are selected with it (a pass after each update; a few lines). Escape, Ctrl-Escape, Alt-Q (`code === "KeyQ"`, the old editor's `Alt-Q`
  is a key name) clear it; opening a box clears it; a click does not.
- **Announcements**: a live region (`.blocks-announcer`, `aria-live="assertive"`, `aria-atomic`, visually hidden, next to the editor; written 50 ms after it is cleared
  as the old announcer does), also kept in `ed.said`. It says what the old editor says ("deleted X and Y", "cut ...", "copied ...", the ancestor refusal, "editing X. Use Enter
  to save, and Alt-Q to cancel", "inserting...") and "deleted X" also for a single focused block. Selecting and unselecting say NOTHING, like the old editor (state through
  `aria-selected` only): a first version said "selected X", and was taken out because a screen reader that announces the changed `aria-selected` of the focused block would then say it
  twice (judgement; no screen reader was run).
- **Uses**: Delete / Backspace remove the selected outermost blocks in ONE text change (`removeNodes`: the removal ranges are merged where they overlap, so removing all
  of a list's elements works) and one undo step; with nothing selected they remove the focused block (DIFFERENT: the old editor says "Nothing selected"). Copy and cut take the selection in
  document order, or the focused block when none; the clipboard text is the blocks joined by a newline, and the editor remembers the items, so pasting back into the editor puts
  each in as its own element of the list (`pasteTexts`: joined by the language's separator, one change); Shift-Cmd/Ctrl-V pastes before (cheap, added). **Drag** of a selected block
  moves all the selected blocks to the target (`moveNodes`: one change holding the removals and the insertion; DIFFERENT: the old editor drags one block); dragging an unselected
  block moves only it.
- **Edit as text**: Cmd-Enter on a Mac (`navigator.platform` matches `/Mac|iPhone|iPad/`), Ctrl-Enter elsewhere, exactly the old editor's pairing. It opens a `<textarea class="blocks-edit blocks-edit-all">`
  INSIDE the block's own element (the block's children are hidden by a class, removed before anything is dispatched), holding the block's source text (its later lines moved left by the
  indentation of its first line, trailing whitespace dropped). `rows` is the number of lines and `cols` the longest line, and it follows what is typed. **Enter commits, Shift-Enter is a newline** (what the old
  editor's contentEditable does too), Escape or Alt-Q cancels, and BLUR CANCELS (DIFFERENT: the old editor commits on blur; the existing cm6 boxes already cancelled). Commit: the later lines are indented
  again, whatever the old range ended with (a Python statement's newline) is kept, and ONE text change replaces the node's range; the text is parsed again as part of the document. Text that does not
  parse is accepted: it becomes what Lezer's recovery makes of it (an error node inside a block, or an error root shown as text); `lastError` stays null; the oracle stays clean; undo takes it back.
  Empty text and unchanged text change nothing (the old editor: empty text cancels). On a literal it does what Enter does. A block that is not drawn (outside the viewport) is not edited.
- Evidence: `spec/selection.test.ts` (39 tests: 13 per language) and `spec/editall.test.ts` (24 tests: 8 per language) in jsdom, all three languages; the model fuzzers now also select blocks and remove
  the selection (300 seeds x 25 steps per language, clean; 800 seeds at the end of step 2); `e2e/select.e2e.ts`, 15 tests in real Chromium with real key presses (`Space`, `Delete`,
  `Escape`, `ControlOrMeta+c`, a real mouse drag of a selected block, and `Meta+Enter` on darwin / `Control+Enter` elsewhere), all pass.
  The renderer snapshot changed (every block now says `aria-selected="false"`).
- Judgement: the selection set is by node object, so a block that is rebuilt by an edit (not reconciled) silently leaves the selection; that is what the old editor does too (ids that no longer
  exist are dropped), but here a rebuilt root can be more than the user expects (a Python indentation change rebuilds a whole body). A selected block is also "selected" for a screen reader through
  `aria-selected` only; whether the live-region words are said twice with the role=tree announcement was not tested with a screen reader.

### 1c. Parity table: every key and mouse gesture of the existing editor (read from `keymap.tsx`, `components/Node.tsx`, `ui/BlockEditor.tsx`)

"here" = this experiment after step 1. "added" = added in this step because it was a few lines.

| key or gesture                                                                  | what it does in the existing editor                                          | here                                                                                                                                                                                                                     |
| ------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Down / Up                                                                       | next / previous block, skipping the insides of collapsed blocks              | yes (no collapsing here)                                                                                                                                                                                                 |
| Home                                                                            | first block                                                                  | yes (added)                                                                                                                                                                                                              |
| End                                                                             | last visible block                                                           | yes (added; the last block in document order)                                                                                                                                                                            |
| Left                                                                            | collapse the block, or focus its parent                                      | different: focus the parent (nothing collapses)                                                                                                                                                                          |
| Right                                                                           | expand, or focus the first child                                             | different: focus the first child                                                                                                                                                                                         |
| Shift-Left / Shift-Right                                                        | collapse all / expand all                                                    | no                                                                                                                                                                                                                       |
| Shift-Alt-Left / Shift-Alt-Right                                                | collapse / expand the current root                                           | no                                                                                                                                                                                                                       |
| Shift-,                                                                         | jump to the root                                                             | yes (added)                                                                                                                                                                                                              |
| \                                                                               | read the ancestors ("X, at level n, inside Y")                               | yes (added; spoken through the live region)                                                                                                                                                                              |
| Shift-\                                                                         | read the children (a description of the subtree)                             | different (added): says the one-line descriptions of the children                                                                                                                                                        |
| Shift-Tab                                                                       | move focus to the toolbar                                                    | no (the toolbar is plain buttons; Tab order is the browser's)                                                                                                                                                            |
| Enter                                                                           | edit a literal or comment block in place; on other blocks collapse / expand  | different: edits a leaf; nothing on other blocks                                                                                                                                                                         |
| Cmd-Enter (Mac) / Ctrl-Enter                                                    | "Edit Anything": the block's text in a one-line editable box                 | yes (step 1), different: a textarea, Enter commits, Shift-Enter newline, blur cancels                                                                                                                                    |
| Ctrl-[ / Ctrl-]                                                                 | insert a new block before / after (opens a box at the drop target)           | yes                                                                                                                                                                                                                      |
| Shift-Ctrl-]                                                                    | edit the block's comment (a comment attached to a block)                     | no (comments are blocks of their own here; no attached comment)                                                                                                                                                          |
| Space                                                                           | toggle selection                                                             | yes (step 1)                                                                                                                                                                                                             |
| Esc, Ctrl-Esc, Alt-Q                                                            | clear the selection                                                          | yes (step 1)                                                                                                                                                                                                             |
| Delete, Backspace                                                               | delete the selected blocks; "Nothing selected" when none                     | different: the selected blocks, else the focused block                                                                                                                                                                   |
| PageUp / PageDown                                                               | search previous / next                                                       | no                                                                                                                                                                                                                       |
| F3, Ctrl-F, Cmd-F                                                               | open the search dialog                                                       | no                                                                                                                                                                                                                       |
| Ctrl-F3 / Shift-Ctrl-F3                                                         | next / previous search type                                                  | no                                                                                                                                                                                                                       |
| Cmd/Ctrl-Z                                                                      | undo                                                                         | yes                                                                                                                                                                                                                      |
| Cmd/Ctrl-Y, Shift-Cmd/Ctrl-Z                                                    | redo                                                                         | yes                                                                                                                                                                                                                      |
| Cmd/Ctrl-C                                                                      | copy the selected blocks, else the focused one                               | yes (step 1; the text joined by newlines, not spaces)                                                                                                                                                                    |
| Cmd/Ctrl-X                                                                      | cut the selected blocks                                                      | yes (step 1; also the focused block when nothing is selected)                                                                                                                                                            |
| Cmd/Ctrl-V                                                                      | paste after the focused block (or over the selection / into the drop target) | yes (after the focused block, in the nearest list; replaces a blank); over a selection: no, the selection is cleared                                                                                                     |
| Shift-Cmd/Ctrl-V                                                                | paste before                                                                 | yes (added)                                                                                                                                                                                                              |
| Shift-Ctrl-/                                                                    | help dialog listing the keys                                                 | no                                                                                                                                                                                                                       |
| any printable key on a focused blank                                            | (not in keymap.tsx; BlockEditor.tsx line 294 starts an edit)                 | yes: typing replaces a hole                                                                                                                                                                                              |
| mouse: press on a block                                                         | activates (focuses) it, records the event                                    | yes (click focuses)                                                                                                                                                                                                      |
| mouse: click on a literal                                                       | opens its edit box (`normallyEditable`)                                      | no: a click only focuses; Enter edits                                                                                                                                                                                    |
| mouse: double click                                                             | collapse / expand                                                            | no                                                                                                                                                                                                                       |
| mouse: click a drop target / insertion point                                    | opens an insertion box there                                                 | yes (a click on a gap)                                                                                                                                                                                                   |
| mouse: drag a block (react-dnd)                                                 | moves ONE block onto a drop target or onto another block (replaces it)       | different: pointer events, moves the selection if the block is selected; drops on gaps, blanks, and the edges of top-level blocks (edge zones removed in round 28: the old editor has none); not onto an arbitrary block |
| mouse: drag from the toolbar                                                    | inserts a new block                                                          | no (toolbar buttons insert after the focused block)                                                                                                                                                                      |
| toolbar                                                                         | blocks to drag, a focus target                                               | different (buttons that insert templates)                                                                                                                                                                                |
| collapse / expand state, `aria-expanded` toggled                                | collapsed blocks hide their insides                                          | no (blocks are always expanded; `aria-expanded="true"` is a constant)                                                                                                                                                    |
| comments attached to a block (`with comment:` read aloud, speech-balloon badge) | yes                                                                          | no                                                                                                                                                                                                                       |
| search (with a rotor of search types)                                           | yes                                                                          | no                                                                                                                                                                                                                       |
| sounds (BEEP) on a refused move                                                 | yes                                                                          | no (words only)                                                                                                                                                                                                          |
| activity log (`recordEvent`)                                                    | records keys, mouse, edits, clipboard                                        | no                                                                                                                                                                                                                       |

The "no" rows, in order of how much they would cost (judgement): the sound (trivial); a help dialog (small); Shift-Tab to a toolbar (small); click-to-edit a literal (a few lines but a
decision, since a click also starts a drag); collapse and expand (needs a state per block and a renderer change, medium); drag from the toolbar (medium); search (large);
comments attached to blocks (large: the whole design treats comments as blocks); the activity log.

### 2. Build the new tree only where the text changed (anchors; 2026-11-16)

Code: `reconcile.ts` (+Bail, anchors split a list into stretches; `reconcileRange` is the old list algorithm over a stretch), `lezer.ts` (the adapter
asks an optional `inner` keeper before building a child block: 20 lines, `InnerCand` with the block's window and level), `lezer-view.ts` (the keeper, about 90 lines:
an index of the old root, the checks, shifting, and the fallback). Option `anchors: false` restores the round-four path (the whole touched root built, then compared),
so before and after run the same code.

The rule (judgement about why it is safe; evidence is the oracle runs below). Inside a touched root, a block is NOT built: the OLD node is taken as it is (an "anchor"),
moved by the change (its subtree shifted by the difference of positions), when ALL of: no change lies in its window (from the start of the block before it to the end of
the block after it, or the owner's ends), the new Lezer tree has no error node in its range and, if the document has errors that the change moved, it is not between the first
change and the last error (the round-four guard); an old node with the same mapped range and the same table row exists, is unambiguous (one such node), has no error inside, and
is exactly as deep as the new tree puts it (otherwise its drawn `aria-level` would be wrong). Neighbour roots of a touched root get anchors too (without it a 590-node
function next to the edited class was still built and compared). Anchors are old objects, so their elements, ids and focus survive.
What is compared is then only what was built: the nodes in the windows around the change and their ancestors. In `reconcileSlot` an anchor splits the old and new lists, and
the stretches between anchors are laid over each other with the old algorithm; an anchor is re-parented to the surviving old owner.

Safety net: an anchor that cannot be where the new tree puts it (it is not in the paired list, it sits inside a node that is new or one that leaves, in a different order)
makes `reconcile` throw `Bail`; the editor then drops the old root and uses the new one as it is (links repaired by `relink`, byId and selection pruned), which is correct
because the new root is complete (anchors included). A bail costs a full redraw of that root; nothing else is lost.

Evidence. Oracle: model fuzzers at 800 seeds x 25 steps per language (20,000 steps each, now also selecting blocks and removing the selection) and 200 seeds x 25 on the
70-line constructs sample: all clean, 0 divergences. Counts in that run (20,000 steps): anchors taken 65,343 / 59,445 / 50,407 (Scheme / JS / Python), bails 256 / 210 / 327
(about 1 percent of reconciled roots; they happen where a block moves or is wrapped: the bail path is tested by `spec/move.test.ts`, which hit it before the fixes). Four bugs
found and fixed on the way by the oracle: anchors keeping the new parent as their `parent`; `aria-level` of an anchor under a deeper or shallower parent (the level check);
byId and selection leaking for nodes in a failed reconcile; positions of a dropped root read after its reconcile had overwritten them.
Measurement, jsdom (`spec/reuse.test.ts`, median of 9, `CMB_REUSE=1`; "built-and-compared" is nodes new in the touched root's tree, which used to be every node of the root):

| document, edit                                                    | rebuild whole (round 3), ms | reconcile (round 4), ms / nodes compared | anchors (now), ms / nodes compared / anchored |
| ----------------------------------------------------------------- | --------------------------- | ---------------------------------------- | --------------------------------------------- |
| JS 618-line class (2,028 nodes), char typed in a name             | 100.9                       | 5.2 / 2,624                              | 2.3 / 17 / 44                                 |
| same, a space typed in the biggest root                           | 99.7                        | 4.8 / 2,624                              | 2.0 / 17 / 47                                 |
| Python 4,006-line file (4,898-node class), char in a name         | 8.8                         | 10.2 / 4,968                             | 3.3 / 84 / 193                                |
| same, a space (an indentation change: 1,326 nodes are really new) | 8.1                         | 7.1 / 2,613                              | 3.8 / 233 / 111                               |
| Scheme 3000 lines (15-node roots), char in a name                 | 8.1                         | 6.3 / 39                                 | 6.1 / 34 / 5                                  |
| JS 3000 lines (27-node roots)                                     | 4.5                         | 2.7 / 58                                 | 2.5 / 38 / 5                                  |
| Python 3000 lines                                                 | 4.4                         | 2.3 / 68                                 | 2.1 / 48 / 5                                  |

Real Chromium with layout (`e2e/reuse.e2e.ts`, sync = until a forced layout, median of 9; `cm6-direct-tree/reuse-chromium.json`, the round-five-before run is `reuse-chromium-round5-before.json`):

|                                      | rebuild whole | reconcile (round 4) | anchors (now) |
| ------------------------------------ | ------------- | ------------------- | ------------- |
| JS 618-line class, space inside it   | 30.1          | 4.6                 | 1.5           |
| same, char at the end of a name      | 28.6          | 4.7                 | 2.4           |
| Python 4,898-node class, space in it | 52.1          | 7.7                 | 2.6           |
| same, char at the end of a name      | 52.9          | 7.3                 | 3.3           |

On the 3000-line documents (`cm6-direct-tree/results.json`, round four in `results-round4.json`; one edit near the top / in the middle, sync with layout): Scheme 4.3 / 3.6 ms before, 4.6 / 3.5 now;
JavaScript 3.0 / 3.3 before, 3.0 / 2.8 now; Python 3.1 / 2.3 before, 3.0 / 1.9 now. Unchanged within noise: those roots are 15 to 27 nodes, so nothing was being rebuilt that mattered; the
3 to 4 ms there is a cost per edit that grows with the NUMBER of roots (the map of old roots with two `mapPos` each, the error list merge, `fromTree` collecting every top-level
node, the decoration filter), which this step did not touch. Judgement: next, make those proportional to the roots near the change (binary search instead of a pass over all of them).
Focus: the "block elsewhere in the same root keeps focus" case still holds (0 restores, same element) in all modes that reconcile.
The anchors rule is a heuristic like the root-level one (two siblings away is enough room for a context effect that makes no error node and no range change: none was found by 75,000
fuzz steps, which is evidence about those generators, not a proof).

### 3. Python imports as blocks (2026-11-16)

`import a.b as c, d` and `from x import y as z, w` (also `from . import a`, `from .a.b import (c, d as e)`, `from x import *`) are blocks: the statement (keyword `import` or
`from`), a list of names, each a block with its name and, when there is one, its `as` alias. Lezer gives these NO nodes for the parts (all tokens are flat children of
`ImportStatement`, a dotted path is `VariableName "." VariableName`), so the adapter got one new generic mechanism and the table 4 rows:

- Adapter (`lezer.ts`, about 40 lines): `BlockRow.chunks = { delims, row }`: the node's children are cut at the delimiter tokens (`from import as , ( )`) and what lies between two delimiters is ONE leaf block (so `a.b`
  and `.a.b` are one name); a slot can take a chunk by the delimiter before it (`@prev:from`, `@prev:as`); `groups.own` keeps the chunks after a given token (`from`) out of the groups.
- Table (`lang-python.ts`): `ImportStatement` and `FromImport` (a `kind` rule line picks it when the first token is `from`), `Alias`, `ImportName`; `separators.names`; one template (`import`); `ImportStatement` leaves the
  `opaque` list. Spoken: "import a.b as c", "from x import 2 names".
- Evidence: `spec/imports.test.ts` (4 tests: the shape of 7 import forms, the drawn words, remove / insert / edit of a name, the template, junk like `from import (`), the fuzzers (the 70-line Python sample has
  `import os` and `from math import sqrt`), and the corpus run. The oracle found one real bug on the way (it fails only with this sample, seed 79): the error nodes list used for the anchors did not hold errors BEFORE the
  first change, but text after a change can create an error before it (a body that ends in an error); the anchors now read the errors of the touched root from the new tree.
- Corpus (`CMB_CORPUS=full CMB_STEP=round5`, `cm6-direct-tree/corpus-results.json`, row `round5` against `round4`): top-level statements drawn in full: Python standard-library sample **2,883 of 4,181 (69.0 percent) -> 3,789 of 4,181
  (90.6 percent)**; imports were the 797 statements counted as "none": now 0 are. turtledemo (beginner-style) 149 -> 189 of 204 (73.0 -> 92.6 percent). Characters: real / opaque / not drawn 98.1 / 1.3 / 0.6 -> 99.4 / 0 / 0.6
  (stdlib), 97.2 / 2.4 / 0.4 -> 99.6 / 0 / 0.4 (turtledemo). Oracle: 0 failures in 3,640 random edits on 182 files. What is left in "partly" (392 statements): `StatementGroup` (`a = 1; b = 2`), `SetExpression`, comprehension
  parts, `yield` and `return` values taken as strays, as listed in the round-three tables.
- Not done: an alias is a plain two-slot block, so `as` is the slot's glue word and not a block of its own; `import a, b` puts each name in its own block with the comma left to the text (separator `, `).

### 4. Template strings (JavaScript) and f-strings (Python): done (2026-11-16)

The renderer change was small, so it is made. A slot may say `pieces` (`Slot.pieces`, set from a one-field `pieces: true` in the table's slot): the OWNER's source text between its children (and before the first, after the last) is
drawn as text in the GAPS the renderer already puts between the children (`blocks-gap blocks-piece`, no longer `aria-hidden`, text set by `paintPieces`). So nothing about the list/gap structure changed, which is what the
patching (`apply`, `renumberGaps`) relies on. Cost: `render.ts` +35 lines (`paintPieces`, `repaintPieces`; called after a build, after an insert or remove, and from `refresh` and the ancestors loop of `apply`), 3 lines in
`types.ts` and `lezer.ts`, one row per language (`TemplateString`, `FormatString`, 1 line each, taken out of `opaque`), and the guards below. The blocks inside are the expressions of the `${...}` / `{...}` parts (`Interpolation` and
`FormatReplacement` are looked through), the pieces are `` `a ${ ``, `} b ${`, `} c` `` (JavaScript) and `f"a {`, `} b {`, `!r} c {`, `:>5}"` (Python, so `!r` and `:>5` stay text).

- Guards (the text is not a list of blocks): `insertText` into such a slot throws ("nothing can be inserted into the parts of a template: it is text with blocks in it"); a click on its gaps opens no box; they are no drop
  targets; paste, Ctrl-[ / Ctrl-] and templates go after the template instead of into it; removing a block inside replaces it with the language's blank (`${undefined}`, `{...!r}`); edit-as-text (Cmd/Ctrl-Enter) works on the whole
  string and is how a piece is changed.
- Evidence: `spec/templatestrings.test.ts` (8 tests: shape, pieces drawn, an edit inside, remove and undo, the refusals, edit as text) and the fuzzers (the samples have both; 800 seeds x 25 steps x 3 languages plus 400 seeds on the 70-line
  samples, 90,000 steps, clean, now also with imports and anchors). The render oracle (live DOM equals a fresh drawing) is part of every step.
- Corpus: the template strings were 413 characters of opaque text in the JavaScript examples; they are blocks now (opaque 3.3 percent -> 0). The corpus measure counted the pieces as "not drawn" until `corpus-lib.ts` was
  told that a block with a pieces slot draws its own text (a change to the measure, not to the editor; flagged here). JavaScript top-level statements in full: library 1,551 -> 1,557 of 1,682, examples 189 -> 191 of 196.
- Not done / limits: the text pieces are not blocks, so a screen reader meets them as plain text inside the group (judgement: that is how a person would read a template string), and moving a block out of a template or into one is
  refused by the guards. `${...}` that holds a comment or a nested template string works (the nested one is its own block) but was only exercised by the fuzzers' samples.

### 5. Accessibility check in Chromium (`e2e/a11y.e2e.ts`; 2026-11-16)

What it is: for each language a small program (`f(1, g(2), 3)` / `h(4)`), Chromium's own accessibility tree (CDP `Accessibility.getFullAXTree`; Playwright 1.64's `ariaSnapshot` has no levels or set sizes) after:
0 the program as loaded, 1 an insert through the editor while a block of the same call is focused, 2 a delete with the Delete key, 3 a selection with two Space presses, 4 an undo. Evidence below is about the accessibility TREE and about
focus EVENTS; it is not evidence about what NVDA, JAWS or VoiceOver say. Results: `cm6-direct-tree/a11y-results.json`; the first outline per language in `e2e/a11y-outline-<lang>.txt`.

- Tree (15 snapshots = 3 languages x 5): one `tree` named "program" with `multiselectable=true`; every block is a `treeitem` with a non-empty name (the spoken label, e.g. "call to f with 3 arguments", "number 1"), `level` equal
  to its nesting depth among treeitems, `expanded=true` on blocks with children and nothing on leaves, `selected` where selected. No problem found in any of them (`treeProblems` empty).
- Set sizes and positions (not in the CDP tree, checked on the DOM attributes Chromium computes them from): `aria-setsize` equals the number of sibling blocks and `aria-posinset` runs 1..n in every sibling group in all 15 snapshots
  (including after the insert, the delete and the undo). Every block has `aria-selected` true or false and an `aria-label`.
- Stale or doubled: after each of the five steps the tree of the live editor (outline with names, levels, expanded, selected) is EQUAL to the tree of a fresh editor made from the same text and the same selection (a second page): 15 of 15.
  So no stale label (the ancestor's "with 3 arguments" follows the insert and the delete), no leftover state. One thing that could be read twice (judgement, not tested with a screen reader): each treeitem has both its name
  (the label, "number 1") and its visible text ("1") as a child text box in the tree, so reading it by line in browse mode may say both; in tree navigation the name is said once. The old editor has the same pattern (a label on a
  `span` with the content inside).
- Focus events (in the page, `focusin` / `focusout` with `relatedTarget` and `activeElement` at the time) and `activeElement` sampled on 6 frames after each step:
  - insert, with a block focused in the same call: no events, 0 restores, same block (the reuse of round four).
  - delete of the focused block: BEFORE this round's fix 4 events and 2 restores (focus left the removed block for the body, went to the PARENT call at the mapped position, left again, and went to the sibling `g(2)`: so a
    block that was not the target was focused for a moment, in the same task); the editor's generic restore ran before the removal's own rule. Fix: `removeNodes` holds the generic restore back when the focus is inside what it removes and
    places the focus itself. AFTER: 2 events, `focusout number 3 -> null (active BODY)` then `focusin call to g (active call to g)`, 0 generic restores, one hop.
  - selection with Space: no restore (the events there are from the clicks that move focus between the blocks).
  - undo: no events (focus was on a block that the undo did not touch).
  - In no frame after any step was `activeElement` the body (6 frames each; the first case has no focus yet by design).
    What a screen reader would likely hear (judgement from the events, not measured): the only moment with focus on the body is inside the same JavaScript task as the focusin on the block that follows it, and browsers pass
    focus changes to the accessibility layer after the task, so the intermediate body is probably not announced and the user hears the new block ("call to g with 1 argument"). That is an inference about Chromium's event timing; it is
    not tested with a screen reader, and other browsers or screen readers may announce the blur.
- Against the existing editor (read from `components/Node.tsx`, not run): same roles (`treeitem`), `tabIndex=-1`, `aria-selected` on every block, `aria-level`, `aria-setsize`, `aria-posinset` (the existing numbers come from the AST). Differences:
  its `aria-label` ends with a comma ("call to f with 3 args,") to make the reader pause and it uses `aria-labelledby` on itself (and on the comment of a commented block); it sets `aria-disabled` on locked blocks and
  `aria-expanded` from the real collapsed state of any block that can collapse (here `expanded=true` is constant: nothing collapses). Ours has no comment-through-labelledby and no `aria-disabled`, and `aria-multiselectable` on the
  tree (the old editor sets none). Whether the missing trailing comma changes how a screen reader paces the label was not tested.
- Also found while doing this: the live region now says "deleted X" for a single block (it did not), and selection states are NOT said in the region, so as not to say them twice.

### 6. Touch (2026-11-16)

- `touch-action`: blocks get `touch-action: manipulation` (`style.css`), not `none`: panning and pinch zoom stay the browser's and the double-tap zoom delay is gone; `none` was tried first and would make most of a document
  unscrollable by finger, since blocks cover it (judgement). Blocks also get `user-select: none` and `-webkit-touch-callout: none`. Evidence: computed style in the Chromium test.
- Drag: a finger starts a drag after a LONG PRESS (350 ms) without moving; a finger that moves more than 8 px before that is scrolling and is let go (the drag candidate is dropped). After the long press the
  document's `touchmove` and `contextmenu` are cancelled for the duration of the drag, so the page does not scroll under the finger or open a context menu, and pointer events carry the move to the same drop code as the mouse
  (gaps, blanks, edges of top-level blocks [edge zones removed in round 28: the old editor has none]; the selection moves if the block is selected).
- Tap to edit: a tap on a block focuses it (as a click); a SECOND tap on the block that already had focus when the press began edits it: a leaf in its box, any other block as text in the textarea (a finger has no Enter or
  Cmd-Enter). The old editor edits a literal on a single click; here a single tap only focuses, because a tap is also how a person selects what to drag. Mouse clicks are unchanged.
- Evidence: `spec/touch.test.ts` (9 jsdom tests, 3 per language: swipe scrolls and does not drag; long press then move drags and the touchmove is prevented during it and not after; second tap edits a leaf and a call) and
  `e2e/touch.e2e.ts` in real Chromium with a touch context (`hasTouch`, mobile viewport, JavaScript only; 4 tests, all pass): computed `touch-action`; two real taps open the box of a leaf, typed text and Enter commit; a long press
  of 500 ms then 8 touch moves with CDP `Input.dispatchTouchEvent` drags `3` of `f(1, g(2), 3)` onto the first gap (`f(3, 1, g(2))`, the drop target outlined, one undo restores, the oracle clean); a fast swipe
  on a block of the 3000-line document scrolls it (`scrollTop` grows), starts no drag and changes no text.
- Found, not fixed: a tap on a call block's own area (its border, away from any child) was taken by Chromium's touch adjustment as a tap on a neighbouring gap and opened an insertion box instead of the whole-block
  box, so the second-tap-on-a-compound case is tested in jsdom only. A real finger is wide: small blocks and the 8-px gaps are hard targets (judgement; the gaps could be larger on touch screens).
- Not tried: a real device, a pen, iOS Safari (Pointer Events and `touchmove` cancelling differ), two-finger gestures, the virtual keyboard moving the page when a box opens.

### Fifth round: what is not done, and what I would do next

- Per-edit cost that grows with the number of roots (3 to 4 ms at 3000 lines, unchanged by step 2): the map of old roots with `mapPos`, the merged error list, `fromTree` collecting every top-level node, the decoration filter.
  Next: make each proportional to the roots near the change.
- The anchors rule is a heuristic (as the root-level rule is); bails are about 1 percent of reconciled roots in the fuzzers. A bail redraws one root, which costs focus identity there.
- Parity table "no" rows (see 1c): collapse and expand (and `aria-expanded` that means something), search, help dialog, drag from a toolbar, comments attached to blocks, sounds, the activity log, click-to-edit a literal with the mouse.
- Selection: by node object, so a block that an edit rebuilds leaves it; no keyboard way to select a range; Delete with a selection keeps the old editor's "outermost" rule but the focus after it is the first removed block's place only.
- Cmd/Ctrl-Enter: blur cancels (the old editor commits on blur); a text that does not parse is accepted, not shown with an error.
- Accessibility: no real screen reader (NVDA, JAWS, VoiceOver) was run: everything above is about the tree and the events. The accessible names have no trailing pause comma; the pieces of a template string are plain text; a block and its
  visible text are both in the tree.
- Touch: one language, Chromium only, no real device; the gaps are small targets for a finger; tap on a call's own area is taken by touch adjustment.
- Not re-measured this round: bundle sizes (the code grew by about 25 KB of source: selection, edit-as-text, anchors, chunks, pieces, touch).
- Preact was not checked (the package has no React or Preact).

## Sixth round (2026-11-16)

The owner's words: "hit the 'selection is lost on any block an edit rebuilds' issue -- if I modify a block, I expect the focus to be on the newly-created block in its place. After that, collapse/expand, single-click literal editing, and then comments. Search can wait."
Order: (1) focus and selection follow a rebuilt block; (2) collapse / expand; (3) click edits a literal; (4) comments; (5) bundle sizes.

### 1. Focus and selection follow a rebuilt block

- Before: focus was restored by the node's old position mapped through the change (`deepestAt`), selection by node object (a replaced block left it silently).
- Now one function pair in `lezer-view.ts`: `placeOf(node)` (the path from the program: owner, slot name, index, slot length at each step; taken BEFORE the edit) and `resolvePlace(path)`
  (after the edit: from the deepest owner on the path that is still in the tree, the node at the same index of the same slot, clamped, then down the same path as far as it goes; `exact` is false when
  the slot got shorter or the path ended early). Used by: focus restore (`restoreFocus`, falls back to the mapped position only if the path leads nowhere), `removeNodes` (focus after a delete: the
  node now at the first removed block's place, else its neighbour, else the owner; this replaced a search by owner position and kind), selection and (step 2) collapsed state (`carryMarks`).
- Choices: edit turned one block into several: the first (same index). Insert: the inserted block (unchanged, the insert code focuses it). Committed text that is an error node or plain text: `nearestDrawn`
  (a neighbour in the slot by distance, then up the parents). Selection: only the OUTERMOST selected blocks are followed; their new node is selected and a pass selects what is inside; a block whose slot got
  shorter (really removed) leaves. A selected ancestor whose descendant was edited is a kept object, so it stays, and the new descendant is selected by the pass.
- Not changed, on purpose: opening an edit box (Enter, Cmd/Ctrl-Enter) still clears the selection, as in the old editor, so the selection follows edits made by paste, the API, undo/redo, drag, delete of other blocks.
- Evidence: `spec/follow.test.ts` (36 tests, 12 per language): leaf edit, leaf into a call, edit as text, one into several (first), top-level, unparseable text, a blank filled, undo/redo, selection of a leaf / ancestor /
  replaced block / removed block / undo. Six of them fail with `carryMarks` switched off.
- 2026-11-16 step 1 checked: jsdom all green (481), tsc clean, model fuzzers at 800 seeds x 25 steps clean, Chromium `select.e2e.ts` 15/15 (the Meta+Enter edit-as-text tests are in that file).

### 2. Collapse and expand (2026-11-16)

Read from `keymap.tsx` and `Node.tsx` of the old editor and matched: Left on an expanded compound block collapses it, else focuses the parent (beep there, silent here); Right on a collapsed block
expands it, else focuses the first child; Shift-Left / Shift-Right collapse / expand every block (focus to the root); Shift-Alt-Left / Right the current root and what is in it (focus to the root);
double click toggles; Enter on a compound block toggles (leaves still edit). `aria-expanded` is now real (`false` when collapsed; leaves have none).

- State: a set of nodes in the `Renderer` (`isCollapsed`, `setCollapsed`, `collapsedNodes`), the same kind of state as the selection. It follows a rebuilt block through the same `placeOf` / `resolvePlace` (step 1), and a removed block drops it (`forget`). Text is never touched.
- Drawing is CSS only (`blocks-collapsed`): the head (keyword, or the operator slot of a call) and an ellipsis (`::after`); the argument list, glue and other slots are `display: none`, so the inside cannot be focused or clicked (the head child of a call has `pointer-events: none`). Arrow Up / Down (`nextBlock`, `prevBlock`, `lastBlock` take a `closed` predicate) skip the inside; collapsing while focus is inside moves focus to the collapsed block.
- Differences from the old editor: collapsing all collapses every compound block (the old list holds every id, leaves included; no visible difference); no sound. Judgement: a collapsed block whose head is a call's function name still has that name as a drawn block that cannot be clicked or reached.
- Evidence: `spec/collapse.test.ts` (24 jsdom tests, 8 per language), `e2e/collapse.e2e.ts` (3 Chromium tests with real keys); `spec/interact.test.ts` changed (ArrowLeft on a compound child collapses first, as the old editor does).

### 3. Click edits a literal (2026-11-16)

Old editor (read from `Node.tsx`, `nodes.tsx`): a block with `normallyEditable` (literals, and comment blocks) runs `handleMakeEditable` in its click handler, focused or not (the mousedown only activates it); other blocks only get focus.
Here (`interact.ts` `onClick`): a mouse or pen click on a leaf block focuses it and opens its edit box (Enter commits, Escape cancels); a compound block only gets focus. Not edited: a click with Shift / Ctrl / Meta / Alt (focus only; the e2e tests use Shift-click to focus a literal), the second click of a double click (`detail > 1`), a touch (the existing rule stays: the second tap on the focused block edits), and the click that ends a drag (it is swallowed, a press that moves 5 px is a drag). Opening a box clears the selection, as it did.

- Side fix found by the Chromium test: the edit box hid the literal's text with `style="display:none"`, and the DOM was left with `style=""` after a cancel (the checker saw it); it is now a class (`blocks-text-hidden`).
- Evidence: `spec/click.test.ts` (15 jsdom tests), `e2e/click.e2e.ts` (3 Chromium tests: real click opens the box, a click on the focused literal opens it again, a real mouse drag does not). Existing e2e files that clicked literals only to focus them now Shift-click.

### 4. Comments that go with a block (2026-11-16)

Old editor (`keymap.tsx`, `Node.tsx`): a comment is a field of the block (`options.comment`); it is drawn with the block, read aloud as "with comment: ..." (`COMMENT_PREFIX`), and Shift-Ctrl-] opens a box for it (on a comment block: says "Press Enter to edit a comment block"; a collapsed block is expanded first).
Decision (cheapest faithful version, judgement): comments stay blocks of their own (the whole design says so; nothing in the tree, the parser or the tables changes), and a comment is ATTACHED by position, computed when a block is drawn: the comment block that is the sibling directly above it (only a line break and indentation between, and that comment is not the trailing comment of the block before it), or the comment block after it on the same line (only spaces or commas between). A blank line breaks it. Why: no new tree state to keep right through reconcile, anchors and undo; the attachment cannot go stale because it is read from the text and the tree each time (a pass after each edit repaints the blocks next to a comment and those that had a marker: `Renderer.refreshComments`).

- Drawn: class `blocks-has-comment`, `data-comment` and `title` = the words (hover), a quote mark before the block, and on focus the words in italics (`style.css`); spoken: the block's aria-label ends `, with comment: <words>`. State classes are kept in one fixed order (`flagClass`) because the checker compares the class string.
- Shift-Ctrl-] (`code BracketRight`, Ctrl and Shift only; Cmd is not it, as in the old editor): a box inside the block, holding the words (line sign stripped, `#| |#` and `/* */` brackets stripped); Enter writes them: replaces the comment (a block comment keeps its brackets), or, with none, writes `<sign> words` + line break + the line's indentation above the block; EMPTY text removes the comment block (trailing one too); Escape, Alt-Q or blur cancel. One text change, one undo step. The block that gets the comment is `commentHost`: the outermost block that starts where the focused one does, moved up to one that is first on its line (so a comment for `x` in `return x;` goes above the `return`, never between `return` and `x`, which would change a JavaScript program). The new table entry per language: `lineComment` (`;`, `//`, `#`).
- Differences from the old editor: the comment is its own block too (it can be focused, deleted, moved on its own; deleting the host leaves the comment); one line of words only; a comment inside a block whose slots are all "one" (a Scheme `define`) is not a block at all there (known, from the fourth round), so nothing attaches in it; cut and copy of the host do not take its comment along (the old editor's cut does).
- Evidence: `spec/attached.test.ts` (15 jsdom tests, 5 per language), `e2e/click.e2e.ts` (3 Chromium tests with the real key); the model fuzzers' DOM oracle now covers the markers and labels.

### 5. Bundle sizes again (2026-11-16, esbuild 0.28 `--minify`, one run each, gzip -9; same entries as round four)

| build                                                            | round 4 minified / gzip   | now minified / gzip | change            |
| ---------------------------------------------------------------- | ------------------------- | ------------------- | ----------------- |
| (a) `demo/demo.ts`, three languages, everything bundled          | 467,454 / 160,845         | 504,087 / 173,550   | +36,633 / +12,705 |
| (b) same, CM6 (`@codemirror/state`, `view`, `commands`) external | 236,647 / 86,949          | 273,207 / 99,219    | +36,560 / +12,270 |
| `demo/scheme-only.ts`, everything bundled                        | (not measured in round 4) | 363,654 / 120,102   |                   |
| (c) `demo/scheme-only.ts`, CM6 external                          | 102,787 / 35,585          | 132,724 / 45,962    | +29,937 / +10,377 |

About 30 K minified (10 K gzipped) more in the Scheme-only build over round four: the fifth-round work (selection, edit as text, anchors, touch, Python imports, template strings) and this round (places, collapse, click, attached comments, about 2.5 K of CSS text). Grammars are not external in any of these rows.

### Final checks of the sixth round (2026-11-16)

jsdom 535 passed (6 skipped), tsc clean, model fuzzers at 800 seeds x 25 steps per language clean, the whole Chromium suite 49 passed (all e2e files, port 8177, server stopped).
Not done: search; the old editor's cut taking the attached comment along; comments in blocks whose slots are all "one"; a screen reader was never run.

## Seventh round (2026-11-16)

The owner's words: "keep going. And can you make the scheme blocks look as close as possible to the ones in the CM5 branch?"
Order: (1) the Scheme look; (2) round-six leftovers; (3) the parity table's "no" rows; (4) per-edit cost at 3000 lines; (5) bundle sizes. Evidence = a measurement or a test; judgement is said so.

### 1. The Scheme look (2026-11-16)

How the reference was made: `npm run build:libs` (4.6 s; builds the existing editor's libs, which were missing in the worktree), then the existing editor's example page on a port of my own,
`cd packages/codemirror-blocks && npx webpack serve --config webpack/example.config.js --port 8190` (started and stopped by me), and a throwaway Playwright test that is not part of the suite
(`packages/cm6-blocks/e2e/cm5-ref.cm5.ts`, run with `npx playwright test -c packages/cm6-blocks/e2e/cm5-ref.config.ts`; a config of its own without a web server, files named `.cm5.ts` so the normal config never picks them up). It does what `openInBlockMode` does
(`window.cmb.setValue`, click "switch to blocks mode"), at a 1100 x 1300 window. The CSS values were read from `default-style.less`, `blocks.less`, `wescheme/src/style.less` AND measured (`getComputedStyle` in the real page, dumped by `cm5-dump.cm5.ts`).
The pictures: `cm6-direct-tree/screens/scheme-cm5.png` / `scheme-cm6.png` (one program with every form: comment, variable and function definition, nested calls, cond with else, if, lambda, strings, numbers, boolean, symbols, a character, an empty call),
`scheme-large-cm5.png` / `scheme-large-cm6.png` (`packages/wescheme-blocks/dev-server/ast-test.rkt`), and `scheme-states-*`, `scheme-comment-*`, `scheme-edit-*` (focus, selection, collapse, a blank, the comment box, an edit box). The cm6 ones are made by `e2e/scheme-look.e2e.ts` (part of the suite, 3 tests).

What was done (all CSS except two lines in the Scheme table and one in the view):

- `BlockTable.lang` (new, optional): the editor gets the class `blocks-lang-<lang>` (`EditorView.editorAttributes`; the three tables say `scheme`, `javascript`, `python`). All the new rules are under `.blocks-lang-scheme` (about 250 lines at the end of `style.css`). NO shared rule was changed: JavaScript and Python look as before (their screenshots were not retaken; the jsdom and Chromium suites pass).
- `render.ts` is NOT changed. The existing editor's DOM is a column (strip, then arguments); ours is the same for calls. For definitions and lambda, which here have the keyword, the name slot and the value slot as siblings, the strip is made with a CSS grid
  (`1fr auto auto 1fr`, the black band is a background gradient behind the first row, `define (` / `)` / `λ (` are pseudo-elements; the keyword text `lambda` stays in the DOM because the tree's positions need it: the strip shows `λ` by `font-size: 0` and `::before`).
  `(define (f x) ...)` here has a call block in its name slot: it is drawn flat (no frame, no strip) as the existing editor's name + parameter list; `:has()` tells it from `(define x ...)`. cond is a flex column of clauses (the existing editor's table);
  the else row is told by `[aria-label="symbol else"]` (a hack: it works because the label says it; judgement: a node attribute would be cleaner). `if` is a column: test, then, the word `else`, else, as the existing editor (whose `if` is not a table either: read from its CSS and measured).
- A new rule in the Scheme table: the symbol `...` is a blank (kind "blank"), drawn gold with a `?` as the existing editor does (it is the exercises' placeholder).
- Evidence of the match: the sizes of all seven root blocks of the sample, measured in both pages, are IDENTICAL to a tenth of a pixel
  (existing / here: 84.4x48, 194x82, 274x191.8, 167x210, 285.4x48, 35x48, 392x112), and crops of the states look the same by eye (judgement: the pictures, not a pixel diff).

Visible differences that remain (all seen in the pictures):

- A comment is a block of its own here (dark, italic) AND marks the block it goes with; the existing editor draws only the balloon and a box on focus. Cannot change without hiding a block that can be focused (judgement: left).
- The balloon's box sits about 4 px lower than the existing one's; spacing of `define (` / `λ (` differs by a pixel or two (letter widths of pseudo-elements).
- `(lambda (n) ...)`: the parameter list is the first parameter as the call's "function" here, so `λ ( n [gap] )` has its dotted target after `n`, the existing one before and after.
- Drop targets between the clauses of a cond: the existing editor draws none; here a zero-height strip that opens on hover or while dragging (needed to drop there).
- Page chrome (the existing page's toolbar of primitives, line numbers, trash can, the page header) is not part of the editor here. The editor's own frame is the demo page's.
- Hover / drag colours were copied (lightblue, white on hover) but not compared in pictures.
- A character literal is black in both (the existing CSS says `-char`, its class is `-character`: a bug there, copied on purpose).
- NOT a look difference but found here: the published grammar `cm6-lezer-scheme-common-lang` reads `*`, `/` or `#` followed (even after a space) by a parenthesised list as a TAGGED list, so `(* (- 1 2) (+ 9 8))` is a call whose function is the call `(* - 1 2)` (see the large picture).
  The text and the edit paths stay right (blocks are ranges), but the blocks are wrong; the fix belongs in the grammar (a tag must touch its bracket). Not worked around.

### 2. Leftovers from round six (2026-11-16)

- **Delete / Backspace with nothing selected**: read `keymap.tsx` (`"Delete Nodes"`): with nothing selected it says "Nothing selected" and deletes nothing; it uses only the selection. Matched: here too (the words are in `ed.said`, no sound). Cut and Copy keep the focused block when nothing is selected (the old editor's Copy does; its Cut says "Nothing selected": still DIFFERENT here, on purpose: a cut of the focused block is cheap and was asked for in round five; judgement). About 25 existing tests and 3 e2e files pressed Delete on a focused block: they select with Space first now.
- **Cut and copy take the attached comment**: `copyText(node, withComment)`: the comment (above, or after it on its line) goes on the line above the block in the clipboard text (a trailing comment is moved above on purpose: left after the block it would comment out what follows it when pasted into a line). Cut removes the block AND its comment in one change (`removeNodes(nodes, true)`); Delete does not (the old editor's delete keeps the comment: `delete_(..., keepComments = true)`; its cut passes false). Paste writes both back, they attach again by position, and focus goes to the block, not the comment line. A comment that is selected together with its block is not copied twice. Edit-as-text (Cmd/Ctrl-Enter) does not include the comment (it replaces the block's range only).
- **Comments in blocks with no list slot** (`(define x ; about x\n 5)`, `(define (f a)\n ; about the body\n (* a a))`): such a comment is not a block (nothing could hold it), it is found in the owner's text (the parser run on the owner's source finds the comment tokens; those inside a child belong to the child; cached while the owner's text is unchanged) and stands for a made-up comment node (no id, no slot) next to the children, with the same attach rule as in lists. It is drawn (balloon, label "with comment: ...") and edited with Shift-Ctrl-] (write, change, remove; the removal also takes the line break after it); cut takes it; undo works (they are text changes). A block that already has a comment is its own host for Shift-Ctrl-] wherever it stands on its line (before, `x` in `(define x ; c` edited the define). The renderer repaints the children of an owner that has such comments after each edit. DIFFERENT from a comment block: it cannot be focused or selected on its own.
- **Edit box and blur**: the old editor commits on blur (NodeEditable's `handleBlur`); Escape and Alt-Q cancel. Here the same: blur commits what was typed, EXCEPT empty text, which cancels (judgement: an empty literal would otherwise delete the block just by clicking away; Enter on empty still removes it as before); unchanged text changes nothing; a click on another block keeps the focus where the click put it (the box does not take it back). Applies to every box (leaf, whole block as text, comment, insertion).
- Evidence: `spec/leftovers.test.ts` (15 jsdom tests: 4 per language and 3 for the define comments), `spec/editall.test.ts` (blur commits), the Delete tests changed; jsdom 553 passed, tsc clean, Chromium suite 52 passed (all e2e files incl. the 3 look tests).

### 3. The parity table's "no" rows (2026-11-16; search left for later, as the owner said)

- **Drag from the toolbar** (`ed.beginTemplateDrag(pointerdownEvent, name)` called by a toolbar button; `ed.insertTemplateAt(name, target)` is what the drop calls, and can be called on its own): a press that moves 5 px starts a drag, the same targets and marks as a block drag (a gap, a hole, the top or bottom edge of a top-level block [edge zones removed in round 28: the old editor has none]), and the block is WRITTEN where the pointer is let go, with its first hole open for typing. A press that does not move is the button's own click (inserts after the focused block, as before). Not allowed where the template cannot go: a statement into an expression list, a "one" slot (use a hole), the text pieces of a template string: the message goes to `lastError` and the live region. Mouse, pen and finger go through pointer events like the block drag (the finger version was not tried in a real touch browser: the block drag's long-press rule is NOT used here, a template button is outside the page's scrolling content). Old editor: react-dnd drag from its primitives list onto a drop target. DIFFERENT: it can also drop onto a block (replaces it); here only gaps, holes and root edges (edge zones removed in round 28: the old editor has none).
- **Shift-Tab / Tab**: option `focusToolbar` (a function); Shift-Tab on a block calls it (the old editor's "Shift Focus": `appHelpers.focusToolbar`); `ed.focusEditor()` puts the focus back on the block that had it (else the first); the demo page calls it from Tab on its last toolbar button. Without the option the key is left to the browser. A library cannot know where a page's toolbar is, hence the option.
- **Help dialog**: `src/keys.ts` is now the one table of keys (command, description, how it is written, a test of the key press); `interact.ts` finds the command with `commandOf` and has `run: Record<Command, handler>` (a command without a handler does not compile); `src/help.ts` makes the dialog from the same table (Shift-Ctrl-/ as in the old editor, Cmd or Ctrl written for the platform; Escape or the button closes it and the focus goes back). A test presses the first key written for every command and checks `commandOf` says that command, so a key that is written but does nothing fails. The onKey chain (about 120 lines of `if`) is gone. Judgement: the table lists what works, not search.
- **Announcements** (compared with every `say(...)` of the old editor): added "UNDID: / REDID: <words of the edit>" (two stacks of descriptions kept in step with the history: "changed 44", "inserted 7", "deleted x"; the old editor's words come from the same kind of annotation); "changed X" / "inserted X" after an edit box commits; "Use enter to edit" 1.25 s after a literal or hole gets focus (cancelled if anything else is said or the focus moves; the old editor's `allowOverride` queue); "Cannot paste before/after this node." when a paste fails; "Block Mode Enabled" / "Text Mode Enabled" 0.5 s after `setBlockMode`; and the first-time summary "At the top level, this program contains 3 definitions and 2 calls." (the old one uses each node type's label and plural label; here the table's labels, plural by adding "s": "1 if" / "2 ifs" is how it reads). Already there before: deleted / cut / copied, the ancestor refusal, "Nothing selected", editing / inserting, ancestors, children. Not added: the search messages (no search), the error notice. DIFFERENT: the words of an edit in "UNDID" are made from the text change, not from the operation's name.
- **Sounds**: not done (the old editor plays a beep for refusals; `beep()` here is still empty). Not trivially cheap in the way that matters: the sound files are the old package's assets, and a synthesized beep would be a new behaviour I cannot judge by ear here. **Activity log**: skipped (it is the old editor's debugging log, `Download Log`).
- **Found and fixed on the way**: a test race that was a real race: `.blocks-gap` animates its width (0.1 s) when a drag starts, so a gap measured just after the start was somewhere else when the pointer arrived (a real hand is slower than the mouse in a test, but the window exists). `.blocks-dragging .blocks-gap` has no transition now. It showed up only because the new announcement changed the timing.
- Evidence: `spec/toolbar.test.ts` (2), `spec/announce.test.ts` (12: 4 per language), `spec/help.test.ts` (4), `e2e/toolbar.e2e.ts` (12 in real Chromium: a real mouse drag of a button onto a gap, a click, a drop that is nowhere, Shift-Tab and Tab, the dialog); jsdom 571 passed, Chromium suite 65 passed.

### 3b. The parity table, after the seventh round (only the rows that changed since the fifth round's table; "yes" = as the existing editor, "different" = said how)

| key or gesture                                                                           | here now                                                                                                                                                                                            |
| ---------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Left / Right, Shift-Left / Right, Shift-Alt-Left / Right, Enter on a block, double click | yes (sixth round)                                                                                                                                                                                   |
| Cmd/Ctrl-Enter                                                                           | yes (textarea; Enter commits, Shift-Enter newline; blur now commits as in the old editor)                                                                                                           |
| Shift-Ctrl-]                                                                             | yes (the comment of a block; also a comment inside a block that has no list); the comment is a block of its own too                                                                                 |
| Delete, Backspace                                                                        | yes: the selected blocks; "Nothing selected" when none (as the old editor)                                                                                                                          |
| Cmd/Ctrl-X, C                                                                            | yes; the block's comment goes with it (cut removes it, copy writes it above the block); with nothing selected they take the focused block (the old editor's Cut says "Nothing selected": different) |
| Shift-Tab                                                                                | yes (option `focusToolbar`; Tab back with `focusEditor`)                                                                                                                                            |
| Shift-Ctrl-/                                                                             | yes (from the key table)                                                                                                                                                                            |
| click a literal                                                                          | yes (sixth round)                                                                                                                                                                                   |
| drag from the toolbar                                                                    | yes onto a gap, a hole, or the edge of a top-level block; not onto a block                                                                                                                          |
| PageUp / PageDown, F3, Ctrl-F, Cmd-F, Ctrl-F3                                            | no: search (left for later)                                                                                                                                                                         |
| sounds                                                                                   | no                                                                                                                                                                                                  |
| activity log                                                                             | no (skipped)                                                                                                                                                                                        |

### 4. Per-edit cost at 3000 lines (2026-11-16)

Profile (Chromium CDP sampling profiler, non-minified build, `e2e/profile.e2e.ts` with `e2e/profile.config.ts`; 300 one-character edits at the same place in the middle of the document, with forced layout; raw output in `e2e/profile-<lang>.json`).
Where the 2.8 ms of Scheme went (inclusive, per edit): `fromTree` 1.17 (of it the table's "kind" rule run on every one of the 1250 top-level forms, 0.74), the walk for Lezer error nodes from the change to the end of the document 0.69, incremental parse 0.33, the map of old roots (two `mapPos` each, built for ALL roots) and the rest. The cause was ours in three places, all proportional to the number of roots:

1. `old` map of every root with two `mapPos`: now a lookup on demand (the new position is mapped back, binary search in the old roots, checked forward again).
2. `fromTree` read every top-level node and ran the kind rules even for roots that were kept: new `skip(from, to)` callback, asked before the rule, hands back the old root when it is untouched, same range, no error (`LezerOptions.skipRoots`, false for measuring).
3. The walk over the tree for errors: when the old document had no Lezer error, the new tree's errors are looked for in the roots that were built again only (`fastErrors`). A change that makes errors in a root it does not touch is not seen by this fast path. Judgement/evidence: the model fuzzers (800 seeds x 25 steps, and 100 big seeds) compare with a fresh parse and found nothing; they are evidence about their generators, not proof. As soon as the document has an error, the old slow path runs.
   Median ms per edit, same harness, before / after: Scheme 2.8 / 1.1 (our part, `restMs`, 2.21 / 0.49), JavaScript 2.0 / 1.8 (0.78 / 0.49), Python 1.8 / 1.5 (0.94 / 0.63). What is left is mostly the Lezer parse (0.46 / 0.99 / 0.68) and two passes that are still proportional to the roots but cheap: stepping the top-level children (`collect`, 0.18 Scheme) and `shiftTree` of the kept roots after the change (0.12). NOT yet "proportional to the roots near the change" in the strict sense; those two remain. The existing `measure.e2e.ts` (edit sync with layout, near top / middle, remove a block): Scheme 4.3 / 3.6 (round 4) -> 2.6 / 2.2, JavaScript 3.0 / 3.3 -> 2.9 / 2.8, Python 3.1 / 2.3 -> 3.1 / 2.3 (block removals, which build more).
   Evidence: `spec/perf.test.ts` (600 roots: an edit rebuilds fewer than 12 roots and keeps over 1000; same text and checker result with the fast paths off; an unclosed bracket takes the slow path and is still the fresh parse).

### 5. Bundle sizes (2026-11-16, esbuild `--minify`, one run each, gzip -9, same entries as rounds four and six)

| build                                            | round 4 min / gzip | round 6 min / gzip | now min / gzip    |
| ------------------------------------------------ | ------------------ | ------------------ | ----------------- |
| (a) `demo/demo.ts`, three languages, all bundled | 467,454 / 160,845  | 504,087 / 173,550  | 533,363 / 180,512 |
| (b) same, CodeMirror 6 external                  | 236,647 / 86,949   | 273,207 / 99,219   | 302,469 / 106,184 |
| `demo/scheme-only.ts`, all bundled               | n/m                | 363,654 / 120,102  | 392,559 / 126,955 |
| (c) `demo/scheme-only.ts`, CodeMirror 6 external | 102,787 / 35,585   | 132,724 / 45,962   | 161,621 / 52,825  |

+29 K minified (+6.9 K gzip) in the Scheme-only build over round six: about 9 K of Scheme-look CSS, the key table, help dialog, announcements, toolbar drag, stray comments, per-edit lookups. Grammars are not external.

### Final checks of the seventh round (2026-11-16)

jsdom 574 passed (6 skipped), tsc clean, model fuzzers at 800 seeds (100 big seeds) clean, whole Chromium suite 65 passed (port 8177, server stopped; the existing editor's page on 8190 stopped too).
Not done: search; sounds; activity log; the strict "proportional to nearby roots" for stepping the top-level children and shifting kept roots; the grammar's `*`/`/` tagged-list bug; a finger drag from the toolbar was not tried on a real touch device.

## Eighth round (2026-11-16)

The owner's words: "Focus on adding search, sounds, the activity log, and a toolbar drag on a real touch device. No need to worry about performance profiling or bundle sizes."
Skipped on purpose: profiling, bundle sizes, the Scheme grammar's tagged-list bug. Order of the work: sounds were built FIRST (search calls them), then search, the activity log, touch.

### Sounds (done first because search plays two of them)

- **What the old editor does** (every call site, read from `packages/codemirror-blocks/src`): `playSound(BEEP)` at `keymap.tsx` 199 (a paste with no valid drop target: "Cannot paste before/after this node."), 222 / 232 (Previous Block, none before), 243 / 253 (Next Block, none after), 285 (Left: not collapsible and no parent), 303 (Right: not expandable and no child), 338 (Collapse Current Root: top-level and already collapsed or not expandable), 388 (`\`, no ancestors), 439 (Space on a block that has a selected ancestor), 464 (Enter on a block that neither edits nor collapses), 683 (search found nothing, or no search set up); `Node.tsx` 213 (Shift-Ctrl-] on a comment block) and 218 (a language with no comments); `DragAndDropEditor.tsx` 73 (a drop on something that is not whitespace or a target); `fakeAstEdits.ts` 168 / 188 (a delete that leaves a blank where a block has to be). `playSound(WRAP)` once, in `Search.tsx`, when a search goes on from the other end of the document. Only two sounds exist: `beep.mp3` (1.6 KB) and `wrap.mp3` (3.1 KB).
- **Audio**: COPIED, byte for byte (a test compares them with the old package's files when that is present): `packages/cm6-blocks/assets/sounds/*.mp3`, inlined as data URLs into `src/sounds.ts` by `scripts/inline-sounds.js` (the same way as the old package: no bundler rule needed; `src/sounds.ts` is 6.4 KB and identical to the old package's). Reusing them was cheap, so nothing is generated with Web Audio (a synthesized beep would be a sound I cannot judge by ear).
- **API**: `LezerOptions.playSound` (a function `(sound, event) => void`, the default is `browserPlayer()` in `src/sound.ts`: `new Audio(url)`, the old interruption rule, quiet where there is no `Audio` or in jsdom, quiet before the first user gesture (`navigator.userActivation.hasBeenActive`), a rejected `play()` is swallowed), `LezerOptions.sounds` (false: none), `ed.setSounds(on)`, `ed.soundsOn()`, `ed.sound(name, event)`. The events are a closed type (`SoundEvent` in `src/sound.ts`, each documented there), so a test says which event asked for which sound.
- **Events here** (all tested in `spec/sound.test.ts`, 3 languages): `no-previous`, `no-next` (Up / Down), `no-parent`, `no-child` (Left / Right), `collapse-root`, `no-ancestors`, `select-refused`, `delete-nothing`, `paste-refused`, `comment-of-comment`, `left-blank` (any removal that puts a hole in a "one" slot; also Cut), `drop-nowhere` (a block or template let go over the editor where nothing takes it; let go outside the editor: silent), `drop-refused` (the drop throws), plus `no-match` and `wrapped` (search, tested in `spec/search.test.ts`).
- **Different from the old editor**: (1) Delete with nothing selected beeps here (the old one says "Nothing selected" and is silent; judgement: the same refusal as the others). (2) Enter on a block that cannot be edited or collapsed (old 464) has no event here: every block here is a leaf (edits) or has slots (collapses). (3) "language has no comments" (old 218): all three tables have comments. (4) `select-refused` cannot be reached from the keyboard here (selecting a block selects what is inside it, so Space on a child unselects it): it is in the code for the same case as the old one and tested by selecting the parent alone through the renderer. (5) The old drop beep is for a drop on "not whitespace"; here it is a drop over the editor with no target.
- Jest 616 passed, tsc clean.

### 1. Search (2026-11-16)

Read: `Search.tsx`, `searchers/ByString.tsx`, `ByBlock.tsx`, the search keys and `goToMatch` in `keymap.tsx`, `spec/search-test.tsx`, `spec/searchers-test.tsx`. What the old editor does, and what is built here (`src/search.ts`, no React; the keys are in `src/keys.ts`, so the help dialog lists them):

|                               | old editor                                                                                                                                                                                                                                                       | here                                                                                                                                                                                                                                                                                                                                                                                     |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| open the dialog               | F3, Ctrl-F (Cmd-F too on a Mac), with a block focused                                                                                                                                                                                                            | same (F3, Ctrl-F, Cmd-F)                                                                                                                                                                                                                                                                                                                                                                 |
| dialog                        | react-modal "Search Settings", tabs "Search by string" / "Search by block"; Left / Right change the tab; Enter (keyup) closes and goes to the first match; Escape or Close closes and goes nowhere                                                               | plain DOM, `role="dialog"`, `aria-modal`, `aria-label="Search Settings"`, real `role="tab"` buttons with a roving tab stop, Tab kept inside, same keys (on keydown, not keyup); focus goes back to the block that had it                                                                                                                                                                 |
| by string                     | text, "Ignore case", "Exact match" (whole word), "Regex"; matched in the whole text of the program with CodeMirror 5's search cursor; the match is the innermost block holding its start; an unfinished regex finds nothing; empty text steps through the blocks | same options and words; a JS regex (flags `gm` + `i`) over the whole text; same innermost block; same empty-text rule                                                                                                                                                                                                                                                                    |
| by block                      | `<select>` of the node TYPES in the document (sorted), option text is the label                                                                                                                                                                                  | `<select>` of the table LABELS in the document (sorted): "call", "definition", "number", ... (two table rows with one label, such as the three call forms, are one type: it is what is read aloud)                                                                                                                                                                                       |
| PageDown / PageUp             | next / previous match from the focused block (never the focused block itself); at the end go on from the other end with the wrap sound; none: beep. No search chosen yet: beep and "No search settings have been selected"                                       | same, and the same sounds; `ed.sound("wrap", "wrapped")` and `("beep", "no-match")`                                                                                                                                                                                                                                                                                                      |
| rotor Ctrl-F3 / Shift-Ctrl-F3 | cycles the types in the document then the last text searched for (a text closed with Enter), with a wrap, saying "Searching by <label>, 2 of 5" / "Searching for text 'xy', 3 of 3" / "No search types available"                                                | same words and order                                                                                                                                                                                                                                                                                                                                                                     |
| collapsed blocks              | a match inside a collapsed block is SKIPPED (not expanded); the collapsed block's own text can match                                                                                                                                                             | same: skipped, not expanded                                                                                                                                                                                                                                                                                                                                                              |
| the tests                     | 2 files, React Testing Library                                                                                                                                                                                                                                   | `spec/search.test.ts` (76 jsdom tests, 3 languages: dialog, text options, empty text, wrap, beep, collapsed, block types, rotor, API, keys in the help) and `e2e/search.e2e.ts` (real key presses in Chromium, 3 languages: F3, type, Enter, PageDown x3, wrap with its sound, PageUp, Escape and the focus is the block, no match, Ctrl-F, Tab inside, Right to the block tab, Ctrl-F3) |

API: `ed.search` (`open`, `close(go)`, `next`, `previous`, `rotor(forward)`, `settings`, `set`, `types`, `find`), so a page or a test can search without the dialog.

Differs from the old editor (all deliberate or noted):

- No Ctrl/Cmd-G (the task asked to check: the old editor has none; F3 opens the dialog there and is not "next").
- A match that is in NO block (between top-level blocks, in text that does not parse) is skipped; the old editor's `getNodeContainingBiased` returns nothing there and the search then reports no match. Comments are blocks here, so a match in a comment finds the comment block.
- "No match found" is also said (the old one only beeps); "Searching for next match..." after Enter is said as there.
- The dialog opens on the tab of the search that is current (the old one always on "Search by string"); choosing the "Search by block" tab with no type chosen picks the first type (the old one keeps "" and so finds nothing until a type is picked).
- The search rotor and the dialog work only where a block has the focus (as the old keymap).
- Order of a block-type search is the pre-order of the blocks (parent before children), a text search is by position; the old one does the same in effect (`getNodeAfter` and the search cursor).
- Jest 692 passed, tsc clean, `e2e/search.e2e.ts` 6 passed in Chromium.

### 3. The activity log (2026-11-16)

The old editor (`src/state/activityLog.ts`): a module-level list (`MAX_ACTIVITIES = 200`, the oldest are dropped and the document as of the last dropped one is kept, `getActivityBase()`); a Redux middleware logs every reducer action (`SET_AST` with the whole program printed, `SET_FOCUS` by `nid`, `COLLAPSE`...), and `recordEvent` logs what the person did: `KEY {key, mods, nid}`, `MOUSE {nid}`, `DRAG {from, to, touch}`, `EDIT {text, how: "enter"|"blur"}`, `EDIT_CANCEL`, `TYPE {char, sel}`, `PASTE {text, sel}`, `CLIP {text}`, `MODE`, `SEARCH {key | set}`. Read back with `getLog()` / `getActivityBase()` by the "Download Log" / bug-report button (`ui/EditorButtons.tsx`, `ui/bugReport.ts`), `scripts/field-reports.js` fetches the GitHub issues made from it and `spec/helpers/fieldReplay.ts` drives the editor again with the person's keys, clicks and drags (and, if that fails, only the states they left it in).

Here (`src/activity.ts`, hooks in `lezer-view.ts`, `interact.ts`, `search.ts`):

- `ed.activityLog()` (a copy), `ed.clearActivityLog()`, `ed.exportActivity()` = `{format: 1, base, dropped, entries}` (the text the entries start from; what a bug report would carry), option `activityLimit` (default 200, as the old one; what is dropped has its changes folded into `base`, so a replay of what is kept still starts right).
- An entry is `{seq, t, action, target?, detail?, change?, length?}`: the action's name (the key table's commands: `next`, `delete`, `paste`, `search`, `searchNext`..., and `click`, `gapClick`, `dblclick`, `drag`, `templateDrop`, `template` (the toolbar button), `edit` / `editAll` / `insert` / `comment` (a box committed) and their `...Cancel`, `search.set` / `search.close` / `search.rotor`, `collapse`..., `mode`, `undo`, `redo`, `text` (a change with no action around it: typing in text mode), `block-edit`), `target` = `{kind, from, to}` of the block it acted on (the old log names a block by its `nid`; an offset is the same kind of thing), `detail` (key and modifiers; `{how, text}` of a box; `{to}` of a drop; the search settings), `change` = the text change as `[{from, to, insert}]` in the offsets of the text before it (one list for each CodeMirror transaction), `length` = the length of the text after.
- Everything goes through ONE function, `ed.act(action, target, detail, fn)`: an action inside another is part of it (only the outermost makes entries), text changes made inside belong to its entry, an action with no change makes its entry when it ends, a key that did nothing makes none. The API calls that change something (`insertText`, `removeNodes`, `insertTemplate`, `collapse`...) are logged as actions of their own when a page or a test calls them.
- **Privacy, as the old editor's**: no keystroke is recorded as it is typed; the text of a person is recorded where they committed it (an edit box's text on Enter or blur, a paste, what was copied, the search string) and in the changes. The old log holds the WHOLE program after every change (`SET_AST`), which is more than the changes here. The character that opens a box on a hole is NOT recorded (the old `KEY` entry does record the key name, characters included: judgement, the box's text comes with the commit).
- `replay(log, startText, make)` (`src/activity.ts`): makes a fresh editor with `make(startText)` (or the export's `base`), applies every entry that has a `change`, each as one change of the text, checks the `length` after each, returns the editor. DIFFERENT from the old replay (which drives keys, clicks and drags again): this one replays what the actions DID to the text, not the gestures; focus, collapse, selection and search entries are context. Judgement: the text is what a bug report needs, and gestures are far less reliable to replay (they depend on layout); the entries say which gesture it was.
- Tests: `spec/activity.test.ts` (38: the fields; keys; refusals; an edit box (no keystrokes, blur, cancel); a hole's character; clicks, gap click, double click, drag, template, template drop, search, mode, undo, text; the bound and `clear`; a log that does not fit the text; and a 60-step random session per language, 4 seeds each, made with the fuzzer's own step generator (moved to `spec/steps.ts`, used by `lezer-view.test.ts` too) plus keys and a search between the steps, replayed from the array and from the JSON round trip to the identical text and the identical block tree (kind, offsets, value of every node), the replayed editor's own log has the same changes). jest 730 passed, tsc clean.

### 4. Touch drag from the toolbar (2026-11-16)

**Plainly: there is no real touch device available to me. Nothing below was run on a phone or tablet.** What was done is Chromium's touch emulation (a mobile context with `hasTouch`, a 520 x 800 viewport, real CDP `Input.dispatchTouchEvent` touches, which produce real pointer events with `pointerType: "touch"`, real `touchmove` events and the browser's own scroll gestures), plus jsdom tests of the rules, plus reading the code for the usual phone problems.

What changed (`src/interact.ts`, `src/style.css`, `demo/demo.ts`, `demo/index.html`):

- **The rule** for `ed.beginTemplateDrag(pointerdownEvent, name)`: a mouse or pen drags after 5 px (as before); a FINGER drags after a long press (350 ms, the block drag's rule) without moving more than 8 px; a finger that moves earlier is swiping the toolbar (the drag is dropped, the browser scrolls it); a tap (let go before 350 ms) is the button's own click and inserts after the focused block as before; a long press let go on the toolbar writes nothing and the click it ends is swallowed.
- **While a finger drags** (a template or a block): class `blocks-touch-drag` on the editor; gaps get `min-width/min-height: 44px` and holes (a new class `blocks-hole`, put on the blank blocks for the duration: a JS or Python hole is a literal that says `...`, so CSS alone cannot tell it) the same; the label of the template follows the finger, ABOVE it (`.blocks-drag-ghost`, `pointer-events: none`, so `elementFromPoint` at the finger finds the gap, not the label); `touchmove` cannot scroll (ONE non-passive listener registered when the editor is made, not when the long press is over: iOS Safari only honours `preventDefault` of a touchmove listener that was there before the touch began; it does nothing unless a finger drag is on); `contextmenu` and `selectstart` are prevented. Everything is undone at the end (also on `pointercancel`).
- **The toolbar** (`.blocks-toolbar`, `.blocks-toolbar-item`, in `style.css`; the demo page uses them): one row that scrolls sideways (`overflow-x: auto; flex-wrap: nowrap`), `touch-action: pan-x` on the bar and each item (swiping along the bar scrolls it; no double-tap zoom or pinch on it), items at least 44 x 44 px, `user-select: none`, `-webkit-touch-callout: none`. The library does not draw a toolbar; a page that makes one should use these classes or the same properties.
- The activity log entry `templateDrop` says `touch: true`.

Measured in Chromium emulation (`e2e/touch-toolbar.e2e.ts`, 15 tests, 5 per language; `spec/touch-toolbar.test.ts`, 15 jsdom tests of the rules):

|                                       | scheme             | javascript        | python            |
| ------------------------------------- | ------------------ | ----------------- | ----------------- |
| toolbar items (smallest)              | 48 x 60 px         | 44 x 60           | 44 x 60           |
| a gap at rest -> while a finger drags | 20 x 20 -> 44 x 44 | 4 x 16 -> 44 x 44 | 4 x 16 -> 44 x 44 |
| a hole while a finger drags (was)     | 28 x 44            | 80 x 44 (22 high) | 44 x 44 (22 high) |

- Passing, in all three languages: a long press on a button, then a finger move onto a gap writes the template there (box open, one undo takes it back); onto a hole replaces it; a short swipe on the toolbar scrolls the toolbar (`scrollLeft` grows), starts no drag and writes nothing; a tap inserts as before; the ghost is above the finger and `elementFromPoint` at the finger is the gap; during the drag the window did not scroll, the toolbar did not scroll, the editor did not scroll, the visual viewport scale stayed 1, nothing was selected; the editor checker is clean after each drop. (If `contextmenu` fired in the emulation it was prevented every time; I did not check that it fires at all: Chromium's emulated long press may not send it.)
- **Reading, not tested on a device**: (1) the touch listener registration above is the documented iOS rule; (2) `touch-action: manipulation` on blocks was already there; the page itself can still be pinch-zoomed (not disabled: it is an accessibility feature), the drag is not affected as long as the zoom does not change during it; (3) while a drag is on the editor cannot scroll, so a target that is off screen cannot be reached (no auto-scroll at the edge yet: NOT DONE; the block drag has the same limit); (4) growing the gaps moves the code on the screen at the moment the long press ends (by design: the page shows the targets); on a long program that means the line the finger was aiming at may move: not judged on a real phone; (5) an Android long press can start a text selection handle or the share menu before 350 ms on some browsers: `user-select: none` is on blocks and items, nothing more can be done from the page.
- **WebKit**: Playwright's WebKit is NOT installed (`~/Library/Caches/ms-playwright` has chromium only; `npx playwright install --dry-run webkit` would download webkit-2370); I did not download it, so the iPhone-descriptor run was not made. If it is installed later: `npx playwright test -c packages/cm6-blocks/e2e/playwright.config.ts touch-toolbar --project=webkit` needs a webkit project (with `devices["iPhone 15"]`) added to `playwright.config.ts`; CDP touches do not exist in WebKit, so the tests would need Playwright's `touchscreen` (which can only tap): a swipe/drag test in WebKit needs dispatching `TouchEvent`s by hand. Expect differences there, not measured.

How to serve the demo to a phone on the same network (the page is static):

```
cd <worktree>
npm run build -w @bootstrapworld/cm6-blocks          # builds packages/cm6-blocks/demo/demo.js
HOST=0.0.0.0 node packages/cm6-blocks/e2e/serve.js   # port 8177 on every interface (Ctrl-C stops it)
ipconfig getifaddr en0                               # the Mac's address on the Wi-Fi (a private address such as 192.168.x.x)
```

then open `http://<that address>:8177/index.html?lang=javascript` in the phone's browser (also `?lang=scheme`, `?lang=python`; `&constructs=1` for a bigger program). The Mac and the phone must be on the same network and the Mac's firewall must allow node.

**Manual test script for a real phone or tablet** (about 5 minutes; write down what differs):

1. Open the page (JavaScript). Expected: the sample program as blocks, and above it a row of buttons (`variable`, `function`, `number`, ...) that is wider than the screen. Each button is a comfortable thumb target.
2. Swipe sideways on the row, starting on a button. Expected: the row scrolls; no ghost label appears; the program does not change.
3. Tap `number` once with a block focused (tap a block first). Expected: a new number block appears after it with a small edit box open; type 5, tap Done / Enter. Undo (Ctrl-Z on a keyboard, or shake) is optional.
4. Press and hold `number` for about half a second without moving. Expected: a blue label `number` appears above your finger and the gaps between the blocks widen into blue-tinted slots about a thumb tall; the page does not scroll. Move your finger over a slot between two arguments of a call: the slot is outlined. Lift your finger. Expected: a `0` block is there and its box is open.
5. Remove an argument inside an `if` (select it, Delete) to make a `...` hole, press and hold `number`, drag onto the hole, lift. Expected: the hole is outlined while you are over it and it becomes `0`.
6. Press and hold a template and lift your finger over the toolbar again (no drag). Expected: nothing is written; no text is selected; no context menu or magnifier stays. Also try: during a drag, does the page scroll, zoom or select text anywhere? (it should not); does a long press ever open the browser's own menu before the label appears?

### Parity table, after the eighth round (only the rows that changed since the seventh round's table)

| key or gesture                       | here now                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| F3, Ctrl-F, Cmd-F                    | yes: the Search Settings dialog (two tabs, text with ignore case / exact match / regex, block types by label); Enter closes and finds the first match, Escape or Close closes. Differs: opens on the current search's tab; picks the first type when the block tab is chosen with none; "No match found" is said too; no Ctrl/Cmd-G (the old editor has none)                                                                                                                                                                        |
| PageDown / PageUp                    | yes: next / previous match from the focused block, never the focused block, wrap with the wrap sound, beep when none, "No search settings have been selected" before anything is chosen. A match inside a collapsed block is skipped (as the old editor); a match in no block is skipped (the old editor stops there)                                                                                                                                                                                                                |
| Ctrl-F3, Shift-Ctrl-F3               | yes: the rotor over the block types in the program then the last text, the same words                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| sounds                               | yes: the old editor's two files (copied unchanged) at each place it beeps that exists here (14 events, listed in `src/sound.ts`), the wrap sound for search; `playSound` injectable, `sounds: false`, `ed.setSounds`; quiet in jsdom, before the first gesture, on a rejected `play()`. Differs: Delete with nothing selected beeps here, silent there; Enter on an uneditable block and "language has no comments" have no event here                                                                                               |
| activity log                         | yes: `ed.activityLog()`, `clearActivityLog()`, `exportActivity()`, 200 entries as the old one, the base text kept; every key-table command, click, drag, toolbar button, search step, mode switch and text change; no keystroke inside a box is recorded, the committed text is (the old editor's privacy). `replay(log, startText, make)` gives the same text and tree. Differs: the old log holds reducer actions and the whole program after each change, and its replay drives gestures; this one holds changes and replays them |
| drag from the toolbar, with a finger | built and tested under Chromium touch emulation only (long press, ghost, finger-sized gaps and holes); NOT verified on a real device; WebKit not installed                                                                                                                                                                                                                                                                                                                                                                           |

### Final checks of the eighth round (2026-11-16)

jest with `CMB_SEEDS=800 CMB_BIGSEEDS=100`: 745 passed (6 skipped), fuzzers clean; `tsc --noEmit` clean; the whole Chromium suite (port 8177, server stopped): 86 passed (the 65 before plus search 6, touch-toolbar 15).
Not done: auto-scroll of the editor while a finger drags; anything on a real touch device or in WebKit; replay of gestures (only text changes are replayed); the grammar's tagged-list bug and performance work (skipped on purpose).

## Ninth round (2026-11-16)

The owner's words: "Add auto-scroll. Then investigate how many of the cm5 tests could be moved over to cm6, modulo documented behavior changes. Obviously, language-specific tests won't come over."
Order: 1. auto-scroll (committed first), 2. the investigation: inventory, classification, a compatibility layer for tests, a sample of 12 files moved, the estimate.

### 1. Auto-scroll during a drag (2026-11-16)

**The old editor has none.** I searched `packages/codemirror-blocks/src` for autoscroll, `scrollBy`, `scrollTop`: nothing in the drag layer, so a drop target that is off screen could not be reached there either. This is NEW behaviour, not parity.

Built (`src/autoscroll.ts`, 135 lines, no CodeMirror in it; the wiring is in `src/interact.ts`):

- **When**: while a block drag or a toolbar-template drag is ON (after the 5 px of a mouse, after the long press of a finger), the pointer inside the box of `ed.view.scrollDOM` and within a 40 px zone of its top or bottom edge (left or right too, when the content is wider than the box) scrolls it. Outside the box, or in the middle, nothing. If the content does not scroll that way, nothing.
- **Feel**: speed grows with the depth into the zone, `120 px/s` at the zone's inner border up to `1400 px/s` at the edge, along `depth^1.5` (a gentle start, a quick finish). It runs on animation frames and uses the frames' time stamps, so the speed is the same at 60 and 120 Hz (a frame that comes late moves at most 50 ms worth). Fractions are carried over between frames. 1400 px/s is about 2 screens a second on a 665 px editor; with a JavaScript statement 80 px tall in the demo that is 17 blocks a second. Judgement, not tuned on a hand: `AutoScrollOptions` has `zone`, `minSpeed`, `maxSpeed`.
- **After every frame** the drop target under the pointer is found again (`elementFromPoint` at the last pointer position), the mark moves, the holes are marked again for a finger drag (`markHoles` now walks the DRAWN blocks, not the whole tree: CodeMirror 6 only draws the viewport, so blocks that scroll into view are new widgets, and the ones that scroll out are gone), and the dragged blocks get their `blocks-drag-source` class again. The drop uses the target under the pointer at the moment of release, so it lands where the user sees it.
- **Stops**: when the pointer leaves the zone, at the document's ends (the scroll is clamped; the frames go on while the pointer is in the zone, and it picks up again if CodeMirror measures more height), on `pointerup`, on cancel, and on Escape.
- **Escape now cancels a drag** (it did not before, in either editor's drag code that I read here): nothing is written, the click that the release would make is swallowed.
- **A bug found by the Chromium test, fixed**: with a finger, the touch goes on being sent to the element it began on, and when auto-scroll moves that block out of view CodeMirror removes it. `touchmove` events at a removed element never reach the document, so the document-level listener that holds the browser's scrolling off did not see them, the browser took the touch for a scroll and sent `pointercancel` (the drag ended, the gaps shrank back). The `touchmove` listener (non-passive) is now also put on the element the touch began on (and taken off at `touchend`/`touchcancel`). A mouse is not affected. Reading, not a device: on iOS the listener is added at `pointerdown`, which Safari may fire before `touchstart`; not verified.
- **Growing gaps** (the last round's worry): while a finger drags, the gaps grow to 44 px; on the demo's 150-statement Scheme document `scrollHeight` goes from 4896 to 5424 px (+528, about 3.5 px per statement) when the long press begins, with `scrollTop` unchanged at that moment (CodeMirror keeps the scroll position, the content below the gaps moves down). While auto-scroll runs the target moves under the finger as CodeMirror measures what it has drawn, so a gap that was under the finger a moment ago may not be: the test aims again (up to 8 times) and a finger does the same by itself. What a person sees is gaps that appear and a list that is longer; I have not judged it on a phone.

Tests:

- `spec/autoscroll.test.ts`, 18 jsdom tests: `edgeDepth` (zone, sign, outside), no scroll outside the zones or when the content does not scroll, scrolls down near the bottom and up near the top with `onFrame` after each frame, faster the closer to the edge and the same distance at 16 ms and 8 ms frames, a late frame does not jump, sideways, stops when the pointer leaves, `stop()`, clamped at both ends; and the wiring with a fake scroller and fake timers, in all three languages: a mouse drag scrolls and the new element under the pointer is marked, Escape cancels and stops, letting go stops, a toolbar drag scrolls down and back up.
- `e2e/autoscroll.e2e.ts` (Chromium, 150-statement documents, 5 tests per language): mouse, a block dragged from the top (`777`) to a gap that is off screen at the bottom (not even drawn at the start), dropped, one undo restores the text, redo again, and back to a gap at the top; stops when the pointer leaves the zone, on Escape (nothing written), at the document's end (stable, within 2 px of the maximum); a template from the toolbar to the gap at the bottom, one undo restores; touch emulation (CDP touches, a long press): a block dragged to the bottom gap and back to the top, and a template to the bottom gap; the window did not scroll, the visual viewport scale stayed 1, nothing was selected, the editor checker is clean after each drop.

### 2. How many of the existing editor's tests could move over (2026-11-16)

A study with evidence. Nothing of the existing editor was changed; its suite was run once for the counts.

#### 2a. Inventory (measured)

- **Jest**: `npx jest --testPathIgnorePatterns cm6-blocks --json`: 104 suite results in 2 jest projects (a few files run in both), 102 distinct test files, **2107 tests** (2089 in the first run; `edge-cases-test.ts` (22 tests) crashed that run with a SIGSEGV while a second browser job was running, and `cmb-toolkit/spec/webpack-test.ts` cannot run in the jsdom project (`TextDecoder is not defined`; it runs in the other project, 17 tests); `edge-cases-test.ts` run alone: 22 pass). Counts come from jest's own result list, so `it.each`, `describe.each` and loops are counted as they run (`undo-matrix-test.ts` is 258 tests from 18 variants x 8 + 2 blocks; `dropTarget-layout-test.tsx` 109). Locations: `packages/codemirror-blocks/spec/**` (82 files), `packages/{wescheme,lambda,example,cmb-toolkit}/spec` (9), `scripts/*.test.js` (2: the soak and field-report libraries), plus the `ui/` and `state/` folders.
- **Playwright** (`packages/codemirror-blocks/e2e`, `npx playwright test --list`): **166 tests in 25 files** (Chromium).

#### 2b. Classification

Classes: LANGUAGE (a language package's parser, nodes, printing, primitives, or the pretty printer; not coming over), INTERNAL (the old implementation's internals that the design removed: React components and hooks, redux store, `patchAst`, `commitChanges`/`performEdits`, CM5 marker handling, focus keeper, bundle, `defineNode`/`forLanguage`, core node definitions), SAME (what a user or API caller sees, meant to be the same), CHANGED (as SAME, but a documented change alters the expected result), MISSING (a feature this editor does not have), HARNESS (soak, field replay, golden files, test utilities). **A test that drives behaviour through WeScheme text is not a LANGUAGE test**: `activation`, `keyboard-commands`, `undo-matrix`, `paste`, `search`... use WeScheme programs as documents, and are classed by what they test. The forms they use (calls, symbols, numbers, `define`, `lambda`, `if`, `cond`, nested lists, comments) are all in the Scheme table here; the known tagged-list bug (`*`, `/` or `#` followed by a list read as a tagged list) did not show up in any sampled test (no sampled document has a symbol `*`, `/` or `#` before a list). A file is put in ONE class by what most of its tests are; where a file is mixed the reason says how, and for the sampled files the measured split is in 2d.

Jest, by class:

| class    | files | tests |
| -------- | ----- | ----- |
| LANGUAGE | 21    | 611   |
| INTERNAL | 44    | 624   |
| SAME     | 5     | 362   |
| CHANGED  | 8     | 170   |
| MISSING  | 16    | 203   |
| HARNESS  | 8     | 137   |
| total    | 102   | 2107  |

Playwright, by class (166 tests, 25 files): SAME 81 tests / 10 files (collapse-all-focus 3, delete-undo 5, drop-target-scroll 9, edit-literal 2, focus-dropped 1, insert-beside-root 2, matrix 42, moved-blocks 4, press-focus 5, touch 8); CHANGED 27 / 4 (comment-popup 2, edit-comment 16, search 6, undo-focus 3: labels, comment as a block); MISSING 27 / 7 (mode-switch 1, morph 7, motion-sequences 3, reduced-motion 2, toolbar-drag 2, trash-can 6, typing 6: the text/blocks morph and its motion, the toolbar of primitives, the trash can, the quarantine); LANGUAGE 8 / 2 (drop-target-lambda 3, routine 5); INTERNAL 6 / 1 (script-tags: the language bundles); HARNESS 17 / 1 (random: the old fuzzer; counterpart: the soak runner and the fuzzers in `lezer-view.test.ts`).

Counterparts here for the INTERNAL and HARNESS classes (what the same guarantee is): the model and its operations `spec/model.test.ts`, `lezer.test.ts`; the tree/DOM/text oracle `checkLezerEditor` (run after every ported test, see below) and the fuzzers in `spec/lezer-view.test.ts` (`CMB_SEEDS`); comments `spec/comments.test.ts`; the activity log `spec/activity.test.ts` (`replay`); sounds `spec/sound.test.ts`; search `spec/search.test.ts`; focus and selection `spec/fixes.test.ts`, `selection.test.ts`; spoken labels `spec/describe.test.ts`; stylesheet and look `e2e/scheme-look.e2e.ts`; bundle sizes: the round-four and round-seven measurements. For the React components, redux store, `patchAst`, `commitChanges`, focus keeper, `defineNode` and the core node classes there is no counterpart because there is nothing like them.

Full per-file list, jest (file | tests | class | reason):

| file                                                    | tests | class    | one-line reason                                                                                                                                                |
| ------------------------------------------------------- | ----- | -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| activation-test.ts                                      | 35    | SAME     | node activation, navigation, selection through WeScheme text (mixed: 2 tests need the mode toggle and top-level typing)                                        |
| api-edit-focus-test.ts                                  | 6     | MISSING  | API changes (replaceRange) while a block has focus: the CM5 passthrough API                                                                                    |
| api-selection-test.ts                                   | 16    | MISSING  | CM5 selection API passthroughs (getSelections, addSelection, markText...)                                                                                      |
| api-test.ts                                             | 24    | MISSING  | public API: CM5 passthroughs that throw or pass through in each mode                                                                                           |
| ast-helpers-test.ts                                     | 18    | INTERNAL | describing/finding nodes in the old AST classes; here the tree is BNode (model.test, describe.test)                                                            |
| ast-test.ts                                             | 13    | INTERNAL | the old ASTNode classes (Literal, Sequence, FunctionApp); here BNode (model.test.ts)                                                                           |
| attach-comments-test.ts                                 | 24    | INTERNAL | the attachComments algorithm; here comments are blocks (comments.test.ts)                                                                                      |
| bug-report-test.ts                                      | 12    | INTERNAL | the old activity recorder module and bug report; here activity.ts (activity.test.ts)                                                                           |
| bundle-contents-test.ts                                 | 4     | INTERNAL | contents of the old webpack bundle                                                                                                                             |
| codemirror-host-test.tsx                                | 2     | INTERNAL | the CM5 host component                                                                                                                                         |
| comment-conformance-test.ts                             | 5     | LANGUAGE | toolkit check that a language's parser keeps comments                                                                                                          |
| comment-rules-test.ts                                   | 29    | LANGUAGE | a language's commentRules                                                                                                                                      |
| comment-syntax-test.ts                                  | 4     | LANGUAGE | how a language writes comments                                                                                                                                 |
| comment-test.ts                                         | 3     | INTERNAL | builds quarantines through the redux store (actions.setQuarantine); ported: all 3 skipped                                                                      |
| commitChanges-test.ts                                   | 14    | INTERNAL | computeFocusNodeFromChanges / FromHint of commitChanges (here: the focus follows by the operations, spec/fixes, selection)                                     |
| copypaste-test.ts                                       | 13    | INTERNAL | the copy()/pasteFromClipboard() helper functions (here: the browser's clipboard events, interact.ts)                                                           |
| core-css-test.ts                                        | 3     | INTERNAL | the old stylesheet                                                                                                                                             |
| defineNode-test.tsx                                     | 12    | INTERNAL | defineNode and the core node definitions                                                                                                                       |
| drag-test.ts                                            | 13    | CHANGED  | drag a block onto a node/target: pointer events and targets (gaps, holes, root edges) differ: parity table 'drag a block'                                      |
| drop-targets-test.ts                                    | 15    | CHANGED  | drops: gaps are .blocks-gap, no drop on whitespace, no toolbar of primitives, labels from the table; ported 6 of 15 pass after edits                           |
| dropTarget-layout-test.tsx                              | 109   | INTERNAL | the DropTarget component and layout language                                                                                                                   |
| edge-cases-test.ts                                      | 22    | MISSING  | quarantine open while dragging, unmounting, remounting another language, lambda program, language without primitives: lifecycle and quarantine                 |
| edit-errors-test.ts                                     | 25    | CHANGED  | edit in place: text that does not parse is accepted here; box is an input; store and mode toggle; ported 14 of 25 pass                                         |
| editor-history-test.ts                                  | 2     | INTERNAL | CodeMirrorFacade.getTopmostAction                                                                                                                              |
| entry-point-test.ts                                     | 12    | MISSING  | the CodeMirrorBlocks() entry point and the API object it returns                                                                                               |
| error-notice-test.ts                                    | 6     | MISSING  | the notice that offers to report an error                                                                                                                      |
| event-recording-test.ts                                 | 6     | INTERNAL | the old event recorder (here activity.ts, activity.test.ts)                                                                                                    |
| field-replay-test.ts                                    | 7     | HARNESS  | replays field reports into the old editor (here: replay() of text changes, activity.test.ts)                                                                   |
| fixed-list-test.tsx                                     | 8     | INTERNAL | a core node (FixedList) with a test language                                                                                                                   |
| focus-keeper-test.tsx                                   | 13    | INTERNAL | focus.ts, the focus keeper (here: real DOM focus)                                                                                                              |
| focus-recovery-test.ts                                  | 10    | INTERNAL | recovering focus from the placeholder and CM5's scroller (here: no placeholder)                                                                                |
| focus-rescue-test.tsx                                   | 2     | INTERNAL | the focus placeholder rescue                                                                                                                                   |
| focus-test.ts                                           | 9     | CHANGED  | focus after delete/insert (second round A3 differs); ported 1 of 9 pass                                                                                        |
| for-language-test.ts                                    | 7     | INTERNAL | Nodes.forLanguage                                                                                                                                              |
| if-node-test.tsx                                        | 9     | INTERNAL | the core If node with a test language                                                                                                                          |
| insertion-index-test.ts                                 | 49    | INTERNAL | FakeAstInsertion / insertionPos / InsertTarget                                                                                                                 |
| interaction-test.ts                                     | 22    | SAME     | click, double click, collapse, selection, focus between editor and toolbar; ported 12 of 22 pass (the rest: toolbar, redux store, focus after the last delete) |
| invariants-test.ts                                      | 5     | HARNESS  | the old invariants checker (here: checkLezerEditor, the oracle)                                                                                                |
| keyboard-commands-test.ts                               | 43    | SAME     | Delete, Enter, Space, arrows, help, Shift-Tab; ported 34 of 43 pass unchanged                                                                                  |
| lambda-conditional-test.ts                              | 12    | LANGUAGE | lambda language                                                                                                                                                |
| lambda-roundtrip-test.ts                                | 19    | LANGUAGE | lambda language                                                                                                                                                |
| languages/index-test.ts                                 | 4     | LANGUAGE | language registry                                                                                                                                              |
| languages/primitives-test.ts                            | 14    | LANGUAGE | WeScheme primitives                                                                                                                                            |
| languages/wescheme-forms-test.ts                        | 115   | LANGUAGE | WeScheme forms                                                                                                                                                 |
| languages/wescheme-parse-test.ts                        | 8     | LANGUAGE | WeScheme parser                                                                                                                                                |
| lifecycle-test.ts                                       | 24    | MISSING  | text/block mode switching, two editors on a page, unmounting, mount options (pretty-printing part is LANGUAGE)                                                 |
| loop-page-test.ts                                       | 7     | INTERNAL | the core Loop node                                                                                                                                             |
| markText-test.ts                                        | 15    | MISSING  | the markText API and marks across mode switches                                                                                                                |
| new-blocks-test.ts                                      | 16    | MISSING  | the CodeMirrorBlocks class: constructor options and events                                                                                                     |
| new-core-nodes-test.tsx                                 | 15    | INTERNAL | core nodes Loop, BinaryOperation, Assignment                                                                                                                   |
| node-labels-test.ts                                     | 13    | INTERNAL | node type labels (here: the table's labels, describe.test.ts)                                                                                                  |
| nodeSpec-test.ts                                        | 8     | INTERNAL | nodeSpec()                                                                                                                                                     |
| nodes-test.ts                                           | 42    | CHANGED  | what a block says and looks like for each WeScheme form: spoken labels are the table's describe templates                                                      |
| orphan-comments-test.ts                                 | 66    | INTERNAL | which comments go with a node                                                                                                                                  |
| packages/cmb-toolkit/spec/simulate-test.ts              | 40    | HARNESS  | the simulate helpers' own tests (compat/test-utils.ts re-implements them)                                                                                      |
| packages/cmb-toolkit/spec/webpack-test.ts               | 17    | INTERNAL | webpack configuration helpers                                                                                                                                  |
| packages/example/spec/example-test.ts                   | 19    | LANGUAGE | the example language                                                                                                                                           |
| packages/lambda/spec/lambda-language-test.ts            | 21    | LANGUAGE | lambda                                                                                                                                                         |
| packages/lambda/spec/lambda-parser-test.ts              | 17    | LANGUAGE | lambda                                                                                                                                                         |
| packages/wescheme/spec/wescheme-node-conversion-test.js | 107   | LANGUAGE | WeScheme                                                                                                                                                       |
| packages/wescheme/spec/wescheme-parser-edge-test.js     | 54    | LANGUAGE | WeScheme parser                                                                                                                                                |
| paste-test.ts                                           | 24    | CHANGED  | copy, paste, cut: paste does not replace a selection; ported 11 of 24 pass                                                                                     |
| performEdits-test.ts                                    | 48    | INTERNAL | applyEdits / performEdits                                                                                                                                      |
| pretty-string-test.ts                                   | 6     | LANGUAGE | the pretty printer                                                                                                                                             |
| printing-test.ts                                        | 10    | LANGUAGE | sexpr / formSexpr / displayLines printing                                                                                                                      |
| random-sequences-test.ts                                | 39    | HARNESS  | the old fuzzer (here: lezer-view.test.ts fuzzers, the soak generator)                                                                                          |
| reserved-types-test.ts                                  | 3     | INTERNAL | reserved node type names                                                                                                                                       |
| root-blocks-test.ts                                     | 4     | INTERNAL | React memo of unchanged roots                                                                                                                                  |
| routine-repeat-test.tsx                                 | 5     | LANGUAGE | Routine language                                                                                                                                               |
| routine-roundtrip-test.ts                               | 5     | LANGUAGE | Routine language                                                                                                                                               |
| routine-test.tsx                                        | 20    | LANGUAGE | Routine language                                                                                                                                               |
| scripts/field-reports.test.js                           | 13    | HARNESS  | field-report ingestion                                                                                                                                         |
| scripts/soak-lib.test.js                                | 20    | HARNESS  | soak runner library                                                                                                                                            |
| search-test.tsx                                         | 26    | CHANGED  | search dialog, rotor: keydown not keyup, labels of types; ported 15 of 26 pass after edits                                                                     |
| searchers-test.tsx                                      | 23    | INTERNAL | the ByString / ByBlock searcher objects (here search.ts, search.test.ts)                                                                                       |
| sounds-test.ts                                          | 8     | INTERNAL | the inlined sound data (same file here: sound.test.ts)                                                                                                         |
| spoken-text-test.ts                                     | 2     | HARNESS  | golden file of spoken text                                                                                                                                     |
| state/store-test.ts                                     | 16    | INTERNAL | redux store                                                                                                                                                    |
| state/undo-state-test.ts                                | 5     | INTERNAL | undo bookkeeping in the store                                                                                                                                  |
| summary-test.ts                                         | 10    | MISSING  | the summary read on first opening a program as blocks                                                                                                          |
| switch-page-test.ts                                     | 5     | INTERNAL | a core Switch node                                                                                                                                             |
| toolbar-drag-test.ts                                    | 8     | MISSING  | the toolbar of primitives with search                                                                                                                          |
| toolkit/debug-test.ts                                   | 11    | HARNESS  | the debug page: download and replay of logs                                                                                                                    |
| toplevel-block-memo-test.ts                             | 2     | INTERNAL | areNodesEqualish                                                                                                                                               |
| toplevel-input-test.ts                                  | 14    | MISSING  | typing and pasting at the top level (the quarantine)                                                                                                           |
| ui/Args-test.tsx                                        | 3     | INTERNAL | React component                                                                                                                                                |
| ui/BlockEditor-test.tsx                                 | 1     | INTERNAL | React component                                                                                                                                                |
| ui/ContentEditable-test.tsx                             | 8     | INTERNAL | React component                                                                                                                                                |
| ui/Node-test.tsx                                        | 2     | INTERNAL | React component                                                                                                                                                |
| ui/NodeEditable-test.tsx                                | 4     | INTERNAL | React component                                                                                                                                                |
| ui/PrimitiveList-test.tsx                               | 11    | MISSING  | the primitives list                                                                                                                                            |
| ui/ToggleEditor-test.tsx                                | 6     | MISSING  | the text/blocks toggle                                                                                                                                         |
| ui/Toolbar-test.tsx                                     | 9     | MISSING  | the toolbar of primitives                                                                                                                                      |
| ui/TrashCan-test.tsx                                    | 4     | MISSING  | the trash can                                                                                                                                                  |
| ui/useNodeState-test.tsx                                | 8     | INTERNAL | React hook                                                                                                                                                     |
| undo-focus-test.ts                                      | 16    | CHANGED  | which block has focus after undo/redo; ported 3 of 16 pass                                                                                                     |
| undo-matrix-test.ts                                     | 258   | SAME     | undo and redo of every kind of edit (258 tests generated from variants), text and AST                                                                          |
| undo-redo-test.ts                                       | 4     | SAME     | undo/redo keep the AST in sync with the text                                                                                                                   |
| util-helpers-test.ts                                    | 20    | INTERNAL | src/util helpers                                                                                                                                               |
| util-test.ts                                            | 5     | INTERNAL | minimizeChange, playSound                                                                                                                                      |
| wescheme-cond-test.tsx                                  | 5     | LANGUAGE | the cond node of WeScheme                                                                                                                                      |
| wescheme-language-test.ts                               | 132   | LANGUAGE | WeScheme forms to blocks                                                                                                                                       |

Full per-file list, Playwright (file | tests | class | reason): collapse-all-focus 3 SAME (focus after collapse all); comment-popup 2 CHANGED (the balloon of a comment: a comment is its own block here); delete-undo 5 SAME; drop-target-lambda 3 LANGUAGE (lambda); drop-target-scroll 9 SAME (a click on a drop target, also after scrolling); edit-comment 16 CHANGED (comment editing from the keyboard: Edit Comment on a block, comment as a block); edit-literal 2 SAME (click and Enter open the box, text selected); focus-dropped 1 SAME; insert-beside-root 2 SAME (Ctrl-[ and Ctrl-]); matrix 42 SAME (undo/redo of every operation, 3 kinds of document); mode-switch 1 MISSING (text/blocks toggle); morph 7 MISSING (the animated morph between text and blocks); motion-sequences 3 MISSING (random sequences with the motion on); moved-blocks 4 SAME; press-focus 5 SAME; random 17 HARNESS (random sequences); reduced-motion 2 MISSING (the morph's motion); routine 5 LANGUAGE (Routine); script-tags 6 INTERNAL (language script tags in the bundles); search 6 CHANGED (labels, keys); toolbar-drag 2 MISSING (toolbar of primitives); touch 8 SAME (touch dragging, long press; counterpart `e2e/touch.e2e.ts`); trash-can 6 MISSING (the trash can); typing 6 MISSING (typing at the top level: the quarantine); undo-focus 3 CHANGED (which block has focus after undo/redo).

#### 2c. What moving one costs: the compatibility layer (built)

The old tests are written against `src/toolkit/test-utils.tsx` (`mountCMB`, `teardown`, `mouseDown`, `click`, `keyDown`, `insertText`, `elementForNode`...), `cmb-toolkit/simulate.ts`, `spec/helpers/*` (`gestures`, `dnd`, `editing`, `clipboard`), the API object (`cmb.getAst()`, `getValue`, `setValue`, `getFocusedNode`...), AST nodes (`.element`, `.id`, `.from` as `{line, ch}`, `.fields.func`) and the DOM (ids `block-node-<id>`, aria labels like `f expression, 2 inputs`, `aria-activedescendent`). Built, for tests only, in `packages/cm6-blocks/spec/compat/` (about 560 lines; nothing in it imports React, CodeMirror 5 or `@bootstrapworld/*`; it uses `@testing-library/dom`, not the React one):

- `api.ts`: `makeAPI(ed)`, an object with the old API's shape over a `LezerBlockEditor` (getValue, setValue, getAst, getFocusedNode, getSelectedNodes, setBlockMode / getBlockMode (always blocks), setCursor, getCursor, setSelection, listSelections, somethingSelected, replaceRange, lastLine, getLine, historySize, clearHistory, undo, redo, focus, hasFocus, getScrollerElement, getWrapperElement, a thin getCM); `ASTNode` (cached, so `toBe` works: id, element, from, to as `{line, ch}`, type, value, level, parent, children(), fields (the table's slots by name: `func`, `args`...)); `AST` (rootNodes, getNodeById, getAllNodes, toString). The methods it does not have throw "not in the compat layer: cmb.X".
- `test-utils.ts`: `mountCMB`, `teardown`, `mouseDown` (pointerdown + mousedown + the focus a browser gives), `click`, `doubleClick`, `keyDown` (adds what a browser does: Ctrl/Cmd-C, X, V fire the copy, cut and paste events with the clipboard; a capital letter with Ctrl is sent lower case), `keyPress`, `insertText`, `paste`, `cut`, `blur`, `elementForNode`, `isNodeEditable`, `wait`, `cmd_ctrl`, `mac`; `mountCMB` ignores its language argument (the Scheme table is used) and makes `ed.say` and the sounds call `compat/announcer.say` and `compat/utils.playSound` (so the old `jest.spyOn(announcer, "say")` works); after every test that mounted one it closes open boxes and runs the editor's own oracle `checkLezerEditor`. Also `testing-library.ts` (`screen`, `fireEvent` with the React `change` = the browser's `input`, `act` as identity), `gestures.ts`, `dnd.ts` (the old pointer `drag(src).dropOnto(...)`: the old editor also drags with pointer events, so it moved over as it is), `editing.ts` (`setEditableText` sets an input's value), `clipboard.ts` (`installFakeClipboard`), `wescheme.ts` (a token for `import wescheme`), `announcer.ts`, `utils.ts`, `actions.ts`, `ByBlock.ts`, `global-setup.ts` (stubs for what a test imports from the old source).
- Playwright: `e2e/compat/helpers.ts`: `openInBlockMode` (opens the demo page and writes the program; no toggle to click), `block`, `snapshot`, `expectConsistent` (uses the editor's `demo.check()`), `undoAll`, `redoAll`, `center`, `MOD`.
- `scripts/port-test.py` copies an old spec into `spec/ported/` changing only its imports (and adds `// @ts-nocheck`, since the old types are not here); `scripts/ported-report.sh <name>` lists what fails; `scripts/ported-ledger.py` adds `it.skip` with the reason to the tests that fail.

How often the old tests use what (grep over the 25 SAME / CHANGED / MISSING jest files that are about behaviour), and what is built:

| used                                                                                                                                                                                                                                                                                                                                                                                                                         | count | built                                                                                                                                                                                                            |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `keyDown` 322, `mouseDown` 142, `mountCMB` 39, `drag` 38, `setEditableText` 36, `select` 32, `act` 26, `click` 24, `teardown` 19, `elementForNode` 19, `typeChar` 18, `paste` 13, `dragOnto` 13, `dropOnWhitespace` 11, `isNodeEditable` 8, `toolbarPrimitive` 7, `pasteAtCursor` 6, `insertText` 6, `doubleClick` 6, `dropTargets` 5, `keyPress` 4, `installFakeClipboard` 4, `blur` 2                                      |       | all built (but `typeChar`, `pasteAtCursor`, `dropOnWhitespace`, `toolbarPrimitive` have no feature behind them here)                                                                                             |
| `cmb.getValue` 208, `setValue` 179, `getAst` 86, `getFocusedNode` 65, `setBlockMode` 64, `setCursor` 43, `getSelectedNodes` 39, `clearHistory` 33, `historySize` 31, `setSelection` 23, `replaceRange` 22, `getCM` 19, `listSelections` 14, `getCursor` 13, `getWrapperElement` 12, `undo` 11, `redo` 9, `focus` 9, `somethingSelected` 8, `lastLine` 7, `getLine` 6, `hasFocus` 4, `getScrollerElement` 4, `getBlockMode` 3 |       | built (`setBlockMode(false)` does nothing: there is no text mode; `clearHistory` only forgets the depth, CodeMirror 6 history cannot be cleared; `getCM` has four methods; `setSelection` is the text selection) |
| `setSelections` 8, `getSelections` 7, `addSelection` 6, `replaceSelection` 5, `getSelection` 4, `getHistory` 4, `markText` 3, `getLineHandle` 3, `startOperation` 2, `setSize` 2, `setHistory` 2, `setGutterMarker` 2, `setBookmark` 2, `scrollTo` 2, `scrollIntoView` 2, `runMode` 2                                                                                                                                        |       | NOT built (CM5 passthroughs, 53 uses in total), they throw "not in the compat layer"                                                                                                                             |
| node props: `.rootNodes` 85, `.element` 69, `.id` 67, `.from` 18, `.value` 15, `.to` 9, `.type` 5, `.options` 6, `.hash` (a few), `.fields`                                                                                                                                                                                                                                                                                  |       | built except `.options` and `.hash`                                                                                                                                                                              |

#### 2d. The sample: 12 files moved (jest: 10 files + `undo-matrix`; Playwright: 2)

`spec/ported/*.test.ts(x)` and `e2e/ported/*.e2e.ts` are copies of the old files with only their imports changed to the compat layer (the header says so), then: documented-change edits (labels, selectors, key events) listed per file, and `it.skip` with a comment `// SKIPPED (class): reason` for what fails. Classes of a skip: **U** an undocumented difference (a finding), **D** a documented behaviour change that cannot be fixed by editing the expectation, **M** a missing feature or helper, **I** the test is tied to the old internals (redux store, a searcher object). Numbers: raw = only the imports changed, run with the final compat layer.

| file (old tests)            | raw: pass / fail | after edits: pass as is | pass after an edit | skipped U / D / M / I |
| --------------------------- | ---------------- | ----------------------- | ------------------ | --------------------- |
| activation-test (35)        | 19 / 16          | 19                      | 0                  | 14 / 0 / 2 / 0        |
| keyboard-commands-test (43) | 34 / 9           | 34                      | 0                  | 7 / 1 / 1 / 0         |
| paste-test (24)             | 11 / 13          | 11                      | 0                  | 5 / 6 / 2 / 0         |
| interaction-test (22)       | 12 / 10          | 12                      | 0                  | 1 / 0 / 7 / 2         |
| drop-targets-test (15)      | 0 / 15           | 0                       | 6                  | 0 / 1 / 8 / 0         |
| undo-focus-test (16)        | 3 / 13           | 3                       | 0                  | 6 / 3 / 4 / 0         |
| focus-test (9)              | 1 / 8            | 1                       | 0                  | 4 / 2 / 2 / 0         |
| edit-errors-test (25)       | 14 / 11          | 14                      | 0                  | 1 / 6 / 2 / 2         |
| comment-test (3)            | 0 / 3            | 0                       | 0                  | 0 / 1 / 0 / 2         |
| search-test (26)            | 6 / 20           | 6                       | 9                  | 2 / 7 / 1 / 1         |
| undo-matrix-test (258)      | 144 / 114        | 129                     | 16                 | 0 / 16 / 97 / 0       |
| jest total (476)            | 244 (51%) / 232  | 229                     | 31                 | 40 / 43 / 126 / 7     |

Edits for documented changes (the only edits besides skips): drop-targets and undo-matrix: `getNodeLabeled(/^a,/)` to `/^a\b|symbol a$/` and `/f expression/` to `/call to f /` (the labels are the table's `describe` templates, second round D) and the drop-target selector `.blocks-drop-target` to `.blocks-gap`; search: `fireEvent.keyUp` to `keyDown` (the dialog acts on keydown, eighth round), the block types `functionApp` and `function application` to `call` (types by the table's label). Everything else is in the compat layer (a `change` event is also an `input` event; a capital letter with Ctrl is lower case; Ctrl/Cmd-C/X/V fire the clipboard events).

The undocumented differences found by the sample (findings; most important first, each with what the old editor does and what this one does; every test is left as `it.skip` with its reason, none is hidden):

1. **No `aria-activedescendent` on the scroller, and ids are `cmb6-node-<id>`.** Old: the scroller (the CodeMirror wrapper) carries `aria-activedescendent` (spelled so) pointing at the active block, and a block's id is `block-node-<id>`. Here: focus is the real DOM focus on the block element; nothing is set on the scroller. 9 sampled tests (activation 9). A screen reader works with real focus, so this may be right; it is a design difference nobody wrote down.
2. **Removing a top-level block removes its line.** Old: Delete or Cut of a root leaves the line (`"\n54"` from `"11\n54"`, trailing newline kept). Here: the line goes (`"54"`). 4 tests in activation. Judgement needed: the text is the truth either way.
3. **Arrow keys from the text input with no block focused.** Old: ArrowDown / ArrowUp with the focus in the editor's input and the cursor between blocks activate the block after / before the cursor. Here: nothing happens until a block has the focus. 3 tests (activation 2, keyboard-commands 1). Small to add.
4. **Undo and redo do not put the focus where the old history does.** Old: undo of a delete focuses the block that had the focus before the edit; here the block after it (notes A3 chose the index rule for a delete, not for undo). 6 tests in undo-focus (the redo after an undo of a delete or an insertion also did not redo in those tests, which use `Shift-Ctrl-Z` with a capital `Z`: to look at, it may be the test's key and not the editor).
5. **After the last block is deleted, focus falls to the page body** (interaction-test): the old editor moves it to the editor's input. This one is likely a real accessibility fault: `document.activeElement` is `body`, so the next key goes nowhere.
6. **An emptied edit box committed with Enter deletes the block**; the old editor does nothing and keeps the block (edit-errors).
7. **Deleting several arguments leaves `(+ 1 )`** here, `(+ 1)` there (focus-test): a blank before the closing bracket.
8. **Pasting beside a root or after the operator of a call**: the whitespace written around the pasted block differs from the old (3 tests in paste), and a paste after the operator is refused here (the old editor makes it the first argument).
9. **The help dialog and the search dialog do not hide the rest of the page from screen readers** (`aria-hidden` on the editor while open: 4 tests); help lists the key table's descriptions, not the old names (`Next Block`).
10. **Native keys in the text**: Ctrl/Cmd-Enter with the focus in the text and no block focused inserts a line (CodeMirror's `insertBlankLine`), Ctrl/Cmd-X with no selection cuts the line (CodeMirror's native cut); the old editor does nothing. A paste and a copy are fine.
11. **Node ids are one counter for the page's life, the old ones count from 0 in each parse** (focus-test: "activate node 0"); the old `getFocusedNode().hash` does not exist.
12. Rotor with nothing to search for says one line, the old two (search-test, 1 test); deleting the parameter list of a `define` gives another result because of the table's slots (keyboard-commands, 1 test).

Playwright sample (`e2e/ported/`, 9 tests; the demo page instead of the example page): `search.e2e.ts` (6): raw (the old labels) 0 of 6 pass (every test fails in its `beforeEach`, which finds the first block by `/^f expression/`); after the label edits (`/^call to f /`, `"x,"` to `"symbol x"`, `functionApp` to `call`) **5 of 6 pass**, the sixth is `test.fixme` (M: the demo page has a second combobox, the language chooser; a page difference). `undo-focus.e2e.ts` (3): raw not measured (labels); after the label edits 0 of 3: one is D (focus after a delete, A3), one is M (typing at the top level), one is M (the page's clipboard permission, to check again): all `test.fixme` with the reason. Playwright total 9 tests: 5 pass after edits, 4 fixme.

Missing features, by the number of old tests they block (jest + Playwright, counting the files classed MISSING and the variants skipped in `undo-matrix`):

1. **The CM5 public API** (`getSelections`, `markText`, `getHistory`, `replaceSelection`, the `CodeMirrorBlocks()` entry point and its events, constructor options): 89 jest tests in 6 files (`api-test`, `api-selection`, `api-edit-focus`, `markText`, `new-blocks`, `entry-point`) plus 53 uses inside behaviour files.
2. **The toolbar of primitives and its search** (`.Primitive`, drag from it, the search box): 28 jest tests in 3 files plus 32 `undo-matrix` tests, 2 Playwright tests (this editor has templates and buttons, a page makes the toolbar).
3. **Typing and pasting at the top level (the quarantine)**: `toplevel-input` 14, `edge-cases` 22 (partly), 16 `undo-matrix`, 6 Playwright (`typing`), several in sampled files.
4. **The text/blocks toggle, text mode and the morph**: `lifecycle` 24, `ToggleEditor` 6, 13 Playwright (`mode-switch`, `morph`, `motion-sequences`, `reduced-motion`), and a few in the sample (`setBlockMode(false)` in `search`, `edit-errors`, `activation`).
5. **A drop on bare whitespace, and onto an arbitrary node**: 16 + 16 + 4 `undo-matrix` tests, 3 `drop-targets` (documented: drops go on gaps, holes and root edges; whitespace is not built; edge zones removed in round 28).
6. **The trash can**: `TrashCan` 4, 16 `undo-matrix`, 6 Playwright.
7. The summary read on first opening a program as blocks (`summary-test` 10), the error notice (6).

#### 2e. The answer: how many could come over (estimate)

Basis: **measured** on the 12 sampled files (476 jest tests + 9 Playwright tests: 476 of the 735 jest behaviour tests, 65%, but 258 of them are the one generated file `undo-matrix`; the MISSING class is not sampled, it is blocked by definition), **extrapolated** for the rest by the class's measured rate; the LANGUAGE, INTERNAL and HARNESS classes are classification only.

Jest (2107 tests):

| class    | tests | pass as is                                     | pass with edited expectations                                                    | blocked on a missing feature                                                                                       | differ (documented, or a finding to decide)                                  | not coming over |
| -------- | ----- | ---------------------------------------------- | -------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------- | --------------- |
| SAME     | 362   | 196 (measured 194 of 358, extrapolated 2 of 4) | 16                                                                               | 109 (measured: matrix 97, interaction 7, activation 2, keyboard 1, plus the 2 internals)                           | 41 (17 documented + 22 undocumented, measured)                               | 0               |
| CHANGED  | 170   | 52 (measured 35 of 115, extrapolated 17 of 55) | 22 (measured 15, extrapolated 7: labels in `nodes-test`, targets in `drag-test`) | 28 (measured 19, extrapolated 9)                                                                                   | 68 (measured 46 = 25 documented + 18 findings + 3 internal; extrapolated 22) | 0               |
| MISSING  | 203   | 0                                              | 0                                                                                | 203 (API 89, mode and lifecycle 30, toolbar 28, quarantine and edge cases 36, summary 10, error notice 6, trash 4) | 0                                                                            | 0               |
| LANGUAGE | 611   |                                                |                                                                                  |                                                                                                                    |                                                                              | 611             |
| INTERNAL | 624   |                                                |                                                                                  |                                                                                                                    |                                                                              | 624             |
| HARNESS  | 137   |                                                |                                                                                  |                                                                                                                    |                                                                              | 137             |
| total    | 2107  | 248                                            | 38                                                                               | 340                                                                                                                | 109                                                                          | 1372            |

So of the 735 jest tests that are about behaviour, **about 286 (39%) could move over with nothing or an edited expectation** (248 as they are, 38 after the documented label, key and selector edits); **about 340 (46%) wait for a feature**; **about 109 (15%) differ and need a decision** (some of those are documented changes that make the old expectation wrong; some are the undocumented differences above). 1372 (65% of all jest tests) are not behaviour tests of this editor. Playwright (166): SAME 81, CHANGED 27, MISSING 27, LANGUAGE 8, INTERNAL 6, HARNESS 17; the 9 sampled: 5 pass after label edits (extrapolated to the behaviour files, roughly half of SAME and CHANGED, about 50 to 55 of the 108, would pass once the demo page has what the old page has: a block label helper and the clipboard permission; not measured beyond the sample).

Pass rates measured on the sample: SAME files 58% raw (209 of 358, the matrix included), CHANGED files 30% raw (35 of 115) and 43% after the documented edits (50 of 115); the matrix alone 56% (145 of 258) after skipping what is missing.

The cheapest next step to raise the number: the undocumented differences 1 to 3, 5 and 6 above are each a few lines (`aria-activedescendent` and the `block-node-` id; arrow keys from the cursor; focus to the editor after the last delete; empty box keeps the block; whether a root's line stays) and they unlock about 40 of the 476 sampled tests, so roughly 90 of the 735; after that the biggest block is the CM5 passthrough API in the compat layer (`getSelections`, `setSelections`, `addSelection`, `replaceSelection`, `getHistory`, `markText`: 53 uses, a few lines each over CodeMirror 6's selection and `markText` over decorations) which raises the SAME and CHANGED files without any change to the editor; then a toolbar-of-primitives helper for tests (a `.Primitive` list over the templates) for 60 tests, and the quarantine decision (typing at the top level) for about 58.

### Final checks of the ninth round

- `npx jest packages/cm6-blocks`: 1023 passed, 222 skipped (the ported files' skips: 216 of them in the 11 ported jest files, 6 earlier ones), 2 suites skipped whole (comment, and one all-skip file); `tsc --noEmit -p packages/cm6-blocks` clean.
- The whole Chromium suite (port 8177, server stopped afterwards): **106 passed, 4 skipped** (the 4 `test.fixme` of the ported Playwright files), 0 failed; the 15 new auto-scroll tests and the 5 passing ported tests are in it.
- Not done: auto-scroll was checked in Chromium emulation only (no real touch device, no WebKit; the iOS rule for the extra `touchmove` listener is read, not tested); the CM5 passthrough API (`getSelections` and the rest of the 53 uses), the toolbar-of-primitives helper, the quarantine, and the other 13 old Playwright behaviour files were not ported; `undo-redo-test` (4), `drag-test` (13) and `nodes-test` (42) are estimated, not run; `clearHistory` in the compat layer only forgets the depth.

## Tenth round (2026-11-17)

The owner's words: "do 1 to 3, 5, and 6" of the twelve undocumented differences (ninth round, 2d). Order: 1, 2, 3, 5, 6 (the list's numbers; "4 in this round's order" below is difference 5). Each is its own commit.

### Difference 1: active descendant and ids (2026-11-17)

- Old editor: `scrollToElement` in `packages/codemirror-blocks/src/editor.ts` writes `aria-activedescendent` (sic) on `getScrollerElement()` with the block element's id (`block-node-<id>`); it never clears it.
- Here: ids are now `block-node-<id>` (`src/render.ts`; nothing else used the `cmb6-node-` prefix except two snapshots, a ported test, the ledger script; the renderer registry looks blocks up by `data-id`, CSS and gaps and edit boxes do not use ids). Node ids come from one module-wide counter (`nextId` in `src/node.ts`), so they are unique across several editors on one page (tested with two editors).
- Active descendant: `lezer-view.ts` sets `aria-activedescendant` (the real attribute) on `view.contentDOM` (the element with `role="tree"`) on every `focusin` in a block (also from an edit box inside a block: the block's id) and removes it on `focusout` when the focus does not go to another block. ALSO sets the misspelled `aria-activedescendent` on `view.scrollDOM` so the old tests hold; commented as a shim a screen reader ignores. Difference from the old: the shim is cleared with the real one (the old never clears it).
- Un-skipped: 8 ported tests (activation 7, focus 1). New tests in `spec/focus-and-removal.test.ts`.

### Difference 2: a root that goes leaves its line (2026-11-17)

- Old editor (`edits/performEdits.ts`): `DeleteRootEdit` removes the node's source range only, then `removeWhitespace` applies one rule inside the line: if the char before the block is a space and the char after is a space or the end of the line, the space before goes too; else if the block is first on its line (nothing before) and a space follows, that space goes. Newlines are never touched, blank lines are never collapsed (confirmed: no code for it; the ported tests expect `"\n54"` and `"\n"` after two cuts). Cut is the same edit with `keepComment` false. Delete of a block that carries a comment leaves the comment (separate root here too).
- Here: `rootRemovals` in `src/lezer.ts` does the same for the blocks of the program's list: text only, trailing newline of a Python statement stays (so the later lines and their indentation do not move), the whitespace rule above applied block by block in document order for several blocks at once (as sequential old edits give), and for cut a comment line right before its block goes in one piece with the block (its line break goes, one blank line stays, as the old range that included the comment). Used by delete, cut (`removeNodes`) and the removal half of `moveNodes` (drag-out of a root). Blocks inside other blocks use `removeChange` as before (difference 7 is not in this round). `removeChange` itself now routes a root to `rootRemovals`.
- Undo restores the exact text (one transaction), tested for the three languages; checker (`checkLezerEditor`) passes; Python indentation of later statements untouched (tested).
- Tests that assumed the line is removed and were changed: `spec/lezer-view.test.ts` ("insert and remove through the editor", 3 languages: text after the remove is START plus one blank line, then START is put back by hand), `spec/move.test.ts` (2 Python tests: moving a root into a body leaves a blank last line). The `lezer.test.ts` case "scheme args" failed at first only because I used `owner.parent === null` for "a root" (a parse without a program node has parentless calls): fixed by `owner.kind === "program"`.
- Un-skipped: 2 ported tests (activation: cut, cut of several). A third (delete of the last of three) passes the text and focus but fails the old snapshot of the text cursor (line 1): here the text cursor does not follow the block focus; re-skipped with a new reason (NEW finding 13). Also `getFocusedNode()` of the compat layer now answers `undefined` when nothing is focused, as the old API's type says (`CodeMirror-api.tsx`).

The full Chromium suite after difference 2 (run before differences 3 to 6): 106 passed, 4 skipped, 0 failed.

### Difference 3: Down and Up from the text cursor (2026-11-17)

- Old rule (`keymap.tsx` "Next Block" / "Previous Block", `ast.ts` `getNodeAfterCur` / `getNodeBeforeCur`), when the key comes from the editor's input and not from a block: the handler runs for every Down/Up keydown in the editor input (the `BlockEditor` `onKeyDown`, not tied to a mode flag other than the blocks being shown), always calls `preventDefault` (the key never moves the text cursor), and the target is: **Down**: among the roots, the first block that ENDS after the cursor; if it also STARTS at or after the cursor, that block; if the cursor is strictly inside it, repeat the rule among its children (none: the block itself; none of the children ends after the cursor: the block itself, the parent fallback). None at all (cursor after the last block, empty document): a beep. **Up**: the last block that STARTS before the cursor; if it has children, repeat among them (so a block that ends before the cursor is drilled into down to its last descendant that starts before the cursor); none: a beep. Focus moves with `allowMove` (scrolls).
- Here: `blockNearCursor` in `src/interact.ts` (the same two loops over the blocks and their children; errors and the program node are skipped; comments are blocks here, so they can be chosen, in the old editor they belong to a block) and a branch in the key handler for a key whose target is the text (not a block, not an edit box), in block mode (new `isBlockMode()` on the editor), plain Down/Up only (Shift is CodeMirror's own selection extension, as before). Found: focus and active descendant follow; none: `no-next` / `no-previous` beep and the key is still kept from moving the cursor, as there. Logged in the activity log (`fromCursor`).
- Un-skipped: 3 ported tests (activation 2, keyboard-commands 1). Compat layer: the mounted editor's input is focused after `mountCMB` (the old editor's input has the focus after mount and the tests send their first key to `document.activeElement`; the old Up test passes in the old suite without any focusing call).

### Difference 5: the last block goes (2026-11-17)

- Old rule: `focusAfterUndoOrRedo` (`edits/commitChanges.ts`): "with no block left to focus, keep keyboard focus in the editor": `editor.focus()` (the CodeMirror input) when no block is focused after the change; the toolbar-drop path also calls `editor.focus()`. The editor itself, not the page.
- Here: `keepFocusInEditor` in `lezer-view.ts`, run after every transaction that changed the text (the same place that restores focus after an edit): if a block (or its edit box) had the focus before, the active element is now the body or nothing, no block that is not an error is left, and the editor is in block mode, the text (`contentDOM`) gets the focus, without scrolling. Focus that went somewhere else on purpose (a button) is left alone; a block that stays still gets the usual restore. Since it works on the transaction, it covers delete, cut, undo of an insert, the removal half of a move, and any text change (a page's `setValue("")`, a range deleted by hand); a drag cannot take away the last block (it is put back), so there is no separate path.
- Un-skipped: 1 ported test (interaction). New: jsdom tests (6) and `e2e/lastblock.e2e.ts` (12 tests, 3 languages): real keys (Space then Delete, Ctrl/Cmd-X, Ctrl/Cmd-Z after an insert) and a text change; `focusin`, a MutationObserver on the editor and every animation frame check that the active element is never the body (the check fails without the fix: tried).

### Difference 6: an emptied box committed with Enter (2026-11-17)

- Old: all boxes are one component, `NodeEditable`: Enter blurs it, and `handleBlur` does `if (value === initialValue || !value)`: close the box, re-activate the block that had the focus, do nothing else (no edit, no history step). That holds for a leaf's box (Enter), for the Cmd/Ctrl-Enter box (`Edit Anything` opens the same component, `isInsertion` false) and for insertion boxes (`DropTarget`, `ToplevelBlockEditable`, `isInsertion` true): an empty insertion box inserts nothing. (A whitespace-only value is not "empty" there: `insert()` gets it. Here whitespace-only counts as empty, as this editor's blur path already had it: a small difference left as it was.)
- Before this round, here: a leaf box emptied with Enter removed the block (`removeNode`); the Cmd/Ctrl-Enter box and the insertion box already did nothing (their commit functions return on an empty text), the blur path cancelled in all boxes. Now Enter on an empty box (trim) cancels in `box()` for every kind, logged as `<action>Cancel` with `how: "enter-empty"`, and the leaf commit no longer has a delete branch.
- CHOICE not made silently: the comment box (Shift-Ctrl-]) is NOT in the three kinds the owner listed, and this editor deliberately removes the comment when its box is emptied and committed with Enter (tested in `attached.test.ts`: "deleting all the text removes the comment"). The old editor's comment box is the same `NodeEditable` and would do nothing (the comment stays), so matching would remove a feature; the comment box keeps its rule (`emptyEnterCommits`), and its blur path still cancels (an existing inconsistency, left). The owner can say which way.
- Un-skipped: 1 ported test (edit-errors). New: 15 jest tests (3 languages x 5) in `spec/focus-and-removal.test.ts`.

### Results of the tenth round (2026-11-17)

- Fixed: differences 1, 2, 3, 5 and 6 (five of the twelve); the other seven (4, 7, 8, 9, 10, 11, 12) remain. One new finding: 13, the text cursor does not follow the focused block (old snapshot of `getCursor()` after a delete, activation-test "focus on the previous node").
- Ported tests un-skipped: 15 jest (difference 1: 8, difference 2: 2 (a third passes its text and focus but fails the cursor snapshot of finding 13 and stays skipped), difference 3: 3, difference 5: 1, difference 6: 1). Playwright ported files unchanged (search 5 of 6, undo-focus 0 of 3: their skips are not about these differences).
- Sample, jest, passes of the 476 sampled tests (old = ninth round's table, after edits 229 as is + 31 edited = 260): now 275 pass (58%), 201 skipped, 0 fail.

| file (old tests)       | pass before (as is + edited) | pass now | skipped now |
| ---------------------- | ---------------------------- | -------- | ----------- |
| activation (35)        | 19                           | 30       | 5           |
| keyboard-commands (43) | 34                           | 35       | 8           |
| paste (24)             | 11                           | 11       | 13          |
| interaction (22)       | 12                           | 13       | 9           |
| drop-targets (15)      | 6                            | 6        | 9           |
| undo-focus (16)        | 3                            | 3        | 13          |
| focus (9)              | 1                            | 2        | 7           |
| edit-errors (25)       | 14                           | 15       | 10          |
| comment (3)            | 0                            | 0        | 3           |
| search (26)            | 15                           | 15       | 11          |
| undo-matrix (258)      | 145                          | 145      | 113         |
| total (476)            | 260                          | 275      | 201         |

- A fix that broke tests that passed before: difference 2 changed 6 of this editor's own tests (3 in `lezer-view.test.ts`, 2 in `move.test.ts`, 1 in `lezer.test.ts`, which was a bug of the first version of the fix: "a root" was tested by a missing parent, now by the program node) and the "ported" `keyboard-commands` / `paste` / `undo-focus` cases that passed with the old removal of the separator ("(f x y) z" gives "z" in the old editor too, thanks to its whitespace rule: the first version of the fix, which left the space, failed them; that is why the rule is copied exactly). Difference 6 broke the comment box test (a deliberate feature: see its section). No test was deleted.
- Checks: `npx jest packages/cm6-blocks`: 1087 passed, 207 skipped, 0 failed with `CMB_SEEDS=800 CMB_BIGSEEDS=100`; `tsc --noEmit` clean; Chromium suite (port 8177, server started and stopped by the runner): 118 passed, 4 skipped, 0 failed (12 of them new, `e2e/lastblock.e2e.ts`).
- Not done: the other seven differences; the comment box's emptied-Enter rule awaits the owner's choice; the text cursor following block focus (13).

### Decision on the comment box (2026-11-17, owner)

Emptying the comment box (Shift-Ctrl-]) and pressing Enter keeps REMOVING the
comment, as it does now (`emptyEnterCommits`, pinned by `spec/attached.test.ts`).
The existing editor's equivalent box does nothing on an empty Enter. This is a
deliberate difference, not an open one; every other edit box here cancels on an
empty Enter, matching the old editor.

## Eleventh round (2026-11-17)

The owner said "do it" to fixing differences 4, 7 and 9, each its own commit, in this order.

### Difference 4: undo and redo focus (2026-11-17)

- Old rule (`edits/commitChanges.ts`, `state/actions.ts`, `ui/BlockEditor.tsx`): each history item carries `actionFocus = {oldFocusNId, newFocusNId}`: the block that had focus before the edit and the block focus was on after it (`commitChanges` for every edit that is not an undo or redo; for typing that CodeMirror merges into one item, the first old and the last new). Undo focuses the node with `oldFocusNId` in the restored tree, redo the one with `newFocusNId` (a number: the block's position in the document's list of blocks, meaningful only in the text it was taken from). When that block is not found it falls back to `computeFocusNodeFromChanges` (the inserted block, else the block before the first deleted range, else the first root); a block inside a collapsed block goes to the collapsed one; with no block left, the editor's input. Redo keys: `Shift-Ctrl-Z`, `Ctrl-Y`, `Shift-Cmd-Z`, `Cmd-Y`. The ported tests' redo key `Ctrl-Y` and this editor's `Shift-Mod-Z` both work (tested): the "redo did nothing" in the ninth round was the other difference (focus after the first step), not the key.
- Here (`lezer-view.ts`: `trackHistory`, `focusFromHistory`, `settleHistoryFocus`): two stacks of `{before, after}` kept in step with CodeMirror's history by `undoDepth` / `redoDepth` (a new edit pushes and clears the redo stack; an undo moves the top to the redo stack, a redo back; an edit CodeMirror merged into the item before keeps that item's `before`; depth overflow trims the bottom). A block is stored as a PATH from the program (slot name and index at each level), not as the old position number: it means the same block in the same text and does not depend on node objects, which are gone after the edit. `before` is the focused block when the transaction starts; `after` is read when the NEXT key, pointer or touch arrives (capture listeners on the editor) or at the next microtask or transaction, because the handler that made the edit moves focus after the dispatch. Every path through history is covered because it is done on the transaction: operations, edit boxes, paste, cut, move, templates, typing, API changes. After an undo or redo the path is resolved in the new tree; if it does not resolve (or nothing was focused before the edit), the existing restore (follow the focused block by place) runs as before. A block that is not drawn goes to the nearest drawn one (a collapsed ancestor).
- Chosen differently: an edit made in the text with no block focused does not pull focus into a block on undo (the old editor would focus a block near the change); the person is typing in the text.
- Found on the way: after an insertion box (Ctrl-] or the gap box) this editor left focus on the anchor, the old editor focuses the INSERTED block (its edit's focus hint), which the old redo test relies on. Matched: the box now focuses the new block (`interact.ts`, `insertBox`).
- Tests: `spec/undo-focus-separators-dialogs.test.ts` (18: delete, undo to the block focused before although focus moved, redo to where the edit left it, two edits, a new edit clears redo, paste, cut of several, replace, insert, move, template, change, text edit with no block, three redo keys, JavaScript and Python); `e2e/undo-focus-real.e2e.ts` (3, real keys). Un-skipped ported: undo-focus 2 (undo of a delete, redo of an insertion through the box); still skipped there: the 2 paste cases (layout, difference 8), the 2 delete-redo cases (D: the focus a delete leaves is another block here), 3 `getCM().replaceRange` (M), 1 quarantine (M), 1 collapsed (D). The ported Playwright `undo-focus` fixmes are D (delete focus) and M.

### Difference 7: removing several blocks of a list (2026-11-17)

- Old rule: a root goes by `removeWhitespace` (tenth round). A block inside a list is deleted from a COPY of the tree (`FakeAstReplacement.deleteChild`) and the PARENT is printed again by the language's pretty printer, so the separators are always the printer's: one space, none before a closing bracket, none after an opening one. Several blocks are several such edits one after the other. (A multi-line parent is also re-wrapped by the printer; that part is not copied: layout the person wrote is kept.)
- Before: each block was turned into its own change against the original text (up to the next block, or from the block before, for the last) and the overlapping changes were merged, so the changes for `2` and `3` in `(+ 1 2 3)` together cut from `2` to the end of `3`, leaving the blank that sat before `2`: `(+ 1 )`.
- Now: `removeChanges` in `src/lezer.ts` (`removeChange` is one block of it; roots still go to `rootRemovals`) takes the blocks to remove per list in runs of neighbours; a run with a kept block after it is cut up to that block (`(+ 1 2 3)` minus `1 2`: `(+ 3)`), a run at the end is cut from the end of the kept block before it (`(+ 1)`, `f(a)`: no blank before the bracket, no dangling comma, no double comma), a run that is the whole list takes the blanks before it on its line (`(+)`, `f()`). The same for Scheme, JavaScript and Python (the separators come from the text, so a comma is cut with its block). Delete, cut, and the removal half of a move use it; one transaction, one undo step. Found by the new oracle and fixed: (a) a comment right after a block (`7; c` then a line break) was removed together with the break and glued the next block on (`7c`): a blank is kept; (b) a comment BEFORE the operator is in the argument list and its removal took the operator with it: the cut stops at a block of the owner's other slots; (c) text between two blocks that is not a block (a bracket the grammar does not make a block of, stray tokens in a broken program) is no longer taken.
- Tests: 29 in `spec/undo-focus-separators-dialogs.test.ts` (one, several, first, last, all, mixed; calls, `define` parameters, nested calls, arrays, function parameters; 3 languages; each checked for one undo step) and the fuzzers' oracle (`spec/steps.ts`, `removeOracle`): after every removal of blocks of a list the text equals the old text without the removed ranges up to blanks, commas and the blanks next to brackets, no blank, comma or double comma is introduced before a closing bracket, and (JavaScript and Python, when the tree had no errors) a fresh parse equals the old tree minus the removed blocks; Scheme skips the tree comparison because its grammar reads `(> (define y 2) 1)` as a call whose head is a call (a language fact, not a separator). 800 seeds x 25 steps and 100 large-program seeds per language: clean.
- Un-skipped: 1 ported test (focus: "deleting multiple nodes should shift focus to the one before").

### Difference 9: dialogs hide the rest of the page (2026-11-17)

- Old (`components/Dialog.tsx`, react-modal): the dialog is portaled to the end of `body`; react-modal puts `aria-hidden="true"` on the `appElement` (the editor's element) while it is open and takes it off on close; the dialog has `role="dialog"` and `aria-modal`, labelled by its heading; focus goes into it (`shouldFocusAfterRender`, the title), Tab is kept inside by react-modal's scope tab, Escape and a click on the overlay close it (`shouldCloseOnEsc`, `shouldCloseOnOverlayClick`), and on close focus returns to the element that had it (`shouldReturnFocusAfterClose`). It does NOT use `inert`.
- Here (`src/modal.ts`, used by `help.ts` and `search.ts`, the only two dialogs of the package; the demo page has none of its own): `modalOpen(dialog)` marks every sibling of the dialog and of each of its ancestors (so everything on the page but the dialog: the editor, the toolbar, the demo's other content) `aria-hidden="true"` AND `inert` (the attribute does nothing in a browser without `inert`, and `aria-hidden` stays as the fallback); live regions (`aria-live`, `role=status|alert`: the editor's announcer) and `script/style/head` are left alone, so what the editor says is still heard. Each element's previous `aria-hidden` and `inert` are kept in one record shared by all open dialogs with a count, so opening twice, two dialogs at once, and closing in any order bring back exactly what was there (a value the page had set comes back as it was, even `aria-hidden="false"`). The returned release function runs BEFORE the focus goes back (`finish` in both dialogs, whichever route closes: Escape, Close, Enter in search, `search.close()`, `help.close()`, and `detach` of the editor, which now closes both). Only the newest dialog holds the focus: Tab and Shift-Tab go round inside (help now has a trap; search had its own), a focus that goes outside returns, and a click that sends it to the body (a click on the inert page) brings it back a tick later; `aria-modal="true"` was already there. Chosen differently: no overlay element and no click-outside-closes (react-modal's `shouldCloseOnOverlayClick`): an `inert` page cannot be clicked, and a click outside would close a search the person is typing in; say if the old behaviour is wanted.
- Checked with Playwright's accessibility snapshot (`e2e/dialogs.e2e.ts`, 12 tests): with the search or the help dialog open the snapshot has the dialog and no `treeitem`, none of the blocks' labels; after Escape (or the Close button, twice in a row) the snapshot and every element's `aria-hidden` and `inert` equal those from before, and focus is on the block that had it. Jest: 4 tests in `spec/undo-focus-separators-dialogs.test.ts` (restored exactly with pre-set values, two dialogs, destroy, focus brought back).
- Un-skipped: 3 ported (keyboard-commands: help hides the editor, closes on Escape and shows it again; search: leaves the rest of the page alone), with the old `.Editor` selector edited to `.cm-editor`. Still skipped in the help group: the list of descriptions (the old names, `Next Block`: U, a different key table).

### Results of the eleventh round (2026-11-17)

- Fixed: differences 4, 7 and 9. With the tenth round's 1, 2, 3, 5 and 6, **eight of the twelve are fixed (1 to 7 and 9)**; 8 (paste whitespace beside a root and after the operator), 10 (native keys in the text), 11 (node ids, `hash`) and 12 (rotor message, parameter list of a `define`) remain, plus finding 13 (the text cursor does not follow block focus).
- Ported tests un-skipped: 7 jest (undo-focus 2, focus 1, keyboard-commands 2, search 1; the first commit's message says 3, the count is 2). Playwright ported files unchanged. Sample, jest, 476 tests:

| file (old tests)       | pass in the tenth round | pass now  | skipped now |
| ---------------------- | ----------------------- | --------- | ----------- |
| activation (35)        | 30                      | 30        | 5           |
| keyboard-commands (43) | 35                      | 37        | 6           |
| paste (24)             | 11                      | 11        | 13          |
| interaction (22)       | 13                      | 13        | 9           |
| drop-targets (15)      | 6                       | 6         | 9           |
| undo-focus (16)        | 3                       | 5         | 11          |
| focus (9)              | 2                       | 3         | 6           |
| edit-errors (25)       | 15                      | 15        | 10          |
| comment (3)            | 0                       | 0         | 3           |
| search (26)            | 15                      | 16        | 10          |
| undo-matrix (258)      | 145                     | 145       | 113         |
| total (476)            | 275                     | 281 (59%) | 195         |

- Checks: `CMB_SEEDS=800 CMB_BIGSEEDS=100 npx jest packages/cm6-blocks`: 1145 passed, 201 skipped, 0 failed (45 suites passed, 2 skipped whole); `tsc --noEmit -p packages/cm6-blocks` clean; Chromium suite (port 8177, started and stopped by the runner, nothing left listening): 133 passed, 4 skipped, 0 failed (15 new: `undo-focus-real` 3, `dialogs` 12).
- Not done: differences 8, 10, 11, 12 and finding 13; the old editor's "block before" focus after a delete (D, the two delete-redo ported tests and the Playwright undo-focus fixme stay skipped for it); the paste layout (difference 8) keeps 2 undo-focus tests skipped; no overlay click-to-close for dialogs (a choice, see difference 9); `inert` and the accessibility snapshot were checked in Chromium only.

## Twelfth round (2026-11-17)

The owner's decision on dialogs: "Match the old editor". Order: 1 overlay click, 2 paste (difference 8), 3 native keys (difference 10), 4 rotor and cursor (difference 12, finding 13) if the budget lasts. Each its own commit.

### 1. Dialogs close on a click outside (2026-11-17)

- Old (`components/Dialog.tsx`, `less/Dialog.less`): react-modal with `shouldCloseOnOverlayClick={true}`; `onRequestClose` is the same `closeFn` that Escape calls. For the search dialog `closeFn` is `close()` (`setIsOpen(false)`): the settings the person chose stay as they are, NO search is made (only Enter sets `searchAfterCloseRef` and the rotor's last text). So a click outside is exactly Escape. The overlay is react-modal's default one (fixed, the whole window, `rgba(255,255,255,0.75)`), `z-index: 1000`, with the content above it.
- Here (`src/modal.ts`): `modalOpen(dialog, onOutside)` adds a `div.blocks-overlay` right before the dialog (fixed, the whole window, the same white at 75%, `z-index: 999`, the dialog is 1000). It is made after the page was hidden, so it is not itself `inert` (it has to take clicks) but it is `aria-hidden="true"`, has no tabindex and nothing focusable inside, and `mousedown` on it is `preventDefault`ed so the focus does not fall to the body. A click whose target is the overlay itself and whose dialog is the newest open one calls `onOutside`: for help `finish`, for search `finish(false)`: the same path as Escape and Close (page restored exactly, focus back on the block, nothing searched, settings kept). Released with the dialog. Live regions are untouched; nested dialogs: the older one's overlay is inert and ignored while a newer one is on top.
- Tests: 4 in `spec/undo-focus-separators-dialogs.test.ts` (help and search: overlay place, aria-hidden, no focusable, click inside does nothing, click on it closes and restores exactly; search settings kept and no move; two dialogs). `e2e/dialogs.e2e.ts` (6 new, 3 languages x help and search): the overlay is `aria-hidden`, the accessibility snapshot during equals "dialog only, no treeitem", `elementFromPoint` at the editor is the overlay, a click in the dialog keeps it open, a real mouse click outside closes it, snapshot and all `aria-hidden` / `inert` after equal those before, focus on the block. The old test that clicked the hidden editor with `force` now sends focus there by script (a click there would reach the overlay).

### 2. Difference 8: paste beside a root and after the operator (2026-11-17)

- Old, beside a root (`keymap.tsx` `pasteHandler`, `state/actions.ts` `paste`, `edits/performEdits.ts` `OverwriteEdit`): a block with no parent is pasted with `OverwriteTarget(pos, pos)` where `pos` is the end of the root (Paste) or its start (Paste Before). The edit adds ONE line break before the text when something other than blanks comes before `pos` on its line (a root that ends there, or any text such as a comment) and ONE after it when something other than blanks comes after `pos` on its line. Nothing else: no blank lines, no indentation. So `a b` pasted after `a` is `a\nzzz\n b` (the space that was between stays, after the new line), before `b` it is `a \nzzz\nb`, and `a` / newline / `b` takes `zzz` and one line break: `a\nzzz\nb`; after the last root of a document it is `\nzzz`, before the first it is `zzz\n`. The root-or-text test (`nodeBefore`/`textBefore`) comes to the same thing as the text test alone, since a root on the line is text on the line.
- Old, after the operator: the operator (`func`) is not an element of a list, so `findAdjacentDropTargetId` takes the nearest drop target of its PARENT on that side with no other child of the parent between: after `f` in `(f x)` that is the gap before `x`, so the text becomes the first argument (`(f z x)`; in `(f)` the only argument). On the left of the operator there is no such target, and the old editor says "Cannot paste before this node." and beeps. (The earlier notes said "refused here"; in fact this editor pasted after the whole call, `(f x)\nz`: the walk up to a list went past the operator.)
- Here (`pasteSpot`, `rootPasteChange` in `src/lezer-view.ts`): a root gets the same rule, whatever the language, as one change (`rootPasteChange`: the text goes at the root's end or start, `lead`/`trail` line breaks by the text of the line); several blocks pasted together are joined as before and wrapped by the same rule. A block that is not an element of a list (`one` slot: the callee, a condition, a name) goes to the parent's nearest list slot on that side (first gap after, last gap before) when no other child of the parent is in between, else it is refused (the `Cannot paste ... this node.` message and the beep, nothing written). Only the focused block itself is treated so; a block inside a template string still goes after the whole string (as its test says) and further up through blocks that are not list elements.
- JavaScript and Python: the root rule is the same (statements on one line, `f(x); g(y);`, get the same line breaks; a Python statement's own newline stays, so after the last statement the text goes before the final newline). The callee of a call (`f(x);` / `f(x)`) takes a pasted block as its first argument (`f(z, x);`).
- Tests: `spec/paste-and-unfocused-keys.test.ts` (16 root cases in three languages, each with one undo step, focus on the pasted block, several blocks; operator cases in three languages: first argument, empty argument list, refused before). Un-skipped ported: paste 3, undo-focus 2 (the focus part of the two paste cases was in `undo-focus-separators-dialogs.test.ts`).

### 3. Difference 10: Ctrl/Cmd-Enter and Ctrl/Cmd-X with no block focused (2026-11-17)

- Old (`keymap.tsx`, `ui/BlockEditor.tsx`): the top-level `onKeyDown` sends every key to `keyDown(e, { isNodeEnv: false })`; the "Edit Anything" and "Cut" handlers start with `if (!env.isNodeEnv) return` and the code calls no `preventDefault` (only `stopPropagation`). So the blocks layer does nothing for either key, and what happens is CodeMirror 5's own. There is no text mode here or there to consider: in the old editor the text is what has the focus when no block does.
  - **Ctrl/Cmd-X**: CodeMirror 5 has `lineWiseCopyCut: true` by default, so with no selection the native cut takes the whole line. CodeMirror 6's cut does the same (an empty selection cuts its line). **Not a difference.** The old jest test saw "nothing" only because its key helper sends the keydown and nothing else; a browser then sends a `cut` event. The ported test now expects the line gone (`"\n99"`), with that written in it.
  - **Ctrl/Cmd-Enter**: CodeMirror 5's default keymaps have no binding for it (`Enter` is `newlineAndIndent`; there is none for Ctrl-Enter), so nothing is inserted. CodeMirror 6's `defaultKeymap` binds `Mod-Enter` to `insertBlankLine`. **A real difference, and fixed**: `interact.ts` (the branch for a key whose target is the text, block mode only) stops the key (`preventDefault`, `stopPropagation`) when it is the table's "edit anything" key, so the text is untouched. Outside block mode, and with a block focused (the edit box), nothing changed.
- Tests: `spec/paste-and-unfocused-keys.test.ts` (Mod-Enter does nothing in 3 languages and plain Enter still goes to the text; Ctrl-X's keydown is not prevented by the blocks layer); `e2e/nativekeys.e2e.ts` (6, real keys in Chromium, 3 languages: Mod-Enter leaves the text, Enter adds a line; Mod-X cuts the line and one undo brings it back). Un-skipped ported: keyboard-commands 2 (`Enter` and `X`; the second with an edited expectation).

### 4a. Difference 12: the rotor with nothing to search for, and the search keys from the text (2026-11-17)

- What was written down: "the rotor says one line here, the old two". Looking at the old test (`search-test`: "says so when there is nothing to search for") and the old handlers: the two lines are `No search types available` (rotor) and `No search settings have been selected` (PageDown), and this editor already SAYS the same words. What differed is where the keys work: the test sets the text to `""` (the last block goes, focus falls to the editor's text, tenth round) and presses the keys there; in the old editor every search command runs with `isNodeEnv: false` too (`keymap.tsx`: "Activate Search Dialog", "Search Next/Previous", "Next/Previous Search Type" never look at the environment; `goToMatch` goes "from the focused block, or else from the cursor"), here the keys were only handled when a block had the focus, so with the text focused nothing was said. So the difference was not the spoken line but the keys from the text.
- Here (`interact.ts` text branch, `search.ts`): in block mode, with the focus in the text, F3 / Mod-F open the dialog, PageDown / PageUp go to the next / previous match from the TEXT CURSOR (`find(forward, at)`: both kinds of search by position from the cursor, wrapping as before), Ctrl-F3 / Shift-Ctrl-F3 are the rotor; the key is kept from the browser (its Find) as there. A dialog opened from the text gives the focus back to the text on Escape or Close (the old react-modal returns to the element that had it), not to a block. Enter finds the first match after the cursor.
- Un-skipped: 1 ported (search: "says so when there is nothing to search for"). Tests: `spec/paste-and-unfocused-keys.test.ts` (3 more: the rotor words, PageDown/PageUp from the cursor in 3 languages, the dialog from the text), `e2e/nativekeys.e2e.ts` (3 more, real keys).
- The other half of difference 12, deleting the parameter list of a `define`: NOT fixed and not an editor difference. In the old tree `define` has the name and the parameter list as separate children, so `children()[1]` is the list and Delete leaves `(define (f ...) a)`. The Scheme table here reads the header `(f a b)` as one call block, so `children()[1]` is the body and the same keys leave `(define (f a b) ...)`. Matching it means changing the language table's `define` shape (name and parameters as slots of the define), which touches templates, search types, labels and the soak; left for the owner to decide. The ported test stays skipped, reclassified D (a language-table difference).

### 4b. Finding 13: the text cursor follows block focus (2026-11-17): looked at, NOT done

- Measured in the old editor (a throwaway jest test with the old test utils, not kept): after `setValue` of three lines the cursor is `0:0`; after pressing a block on line 3 it is `2:0`; after Space and Delete on it (text now two lines and a blank one) it is `1:0`, the start of the block that took the focus; after a press on the first block `0:0`; ArrowDown to the second block gives `1:0`. So in jsdom the cursor does sit at the focused block's start.
- Where it comes from I could not find: no code of the old `src` calls `setCursor` on activation (only the Insert Left/Right keys, the quarantine and the toggle do), and wrapping the CM5 document's `setSelection`, `setSelections` and `setCursor` showed no call, so it is CodeMirror 5's own reaction to the focus or the press inside its DOM (internals), which jsdom may not do as a browser does. Without a real-browser reading of the old editor (its Playwright page was not run) copying a jsdom artefact is not safe: moving the cursor also moves `scrollIntoView` in CodeMirror 6 and would fight auto-scroll and touch drags. The ported test (activation: "focus on the previous node when a top-level node is deleted") stays skipped, with its reason unchanged. A next session should look at the old page in Chromium first (`getCursor()` after a click and after arrow keys on a block).

### Results of the twelfth round (2026-11-17)

- Fixed: 1 (the dialogs' overlay click: a decision of the owner, not one of the twelve), difference 8 (paste beside a root and after the operator), difference 10 (native keys: Ctrl/Cmd-Enter was a real difference and is fixed; Ctrl/Cmd-X was never one), and the cause of difference 12's first half (the search keys from the text; the spoken lines were already the old ones). Not fixed: the second half of 12 (a `define`'s parameter list: a language-table shape), 11 (ids and `hash`, left alone), finding 13.
- **Of the twelve differences, 10 are now fixed (1 to 10)**, up from 8; 11 is left, and 12 is half done (its search part fixed, its `define` part a decision about the table). Finding 13 is open.
- Ported tests un-skipped: paste 3, undo-focus 2, keyboard-commands 2, search 1 = 8. Sample, jest, 476 tests (`ported-report.sh`):

| file (old tests)       | pass in the eleventh round | pass now  | skipped now |
| ---------------------- | -------------------------- | --------- | ----------- |
| activation (35)        | 30                         | 30        | 5           |
| keyboard-commands (43) | 37                         | 39        | 4           |
| paste (24)             | 11                         | 14        | 10          |
| interaction (22)       | 13                         | 13        | 9           |
| drop-targets (15)      | 6                          | 6         | 9           |
| undo-focus (16)        | 5                          | 7         | 9           |
| focus (9)              | 3                          | 3         | 6           |
| edit-errors (25)       | 15                         | 15        | 10          |
| comment (3)            | 0                          | 0         | 3           |
| search (26)            | 16                         | 17        | 9           |
| undo-matrix (258)      | 145                        | 145       | 113         |
| total (476)            | 281 (59%)                  | 289 (61%) | 187         |

- Checks: `CMB_SEEDS=800 CMB_BIGSEEDS=100 npx jest packages/cm6-blocks`: 1190 passed, 193 skipped, 0 failed (46 suites passed, 2 skipped whole); `tsc --noEmit -p packages/cm6-blocks` clean; Chromium suite (port 8177, started and stopped by the runner, nothing listening afterwards): 148 passed, 4 skipped, 0 failed (15 new: `dialogs` 6, `nativekeys` 9).
- Not done: difference 11; the `define` parameter-list shape; finding 13; the old "paste over a selection replaces it" and "cut takes the focused block" (documented D, not asked); the old editor's page was not run in a real browser for any of this round's rules (read from the code and the old tests; the cursor probe above is jsdom).

## Thirteenth round (2026-11-17)

The owner's words: "#11 - I don't mind using a hash. Is there a benefit to this, over and above using incremental ids? CHANGE: cut with nothing selected should beep. Address finding 13 and pasting over a selection. Then go ahead and do the reshaping. Report back on how many eligible CM5 tests can be moved over at this point (not routine or lambda, not react/redux specific)."
Order: 1 hash (difference 11), 2 cut with nothing selected, 3 finding 13, 4 paste over a selection, 5 the `define` reshaping, 6 the measurement. Each its own commit.

### 1. Difference 11: ids and `.hash` (2026-11-17)

- **What the old hash is** (`ast.ts` `get hash`, `nodeSpec.ts` `hash`, `utils.ts` `hashObject`): a lazily computed, cached 32-bit string hash (`hash = hash*31 + char`) of the stable string of `[type, [hash of each field in the spec's order: value fields by their value, list fields by each element's hash, node fields by the child's hash (a null child is the hash of null)], the comment's text]`. No positions and no ids, so it is a content hash. Who reads it: (1) `patchAst` indexes the OLD tree's nodes by hash and, for each new node, takes an old node with the same hash and gives the new node the old node's id (this is how ids and DOM identity survive the whole reparse: it is the old editor's way to find what stayed); (2) `areNodesEqualish` in `ToplevelBlock` (the React memo of a root: same hash, same comment and same selection state means no redraw); (3) `fakeAstEdits` copies a hash onto a cloned node (`_dangerouslySetHash`); (4) the drag-drop action finds the dropped node again in the new tree after the edit by `hash` (`actions.ts`); (5) tests: `ast-test` (equal text, equal hash; changed text, different hash), `nodeSpec-test`, and one line in `activation-test` (`getFocusedNode().hash` equals the next node's).
- **Is a hash better than incremental ids HERE? Honest answer.** Not for the editor: every use above is a way to find "which new node is the old one" after a whole reparse, and this design never has that question (an edit changes the one tree in place, identity is the node object and its path, ids are only labels for the DOM and the tests). So the benefit is test compatibility (`getFocusedNode().hash`, `ast-test`) and one genuinely new use, structural comparison of two nodes or two parses (for example "does this node read the same as a fresh parse's": the oracle now uses it). The cost: a walk of the node's subtree on the first ask after an edit (here a cache valid for one version of the document, so a change drops every cached hash at once and no cache can go stale; the first ask after an edit is O(size of the asked node), later asks O(1)), 32 to 53 bits that can collide (a collision only matters if someone treats equal hash as proof of equal content), and nothing when nobody asks.
- **Built**: `src/hash.ts`, `contentHash(node, version)`: 53-bit hash (cyrb53) of kind, keyword, brackets, modifier, data type, value, and for each slot its name, kind, glue, child count and the children's hashes in order; NOT offsets, NOT ids. Cached per node in a `WeakMap`, valid for `version`: the editor passes its document's text object, which CodeMirror 6 replaces on every change, so a changed node and all its ancestors (and, since the version is per document, also its untouched siblings) are computed again on the next ask, and a stale entry is impossible. It is a function, not a property of `BNode` (nodes are plain objects: a property would need a class or a getter on every node made, and costs memory when unused); the compat layer's `ASTNode.hash` calls it. Not on the Playwright side (`e2e/compat/helpers.ts` has no node objects, only the page).
- **Oracle**: `checkLezerEditor` now compares, for every node, the live node's hash (cached per document version, and filled before each edit by the fuzzers) with the hash of the fresh parse's node. Test `spec/hash-cut-paste-define.test.ts` (equal content at other places and with other ids is equal, different content is not, an edit gives the node and its root a new hash and another root keeps it, an edit back gives the first hash again; a fuzzer of 40 seeds x 20 steps in the three languages that fills the cache before every step and compares every root with a fresh parse).
- Ported tests un-skipped: none (the one test that reads `.hash` was passing only because both sides were `undefined`; it now compares real hashes).

### 2. Cut with nothing selected beeps (2026-11-17, owner's change)

- **Old** (`keymap.tsx`): Cut takes only `getOutermostSelectedNodes`; with none it says "Nothing selected" (no sound) and does nothing. **Copy**: "if no nodes are selected, do it on the focused node instead" (it takes `env.node`), no message. **Paste**: needs a focused block (`env`), no "nothing" case: with no block focused the key is the text's own paste.
- **Here, before**: cut took the focused block (documented D). **Now** (`interact.ts` `onCopy`): cut with no selected block says "Nothing selected" in the announcer, plays the BEEP event `cut-nothing` through the injectable `playSound` (new event in `sound.ts`, documented in its list), stops the browser's own cut (`preventDefault`), writes nothing to the clipboard, changes nothing in the text, makes no history entry, leaves the focus where it is. With a selection cut works as before. **Copy keeps the old rule** (takes the focused block, silent). Delete with nothing selected already said and beeped.
- Key table / help text: "Cut the selected blocks (none selected: says so and beeps)"; the header comment of `interact.ts` says the same. The activity log does not record a cut that cut nothing (its `skip` rule: no text on the clipboard), as before for any no-op.
- Tests: `spec/hash-cut-paste-define.test.ts` (3 languages: says, beeps, text/clipboard/history depth/focus unchanged, the browser's cut prevented; copy still takes the focused block and is silent; cut of a selection is silent). Tests that cut a focused block now select it first (`leftovers`, `move`, `e2e/move.e2e.ts`, which also checks the no-op with real keys). Un-skipped ported: paste "does nothing when nothing is selected" (1).

### 3. Finding 13: the text cursor follows block focus (2026-11-17): it does not; the old API says so

- **How I ran the old editor**: `cd packages/codemirror-blocks && npx webpack serve --config webpack/example.config.js --port 8190` (started by me in the background, stopped afterwards: nothing listens on 8190), and `npx playwright test -c packages/cm6-blocks/e2e/cm5-ref.config.ts cursor-probe` (the throwaway `e2e/cursor-probe.cm5.ts`, kept; the file name keeps the normal config from running it). Block mode is switched on, a four-line program is loaded, and after each step the probe prints `cmb.getCursor()` (the API's), the CodeMirror 5 instance's own `getCursor("anchor")` and `("head")` (`cmb.getCM()`), the focused node, the active element, the DOM selection and the scroll position.
- **Measured (real Chromium)**: the CodeMirror cursor (anchor and head) stays at `0:0` through a click on a block, ArrowDown / ArrowUp / ArrowRight / ArrowLeft, Space, Delete of the selected block, undo, redo, Home, `\`. It moves only when something sets it (my `setCursor({line: 3, ch: 1})` gave `3:0`: clamped to the line's end), and a block key after that moves the block focus from where it was, not from the cursor. The DOM selection is empty while a block has the focus (it is inside the edit box while a literal is edited). Nothing scrolls. **`cmb.getCursor()` (the API object's method) is the thing that follows the focus**: after the click on root 1 it says `1:0`, after ArrowDown `1:1`, after Delete (focus on the block that took over) `1:1`, after undo `1:3`.
- **The mechanism** (`CodeMirror-api.tsx`, "Restrict CM's getCursor() to block editor semantics"): `getCursor(where)` answers the focused node's `from` (when `where` is undefined or `"from"`) or `to` (`"to"`; any other `where` throws "not supported on a focused block") **when the redux store has a focused node and `document.activeElement.id` matches `block-node`**; otherwise it answers CodeMirror's own cursor. Nothing in the editor moves the text cursor on focus: not by arrow, not by mouse, not programmatically (`activateByNid` only focuses and scrolls the block). The reverse direction, the API's `setCursor(pos)`, ACTIVATES the node that contains `pos` (if any), then focuses CodeMirror and sets its cursor. Only the Insert Left / Right keys set the text cursor themselves (to the end or start of the block, then open the insertion box).
- **So the jsdom reading of round twelve was the API method, not a cursor**, and there is no editor behaviour to copy: the guard set the owner asked for (`scrollIntoView: false`, no history entry, no move during an auto-scroll or drag, never stealing focus) is not needed, because nothing is moved. Moving the text cursor with block focus in CodeMirror 6 would be a new behaviour, not parity, and it would touch what the old editor keeps still (selection, scroll, the focus of the block): I did NOT do it. The smallest faithful version is the API rule, and it lives where the old tests meet it, the compat layer: `getCursor(which)` answers the focused block's from / to while a block of this editor has the DOM focus and throws for head / anchor, and CodeMirror 6's cursor otherwise (`spec/compat/api.ts`).
- Not done on purpose: the compat `setCursor` (old: activate the containing block, then focus the text and set the cursor) is left as it was (sets the CodeMirror 6 selection).
- Un-skipped ported: activation "should focus on the previous node when a top-level node is deleted" (the test that round ten re-skipped for this; 1).

### 4. Paste over a selection (2026-11-17)

- **Old rule** (`keymap.tsx` `pasteHandler`, `state/actions.ts` `paste`, `ReplaceNodeTarget`, `edit_replace`): the decision looks at the FOCUSED block only. If its id is in the state's `selections` (a selected block's descendants are in it too, so a focused block inside a selected one counts) the paste is `ReplaceNodeTarget(focused block)`: that block's range, with its comment, is replaced by the clipboard's text as ONE edit (`ReplaceChildEdit` inside a parent, `ReplaceRootEdit` for a root), whatever `Shift` says (Paste Before replaces too). Other selected blocks are NOT touched (several selected: only the focused one is replaced), but the whole selection is cleared afterwards (`setSelectedNodeIds([])`). Focus afterwards: the new child (`findChild`) or, for a root, the node at or after the start (`getNodeAfterCur`). One `performEdits`, so one undo step. Nothing is announced. A clipboard that holds several blocks is plain text (`copy` joins with a space, a line break around commented ones), so it replaces the one block with several elements of its list; where that is not parsable (a one-block place) the edit is refused as a whole. An empty clipboard does nothing. If the focused block is not selected the ordinary paste after / before it happens and the selection is cleared.
- **Here**: `ed.replaceWithTexts(node, texts)` (`lezer-view.ts`) and the paste handler in `interact.ts`: when the focused block is selected (itself or through a selected ancestor: `renderer.isSelected`) the block and the comment that goes with it are replaced by the clipboard's text(s), one text change, one undo step, the first pasted block focused, the selection cleared, nothing announced, no sound. Several blocks copied together (this editor keeps them as a list in its clipboard memory) go in as separate elements of the block's list slot; a place for one block (a callee, a condition) refuses: `Cannot paste over this node.` and the `paste-refused` beep, nothing written. Not parsable text is written (as for every paste here, documented D), an empty clipboard does nothing. Only the focused block is replaced, the others stay (selected ones are cleared), as in the old editor.
- Difference found on the way and kept (documented): copy of several blocks joins them with a LINE BREAK here and with a space in the old editor (a line break only around commented ones); a line break is valid text in Python and JavaScript too. The two ported tests that pinned it carry the edited expectation.
- Tests: `spec/hash-cut-paste-define.test.ts` (7 cases in the three languages; several selected; focused block not selected; focused block inside a selected one; several blocks copied together into a list and into a one-block place; comment replaced with the block; empty clipboard), `e2e/move.e2e.ts` (3 languages, real keys: copy, select with Space, paste, undo). Un-skipped ported: paste 3 (the three "paste onto a selected node" tests) plus 2 that were `U` and are now documented-edit passes = 5 (paste file: 20 of 24 pass, 4 skipped: 1 D (unparsable text), 1 D (comment as its own block), 2 M (toolbar)).

### 5. The reshaping of the Scheme `define` (2026-11-17)

- **Old shapes** (`wescheme/src/parseNode.ts`, `ast.tsx`): `(define x 5)` is a VariableDefinition (`name`, `body`), `(define (f a b) body)` a FunctionDefinition (`name`, `params` (an IdentifierList: its own block, one identifier block for each parameter), `body`); the wrong arities and shapes (`(define)`, `(define x)`, `(define x 1 2)`, a header with a non-symbol, `(define () 1)`, a curried header) are not definitions in the old parser (they become other forms or errors).
- **Here now** (`lang-scheme.ts`, `lezer.ts`): `DefineForm` (kind `define`, label `value definition`: slots `name`, `value`), `DefineFunctionForm` (kind `define`, label `function definition`: slots `name` (the symbol), `params` (ONE block of kind `params`, label `arguments`, with one list slot `items` holding the identifiers), `body`). The header `(f a b)` (round or square brackets) is not a block: a new generic adapter feature, `BlockRow.split` (`DefineHeader`), spreads it into the define's candidates, its first child as the `name`, the rest wrapped in the `params` block, whose range runs from the first parameter to the end of the last (zero width at the end of the name for `(define (f) body)`: an empty list, as in the old tree), and `openList` says that an empty one is written right after that place with a space (`insertEmptyChange`). The kind rule gives `DefineFunctionForm` only when the header holds at least one thing and only symbols; every other shape and arity stays a call to `define` (unknown, as before: `(define)`, `(define x)`, `(define x 1 2)`, `(define (f 1) x)`, `(define () 1)`, `(define 5 6)`, `(define ((f a) b) c)`: tested). Comments inside a header go into the `items` list as comment blocks, as in a call's arguments.
- **Spoken words** (old golden file `spoken-text.golden.txt`): `x: value definition`; `area: function definition with 2 arguments: w and h`; the `params` block says `2 arguments: w and h` (the old `identifierList`); with none, `g: function definition with 0 arguments` (the old text ends with a stray `: `; here it is dropped). The template engine got `${slot.describe}` (what a child says of itself) and `${slot.and}` (the old "a, b and c" list), and a trailing `: ` is cut. Search types (block types of the search dialog) are the labels: `value definition`, `function definition`, `arguments`.
- **Look** (`style.css`): the `define` grid has a column for the parameters; `define (` is in the strip, then the name pill, then the parameters (gap, pill, gap...), then `)`, the body or value underneath, as before; rules for the old call-shaped header are kept only for `lambda`. Screenshots retaken (`e2e/scheme-look.e2e.ts`): `scheme-large-cm6.png` and the states are pixel-identical to before; `scheme-cm6.png` differs by the pixels of the parameters' pills only; against `scheme-cm5.png` the define rows read the same as in the seventh round (`define ( area ⬚ r ⬚ )`, `define ( grade ⬚ score ⬚ )`, the black strip, the grey frame); what still differs is what differed then (fonts, the toolbar and the page chrome, a pixel or two of the gaps' margins).
- **Templates**: the toolbar's `function` template is the same text, `(define (${name} ${param}) ${body})`, and now makes the new shape (a hole for the name, a block with one hole for the parameter, one for the body; tested). The hand-written `src/wescheme.ts` (the model tests' language, no Lezer) was left as it is: its `define` still has the header as a call; the one test that compares the two (`lezer.test.ts`, "against the hand-written wescheme") lists this as a difference.
- **Oracles**: the render oracle, the model oracles and the fuzzers clean at 800 seeds (`CMB_SEEDS=800 CMB_BIGSEEDS=100`: 1221 passed, 185 skipped, 0 failed). The Scheme corpus re-run (`CMB_CORPUS=full CMB_STEP=round13`, `cm6-direct-tree/corpus-results.json`): the first run showed Scheme coverage down from 100 to 96.3 percent real (the 87 headers' brackets counted as drawn by no block: a measure artefact, `corpus-lib.ts` now counts the header as enclosed by the define); after that **identical to round 5: 11 repository files, 1931 lines, 100 percent real, 339 of 339 statements fully; 582 test literals, 99.8 percent real, 788 of 791; 220 + 600 random edits, 0 oracle failures**.
- Tests: `spec/hash-cut-paste-define.test.ts` (6: the tree of each shape, the wrong shapes, the words, the block types, insert into an empty and a non-empty parameter list / remove all / delete the list / the name / the body / undo with the oracle after each, the function template), `describe.test.ts` and the two snapshots of `lezer.test.ts` changed to the new shape. Un-skipped ported: keyboard-commands "can be a parameter list, which leaves a placeholder" (the difference-12 test; it passes unchanged, the deletion leaves `(define (f ...) a)` as in the old editor).

### 6. THE MEASUREMENT: how many eligible CM5 tests can move over (2026-11-17)

**Eligible** = jest and Playwright tests of the existing editor that are not LANGUAGE (lambda, routine, example, the WeScheme parser, nodes, primitives and printer tests), not INTERNAL (React, Redux, `patchAst`, the old node classes, `defineNode`...) and not HARNESS (soak, field replay, golden files, the old fuzzer): the classes SAME, CHANGED and MISSING of the ninth round: **735 jest tests in 29 files and 135 Playwright tests in 21 files = 870**. Not eligible, for the record: jest 1372 (LANGUAGE 611, INTERNAL 624, HARNESS 137), Playwright 31 (LANGUAGE 8, INTERNAL 6, HARNESS 17).

**How it was measured (not estimated).** Every eligible file was copied into `spec/ported/` or `e2e/ported/` with only its imports changed (`scripts/port-test.py`; for Playwright a `sed` of the helper import), the compat layer extended where cheap (this round: the selection family `setSelections`, `getSelections`, `getSelection`, `addSelection`, `replaceSelection(s)`, `listSelections` with the old block-aware rules; `getNodeByIdOrThrow`; `getCM().getCursor`; the old API's `getCursor`; stubs that throw "not in the compat layer" for what old tests import from the old internals, `spec/compat/internals.ts`, `codemirror.ts`; the Playwright drag helpers; the clipboard permission), and each file run: jest 25 files run here (`npx jest packages/cm6-blocks/spec/ported`: 346 pass, 335 skipped, 0 fail), Playwright 21 files (`npx playwright test -c packages/cm6-blocks/e2e/playwright.config.ts ported`: 29 pass, 106 `fixme`, 0 fail). Every skip carries `// SKIPPED (class): reason` (jest) or a `FIXME` set with class and reason at the end of the file (Playwright). Classes: U undocumented difference (a finding) or not yet examined further, M feature not built, D documented difference that an edited expectation cannot fix, I cannot run (the test needs the old internals or a React render, which cannot be imported here). Tools: `scripts/ported-auto.py` and `scripts/ported-auto-e2e.py` assign the class from the failure message; I then grouped and re-labelled by hand (edit box is an input: D; top-level typing, lifecycle, error notice: M; drop targets are gaps: D). A U that says "not yet examined" is an honest "fails, cause not looked at"; the counts can only move between U and the other classes, never into "passes". Not ported (cannot run: they render the old React components, and React may not be imported here): `lifecycle` 24, `PrimitiveList` 11, `ToggleEditor` 6, `Toolbar` 9, `TrashCan` 4 (54 tests; the feature behind each is missing). `entry-point` ran 9 of its 12 (3 are generated from the old API module's method list and cannot be).

Documented edits (the only edits besides skips): labels `f expression` to `call to f ` and `g,` to `symbol g` (second round D), `getNodeLabeled` regexes, `fireEvent.keyUp` to `keyDown` and block types (eighth round), the two paste tests that pin "joined by a space" (a line break here), the drag preview's class and `.blocks-functionApp`.

Jest (735 tests), by class; columns: unchanged | after a documented edit | blocked by an undocumented difference | blocked by a missing feature | blocked by a documented difference | cannot run:

| class    | files  | tests   | unchanged | after edit | undocumented | feature missing | documented | cannot run                       |
| -------- | ------ | ------- | --------- | ---------- | ------------ | --------------- | ---------- | -------------------------------- |
| SAME     | 5      | 362     | 214       | 17         | 4            | 107             | 17         | 3                                |
| CHANGED  | 8      | 170     | 51        | 18         | 5            | 19              | 53         | 24                               |
| MISSING  | 16     | 203     | 46        | 0          | 14           | 52              | 8          | 83 (54 React + 29 old internals) |
| **jest** | **29** | **735** | **311**   | **35**     | **23**       | **178**         | **78**     | **110**                          |

Playwright (135 tests):

| class          | files  | tests   | unchanged | after edit | undocumented | feature missing | documented | cannot run |
| -------------- | ------ | ------- | --------- | ---------- | ------------ | --------------- | ---------- | ---------- |
| SAME           | 10     | 81      | 8         | 14         | 3            | 36              | 14         | 6          |
| CHANGED        | 4      | 27      | 1         | 6          | 0            | 3               | 17         | 0          |
| MISSING        | 7      | 27      | 0         | 0          | 0            | 27              | 0          | 0          |
| **Playwright** | **21** | **135** | **9**     | **20**     | **3**        | **66**          | **31**     | **6**      |

Total eligible 870 (50 files): **movable now 375 = 43.1 percent** (jest 346 of 735 = 47.1 percent; Playwright 29 of 135 = 21.5 percent); of those 375, 320 pass as they are and 55 after a documented expectation edit. Last round's estimate for jest was 286 of 735 (39 percent); the measure is higher (346) mostly because the 14 new files and the round's fixes moved tests that were guessed as blocked.

**Missing features, ranked by tests blocked (jest + Playwright, approximate where a test needs two features):**

1. The undo matrix's variants (drop onto a node or onto whitespace, the trash can, the toolbar, top-level typing): 97 jest + 28 Playwright = 125.
2. The text/blocks toggle, text mode, lifecycle and the morph: `lifecycle` 24, `ToggleEditor` 6, `edge-cases` 10, Playwright `morph` 7, `motion-sequences` 3, `reduced-motion` 2, `mode-switch` 1 = 53.
3. The toolbar of primitives and its search: `toolbar-drag` 8, `drop-targets` 8, `interaction` 7, `Toolbar` 9, `PrimitiveList` 11, `paste` 2, Playwright `toolbar-drag` 2 = 47 (not counting the matrix's share).
4. Typing and pasting at the top level (the quarantine): `toplevel-input` 14, `undo-focus` 4, `activation` 2, Playwright `typing` 6, `touch` part = 26+.
5. The CM5 passthrough API (`markText` 14, the entry point and its options 9, the rest of the selection API (`extendSelection*`), `getHistory`, `getLineHandle`, `runMode`): about 30.
6. The summary read on first opening (10), the error notice (6), the trash can (`TrashCan` 4, Playwright 6 + part of `touch`): 26.

**Undocumented differences, by tests blocked (all are "fails, cause not examined beyond the first message", listed so that the next round can look):** the CM5 API passthrough semantics in `api` (5: `setCursor` activating the containing block, `replaceRange` validation, `replaceSelection` text checks, `somethingSelected`), `api-edit-focus` (3: a change from outside while a block has focus), `new-blocks` (3), Playwright `collapse-all-focus` (3: after Collapse All the focus is inside an input), `focus` (2), `undo-focus` (2: old focus rules after undo), `activation` (2), and one each in `api-selection`, `entry-point`, `summary`, `undo-redo`, `keyboard-commands` (the help dialog's own names), `search`. 26 tests in all. The documented class (78 + 31) is the larger blocker: the edit box is an input (about 15 tests: `edit-literal`, `insert-beside-root`, `new-blocks`, `api-edit-focus`, `moved-blocks`), drops go on gaps (about 25: `drag`, `drop-target-scroll`), a comment is its own block (about 17: `edit-comment`, `comment-popup`), spoken words are the table's (42 `nodes` tests).

**What would raise the number most per unit of work:** (a) a compat helper that stands in for the old drop targets and the edit box's `contenteditable` (query `.blocks-gap`, make the box answer `[contenteditable=true]`, or a documented-edit pass over about 40 tests): +40 to +60; (b) examine the 26 undocumented fails (a day, half of them probably documented differences or small fixes): +15; (c) the top-level typing test helpers (`typeChar`, `pasteAtCursor` over an insertion box here): +30; (d) the CM5 passthroughs `extendSelection*`, `getHistory`, `markText` over decorations: +25; (e) a toolbar helper over the templates: +25 and, with the matrix variants, +60. The text/blocks mode switch is the biggest feature gap (53) and also the biggest piece of design: not cheap.

Left out of the compat layer on purpose: `markText`, `findMarks`, `getAllMarks`, `getLineHandle`, `getHistory`, `setHistory`, `setBookmark` with a widget, `extendSelection*`, `runMode`, `scrollTo`, `setSize` (no clean mapping, or no feature behind them): each still throws "not in the compat layer".

### Final checks of the thirteenth round

- `CMB_SEEDS=800 CMB_BIGSEEDS=100 npx jest packages/cm6-blocks`: 1276 passed, 341 skipped (the ported files' marked skips), 0 failed; `tsc --noEmit -p packages/cm6-blocks` clean; the whole Chromium suite (port 8177, started and stopped by the runner): 175 passed, 106 skipped (the `fixme` of the ported Playwright files), 0 failed. The old editor's page on 8190 was started for step 3 and stopped; nothing listens on either port.
- Not done: the CM5 passthroughs left out of the compat layer (see the end of step 6); the 26 undocumented fails are not examined beyond their first message; the old `src/wescheme.ts` still has the call-shaped define header.

## Fourteenth round (2026-11-17)

The owner's words: "Go ahead and diagnose those failures. The codemirror5 API should not be expected to pass -- on this branch, we want to implement the applicable portions of the CM6 API." Later the same day the owner decided: **CM6 extension API: not built, by the owner's decision (2026-11-17).** Step 3 (`blocks()`, fields, commands, keymap, compartment, facets) was not started; nothing of it exists in the tree.

### 1. Diagnosis of the 26 undocumented (class U) failures

Re-running them showed that 4 passed already (stale skips from the fixes of rounds 12 and 13). Verdicts: a = real gap fixed, b = deliberate or old accident (D), c = flaw in the port or compat layer, d = CM5 API (now class N).

| test                                                                                            | old editor                                                                           | this one                                                                                                                          | verdict | action                                                                                                                                                                           |
| ----------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------- | ------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| search: says so when there is nothing to search for                                             | two lines                                                                            | passes now                                                                                                                        | stale   | un-skipped                                                                                                                                                                       |
| undo-focus: undo puts focus back on the block that had it; redo goes to the inserted block (2)  | focus restored                                                                       | pass now (round 12 fix)                                                                                                           | stale   | un-skipped                                                                                                                                                                       |
| new-blocks: Ctrl-] jumps to the right of a top-level node                                       | Insert Right also sets the text cursor to the block's end (Insert Left to its start) | did not move the text cursor                                                                                                      | a       | `siblingBox` in interact.ts sets the cursor; un-skipped                                                                                                                          |
| nodes: draws the parts of a block inside it                                                     | `.blocks-cond-table`, `.blocks-cond-row`                                             | `.blocks-cond`, `.blocks-clause`                                                                                                  | b       | expectation edited to this editor's classes, passes                                                                                                                              |
| focus: tab to the editor activates node 0                                                       | ids count from 0 per parse                                                           | ids are a global counter                                                                                                          | b       | D, ids are labels                                                                                                                                                                |
| keyboard-commands: help dialog names                                                            | old command names                                                                    | key table's descriptions                                                                                                          | b       | D                                                                                                                                                                                |
| activation (2), focus (1): edit box text / focus                                                | contenteditable                                                                      | input                                                                                                                             | b       | reclassified D (it was the known edit-box difference)                                                                                                                            |
| summary: said once, not again after switching modes                                             | said when a program is first drawn, including a load through the API after mount     | said at construction or when block mode is switched on with content; text a host sets into an empty editor later is not announced | b       | D, written next to the skip                                                                                                                                                      |
| new-blocks: required blanks cannot be deleted                                                   | `()` gets an invented blank callee                                                   | `()` is an empty call, no blank                                                                                                   | b       | D                                                                                                                                                                                |
| undo-redo: undo/redo from an active block (#315)                                                | Enter with focus in the text inserts a line break                                    | jsdom keydown has no default action, and focus is not in the text after the cut                                                   | c       | still skipped, class c written in the reason; needs a compat step that types the browser default (tried once, not enough)                                                        |
| new-blocks setBlockMode(false), api-edit-focus (3), api-selection (1), api (5), entry-point (1) | CM5 API methods                                                                      | different interface                                                                                                               | d       | class N (below)                                                                                                                                                                  |
| Playwright collapse-all-focus (3)                                                               | focus on a root after Collapse All                                                   | the old note says focus lands in an input; NOT re-examined                                                                        | open    | could not run Chromium this round (port 8177 is held by an esbuild dev server of the owner's main checkout, pid 69123, started 13:00; not mine, not stopped). Stays skipped as U |

Counts: 26 tests = 4 stale (un-skipped), 1 a (fixed, un-skipped), 1 nodes edited (b, passes), 7 b (D), 1 c, 9 d (N), 3 open (Playwright). The old U list also contained the activation/focus edit-box tests counted in the b row.

### 2. The CodeMirror 5 API is out of scope: class N

Skips of `api`, `api-edit-focus`, `api-selection`, `entry-point`, `markText` and the `setBlockMode` test of `new-blocks` that were U, M or I are class N with the reason "CM5 API, out of scope on this branch" (jest: 39 tests; `entry-point` also has 3 that could not be ported, so 42). No behavioural test was added to replace them (the behaviours that matter, focus kept across an edit, are covered by `undo-focus`, `move` and the fuzzers). Playwright: `focus-dropped` (calls `getCM()`) is also N in kind; its FIXME text still says I.

Eligible tests recomputed: 870 - 42 = **828**. Movable now: jest 347 + Playwright 29 = **376, 45.4 percent** (jest 347 of 693 = 50.1 percent). Remaining blockers, ranked: (1) undo-matrix variants (drop on a node, trash can, toolbar, top-level typing) about 125; (2) text/blocks mode and lifecycle about 53 (edge-cases, ToggleEditor, morph); (3) the toolbar of primitives about 47; (4) typing and pasting at the top level about 26; (5) the edit box being an input and comments being blocks (documented D, about 60); (6) summary on first opening, error notice, trash can about 26.

The compat layer's CM5 passthroughs (`setValue`, `getValue`, `replaceRange`, selection family, ...) were left in place: the other ported tests still use them for setup.

### Checks

Jest `npx jest packages/cm6-blocks` at default seeds: 1277 passed, 340 skipped, 0 failed. Chromium suite: not run (see above).

### Fourteenth round: the two documented differences, unblocked in the compat layer

- Edit box (input, not contenteditable): `insertText` now replaces the selected part of the input (the box opens with its text selected); `setEditableText` already handled inputs. Ten tests un-skipped (activation, focus, new-blocks, api-edit-focus, edge-cases); their contenteditable/textContent expectations became `isNodeEditable`/`toHaveValue`/`input.blocks-edit` checks, each marked `// edited:`. One (Ctrl-] in the first arg position of `(+)`) stays skipped as U: no insertion opens there.
- Drop targets: `dropTargets(within?)` in `spec/compat/dnd.ts` maps the old `.blocks-drop-target` elements to `.blocks-gap` in document order. The old over-class `blocks-over-target` is `blocks-drop-target` here (`// edited:`); tests that start a drag and do not finish it now call `cancel()`. Seven un-skipped in `drag.test.ts`. The saved-collapsed-state drop stays skipped (U: the dropped root arrives expanded). Drops onto a non-blank node, the drag preview, the trash can and whitespace stay skipped (D/M).
- Ported jest: 347 passed, 334 skipped before; 364 passed, 317 skipped after (+17). Far fewer than the ~40 measured: the rest of the "D" skips also need a node drop, a toolbar or a trash can.
- Movable: 376 + 17 = 393 of 828 eligible = **47.5 percent**.

## Sixteenth round

- A. A drop on a block inside a top-level block replaces it (`targetAt` returns `{ blank: hit }` for any non-root block that is not the dragged one or inside it; `moveNodes` already replaced a hole). A top-level block takes drops at its edges only (as the old editor refuses a drop on a root). Templates dropped on a block replace it too (`insertTemplateAt`; a statement template still only goes where statements do). The dropped block takes focus, not its nth child (D). 1 ported test + 16 undo-matrix tests un-skipped.
- B. Trash can: any element with the class `TrashCan` (outside the editor; the demo has one, the compat fixture too) is a drop target in the pointer layer (mouse, touch, auto-scroll use the same `targetAt`). A block dragged onto it is removed with its comments, one undo step; a template dropped there does nothing. 16 undo-matrix variants + 1 drag test un-skipped; the e2e `trashCan(page)` locator now finds the demo's element (browser tests not run this round). The test in undo-focus about a block inside a collapsed block stays skipped (D, not drawn).
- C. Toolbar of primitives (test side): compat `toolbarPrimitive(name)` makes a `.Primitive` button that starts a template drag (the template is the name as a symbol, added to the Scheme table for the test; the edit box a dropped template opens is closed with Escape). 16 undo-matrix variants, 3 drop-targets and 3 toolbar-drag tests un-skipped. STOPPED: the search box, keyboard navigation in the toolbar, copying a primitive, and "click a primitive" are a real toolbar (about 12 tests) and need a design decision (a page makes the toolbar here).
- D1. Top-level typing (the old "quarantine", about 26 tests). Old: text typed at the top level (not in a block) is held in a pending buffer and shown as a ghost until it parses to whole blocks; unparseable text stays out of the AST and out of undo. Options: (a) as the old one: a pending widget that holds text until the parse is clean; (b) let it into the document at once and show it as an error block (this editor already draws broken text, so it needs nothing new; undo steps become per keystroke group); (c) type only into an input box at the top level (the edit box) and commit on Enter. Recommended: (b) plus grouping typed runs into one undo step (isolateHistory after a pause); cost about one day; frees at most 26 tests, but those that check "nothing changes until it parses" (about 10) stay D under (b).
- D2. Text/blocks toggle and morph (about 53 tests). Old: `setBlockMode` swaps between plain CodeMirror and the block rendering, keeps the text, morphs the selection and focus, clears history, and fires lifecycle events. Here `setBlockMode` already exists (lezer-view) and clears history; what is missing is the old lifecycle (events on switch, `toggle` button, announcements) and cursor/selection mapping. Options: (a) port the old lifecycle events as they are; (b) keep the existing switch, add the selection/cursor mapping and a `blocks:toggle` event, mark the CM5-specific lifecycle tests D; (c) never morph (a reload). Recommended: (b); cost about half a day; frees about 30 of the 53 (the rest test CM5 internals).
- Result: ported jest 421 passed, 260 skipped (was 364 and 317: +57). Movable: 393 + 57 = 450 of 828 eligible = **54.3 percent** (jest only; Playwright not re-run).

## Seventeenth round: what blocks the remaining old tests

Live run (`scripts/ported-blockers.py`, per-test list in `e2e/ported-blockers.csv`). Dependency = the first that applies; "anywhere" counts every test whose reason text also names it (keyword match: an upper bound).

**Regression found first.** `demo/index.html` has been an empty file since f0aed306 (the trash-can commit): the demo page never creates `window.demo`, so every e2e test that is not skipped fails (30 of 135 in `e2e/ported`; the unported `click` e2e fails the same way). Restore it from f0aed306^ (1835 bytes) and re-add the TrashCan element. I did not touch it (outside this task), so the 30 Playwright tests that are not skipped could not be measured: assume they are the 29 "movable" of the thirteenth round, which cannot be confirmed until the page is fixed.

| dependency                                      | jest | Playwright | total | anywhere | what it takes                                                                                                           |
| ----------------------------------------------- | ---- | ---------- | ----- | -------- | ----------------------------------------------------------------------------------------------------------------------- |
| TOPLEVEL-TYPING                                 | 52   | 34         | 86    | 86       | typing and pasting at the top level: the quarantine (options D1)                                                        |
| WHITESPACE-DROP                                 | 36   | 17         | 53    | 91       | drop onto bare whitespace, and onto a non-value block as target                                                         |
| REAL-TOOLBAR                                    | 21   | 2          | 23    | 51       | toolbar of primitives with search, keyboard, copy, click (options D2)                                                   |
| OTHER                                           | 10   | 10         | 20    | 20       | clearHistory cannot drop CM6 history steps; CM5 `replaceRange` origin; collapsed state across a move; trash can; search |
| SPOKEN-LABELS                                   | 28   | 0          | 28    | 49       | labels from the language table: expectations need rewording or a label field                                            |
| MODE-TOGGLE                                     | 5    | 13         | 18    | 28       | text/blocks toggle, morph, lifecycle events                                                                             |
| COMMENT-AS-BLOCK                                | 2    | 16         | 18    | 19       | comment popup and edit rules for comments that are blocks                                                               |
| EDIT-BOX-DOM                                    | 6    | 7          | 13    | 13       | the edit box is an input, tests read a contenteditable                                                                  |
| FOCUS-RULE                                      | 11   | 0          | 11    | 14       | documented focus differences (A3 etc.): decide to match the old rule or rewrite                                         |
| SUMMARY-ERROR                                   | 7    | 0          | 7     | 19       | first-open summary, error notice                                                                                        |
| UNDOCUMENTED                                    | 1    | 0          | 1     | 1        | one drag test, not understood                                                                                           |
| (excluded: N 39 jest, I 42 jest + 6 Playwright) |      |            |       |          | CM5 API / internals: not eligible                                                                                       |

Skipped and eligible: 179 jest + 99 Playwright = 278 (jest passes 421, 0 confirmed Playwright passes).

**Share.** Jest: 421 passed of 421 + 179 = 600 eligible, 70.2 percent. The notes' 693 does not agree with the live count (93 fewer; the unported eligible files or a moved class are the likely gap: not chased). Playwright: 99 skipped + 30 un-runnable = 129 against the notes' 135 (6 apart, the six I-class skips); movable cannot be stated until index.html is restored (30 of 129, 23 percent, if all pass).

**Decisions.** (1) TOPLEVEL-TYPING frees the most: 86 tests (jest 52, Playwright 34), the same 86 counting it anywhere. (2) WHITESPACE-DROP is second: 53 as the first listed dependency, up to 91 counting every mention; REAL-TOOLBAR is third (23, up to 51), and SPOKEN-LABELS (28, up to 49) is the cheapest by cost since it is mostly rewording.

## Next major todo: top-level typing, option (a) (decided 2026-11-18, not started)

The owner chose option (a) of D1 (sixteenth round): text typed at the top level,
outside any block, is held in a pending buffer, shown as a ghost, until it
parses to whole blocks; text that does not parse stays out of the tree and out
of undo. This is the old editor's "quarantine". It was chosen over (b) (let the
text in at once as an error block) even though (b) is cheaper, so that this
editor keeps the old behaviour and the tests that say "nothing changes until it
parses" can move over (about 10 of them were going to stay documented
differences under (b)).

- Why it is the next todo: it blocks 86 eligible old tests, the largest group
  (52 jest + 34 Playwright; see the seventeenth round's table and
  `packages/cm6-blocks/e2e/ported-blockers.csv`), including many undo-matrix
  variants.
- What it touches: a pending-text state that must stay right through undo and
  redo, reconcile, focus restore, search, auto-scroll, touch, and the activity
  log (a pending run is not yet an edit); the old editor's rules are in
  `packages/codemirror-blocks/src` (search for the pending/quarantine code and
  `spec/` tests named for top-level typing) and are to be read first.
- Not started: the owner could not spare the tokens that day.

## Eighteenth round: top-level typing

- Step 0, the old editor (read from `packages/codemirror-blocks/src`). Edit box (`components/NodeEditable.tsx`): checked at commit only (Enter blurs the box, blur commits); nothing is checked while typing. A commit that does not parse: `insert` -> `performEdits` returns `err(exception)`; nothing is written (no change, no history); the box stays open, is re-selected (focus stays), `console.error` logs the exception, `setErrorId` adds the class `blocks-error` (less: `.blocks-error` red border, background `#fdd`). There is NO `title`, NO `aria-invalid`, no announcement and no sound for the failure: the owner's title text is new here. The error clears (`clearError`) on a good commit or Escape/Alt-Q (Escape restores the text and closes); it is not cleared by typing. An empty or unchanged value on blur just closes.
- Quarantine (`ui/BlockEditor.tsx` `handleTopLevelKeyPress/Paste`, `state/reducers` `quarantine {from,to,value}`, `ui/ToplevelBlockEditable.tsx`): a keypress that is not ctrl/meta and not whitespace (`\s`), with the text cursor in the editor (the CM5 input, i.e. not on a block), is prevented and starts a quarantine at the selection range holding that character; a paste does the same with the pasted text (held in the box, NOT committed at once; an empty paste does nothing). The pending box is the same `NodeEditable` (class `quarantine blocks-editing`), tab-index -1, placed as a bookmark replacing from..to. Enter or blur commits through `insert(OverwriteTarget)`: several forms are fine ("1 2" gives two blocks), a failure is the same red box that stays open. Escape/Alt-Q discards. Insert Left/Right on a top-level block open an empty quarantine beside it. Undo only ever sees the commit (one `performEdits`). Specs: `spec/toplevel-input-test.ts`.
- Mapping here: Lezer never throws. "Does not parse" = the text with the edit applied has an error node (kind "error" or a Lezer error) inside the edited range or inside the top-level form containing it, that the text before the edit did not have there. The message comes from an optional language rule `explain`, with the generic fallback `Unexpected "<token>" at line L, column C`, or `Unexpected end of the text: a bracket or a quote may be missing` at the end of the text. Unlike the old editor, the red clears when the text is edited again, the `title` holds the message, and `aria-invalid` and the announcer carry it (owner's decision).
- Step 1 done. `src/explain.ts` (`refusal`, `explainError`, `place`): an edit is refused when the touched top-level forms hold more error nodes after it than before. The optional table rule `explain` (Scheme: names the unbalanced bracket or quote) and the generic fallbacks are as defined above. The leaf box, the Cmd/Ctrl-Enter box and the insertion boxes (Ctrl-], Ctrl-[, gap click) check at Enter and at blur (checked at commit only, as in the old editor; the red clears at the next input event); a refusal writes nothing, keeps the box open and focused, adds `blocks-error` (red border, `#fdd`), `title`, `aria-invalid`, and says the message. The comment box is not checked (comments take any text). Tests that relied on "unparseable text is accepted and shown as an error block" were rewritten as refusals: editall ("text that does not parse ..."), follow ("text that does not parse ..."), interact ("Enter with text that does not parse ..."). New: spec/refuse.test.ts (3 languages + messages), e2e/typing.e2e.ts.
- Step 2 done. In block mode a transaction filter (lezer-view `blockExtension`) catches `input.type` / `input.paste` that insert non-whitespace text with no block under the change (a block is "under" it when the range overlaps it or the cursor is strictly inside it; the edges of a block and the whitespace between blocks are the top level; a typed whitespace goes through) and cancels it. The text goes to `ed.topLevelInput` (set by interact.ts), which opens a pending box in a CM widget (`ed.pendingHost`, class `blocks-pending`, mapped through changes) with the same box rules as step 1 (Enter and blur commit as ONE `insertText` into the roots slot at the roots-before-the-cursor index, so the language's separators apply and the new block takes focus; unparseable text stays red; Escape discards; a pasted text is held, not committed at once; multi-line text gets a textarea). Difference: the block goes after the root before the cursor, not exactly at the cursor, when blank lines lie between. Tests: spec/toplevel.test.ts (3 languages), e2e/typing.e2e.ts (real typing, 3 languages).
- Step 3 done. Compat: `typeChar` / `pasteAtCursor` (spec/compat/gestures.ts) and `keyPress` of one character on the text editor itself (test-utils `typeAtCursor`) dispatch a typing/pasting transaction at the cursor and call `ed.flushTopLevel()` (opens the pending box now, not in a microtask). A drag now commits an open box first (`begin` calls `open.commit()`): "what was typed is written first, then the drop". Un-skipped: jest 24 undo-matrix variants (the two "top level" variants of `SKIPPED_VARIANTS` are gone, only "onto whitespace" stays), 14 toplevel-input, 1 activation, 1 undo-focus, 1 interaction, 3 edge-cases (dragging while a box is open; the test's `contenteditable` check reads `.blocks-edit`); Playwright: 5 of ported/typing (the old "typing over a selected block replaces it" passes too), the two top-level matrix variants "changes the document" etc. STILL SKIPPED: the matrix "typing/pasting at the top level › is undone/redone by the keyboard" (2 undone: `undoAll` goes past the page's own first program, as the literal-edit and insert variants do), undo-focus e2e "undo goes back to the first block ... typed one" (label "9, a number" vs "number 9": SPOKEN-LABELS), typing e2e "clicking elsewhere ... keeps the text" (counts contenteditable boxes: EDIT-BOX-DOM).
- New table (`scripts/ported-blockers.py`; jest 472 passed, Playwright 34 passed). TOPLEVEL-TYPING is now 36 (8 jest + 28 Playwright), but those are keyword matches: the 28 are matrix variants whose skip reason names "top-level typing" in a list, and the 8 are edge-cases tests whose reason names the quarantine; none of them waits for top-level typing any more (their real blocker is another dependency: drag onto a node/whitespace, toolbar, mode toggle).

| dependency                              | jest | Playwright | total |
| --------------------------------------- | ---- | ---------- | ----- |
| WHITESPACE-DROP                         | 36   | 17         | 53    |
| TOPLEVEL-TYPING (stale keyword matches) | 8    | 28         | 36    |
| SPOKEN-LABELS                           | 28   | 0          | 28    |
| REAL-TOOLBAR                            | 21   | 2          | 23    |
| OTHER                                   | 10   | 11         | 21    |
| MODE-TOGGLE                             | 5    | 13         | 18    |
| COMMENT-AS-BLOCK                        | 2    | 16         | 18    |
| EDIT-BOX-DOM                            | 6    | 8          | 14    |
| FOCUS-RULE                              | 11   | 0          | 11    |
| SUMMARY-ERROR                           | 7    | 0          | 7     |
| UNDOCUMENTED                            | 1    | 0          | 1     |

Movable share: jest 472 of 607 eligible = **77.8 percent** (was 70.2); Playwright 34 of 129 = **26.4 percent** (was 23, with the demo page restored).

## Nineteenth round: every portable test is ported

Step by step (commits on `experiment/cm6-next`):

1. **Sweep.** `packages/cm6-blocks/scripts/unskip-sweep.py` removed every skip marker of `spec/ported` and `e2e/ported` (242 markers: 143 jest `it.skip`/`describe.skip`/`SKIPPED_VARIANTS` and 90 entries of the Playwright FIXME sets plus 9 single or file-wide `test.fixme`), ran all the ported files once (jest; Playwright on `CMB6_PORT=8277` with a 20 s timeout), and put the skip back, with the first error line as a comment, for every test that failed. **21 were stale** (12 jest, 9 Playwright; earlier rounds had fixed them) and stay un-skipped. `scripts/unskip-one.py` does the same for one test by title (used in step 3).
2. **Files not yet ported.** Every eligible old file already had a counterpart in `spec/ported` or `e2e/ported` (the Playwright files left out are language or harness: drop-target-lambda, routine, script-tags, random). The React-rendered ones cannot run as written; `spec/counterparts.test.ts` (29 tests, 3 languages) tests their BEHAVIOUR against this editor: lifecycle-test (mode switch keeps the program, blocks only in block mode, text-mode edits show as blocks afterwards, 20 round trips do not drift, edit/undo/delete after a round trip, two editors do not share nodes and edit independently, destroy removes the editor), ToggleEditor-test (the state the switch shows), Toolbar-test and PrimitiveList-test (the language's templates are listed once each, in order, and each inserts and leaves a consistent document), TrashCan-test (e2e/ported/trash-can, earlier). **No counterpart (feature missing):** lifecycle mount options (collapseAll, incrementalRendering: not built), pretty-printing (language), ToggleEditor's parse-failure dialogs and button text (page), Toolbar's search box, selection toggling and up/down navigation, PrimitiveList groups, copy of a primitive's literal, search count and focus moves (the toolbar here is a page of templates without search).
3. **Rewrites of documented-difference skips (31 tests, each marked `// edited: <reason>`).** edit-errors (the edit box stays open and red with the parser's message: 4; `replaceRange` of text that does not parse is applied: 1), search (block types `symbol` for the old `literal`, PageDown from no focus, Escape gives focus back to the block that had it: 7), focus after a delete (same index, second round A3: focus 2, undo-focus 4 plus 1 collapsed), `nth child` focus after a drop, the drag picture's class, a commented node dragged with its comment (both selected), copy of a commented node (the comment goes with the block below), the announced words of a delete, the help dialog's descriptions, node ids. Left skipped as class I/N (old mechanism, no user-visible meaning here): comment.test 41 (comments rewritten as block comments on a mode switch), new-blocks 113 (required blanks), nodes 131 (the old words of 20 forms: spec/describe.test.ts covers the labels), summary (pure functions `summarizeProgram`/`describeKinds` of the old module; the said-on-first-draw behaviour is spec/announce.test.ts).
4. **CM5 API behaviours.** `spec/cm6-api.test.ts` (14 tests): a change from code keeps focus on the focused block / drops it when the block is gone / with no focus focuses nothing; selected blocks and focus read from code; replacing a selected block, refusing text that is not whole blocks; text change from code; undo and redo from code; block mode on and off; Delete in text mode versus block mode. The old files (api-edit-focus, api-selection, api, entry-point, markText, new-blocks) carry a `// REPLACEMENT:` line. **No equivalent:** markText and its marks (14), extendSelection(s), getCursor/setCursor ranges, setBookmark, the passthrough list, the `CodeMirrorBlocks()` entry point and registry (9).
5. **What remains.** Counts now (jest ported run, Playwright ported run, `scripts/ported-blockers.py`; CSV regenerated):

| dependency       | jest | Playwright | total | what it needs                                                                                                                                                   |
| ---------------- | ---- | ---------- | ----- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| WHITESPACE-DROP  | 35   | 17         | 52    | drops onto nodes/whitespace, old drop-target elements; the toolbar drop of primitives (decision: drops go on gaps)                                              |
| EXCLUDED-I       | 35   | 6          | 41    | old internals (redux store, quarantine action, old DOM) with no user meaning here                                                                               |
| EXCLUDED-N       | 39   | 0          | 39    | the CM5 API object (replaced by spec/cm6-api.test.ts where a behaviour exists)                                                                                  |
| TOPLEVEL-TYPING  | 8    | 24         | 32    | lifecycle/quarantine while dragging; matrix variants of typing at the top level in text mode                                                                    |
| SPOKEN-LABELS    | 26   | 0          | 26    | per-form expectations written in the old words (nodes 21, summary functions)                                                                                    |
| MODE-TOGGLE      | 5    | 13         | 18    | the animated morph and a page toggle between text and blocks (decision: not built)                                                                              |
| REAL-TOOLBAR     | 15   | 2          | 17    | the toolbar of primitives with search                                                                                                                           |
| COMMENT-AS-BLOCK | 0    | 16         | 16    | the old comment box / popup rules (a comment is a block here); rewrite possible in Playwright, not done                                                         |
| OTHER            | 5    | 6          | 11    | trash can undo/text-mode variants, typing click-away, paste refusal (`paste` does not ask the refusal an edit box asks), collapsed state carried through a move |
| EDIT-BOX-DOM     | 1    | 8          | 9     | Playwright tests written against a contenteditable; rewrite to `input.blocks-edit` possible, not done                                                           |
| SUMMARY-ERROR    | 7    | 0          | 7     | the error notice that offers a report (not built); summary functions                                                                                            |
| FOCUS-RULE       | 3    | 0          | 3     | old focus rules (next-to-last etc.)                                                                                                                             |
| UNDOCUMENTED     | 1    | 0          | 1     | collapsed state carried through a move                                                                                                                          |

Movable now: jest **501** of 607 live eligible = **82.5 percent** (was 472, 77.8); Playwright **43** of 129 = **33.3 percent** (was 34, 26.4); together 544 of 736 = **73.9 percent**. Against the OLD total of 828 eligible: 544 / 828 = **65.7 percent** (was 506 / 828 = 61.1). The 93-test gap between 828 and 736 (live eligible) was not reconciled this round (it is tests that exist in the old suite but are generated or conditional, e.g. the undo-matrix variants counted by title).

Tests where the rewrite changed what the test proves (for the owner to judge): edit-errors "replaceRange with unparseable text" (the old editor rejects, this one applies the text); the four focus-after-delete rewrites in focus.test and the four in undo-focus.test (focus on the node at the same index, the old rule: the block before); search "makes PageDown go to the next block of the chosen type" (first PageDown reaches the first call because nothing has focus); "Escape goes nowhere" (compares with the focus before the dialog, not in it); the commented-node drag (the comment travels only when both are selected); copy of a commented node (selects the block below the comment); "undo puts focus on the collapsed block" (asserts the DOM focus is inside the collapsed root, not a specific node); "the drag picture" (class renamed); help dialog and delete announcement (the table's words); counterparts: "keeps working after a round trip" (the round trip clears the undo history here, so the undo is of a later edit).

## Twentieth round: pasted text commits or shows an error box

The rule (the owner's): text that parses is committed and drawn; text that does not is shown in an edit box, red, with the message visible. Applied to PASTED text (typed top-level text still waits in the pending box until Enter).

- **Top level paste**: parseable (`refuseInsert`, the edit boxes' test) is committed at once as one undo step, with the language's separators, and the first new block is focused. Not parseable: the pending box opens holding the text, red.
- **Paste on a focused block** (after, Shift-paste before, over a selected block, onto a blank): parseable as before. Not parseable: `refusePaste` (a dry run of the paste: the change is caught in `dispatch`, nothing written) gives the message and an insertion box opens at that place (Ctrl-] / Ctrl-[ kind), or the Cmd-Enter box over the block (selected block or blank); Escape leaves the document untouched. No beep for this case; the beep and "Cannot paste ..." stay for pastes with no place to go.
- **Error visible**: `box()` is the one place that sets the red; it now also adds `div.blocks-error-message` (aria-hidden, the message is spoken) right after the box, removed when the error clears or the box closes. Styled in style.css, with a Scheme variant.
- **Tests changed**: `spec/toplevel.test.ts` ("a paste is held in the box too" now holds only a paste that does not parse); `spec/ported/toplevel-input.test.ts` ("starts a quarantine holding the pasted text": a parseable paste is committed, marked `edited:`); un-skipped `spec/ported/paste.test.ts` "leaves the document and the AST alone". New: `spec/paste-box.test.ts` (3 languages), `e2e/pastebox.e2e.ts` (real paste in Chromium).

### Comment blocks and the comment shortcut

- CM5 (checked in `Node.tsx` `handleEditComment` and `doc/internal/orphan-comments.md`): an orphan comment (a top-level one, or one in a list that can hold it) is a real node (`options.orphan`), focusable, `comment: <text>`. Shift-Ctrl-] on an OWNER edits its attached comment in a box on the words; emptying removes it. On an ORPHAN, CM5 only says "Press Enter to edit a comment block" (the whole text, with marks, is edited like any leaf with Enter). The owner asks for the same shortcut on both: that is a decision of this editor, not CM5's behaviour.
- Here: Shift-Ctrl-] on a comment block opens the same comment box on its words (marks kept, `setComment` takes the comment block itself); Escape leaves it; an emptied box removes the block (decided difference); focus stays on the block. Tests: `spec/comment-edit.test.ts` (3 languages), `e2e/commentkey.e2e.ts`. The beep `comment-of-comment` is no longer used.
- Playwright rewrites (`// edited:`): edit-comment (8 un-skipped: the box is an input, new comments are line comments, a line comment goes above the line, the comment block is a treeitem "<text>, a comment", the attached comment is marker + `data-comment` + label), edit-literal (2), insert-beside-root (2).
- Still skipped, with the reason: a comment block does not collapse (no slots: ArrowLeft does nothing, no `aria-expanded`; the old one hides its words and keeps the emoji); the old popup's placement tests (grows upwards, hangs from the top) and the box placement (caret after a paste into the comment box), because there is no popup here; "a drop with a comment box ... still open".

## Twenty-first round: comment blocks audited against the old editor

The old editor (CodeMirror 5 + React): a comment that goes with no node is an ORPHAN, a real `comment` node (`options.orphan`) that is a sibling in the lists that can hold it (`doc/internal/orphan-comments.md`, `src/orphans.ts`, `nodes.tsx` `Comment`); one that goes with a node is `options.comment` of that node. Here a top-level or in-list comment is a block, and one directly above (or after, on its line) a block is drawn as attached to it. Every row has a probe in `spec/comment-audit.test.ts` (81 tests; Scheme `;` and `#| |#`, JavaScript `//` and `/* */`, Python `#`). Letters are those of the task.

### Orphan comment: old behaviour, and this editor

|      | behaviour                       | old editor (source)                                                                                                                    | here                                                                                                                                                 | result                                                                                |
| ---- | ------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| a    | Up / Down                       | previous / next node in document order (`keymap.tsx` Previous/Next Block, `getNodeBefore`)                                             | same                                                                                                                                                 | SAME                                                                                  |
| a    | Home / End                      | first / last visible block                                                                                                             | same                                                                                                                                                 | SAME                                                                                  |
| a    | Left / Right                    | Left collapses it (`expandable`, `aria-expanded=false`), then goes to the parent; Right expands                                        | the same since the twenty-second round (aria-expanded, Left / Right, Collapse All, double click; only the emoji stays)                               | SAME (was DECIDED: no collapse; reversed by the owner)                                |
| a    | `\`                             | beep at the top level (no ancestors); in a list `<text>, inside <parent>, at level n`                                                  | top level: says the program summary; in a list: `<text>, a comment, inside call to f with 2 arguments, at level 1` (arguments do not count comments) | DIFFERENT at the top level for ALL top-level blocks (summary instead of a beep); left |
| a    | Shift-`\`                       | `describe(level)` of the comment                                                                                                       | "no children"                                                                                                                                        | DIFFERENT, wording (language table), left                                             |
| a, l | what a focused comment says     | `ariaLabel` = `comment: <text>` (no marks); golden file: `comment: comment: on its own,`                                               | label `<marks and text>, a comment` (e2e rewritten earlier: "the sign belongs to the language")                                                      | DECIDED (spoken wording)                                                              |
| l    | summary                         | "1 comment" counted                                                                                                                    | "…and 1 comment."                                                                                                                                    | SAME                                                                                  |
| b    | Space                           | selects it; Delete / cut act only on the selected                                                                                      | same; cut with nothing selected says "Nothing selected" and beeps (decided, thirteenth round)                                                        | SAME                                                                                  |
| b, e | copy                            | copies the selection, or the focused node when none is selected                                                                        | same (the text with its marks)                                                                                                                       | SAME                                                                                  |
| c    | Enter                           | box holds the whole text with its marks (`#                                                                                            | apart                                                                                                                                                | #`); typed text is parsed as written                                                  | same (marks kept; a new text without marks is code in Scheme) | SAME |
| c    | empty commit, Escape, blur      | empty: no change (`NodeEditable`: `value === initialValue \|\| !value`); Escape cancels; blur commits                                  | same; focus on the edited block                                                                                                                      | SAME                                                                                  |
| c    | the comment shortcut            | only says "Press Enter to edit a comment block"                                                                                        | opens a box on the words; emptying removes the block                                                                                                 | DECIDED (owner's decision)                                                            |
| d    | Delete / Backspace              | removes it (blank lines stay); focus to a neighbour                                                                                    | focus goes to the next block; undo restores it and its focus ("UNDID: deleted apart")                                                                | SAME                                                                                  |
| e    | cut, paste after / before       | cut takes it; paste beside it makes a sibling and focuses it                                                                           | same                                                                                                                                                 | SAME                                                                                  |
| f    | drag                            | a node: dragged and dropped in a gap; printed with a blank line after, so it stays an orphan (open question 9)                         | was a plain line over the next block, so it BECAME ATTACHED; now a blank line follows it                                                             | DIFFERENT, FIXED                                                                      |
| f    | drop ON it                      | only gaps are drop targets                                                                                                             | `moveNode(x, {blank: comment})` replaces the comment (the API; the page has drop targets in gaps)                                                    | DIFFERENT, left (drops go on gaps)                                                    |
| g    | search                          | text search finds the comment's text (`SearchCursor` over the text, then the node there) and focuses it; block-type list has `comment` | same                                                                                                                                                 | SAME                                                                                  |
| h    | undo / redo                     | one step each; focus back on the node                                                                                                  | same                                                                                                                                                 | SAME                                                                                  |
| i    | neighbour deleted               | an orphan stays an orphan                                                                                                              | same                                                                                                                                                 | SAME                                                                                  |
| i    | block inserted next to an owner | the owner's range includes its comment, so Ctrl-[ / paste-before goes above the comment                                                | went between them and TOOK the comment                                                                                                               | DIFFERENT, FIXED                                                                      |
| j    | inside a list / at its end      | a node of the list: focusable, Down goes on, Left to the parent, Delete removes it                                                     | same (the list's argument count skips it)                                                                                                            | SAME                                                                                  |
| k    | Ctrl-] / Ctrl-[                 | an insertion box (a root: a "quarantine") before / after                                                                               | same (box; the new block goes before / after it)                                                                                                     | SAME                                                                                  |
| m    | collapse                        | `aria-expanded`, hides the words, keeps the emoji (e2e edit-comment)                                                                   | none                                                                                                                                                 | DECIDED (the known fact); cost below                                                  |

### Attached comment

|     | behaviour   | old editor                                               | here                                                                                                                                                                                                                            | result                                                                             |
| --- | ----------- | -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| n   | shown       | popup beside the node while it is active (`aria-hidden`) | marker, `data-comment`, `with comment: <text>` in the label, and since the twenty-second round the popup: a `span.blocks-comment` in the block (aria-hidden, no pointer, `blocks-comment-above` when it would leave the editor) | SAME (was MISSING)                                                                 |
| o   | edit        | Shift-Ctrl-] box on the words; empty removes             | same                                                                                                                                                                                                                            | SAME                                                                               |
| p   | copy / cut  | the clipboard text holds the comment (a line above)      | same                                                                                                                                                                                                                            | SAME                                                                               |
| p   | move / drag | the node takes its comment                               | a comment above, after the block on its line, or placed by the table rule goes with the block (move, cut, copy, paste before/after)                                                                                             | SAME (was DIFFERENT, FIXED; the open item, a trailing same-line comment, is fixed) |
| q   | delete      | the comment stays as an orphan                           | same                                                                                                                                                                                                                            | SAME                                                                               |

### Fixes (jest 1600 pass; `spec/comment-audit.test.ts` updated)

1. Moving a block takes the comment above it (`moveNodes`: the comment is added to the moved set when the target is a gap); a moved comment block keeps a blank line after it, unless it is the comment of the block moved after it.
2. A block inserted before a commented block (paste before, Ctrl-[) goes above the comment (`pasteSpot`, `rootPasteChange`, `siblingBox`).

Tally of the 28 rows: SAME 17, DIFFERENT and FIXED 3 (drag of an orphan, insert before an owner, move of an owner), DECIDED 4 (no collapse, the comment shortcut, the spoken label, the Left / Right keys), DIFFERENT and left 3 (`\` at the top level, Shift-`\` words, drop onto a comment through the API), MISSING 1 (the popup).

### Bigger gaps, with cost and old tests each would free

| gap                                                                                                                                                                        | cost                                                                                                                                       | frees                                                                                                                                                          |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| comment popup for an attached comment (draw `.blocks-comment` in the owner, show while active, `blocks-comment-above` when it would leave the editor, pointer-events none) | about 100 lines (render, CSS, placement)                                                                                                   | Playwright 4: popup grows upwards, popup hangs from the top, the popup does not take the pointer, and (with the box placed the same way) the box grows upwards |
| collapsing a comment block (aria-expanded, Left / Right, hidden words, emoji)                                                                                              | about 40 lines and reverses the decision "a comment has no children"                                                                       | Playwright 1                                                                                                                                                   |
| paste caret in the comment box; "a drop with a comment box that cannot be saved still open"                                                                                | the first is a contenteditable test (an input here: a rewrite proves nothing); the second needs the drag to a trash can with a pending box | Playwright 2, by rewrite                                                                                                                                       |
| a comment after its block on the same line travels with the block                                                                                                          | about 15 lines in `moveNodes`                                                                                                              | none                                                                                                                                                           |

### Recount (`scripts/ported-blockers.py`, jest JSON and Playwright JSON; CSV regenerated)

Passing: jest 502, Playwright 56 (the committed CSV was stale: the twentieth round's un-skips were not counted). Skipped by dependency (jest / Playwright / total): WHITESPACE-DROP 35/17/52, EXCLUDED-I 35/6/41, EXCLUDED-N 39/0/39, TOPLEVEL-TYPING 8/24/32, SPOKEN-LABELS 26/0/26, MODE-TOGGLE 5/13/18, REAL-TOOLBAR 15/2/17, OTHER 5/6/11, SUMMARY-ERROR 7/0/7, **COMMENT-AS-BLOCK 0/7/7** (was 16), EDIT-BOX-DOM 0/4/4, FOCUS-RULE 3/0/3, UNDOCUMENTED 1/0/1.

Movable (eligible = without EXCLUDED-I and EXCLUDED-N): jest 502 of 607 = **82.7 percent**; Playwright 56 of 129 = **43.4 percent**; together 558 of 736 = **75.8 percent**; against the old total of 828: **67.4 percent**. No ported test was un-skipped this round: every remaining comment test needs the popup or the old comment box. (`spec/ported/drop-targets.test.ts` "a node with a comment moves together with its comment" was already running; it now needs no selection of the comment, as in the old test, and its stale SKIPPED comment is gone.)

## Twenty-second round: comment association rule

Step 1 (where association is decided): only in `commentOf` in lezer-view.ts (position rule over the sibling list, strays of all-"one" owners included). Users: render.ts (`attached`: marker class, title, "with comment" label), interact.ts (Shift-Ctrl-] edit, paste/insert above the comment), lezer-view.ts (paste-before and Ctrl-[ above the comment, cut takes it, copyTexts, move takes it, blank line after a moved comment block, `commentHost`, editor interface `commentOf`). Delete leaves the comment (old editor). Search and announcements go through the label. One function already, but only the owner-to-comment direction existed, and the inverse was guessed by `commentOf(m) === n` at two places.
Step 2: `ownerOf(comment)` and `commentsOf(block)` now exist once in lezer-view.ts; `commentOf` is the first of `commentsOf`.
Step 3: `BlockTable.attach?(ctx: { comment, before, after, siblings, text }) => BNode | null | "default"` (lezer.ts). `ownerOf` asks it per comment (a result that is not a non-comment sibling is "none"); absent or "default" gives the generic rule: the block before it when the comment follows it on its line, else the block directly below with only a line break between. `commentsOf` scans the whole list when a rule exists (the comment need not be next to its block). Move, paste before/after (`groupOf` / `tailOf`), copy, cut, the removal of a moved group (`rootRemovals`) work for a comment above, after on its line, or on a later line. Tests: `spec/comment-attach.test.ts` (a Scheme table whose comments go with the block BEFORE them).
Example of a language using it (Python: a comment line above `elif` / `else` belongs to the branch that follows, which the generic rule does when the branch is a sibling; a language whose branches are nested needs it):

```ts
const table = {
  ...pythonTable,
  attach: ({ after }) =>
    after && /^(elif|else|except)\b/.test(after.value ?? "")
      ? after
      : "default",
};
```

Step 4: a trailing same-line comment is moved, cut and copied with its block by the generic code (it was the move path that assumed "above"): `spec/comment-trailing.test.ts` (Scheme, JavaScript, Python, one undo). No language needs a rule yet: the old editor's `cond`/`else` and `elif` cases are unverified here (cost: about 10 lines each plus a test; the structure in each table decides whether the branch is a sibling of the comment).
Step 4 (the audit's open items): "a trailing same-line comment is left behind" was in the move, paste and removal code that assumed the comment is above; they now use `groupOf` / `tailOf` (and `rootRemovals` joins a block with a comment next to it). Language rules: none added; the old editor's `cond`/`else` and `elif` cases were not checked against the old editor (cost: a table `attach` of about 5 lines each plus a test, once the old behaviour is read off `packages/wescheme/src/sexpParser.ts`).
Owner's reversals: comment blocks COLLAPSE (`aria-expanded`, Left / Right, Shift-Left/Right, double click, Collapse All; a collapsed one shows only its emoji; `spec/comment-collapse.test.ts`) and an attached comment has a POPUP (`spec/comment-popup.test.ts`; ported e2e comment-popup and edit-comment un-skipped except the three comment-box ones). The "decided differences" list loses Left / Right on a comment block and "no collapse"; "no popup" is no longer MISSING. A click on a comment block opens it for editing (the old click only activated), so ported tests focus it instead. Movable: COMMENT-AS-BLOCK 16 -> 3 (Playwright); 60 ported Playwright tests pass.

### Layout rule: a language file holds only the language's own things

A language file contains its table, its templates, its describe strings AND its stylesheet; core contains nothing language-specific. The sheets are `src/css/core.css` (nodes, gaps, edit box, drag, preview, pending box, help dialog, selection, focus, collapse, comments, popup), `src/css/scheme.css` (the `.blocks-lang-scheme` look) and `src/css/statements.css` (JavaScript and Python share it: both draw the same statement kinds, one file per language would copy it). `BlockTable.css?: string` holds the language's sheet; `createLezerBlockEditor` injects `core` and the table's sheet into the root of the editor (document or shadow root), once each (`<style data-cm6-blocks="core|<lang>">`), nothing else touched. A language without `css` gets the core look. The demos no longer import a sheet. Sources are `.css`; each is also written as `src/css/<name>-css.ts` by `npm run build:css` (jest has no `.css` transform and the root jest.config.ts is outside this experiment's scope; `spec/css.test.ts` checks the two agree). With a one-line `transform` for `.css` in jest.config.ts the `-css.ts` files and the script can go and the imports become `./css/x.css` (esbuild `--loader:.css=text`).
Proof: `e2e/css-split.e2e.ts` (`CMB6_OLD_CSS=<one-piece sheet>`) compares ~30-40 computed properties of every element kind (class set, with ::before and ::after) in the demo with the split sheets and with the old one-piece sheet: scheme 54 kinds, javascript 84, python 81, 0 differ. smoke, dialogs, drag-visuals, commentkey and collapse pass (`scheme-look.e2e.ts` needs the repo root as cwd and `packages/wescheme-blocks/dev-server/ast-test.rkt`, which this worktree does not have). The collapsed-comment rules moved to core (their selector gained `[aria-expanded="false"]` so they still beat the Scheme comment rules).
Minified, CodeMirror 6 external: Scheme only 192,296 bytes (64,890 gzip; was 210,501 / 70,245), JavaScript only 255,355 (91,435), Python only 213,210 (77,118), all three with the demo 341,237 (121,338).
Still language-specific in core: the base rules `.blocks-compound`, `.blocks-clause`, `.blocks-lambda` (Scheme-shaped kinds; cost: move to scheme.css and give JS/Python their own, about 20 lines and a look comparison); `.blocks-lang-scheme` selectors: none left in core; the sound and keyboard words, `Renderer` kinds such as "lambda"/"define" classes, and `lineComment` fallbacks `"#"` (`lezer-view.ts`: cost small, a table member each); spoken words are the table's.

## Twenty-third round: comment click and collapse match the old editor

Owner's decision: match the old editor. Click: `Node.handleClick` edits only when `normallyEditable` (a literal, a blank); a comment block is not, so a click only activates it ("Press Enter to edit a comment block"; Enter edits it). Here a click on a comment block now only focuses it (Enter and Shift-Ctrl-] still open the box); a click on a block that has a comment (or its popup, part of that block) does what a click on that block does.
Collapse, read in the old code (not assumed): (1) an orphan comment is a `Node` with `expandable` defaulting to true and it is not locked (an attached comment is a popup span, no Node), so it is expandable; (2) Left collapses and Right expands it (`Collapse or Focus Parent` needs only expandable and not locked); (3) Collapse All is `COLLAPSE_ALL` over `getAllNodeIds()`, so it includes comments; Collapse Current Root collapses `root.descendants()` and beeps only if the root is collapsed or not expandable, so a top-level comment collapses (here it beeped: fixed);
(4) collapsed it is `.blocks-node.blocks-comment[aria-expanded="false"]` (default-style.less, commit 0f5c2a7c): words hidden, only the emoji on the comment background; (5) double click toggles it; (6) `aria-expanded` is "true" or "false" on it (absent only on a locked node). So the previous round's collapse was right and stays; only Shift-Alt-Left on a top-level comment changed.
Ported-blockers shares: no skip was added or removed this round (jest 185 skipped, 1639 passed); the csv was not regenerated (a full Playwright run is needed for the shares).

## Twenty-fourth round: the cheap blockers

Skipped ported tests fell from 255 to 200 (jest 143, Chromium 57); passing 616 of 816 (75.5%; jest 538, Chromium 78, smoke not counted). The 76.4% of the last round used a denominator I could not reproduce, so compare the skip counts, not the shares.

- Top-level typing leftovers: `undoAll` in the compat helpers now stops when the text is the one the program was loaded with (`cmb.base`), instead of undoing past it. 12 matrix variants un-skipped (30 of 42 pass). The 12 left are the drag variants (onto a node, a drop target, whitespace; from the toolbar): they hang in the drag helper (whitespace drop and the toolbar are not built). The 8 `edge-cases.test.ts` tests fail for real reasons (text mode, remounting a language, a multi-selected drag, a lambda block): left skipped.
- Spoken labels: 20 `nodes.test.ts` tests assert the table's labels; 7 `summary.test.ts` tests read the summary from the editor (`make(...).said`): the summary is not a function here, so `summarizeProgram`/`describeKinds` tests became editor tests. A comment counts as a kind in this editor's summary (the old one left it out). 2 stay skipped as class I (types-declare-labels, empty list).
- Error notice: built in about 30 lines (`ed.reportError`, called when a key's action throws: a `role="alert"` notice with Dismiss, spoken once while showing). 3 tests ported. No report form (needs somewhere to send it) and no uncaught window-error handler (about 40 more lines and a decision): those 3 stay skipped.
- Other: 3 `undo-focus` tests (edits sent to the view with a user event; focus stays on `d`), `focus` insert-one (node text, not `fields.value`), `new-blocks` Insert Right on a function name (small bug: it now opens a box for the first argument), 3 `collapse-all-focus` (they passed already), 3 `edit-comment` (box placement: it hangs at the top of its block, which grows; paste: caret after the text; the drop test needed the DOM checker to leave a block with an open edit box alone). Left skipped: insert-many focus lands on the first new block, not the last (a rule for the owner); a dragged collapsed block arrives expanded (`carryMarks` re-collapses only at the same place; the fix maps through `moveBlocks`, over 30 lines); the `()` blank test and the browser-default Enter test (class D and c, as they were).

Remaining by dependency (skipped): WHITESPACE-DROP 52, EXCLUDED-I 43, EXCLUDED-N 39, REAL-TOOLBAR 29, MODE-TOGGLE 18, TOPLEVEL-TYPING 8, OTHER 7, FOCUS-RULE 2, UNDOCUMENTED 1, EDIT-BOX-DOM 1.

## Twenty-fifth round: two of the left-over skips

- After several blocks go in (a paste of several forms, `pasteTexts`, a box that inserts several), focus lands on the last of them, as in the old editor (it was the first). `lastBlockIn` picks the last outermost block of the inserted range. A multi-block move focuses the last moved block too. Edit-as-text of one block into several still focuses the first (a replacement, not an insert; its test in `follow.test.ts` says so).
- A dragged collapsed block stays collapsed: `moveNodes` records the collapsed blocks inside each moved block (by path down from it) and collapses the same blocks at the new place. `carryMarks` is told to leave collapse marks alone during a move, because it used to collapse whatever block sat at the old place of the moved one. `carryMarks` also no longer follows a collapsed block whose parent is gone onto a neighbour of the parent.

## Twenty-sixth round: a drop on bare whitespace (WHITESPACE-DROP)

Decision (the user): match the old editor. A block (or a template from the toolbar) let go over bare whitespace of the program, outside every top-level block, is written exactly at the position under the pointer (the old `DragAndDropEditor.drop`: `coordsChar` of the point, `OverwriteTarget(loc, loc)`, so no padding), and the dragged block is removed in the same step.

- **Built.** `targetAt` in `interact.ts` returns `{ at: pos }` when the point is in the editor but not on any block: `view.posAtCoords` gives the position, `ed.isWhitespaceAt(pos)` accepts it when no top-level block has it strictly inside (so a gap in a call, a literal, the edges of a top-level block and the whitespace inside a `def` body keep their own rules; compound blocks are still not targets). `moveNodes` and `insertTemplateAt` take `{ at }`: the removal (with the comment that goes with the block, several blocks in document order) and the insertion are one text change, one undo step; focus goes to the last moved block as before. No mark is drawn (the old editor drew none). Step 3 of the old `drop` (dropping inside the source range does nothing) cannot arise: the position is outside every block.
- **Different from the old editor** (`// edited:` in the code): the old text insert glued the block to text of the same line (a drop right of `a` gave `ax`); here a line break is written only where text of that line would run into the block. On an empty line the text is exact, as the old test expects (`"a\n\n\nb"` dropped at line 2 gives `"\n\na\nb"`).
- **Compat.** `getCM()` is one object now (the old tests spy on its `coordsChar`), and the view's `posAtCoords` asks that `coordsChar` in jsdom (no layout); with no mock it finds no position, so a drop over a block's widget still beeps. `dropOnWhitespace` sets the mock from its `loc`.
- **Tests that changed with it** (`// edited:`): `sound.test.ts` (the "nowhere" case is a point where the view finds no position), `toolbar.e2e.ts` (a drop "not on a gap or a hole" is let go on the toolbar, not over the editor), `ported/matrix.e2e.ts` (`.cm-editor` for `.CodeMirror`). New: `select.e2e.ts` drags a literal onto a blank line between blocks, 3 languages, one undo restores.
- **Un-skipped: 39.** 3 in `drop-targets` (2 node, 1 toolbar), 32 in `undo-matrix` (the whole whitespace variants, node and toolbar, before and after a mode switch; the `SKIPPED_VARIANTS` filter is gone), 3 `matrix.e2e` whitespace variants, and 1 stale (`saves collapsed state when dragging a root`, fixed in round 25). The 12 drag variants that "hang in the drag helper" are not whitespace: 9 (onto a node, onto a drop target, toolbar onto a node) use the old page's `.Primitive` and `.blocks-drop-target` selectors, and stay skipped.
- **Counts.** Jest 1712 passed, 0 failed, 112 skipped; Chromium 244 passed, 57 skipped, 1 failed (`scheme-look.e2e.ts` reads a path relative to the repository root: fails when run from the package, as before). WHITESPACE-DROP as first dependency: 53 to 17, and those 17 (`drop-target-scroll` 9, `touch` 8) are not about whitespace: they need the old page's drop-target boxes, trash can and `.CodeMirror` selectors. Skipped ported tests in the table: 169 (jest 112, Chromium 57).

## Twenty-seventh round: the cheap leftovers

- **FOCUS-RULE.** `focus.test.ts` "inserting multiple nodes should put focus on the last of the new nodes" passes since round 25 and is un-skipped. `undo-redo.test.ts` "edits can be properly undone/redone from an active block" still fails for its stated reason (jsdom gives a keydown no default action, so Enter after a cut makes no line break); it stays skipped.
- **The three reverted jest un-skips** (`error-notice`, `summary`): rerun, they are real. The report-form and uncaught-window-error tests have no feature behind them; `summarizeProgram` and `describeKinds` do not exist here. All stay skipped with their reasons.
- **Old-selector group.** Edits are `// edited:` in the tests, with no new compat code except `undoAll`, which leaves an open edit box (Escape) before pressing Ctrl-Z, as a user does after a toolbar drop.
  - `drop-target-scroll.e2e.ts`: 9 un-skipped. It runs in JavaScript on a function body: a Scheme `begin` runs its calls along one line here and never gets taller than the window. Places are `.blocks-gap`, the scroller is `.cm-scroller`, the edit box is `.blocks-edit`.
  - `touch.e2e.ts`: 5 of 8 un-skipped (trash can, drop on a gap, scroll before long press, quick tap, tap on a gap). Left: the `lambda` language and its faded else do not exist here (2), and a first tap on a leaf only focuses it, a second tap edits (a design difference, tested in `touch.e2e.ts`).
  - `matrix.e2e.ts`: the 9 drag variants un-skipped (`.blocks-gap`, the demo's `call` template button for `.Primitive`; the literal labels are `x, a symbol`). `trash-can.e2e.ts` "can be undone" un-skipped too.
- **Fix.** A drop on the trash can with nothing focused (a finger's long press focuses no block) left keyboard focus on the page body; the editor now focuses a block (`focusEditor`).
- **Open observation (not changed).** A template or block let go on a value in the middle of a small top-level call can land in the root's 30% edge zone and be written beside the call instead of replacing the value (the edge zones are checked before the values). The matrix toolbar variant shows it: the drop writes a new root.
- **Fixed after the round.** `targetAt` checks a value (a non-comment leaf inside a top-level block) before the root's edge zones, so a drop over a value replaces it even in the root's top or bottom 30% (the edge zones are gone altogether in round 28); the matrix toolbar variant asserts the root count is unchanged.
- **Counts.** Jest 1713 passed, 0 failed, 111 skipped; Chromium 268 passed, 33 skipped, 1 failed (`scheme-look.e2e.ts`, a repo-root path, as before). Un-skipped: 1 jest, 9 + 5 + 9 + 1 = 24 Playwright. The blockers csv has 144 skipped ported tests.

## Twenty-eighth round: no drop zones on the edges of top-level blocks

Decision (the user): the old editor has no drop target on the top or bottom edge of a top-level block (it has gaps between arguments, blanks and literals that are replaced, and drops on bare whitespace through `coordsChar`), so the 30% edge zones this editor invented are removed. In `targetAt` (`interact.ts`) a drop on a compound block outside any gap, value or whitespace is simply not a target: nothing is marked, and a drop there is cancelled (the "nowhere" beep, as in the old editor). The template drag from the toolbar shares `targetAt`, so it loses the zones too. Bare whitespace outside every top-level block still inserts exactly there; a value still replaces. No CSS changed (the marks are the same classes as for gaps and values). Tests that needed an edge were already on gaps or whitespace; the edited ones only have new comments (`move.test.ts`, `sound.test.ts`, `drag-visuals.e2e.ts`, `matrix.e2e.ts`).

- **Counts.** Jest 1716 passed, 0 failed, 111 skipped; Chromium 268 passed, 33 skipped, 1 failed (`scheme-look.e2e.ts`, needs `ast-test.rkt`, as before). The blockers csv still has 144 skipped ported tests.

## Twenty-ninth round: a real text/blocks toggle, with the morph

Decision (the user): build the old editor's toggle with its animation. Until now this editor was always blocks (a checkbox on the demo hid the block layer, and `setBlockMode(true)` always succeeded).

**What was built**

- **`ed.setMode("text"|"blocks")`, `ed.mode`, `ed.modeProblem()`, `ed.onModeChange(fn)`, `ed.clearHistory()`** (`lezer-view.ts`; `setBlockMode` / `isBlockMode` stay, as the old names). Text mode is plain CodeMirror text: the block extension is out of its compartment (no widgets, no block keys, no search, no `role="tree"`). Going to blocks needs text with no parse error; otherwise the editor stays in text mode and `setMode` answers with the parser's message (the table's `explain` rule, else `Missing ")" to close the "(" at line 1, column 3`), as the old `edit-errors` tests expect. The focus and the scroll position are kept (a focused block puts the text cursor at its start and focuses the text; `view.scrollSnapshot()` keeps the first line in view). Undo history: kept over a switch, but dropped on the way back to blocks when the text was edited in text mode (the old `editedAsText` rule); the history extension is in its own compartment so that `clearHistory` can drop and put it back (CodeMirror 6 has no clear).
- **`mode.ts`: `mountModeToggle(ed, root)`.** The old button (`.blocks-toggle-btn`, "Switch to text mode" / "Switch to blocks mode", same icons), the `Editor` + `blocks`/`text` classes on `root`, a `.toolbar-pane` child that is closed (and `inert`, `aria-hidden`) in text mode, and the "Could not convert to Blocks" dialog (modal, Escape or Close, focus goes back to the button). A switch made in code (`ed.setMode`) is followed by the button and classes without the animation.
- **`morph.ts`**: the old animation ported to plain DOM (no library): words of the lines are measured before and after, matched in order (longest common run), and the copies float on a fixed layer clipped to the editor; the toolbar opens first (to blocks) or closes last (to text); a click while the toolbar is opening makes the switch at once; a key, a press elsewhere, a resize, or a scroll ends it at once; without `Element.animate` or with `prefers-reduced-motion` the switch is immediate. Changes from the old file: it reads `view.scrollDOM` / `view.contentDOM` instead of `.CodeMirror-*`; the press, or Enter / Space, on the toggle button itself is left to its click; the scroll of the switch itself (which CodeMirror 6 may adjust) does not end it, only a scroll that moves on from where it left the lines.
- **CSS in `core.css`**: `.screenreader-only`, the button, the toolbar pane (a grid row `1fr` to `0fr`, so a bar above the editor opens by its height; its one child must have no padding or border), `data-morphing` / `data-morph-toolbar` rules, and the reduced-motion rule (transitions and animations off under `.Editor` and `.cm-editor`).
- **Demo**: the checkbox is replaced by the button; the page has `#app.Editor > .toolbar-pane > #templates` and `.codemirror-pane > #editor`. The mode stays across a new document or language.

**Differences from the old editor**

- The toolbar here is a bar above the editor (the touch-toolbar tests scroll it sideways), so it opens by height, not by width; the morph tests that measured width were edited to measure height and to look below the bar, not right of it.
- Nothing is printed again on a switch (the text stays exactly as written), so the ported comment test that expects comments to be rewritten stays skipped (D).
- A first-time toggle with an unparsable text opens the dialog without the animation, as the old one did.

**Tests.** `spec/mode.test.ts` (7). The compat layer: `mountCMB` mounts the toggle on `#root` and gives a `store.getState().blockMode`; `getBlockMode()` is real; Playwright `openDemo(page, lang, mode)` (the old page opens as text, this one as blocks, so the toggle tests ask for text) and a `getCM()` of two methods on the `window.cmb` shim. Un-skipped: jest 6 (activation 1, search 1, edit-errors 2, edge-cases 2: history after text edits, unmounting while a block is edited), Playwright 13 (mode-switch 1, morph 7, motion-sequences 3, reduced-motion 2) plus trash-can "works after switching to text mode and back" = 14. Test edits are marked `// edited:` (the demo's languages replace WeScheme, Routine, Lambda; `.cm-content`, `.cm-scroller`; the first line in view replaces `scrollTop`; `data-morphing` is `""` or `play`; the clip `inset()` is read as a shorthand; the reduced-motion test uses `.blocks-node` and `.blocks-gap`). Still skipped: the three multi-selection drag tests of `edge-cases` (the drop makes no change in the port), the three that need the old toolbar of primitives or lambda language, and the comment rewrite test (D).

- **Bundle** (`npm run build`, minified / gzip, bytes; before to after): `demo.js` 587,726 / 201,331 to 598,078 / 205,137 (+10.4 KB, +3.8 KB; this holds the toggle and the morph); `scheme-only.js` 444,426 / 146,654 to 447,824 / 147,874; `javascript-only.js` 501,504 / 171,292 to 504,902 / 172,524; `python-only.js` 459,359 / 156,892 to 462,757 / 158,090 (+3.4 KB, +1.2 KB each: `setMode`, the history compartment and the CSS; `mode.ts` and `morph.ts` are only in a bundle that imports them, about 7 KB minified, 2.6 KB gzip).
- **Counts.** Jest 1729 passed, 0 failed, 105 skipped (was 1716 / 111; +7 new in `mode.test.ts`, 6 un-skipped); Chromium 282 passed, 19 skipped, 1 failed (`scheme-look.e2e.ts`, needs `ast-test.rkt`, as before; was 268 / 33 / 1). The blockers csv has 124 skipped ported tests (was 144), none of them MODE-TOGGLE.
- **Found on the way.** A grid item defaults to `min-width: auto`, so the toolbar's wide row of buttons stopped scrolling sideways until the pane's column was `minmax(0, 1fr)` (caught by `touch-toolbar` and `autoscroll`).

## Thirtieth round: the multi-selection drag tests, and the language-remount tests

- **The three "dragging one of several selected blocks" tests** were investigated, not a compat-helper fault: `dragOnto` works (the single-block drag in the same file passes). Here dragging a selected block moves the WHOLE selection (`interact.ts`, `group`; the owner's choice, recorded as DIFFERENT in the fifth round, selection test `selection.test.ts`), so the drop of `a` and `b` onto the value `d` is refused by `moveNodes` ("a hole takes one block"): the text stays `a b c d`. The old rule (only the grabbed block moves; the other selected block stays and stays selected; one undo step) would need `group` to be `[node]` always. Nothing was changed; the tests stay skipped, classed `Q` (csv: DESIGN-QUESTION) until the owner decides.
- **The two "mounting again with a different language" tests**: by decision, an editor is mounted once per language here. Skipped as `(D)`; `scripts/ported-blockers.py` now classes `D` as EXCLUDED-D (and `Q` as DESIGN-QUESTION). The lambda-program-block test stays skipped (no lambda language).
- **Counts.** Jest 1729 passed, 105 skipped; ported Playwright 119 passed, 16 skipped, 0 failed. The csv has 121 skipped ported tests (EXCLUDED-I 43, EXCLUDED-N 40, REAL-TOOLBAR 16, OTHER 10, EXCLUDED-D 8, DESIGN-QUESTION 3, FOCUS-RULE 1).

## Thirty-first round: dragging a selected block drags the whole selection (decision)

The user decided (2026-11-23) to keep this editor's rule: dragging any block of a selection drags the whole selection, which is DIFFERENT from the old editor (it moves only the grabbed block). The three ported edge-cases tests that expect the old rule stay skipped, now class `D` (excluded by decision; csv class EXCLUDED-D, 11 in all).

## Thirty-second round: the editor as a CodeMirror 6 `EditorView`; the CM5 API tests are excluded by decision

The user decided (2026-11-23): a CM6 user who embeds this editor instead of plain CM6 must not have to change any supported call; CM5 compatibility is not a goal. No CM5-shaped facade, offsets only, CM6 events only (plus `ed.onModeChange`), `extensions` yes and `setOption` no (`ed.reconfigure`), no `runMode` / `getLineHandle`, block-only methods throw in text mode. `doc/experiments/cm6-api-map.md` ends with the audit ("What a CM6 user can call today").

**What was built**

- **`ed` is an `EditorView` for CM6 code** (`src/view-surface.ts`): every public member of `EditorView` (`state`, `dispatch`, `dom`, `contentDOM`, `scrollDOM`, `focus`, `hasFocus`, `requestMeasure`, `coordsAtPos`, `posAtCoords`, `viewport`, ...) is forwarded to `ed.view`, which stays. `undo(ed)`, `ed.dispatch({effects: StateEffect.appendConfig.of(...)})` and a page's `Compartment` work. `destroy` is the editor's own.
- **CM6's own configuration**: `createLezerBlockEditor({parent, doc | value, extensions, collapseAll, parser, table, ...})`; the arguments `(host, text, options)` still work. `ed.reconfigure(ext)` replaces the page's extensions (a `Compartment`).
- **Marks** (`src/user-marks.ts`): a page's `Decoration.mark` whose range is exactly one block's range puts its `class`, `style` and `title` on the block (the block layer replaces each root by a widget, so such marks were not drawn). Widgets, line decorations and gutters of the page already worked. The marks are the page's own field: they move with the text, and go with the block when it is deleted.
- **Block-only methods** (`roots`, `focusedNode`, `selection`, `selectedBlocks`) throw "... is only available in block mode" in text mode; `inAnyMode(ed)` gives the unguarded ones to tools (the test shim).
- **Not built, on purpose**: a language registry (`addLanguage` and the rest; a language is its parser and table, imported, so bundles stay tree-shaken; the three entry-point tests that need it are excluded), per-container singleton, `markText`-style marker objects, `setValue` and the CM5 position methods.

**Tests.** 27 new CM6-shaped tests in `spec/cm6-api.test.ts` (the editor as an EditorView 5, configuration 8, page decorations 6, block-only methods 2, lines and positions 2, selection as offsets 4). 39 of the 40 EXCLUDED-N ported tests are now class `D`, with the CM6 equivalent and the counterpart test in the comment; `should set block mode to false` passes unchanged and is un-skipped; the lambda program block stays `N` (not an API).

**Counts.** Jest 1757 passed, 104 skipped (was 1729 / 105); Chromium 282 passed, 19 skipped, 1 failed (`scheme-look.e2e.ts`, needs `ast-test.rkt`, as before). The csv has 117 skipped ported tests (EXCLUDED-D 49, EXCLUDED-I 43, REAL-TOOLBAR 16, OTHER 7, EXCLUDED-N 1, FOCUS-RULE 1). Bundle (minified, bytes; before to after): `scheme-only.js` 447,806 to 450,655 (+2.8 KB), `demo.js` (three languages) 598,060 to 600,949 (+2.9 KB).

## Thirty-third round: the sweep of the ported skips, run again

`scripts/unskip-sweep.py` took off every skip marker of `spec/ported` and `e2e/ported` (95), ran the files, and put back what failed. Two earlier agents had reverted un-skips of `error-notice`, `focus` and `summary` and of some e2e files; this is what is true now.

- **Jest: none passes for real.** `error-notice` (3) are stubs with an empty body, which "pass" without checking anything (kept skipped, reasons now say the notice is built and what is missing: a report form, uncaught-error watching). `focus.test.ts` has no skip. `summary` (2) needs a `summarizeProgram` / `describeKinds` function taking node types; the summary itself is built, and the reasons say so (the old "not built" text was wrong). `undo-redo` FOCUS-RULE still fails on the jsdom Enter (no default action). The 14 REAL-TOOLBAR jest tests need a toolbar in jsdom, which a page makes.
- **Playwright: 11 un-skipped** (the sweep's 20 s timeout had hidden that the old reasons were stale; each needed only the demo's own selectors or labels, marked `// edited:`): `delete-undo` 5 (`call to show ` for `show expression`; the example-page test opens the demo's own sample), `moved-blocks` 1 (the number's label is `111, a number`, and a click on a number opens its input), `typing` 1 (`input.blocks-edit` for the contenteditable), `undo-focus` 3 (labels `x, a symbol` / `9, a number`; after a delete focus goes to the node at the same index, `y`, the decision of round 2 A3), `toolbar-drag` 1 (the demo's `#templates` buttons for `.Primitive`). A stale comment in `search.e2e.ts` about a skip that no longer exists was removed.
- **Two stay skipped as questions** (class Q, DESIGN-QUESTION): after a toolbar drop of a `number` template its first hole is open for typing, so the first Ctrl/Cmd-Z goes to that input and the block stays (two undos take it back, as `toolbar.e2e.ts` says); and `focus-dropped` (the old test removes the focused element and appends a clone, then calls the CM5 `refresh`; whether the editor should give focus back when the view drops the element is a decision).

**Counts.** Jest 1757 passed, 104 skipped (unchanged); Chromium 294 passed, 8 skipped (`css-split` 3 needs the old sheet, `touch` 3 class D, the two questions), 0 failed (`scheme-look` passed in this run). The csv has 112 skipped tests (EXCLUDED-D 48, EXCLUDED-I 37, REAL-TOOLBAR 14, OTHER 9 including the non-ported `corpus`, `reuse`, `css-split`, DESIGN-QUESTION 2, FOCUS-RULE 1, EXCLUDED-N 1).

## Thirty-fourth round: spoken wording of a Scheme call; line numbers in the demo

**Spoken wording.** A Scheme call (`ParenList`, `TaggedParenList`, `BracketList`) is now spoken "a f expression with 2 inputs" (one input: "1 input", none: "0 inputs"), the old editor's words in the user's order. `${func}` already renders the function name's own text (not its "f, a symbol" description), so no new template filter was needed. JavaScript and Python keep "call to g with 3 arguments". The ported tests that match a call by label now use `a f expression ` (marked `// edited:`); the two that used `/^a\b|symbol a$/` for the symbol `a` use `/^a,|symbol a$/`, because `^a\b` would now also match every call label.

**Line numbers.** The demo turns on CodeMirror 6's `lineNumbers()` (through the `extensions` option) in block and text mode. Checked in Chromium for the three languages (`e2e/linenumbers.e2e.ts`, screenshots `cm6-direct-tree/screens/linenumbers-<lang>*.png`): each gutter element sits within 2px of its line's first block for a multi-line program, one collapsed block, everything collapsed, a top-level comment, a pending top-level edit box, text mode and back. Two real problems found and fixed. (1) JavaScript and Python roots are `display: block` inside the line: CodeMirror's image buffers made an empty line box above the block (numbers 21px above their blocks) and the margins collapsed through the line, so the line was shorter than block plus margins and the gutter drifted 2px per line (6000px on a 3000-line document); a line with a block now hides the buffers and is its own formatting context (`statements.css`). (2) A collapse or expand changes a block's height without a document change, the editor box has a fixed height, so CodeMirror did not re-read line heights and the numbers kept the old heights; collapse and expand now flag the content as needing a measure (`remeasureHeights`, one internal flag of `viewState`, guarded by the test). **Open question (design):** a block that spans several lines is one drawn box, so the gutter shows the number of its first line only: 1, 5, 6, 8 (the hidden lines 2-4 and 7 have no number). That is how CodeMirror numbers folded lines; the alternative is to number the drawn lines 1, 2, 3, 4.

## Thirty-fifth round: the css-split tests are gone; the measurement tests are switched on by `CMB6_PROFILE=1`

**css-split removed (decision).** `e2e/css-split.e2e.ts` (3 tests, `CMB6_OLD_CSS`) compared the split sheets with the old one-piece sheet. That sheet is gone, so the tests and the hook are removed; the split is covered by the per-language sheet tests (`css.test.ts`, the look checks in `smoke`, `drag-visuals`, `collapse`). `e2e/ported-blockers.csv` lost its 3 rows (109 skipped tests, was 112).

**Profile tests (off by default).** Two jest files of this branch measure instead of checking; they run only with `CMB6_PROFILE=1` and otherwise show one skipped test "set CMB6_PROFILE=1 to run (slow; measures corpus files / reuse timing)":

- `spec/corpus.test.ts`: every language through big real-world files (the corpora of `scripts/corpus-lib.ts`): coverage of real / opaque / fallback blocks, parse+build ms per 1000 lines, missing statement types; with `CMB_CORPUS=full` also the oracle (`checkLezerEditor`) on sampled files after random edits. Writes `cm6-direct-tree/corpus-results.json`. Run: `CMB6_PROFILE=1 npx jest packages/cm6-blocks/spec/corpus` (add `CMB_CORPUS=full`, `CMB_STEP=<label>` for the row name).
- `spec/reuse.test.ts` (the "measure" block; its node-level reuse tests stay on): the cost of an edit inside a 3000-line root with and without `reconcile`. Writes `cm6-direct-tree/reuse-results.json`. Run: `CMB6_PROFILE=1 npx jest packages/cm6-blocks/spec/reuse`.

## Thirty-sixth round: a soak runner for this editor

`packages/cm6-blocks/scripts/soak.js` (+ `soak-lib.js`, its pure parts, unit-tested in `scripts/soak-lib.test.js`) runs random sequences of operations for hours and keeps every failure, deduplicated by a signature, with the (shrunk) steps that replay it. It is modelled on the old editor's `scripts/soak.js` (parallel workers on disjoint seed ranges, a governor that keeps the machine under about 70% busy, resume by default, `summary.md`, `--known`, `--promote`, `--hours`, `--seed`, `--alternate`, `--e2e`, `--motion`) and its header is the README of the tool. It was built to run unattended; **no real soak has been run yet** (only a ~30 s smoke).

**Turn it on** (from the repository root):

- `npm run soak -w @bootstrapworld/cm6-blocks -- --smoke`: about 30 s, both engines, results in `soak-results/smoke`.
- `npm run soak -w @bootstrapworld/cm6-blocks -- --hours 8`: eight hours, both engines, 2 to 14 workers (Chromium at most 4 of them).
- in the background: `nohup npm run soak -w @bootstrapworld/cm6-blocks -- --hours 8 > /tmp/soak.log 2>&1 &`. Ctrl-C or `kill` stops it cleanly (it saves and prints the summary); on macOS it runs `caffeinate -w` so the machine does not idle-sleep.
- Chromium serves the demo from the runner's own server on a free port (never 8177; `--port N` to choose) after `npm run build:min`; `--no-build` skips that. Results go to `packages/cm6-blocks/soak-results/` (git-ignored): `summary.md` (read this), `failures.jsonl`, `progress-<engine>.json`, `status.log`, `logs/` for crashed workers, `known.json`.

**What it does.** Two engines, each running one sequence per seed: a language (scheme, javascript, python; `--language` fixes it), a program (a hand-written one, a generated one from `spec/soak-gen.ts`, or a piece of a real file from the corpora of `scripts/corpus-lib.ts`, read once into `corpus-chunks.json`), and a list of steps that are plain data whose numbers are fractions ("block a of the program" is `floor(a * count)`), so any subset of a step list is still valid: that is how a failure is shrunk (halves, then single steps, at most 60 tries in jsdom and 12 in Chromium) and replayed from its record.

- **jsdom** (`spec/soak-jsdom.ts`, worker `spec/soak.test.ts`): the editor's real key handlers and API: keys, edit boxes (accepted and refused text), typing into a block, comments (Shift-Ctrl-]), collapse and expand, the text/blocks toggle, undo and redo, search, text edits, top-level typing and paste (the pending box), selection, insert, remove (with the removal oracle of `spec/steps.ts`, now exported), move, paste, replace, templates, a replaced document.
- **Chromium** (`e2e/soak-run.ts`, worker `e2e/soak.e2e.ts` with `e2e/soak.config.ts`): real keys, real pointer drags (a block to a gap, onto a block, to whitespace, to the end, to the trash can; a toolbar template; a multi-selection), typing and paste at the top level, edit boxes, comments, collapse and expand, the toggle with the morph on and with reduced motion (a toggle may be followed at once by the next step, in the middle of the morph), undo and redo, search, scrolling, a few API calls; line numbers are on in the demo.
- **Invariants after every step** (the first one that breaks is the failure): `consistency` (`checkLezerEditor`: blocks and text agree), `reparse` (jsdom: a fresh editor on the text gives the same blocks), `focus` (never on the body, a detached element, or outside the editor once it has been in it; the toolbar and the mode button are allowed while the step left it there), `undo-all` and `redo-all` (undoing every step returns to the starting text, redoing as many restores the end; not checked after a return to blocks that cleared the history), `exception` (no uncaught error, no console error or warning, no API call that throws except its documented refusals), `a11y` (set size, position, expanded, selected, label of every block; in Chromium also the accessibility tree), `line-numbers` (Chromium), `selection` (selected and focused blocks are in the tree), `stuck` (a step over 10 s / 30 s, a page that does not answer; a worker that runs more than `--timeout-min` is killed and its seed recorded as a crash).
- **A failure's signature** is `engine :: invariant @ op :: message` with numbers, quoted text and block names removed; at most 20 full records are kept per signature, the rest are counted. A Chromium failure is run again alone and counts only if it fails again (a "load flake" otherwise). A worker that dies is a crash: the seed it was running is run alone, recorded if it dies again, and the batch is run again without it.

**Triage.** `summary.md` lists new failures first, most common first, each with a replay and a promote command. `-- --replay 10042` (or `--replay "<signature text>"`) replays the record; `-- --replay-seed 10042 --jsdom` runs a seed again from scratch (for a crash); `-- --promote 10042` prints a regression test (a jsdom `it` calling `runJsdom`, or a Playwright `test` calling `runChromium`) to paste into `spec/soak-regressions.test.ts` or `e2e/soak-regressions.e2e.ts`; `-- --known "<text>"` moves failures whose signature contains `<text>` to the collapsed "known" section; `--skip a11y,focus` stops checking an invariant that a known finding makes fail first, so that the others get their turn.

**What it cannot do:** see pixels, use a screen reader, a touch screen or any browser but Chromium, or say what an operation should have done (a drop that lands in the wrong place is not a failure); the Chromium engine reaches a drop target by the demo's own elements (`.blocks-gap`, whitespace of the scroller, the trash can), so a drop onto a spot that has none is simply not made.

**What the smoke found (to triage; not analysed yet):** `a11y` set size one more than the blocks drawn (probably the comment attached to a block counts in `aria-setsize` but has no item of its own); `focus` on the page body after a replaced document (the focus rule of the next round); line numbers 30 to 40 px away from their line in Chromium after a removal or a toolbar drop in a long program; an uncaught `Field is not present in this state` after a toggle of the mode in Chromium; API calls that insert into an empty list of a node without a closing bracket (`declare`, `class`) throw `... has no closing bracket to go before` (treated as a documented refusal).

## Thirty-seventh round: focus follows a block that an API edit replaces (decision, 2026-11-23)

If a block has the focus and an API call changes its contents (a `dispatch` with changes inside it, `replaceText`, `insertText`, `removeNode`, a replaced document), the block that replaces it at that place (`placeOf` / `resolvePlace`, then the nearest drawn block) gets the focus; it does not fall to the page body or stay on a detached element. The restore code (`restoreFocus`) already did this for a focused block; what was missing was the focus in a box that is no block's: the pending box of top-level typing, which a replaced document removes (the first thing the soak runner found, seed 10084). The snapshot taken before an edit now remembers where such a box was (`boxPos`), and `restoreFocus` gives the focus to the block at that place when the box is gone. Tests: `spec/focus-api.test.ts` (24: an edit inside the focused block, `replaceText`, `removeNode`, a replaced document with the same and with fewer blocks, an edit elsewhere leaves the focus and `focusRestores` alone, the pending box, an open edit box). `e2e/ported/focus-dropped.e2e.ts`: the ported test cannot pass (it removes the focused element by hand and puts a clone back, then calls the CM5 `refresh`: no edit happens, so nothing in CM6 can notice), its skip is now class N with that reason, and an edited Chromium test of the decided rule (a dispatch inside the focused call, then a replaced document) is next to it and passes.

## Thirty-seventh round, continued: comments are not counted, and a comment that goes with a block is not a block (decision, 2026-11-23)

This replaces "attached comments are still blocks of their own". **Counts:** no comment shows in any count: `aria-setsize` / `aria-posinset` of the roots and of every list (`drawnIn` in `src/render.ts`: no comment, and at the top level no `error` root), the `${slot.length}` of the `describe` templates (they already filtered comments; the default wording of `lezer.ts` now does too), the "At the top level, this program contains ..." summary, "read children" (Shift-backslash). A comment that is drawn as a block (below) has no `aria-setsize` and no `aria-posinset`. **Visibility:** a comment that goes with a block (`ownerOf`, one place in `src/lezer-view.ts`, so the table's `attach` rule decides) is still a node of the tree and still has an element, but that element has no `role`, no `tabindex`, no label, no level (`aria-hidden="true"`, class `blocks-attached`, `display: none`; a line that holds only such a comment is not shown either): the block it goes with shows the words as before (the popup `span.blocks-comment` while focused, the marker, `data-comment`, "with comment: ..." in its label). It is the same element as before, so the list's slots and gaps stay in step with the tree; `refreshComments` repaints every comment after an edit, so a comment that comes to go with a block (or stops) changes between the two states. Keyboard and search: Home, End, Up, Down, the cursor-based next/previous and the search skip such a comment (`ed.isAttachedComment`); Shift-Ctrl-] on the block edits the comment as before. **Drawn but not counted** (a comment that goes with no block): a top-level comment with a blank line around it; a comment in a list with blank lines around it (or after the last item on a line of its own, after a blank line). A comment alone in an empty list (`f(` newline `// only` newline `)`) is no node at all (it stays in the call's text, as before). The soak's a11y check (`spec/soak-dom.ts`, run by the jsdom engine and by the Chromium one; `e2e/a11y.e2e.ts` has its own copy) counts the treeitems that are not comments, wants no count on a comment and no role on a hidden one. Tests: `spec/setsize.test.ts` (three languages: above, trailing, blank-line top-level, in a list, an edit that changes which it is), `spec/attached.test.ts`; edited: `spec/comment-audit.test.ts` (no position, no `comment` in the summary), `spec/ported/summary.test.ts`, `e2e/ported/collapse-all-focus.e2e.ts` (the first treeitem is the form, not the comment above it).

## Thirty-eighth round: soak triage (the first hour of soak, 2026-11-23)

The first real soak ran for an hour on `b605fc27` (before the comment rule): jsdom 74,680 sequences, 466 failed (0.62%), 157 distinct signatures; Chromium 1,428 sequences, 495 failed (34.7%), 63 distinct; 0 crashes. Every stored failure record (455 jsdom, 443 Chromium) was replayed on the tip with the same steps, group by group (largest first), and each group was classified: **real bug** (the editor behaves wrongly: fixed, with a regression promoted from the soak), **checker** (the invariant or the harness was wrong or did not model a decided behaviour: the checker is fixed, with a note in its file), **known** (a decided difference), **open** (not understood or not fixed: smallest seed and a hypothesis). The regressions are `spec/soak-regressions.test.ts` (jsdom) and `e2e/soak-regressions.e2e.ts` (Chromium); a hook for looking at a run by hand was added to both engines (`onStep` of `runJsdom` and `runChromium`).

**Result.** jsdom: 455 stored records, 436 passed after the fixes of the first nine commits (the 19 left are all in the "open" rows). A new five-minute run on the final tip: **7,640 sequences, 1 failed (0.013%, 1 distinct; before 0.62%, 157 distinct)**. Chromium, five minutes on the final tip: **630 sequences, 10 failed (1.6%), 2 distinct** (before 34.7%, 63 distinct). Nine of those ten are one signature, `undo-all` around two mode toggles (the sequence also showed that a docstring edited in a one-line box lost its line breaks: fixed with a `textarea`, `spec/soak-regressions.test.ts`; the `undo-all` itself is the open row about mode toggles); the tenth is the open `dragSelection` row below.

| group (first run)                                                                                                                                                                                                                                        | count                          | class                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | status                                                                                                                                                             |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| jsdom: DOM is not what a fresh drawing gives, `@data-index` of a gap (after undo, moveNode, focus, pasteText, ...)                                                                                                                                       | ~130                           | real bug: an open edit box is a child of the list, so the gaps are not at even positions; a removal or an undo numbered the box                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | fixed (`renumberGaps`, `gapsOf` in `render.ts`)                                                                                                                    |
| jsdom: `posinset # but position #`, `setsize # but # siblings drawn` (insertText, insertTemplate, textEdit, removeNode, ...)                                                                                                                             | ~55                            | the same bug (the box shifts the positions)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | fixed (the comment rule had not been the cause)                                                                                                                    |
| jsdom: DOM is not what a fresh drawing gives, class `blocks-has-comment` after toggleMode                                                                                                                                                                | ~76                            | real bug: a comment that came with an edit made in text mode had no element, so no neighbour was repainted when the blocks came back                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | fixed (`refreshComments(true)` in `switchMode`)                                                                                                                    |
| jsdom: keyboard focus on the page body (focus, insertTemplate, pasteText, moveNode, editBox, ...)                                                                                                                                                        | ~60                            | (a) checker: jsdom's `focus()` finishes the move on a block that the blur handler of an open box has just replaced; Chrome keeps the focus the handler gave; (b) real bug: `focusNode` of a block that an edit took out of the tree, of text that did not parse (an error node), of a comment that goes with a block, or of a block inside a collapsed block                                                                                                                                                                                                                                              | (a) checker fixed (`spec/soak-jsdom.ts`); (b) fixed (`focusNode`, `isDrawn`, `hiddenByFold`)                                                                       |
| jsdom: `removeNode`: a removal changed more than the removed blocks                                                                                                                                                                                      | 30                             | checker: a comment left alone in an emptied list is no node; a text the parser had to recover from is read as the recovery guesses; a Python `{x}` emptied is `{}` (an empty dict); the oracle ignored none of these                                                                                                                                                                                                                                                                                                                                                                                      | checker fixed (`spec/steps.ts`)                                                                                                                                    |
| jsdom: `a block has no aria-label` (textEdit, moveNode, removeNode)                                                                                                                                                                                      | 17                             | real bug: a block whose parts are all empty (`import :struct`) described itself as ""                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | fixed (`describe` falls back to the block's name)                                                                                                                  |
| jsdom, Chromium: `redo-all`                                                                                                                                                                                                                              | 8 + 18                         | checker: a sequence that ends with an undo has a redo history of its own, so redoing as many as were undone is not the end state                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | checker fixed                                                                                                                                                      |
| Chromium: `line-numbers` (textEdit, dragTemplate, dragSelection, click, focus, dragBlock, select, removeNode, key, ...)                                                                                                                                  | ~330                           | (a) real bug: a line's height changes without an edit (a box opens in a block, a gap grows under the mouse as a drop target, a leaf box on click) and CodeMirror kept the heights it had measured, so the numbers below drifted until the next edit; (b) checker: a line that starts with text (the indentation before a root after a bad dedent, the `else` of a Python `else:`) has its number beside that text, not the block, which a block-level widget puts below; (c) harness: a click on a block that is wider than the window, or under the toolbar, hit nothing and moved the focus to the page | (a) fixed (`remeasureHeights` when a box opens or closes, and one `ResizeObserver` on every drawn root); (b), (c) checker fixed (`grabPoint` in `e2e/soak-run.ts`) |
| Chromium: `undo-all`                                                                                                                                                                                                                                     | 37 (+9 in the five-minute run) | (a) real bugs: undo with everything collapsed gave the focus to a block inside a collapsed block, the focus fell to the page body and the next Ctrl-Z went nowhere; (b) checker: no block to focus (only text that did not parse): the keys must go to the editor; (c) the sequence's own undo                                                                                                                                                                                                                                                                                                            | (a) fixed (`hiddenByFold`; a multi-line string edited in a one-line input lost its line breaks when the box was left: a `textarea` now); (b), (c) checker fixed    |
| Chromium: `Field is not present in this state` (toggleMode)                                                                                                                                                                                              | 7                              | real bug: closing the top-level box asked a state field that text mode removes                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | fixed (`field(pendingField, false)`)                                                                                                                               |
| Chromium: `node # is no longer in the tree` (replaceDoc, textEdit, removeNode, insertText)                                                                                                                                                               | 11                             | real bug: an open leaf box committed its text to a block that an edit had taken away                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | fixed (`dead()` in `box`)                                                                                                                                          |
| Chromium: `insertBefore ... is not a child`                                                                                                                                                                                                              | 3                              | real bug: the second leaf box was put before the first one's input, which had just been removed                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | fixed (`editLeaf` closes an open box first)                                                                                                                        |
| Chromium: focus on the page body (editBox, comment, click, undo, ...)                                                                                                                                                                                    | ~17                            | real bug (a comment that has the focus and comes to go with a block is hidden: the focus fell to the body) fixed; the rest checker (clicks outside the editor, the focus a closed dialog hands back to the mode button)                                                                                                                                                                                                                                                                                                                                                                                   | fixed / checker fixed                                                                                                                                              |
| Chromium: `RangeError: Selection points outside of document` (topLevelType)                                                                                                                                                                              | 1                              | checker: the harness read the length before the focus moved and closed a box that wrote its text                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | checker fixed                                                                                                                                                      |
| after the first fixes (new in the five-minute runs): jsdom focus on the page body after a collapse-all (editBox, key, typeIntoBlock, comment); Chromium focus on the body after a replaced document whose first root is a comment that goes with a block | 45 + 13                        | real bugs of the same kind as above (a block inside a collapsed block, a hidden comment, was given the focus)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | fixed                                                                                                                                                              |

**Open (not fixed), with the smallest seed and a hypothesis.**

| group                                                                                                                                                              | count                                                         | seed                                                                                                                                                                                                                             | hypothesis                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| jsdom: tree or DOM not what its own tree gives (`from is #, expected #`, `parent/slot link wrong`, `program ends at #`, a root in the viewport without an element) | 19 records, 17 groups; 13 of them on text that does not parse | 25648 (Python, 1 step: a `moveNode`); 51015 (Python, 4 steps: an `insertTemplate`); 75758 (Scheme, 5 steps: replaceDoc, template, top-level typing, moveNode, undo)                                                              | the six that happen on text that parses all involve a Python comparison chain (`a < b + c == d`, the `rest` list) or a moved node; an operation puts a node or a template into the `rest` list of a binary chain, the text it writes does not read back as that structure, and `reconcile` (anchors and a Bail) leaves links that point to the old tree. The 13 on text that does not parse are the recovery of the parser reading differently after an edit (not a failure by the old checker's own rule); both need a look at `reconcile.ts` with an anchor in a `rest` slot |
| jsdom: `removeNode` of the name of a Python default parameter                                                                                                      | (in the removeNode group)                                     | 11430                                                                                                                                                                                                                            | `def f(a, final=False)` is two sibling literals in `params` (`final`, `False`), so removing `final` writes `def f(a, =False)`, which does not parse and the API does not refuse; a decision for the table (QUESTION 1)                                                                                                                                                                                                                                                                                                                                                         |
| jsdom: a line comment moved or inserted inline swallows the rest of its line                                                                                       | 1                                                             | 62182                                                                                                                                                                                                                            | `moveNode` of a comment (it is no block now that it goes with a block) into a call's list writes `g(#if a:, bx, 2)`: the comment runs to the end of the line; the API should refuse or put the comment on its own line (QUESTION 2)                                                                                                                                                                                                                                                                                                                                            |
| Chromium: `undo-all` / `redo-all` around mode toggles that were pressed during a morph                                                                             | 13 + 4, and 9 of the 10 failures of the last five-minute run  | 223 of that run (Python, 4 steps: a click on a docstring, a top-level paste, two toggles; the record is in `soak-results/final-chromium`, the first run's file has another seed 223); 229 of the first run (JavaScript, 6 steps) | the harness' model of when the history starts over (`historyReset`, text edited in text mode) misses the case of a text edit made in blocks mode followed by a refused switch back; or a real extra clear; needs the history events printed per step                                                                                                                                                                                                                                                                                                                           |
| Chromium: `line-numbers` after dragSelection / textEdit / removeNode (about 8)                                                                                     | ~8 of 330                                                     | 1053, 1313, 1252                                                                                                                                                                                                                 | the heights follow now, so these are lines whose block is taller than the line (a template string, a long comment popup) or a morph; not looked at                                                                                                                                                                                                                                                                                                                                                                                                                             |
| Chromium: focus on the page body after undo, after a replaced document + undo                                                                                      | 1                                                             | 562                                                                                                                                                                                                                              | the history item remembers the focus of the first edit it merged; after a replaced document the remembered path does not exist in the text it goes back to                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Chromium: `consistency` (not what its own tree gives) after dragSelection                                                                                          | 1                                                             | 579                                                                                                                                                                                                                              | the same family as the first open row                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |

**Questions that need a decision (not code).** (1) A Python default parameter `final=False` is two sibling literals; should `removeNode` of one of them remove the pair, refuse, or stay as it is? (2) Is a comment that goes with a block still a thing the API may move or insert: if so a line comment must go on a line of its own; if not `moveNode` and `insertText` should refuse it. (3) Python sets `{a, b}` have no block (their elements appear in the parent's list); is that wanted?

**Not marked `--known`.** Nothing in the first hour was a decided difference; the gutter, comment-count, drop-rule and undo-history decisions of the task were all respected by the checkers as they stood. (`--known "<text>"` stays available for the three questions above if they are decided "as is".)

## Thirty-ninth round: the open rows of the soak triage (2026-11-23)

The open rows of the thirty-eighth round were taken in order, each with a regression promoted from the soak (`spec/soak-regressions.test.ts` for jsdom, `e2e/soak-regressions.e2e.ts` for Chromium). The three behaviour questions (Python default parameter, a comment moved through the API, Python sets) were not touched.

**What was found, row by row.**

1. _`undo-all` / `redo-all` around two mode toggles (Chromium)._ The editor was right and the soak was wrong, in two ways. (a) The second toggle is refused when the text does not parse (a pasted `(f 1)` in Python), its message is a modal dialog, the page is inert, and the Ctrl+Z of the check went nowhere: the harness now closes a dialog before it undoes (seeds 223, 229, 295, 382, 448, 508, 522, 583, 713 all pass). (b) The harness counted only typed edits as "edited in text mode" and read the mode right after the press, before a switch made in the middle of the morph had happened: a replaced document in text mode, an undo or a paste are edits too, and the return to blocks is noticed after every step (seed 1042). The rule stays as decided: the history is dropped on the way back to blocks if the text was edited in text mode, and only then; no case was found where it is dropped otherwise. The message of `undo-all` and `redo-all` now says where the two texts first differ.
2. _`dragSelection` tree mismatch (seed 579) and the jsdom "tree or DOM not what its own tree gives" rows (seeds 15213, 25648, 51015, 75758 and the others on text that parses)._ One real bug in `reconcile.ts`: an old node that the new tree uses as an ANCHOR in another place (the call after a comparison, when a template or a drop splits the chain in two statements) was still taken as the counterpart of a different new node and given its fields, so it was in two places (a `rest` slot of the first statement and of the second): stale links and positions. `reconcile` now gives up the old root (`Bail`, the way of any anchor that cannot be placed) when the old node is an anchor. Ten of the twelve stored records of this group pass; the other two are the comment question (62182) and the next item.
3. _jsdom, text that does not parse (seed 25711, the only one left of the 13)._ A fast path read the roots after a change as "the old text read the same" when the old tree had no error. An error that the edit makes in the roots it touches makes the parser recover with zero-width error nodes in a root AFTER them, whose text did not change: the touched part of the new tree is now looked at first (small), and the slow path (errors beyond the change) is used when it holds an error. The other 12 were the reconcile bug of item 2.
4. _Chromium, focus on the page body after a replaced document and an undo (seed 562)._ Not reproduced: the record (and every stored `replaceDoc` + undo focus record, 33 of them) passes on the tip; it was fixed by the focus commits of the thirty-seventh round and the leaf-box ones. The record stays as a regression. The code path asked about (a remembered path that does not exist in the text it goes back to) falls to `restoreFocus`, which takes the block at the mapped position, and to `keepFocusInEditor`; a case that still ends on the body was not found, so nothing was added.
5. _Chromium `line-numbers` (about 8 unlooked at, and the 135 stored records of the later seeds replayed)._ Two real bugs. (a) A root whose widget CodeMirror replaces by the widget of the same node (any edit before it) was no longer watched for its height: the old widget's `destroy` unwatched the element that the new widget had just watched. The line numbers then stayed a few pixels off while a block was dragged over a root (seeds 400082, 400454, found by the new run; 1252 is the same family). (b) After a block is moved to a gap, CodeMirror measures a frame in which the page is laid out without a height that comes back, and nothing reports the size after it: the heights are now read again two frames after an edit (seed 1252). 1053 and 1313 pass.

**Two failures of the new run, besides those**: `exception` "Calls to EditorView.update are not allowed while an update is in progress" (seed 300077): Chromium sends the blur of a focused input that an update has just removed while that update is still going on, and the close handler of the top-level box dispatched; `clearPending` now waits for the update to end. `a11y` "setsize 11 but 6 siblings drawn" on the first check (seed 300005): a program taller than the window has only some of its roots drawn; the check now accepts positions that go up by one from where the drawing starts, with the set size of all (the checker was wrong).

| row                                                                                    | before                           | after                              | kind                                                      |
| -------------------------------------------------------------------------------------- | -------------------------------- | ---------------------------------- | --------------------------------------------------------- |
| Chromium undo-all / redo-all around mode toggles (223, 1042, ...)                      | 9 of 10 failures of the last run | 0                                  | checker (dialog open; edits made as text; mode read late) |
| Chromium dragSelection tree (579); jsdom tree or DOM (15213, 25648, 51015, 75758, ...) | 1 + 12 records                   | 0                                  | real bug: reconcile of an anchor                          |
| jsdom text that does not parse (25711)                                                 | 1                                | 0                                  | real bug: errors of touched roots                         |
| Chromium focus on the body after replaceDoc + undo (562)                               | 1                                | 0 (not reproduced; kept as a test) | fixed earlier                                             |
| Chromium line-numbers (1252, 400082, 400454)                                           | ~8                               | 0                                  | real bugs: unwatched root, a measure in a transient frame |
| Chromium exception, update in progress (300077)                                        | new                              | 0                                  | real bug                                                  |
| Chromium a11y setsize of a tall program (300005)                                       | new                              | 0                                  | checker                                                   |

**Failure rates (five minutes each, `--hours 0.08`).** jsdom: 7,640 sequences, 1 failed (0.013%) before; 7,240 sequences, 0 failed after (the failure before was 15213). Chromium: 630 sequences, 10 failed (1.6%) before; after the first six commits 636 sequences, 2 failed (0.31%: 300005 and 300077, fixed in the next two commits), then 672 sequences, 2 failed (0.30%: 400082 and 400454, the unwatched root, fixed in the next commit); on the tip after those, 702 sequences, 1 failed (0.14%: seed 500200, the same "update in progress" exception as 300077, from the blur of an edit box that an update removed: `interact.ts` now handles that blur when the update is over, with a regression). The full Chromium suite passed (315 of 315) before the last two commits; the edit-box files and the soak regressions (58) after them.

**Open.** The three behaviour questions of the thirty-eighth round (the comment of 62182 is question 2). Nothing else is known open from the stored records; the new runs will find more.

## Fortieth round: the Python default parameter is one block (2026-11-23)

**Decision (user).** `def f(a, final=False)`: removing the parameter removes name and default; removing only the default keeps the name (`def f(a, final)`, the `=` goes with the value); the pair is one block and counts as one item in sibling counts, navigation and the spoken description. This closes QUESTION 1 of the thirty-eighth round (seed 11430).

**What was built.** Lezer gives `ParamList(VariableName, AssignOp, Boolean, ...)` with no node for the pair (and `TypeDef(":", type)` before the `AssignOp` for `a: int = 1`). The table has a new optional field `pairs: { ParamList: { op: "AssignOp", row: "DefaultParam" } }`: when the adapter looks through such a node, each comma item that has the operator becomes ONE candidate of row `DefaultParam` (members tagged PairName / PairType / PairValue; an item with no name or no value stays as it was). The row (`lang-python.ts`) has slots `name` (one), `annotation` (list, glue ":") and `value` (list, glue "="); lambda parameters use the same `ParamList`, so they are the same block. Removal: when the whole list slot goes and the slot has a glue sign, `removeChanges` also takes the sign and blanks back to the part before it (`final = False` -> `final`, `a: int = 1` minus the annotation -> `a = 1`). This also makes the alias of an import (`a as b`) and the value of `x = 5` go with their sign.

**Also found.** `moveNode` of a Python parameter wrote `def f(a, b final=False)`: the `params` list had no separator in the table (now `", "`).

**Tests.** `spec/python-default-param.test.ts` (shape, spoken name and set size, whole-parameter removal, default-only removal including `a: int = 1` and a lambda, annotation removal, moveNode, replace value) and the soak record of seed 11430 promoted to `spec/soak-regressions.test.ts`. The Python Chromium specs (move, drag, typing, select, smoke, a11y) pass; no new e2e was added. Still open: question 2 (a comment moved through the API) and question 3 (Python sets, wanted without a block).

## Forty-first round: a moved comment goes on its own line (2026-11-23)

QUESTION 2 of the thirty-eighth round is closed by the user's decision (api map, Decisions, "TO BE REVISITED"): a block that has an attached line comment, moved or inserted where the comment would swallow the rest of its line, takes the comment to its own line directly above it (comment, one line break, indentation, block), in every language; a block comment or a comment already at the end of a line is not touched. Seed 62182 was in fact two bugs: the comment ABOVE a moved block was joined to it with the list separator (`g(#if a:, bx, 2)`), which `moveNode` now writes as `g(\n#if a:\nbx, 2)`; and a comment added to a block next to an error (`; y`) made the parser recover with a zero-width root, for which the editor built a replace decoration that CodeMirror refuses ("Invalid range for replacement decoration"); a root of no width is now not drawn (`drawn`, and the checker agrees). The seed is promoted to `spec/soak-regressions.test.ts`; `spec/comment-own-line.test.ts` has one test per language (text after the move, the comment goes with the moved block, none drawn as a block, the oracle) plus `insertText`.

## Forty-second round: the toolbar is deferred

Decision (user): no toolbar in the CM6 experiment for now. The 14 jest tests that need the real toolbar of primitives, and the Chromium `toolbar-drag` row about one undo after a toolbar drop (the open design question: our two undos, the first goes to the box the dropped template opens, against the old editor's one), are marked `DEFERRED-TOOLBAR` in `e2e/ported-blockers.csv` and `scripts/ported-blockers.py`. They are neither excluded nor eligible; they come back when a toolbar is built.

## Forty-third round: the 3-hour soak's failures (2026-11-24)

The soak of code e02c1ffe (3 hours, 201,040 jsdom and 4,548 Chromium sequences) kept 41 records. What each row was:

1. **Removals (11 records, jsdom): fixed.** Not a side effect of the Python default parameter: the removed block was in every case a call argument or element that sat on a line of its own between its brackets (`f(\n    x)` minus `x` left `f(\n    )`, also `[\n 2]` in JavaScript and `def f(\n    b)`), a node of no width in a list (a recovered error block, or a comment found inside the neighbour before it) that made the change run backwards ("Invalid change range 290 to 285"), a bare arrow parameter (`t=>ue` lost the blank before the `=`), and two oracle cases that are language facts: the content of a Python grouping paren, `f(a, (b))` minus `b`, is the empty tuple `()` (like the `{x}` set of the thirty-eighth round; the oracle skips the tree comparison there). The decided default-parameter behaviour is untouched. `removeChanges` in `src/lezer.ts`.
2. **"root N is in the viewport and its element is not in the document" (8 records): fixed, a CodeMirror quirk.** A move with two separate changes inside one root (`tot` replaced by `undefined`, `tot` put into `[]` next to it) kept the mapped widget decoration of the root; CodeMirror 6.43's tiles for the lines after it came out the wrong length and the last lines were not drawn at all (the doc had 6 lines, the DOM 4). Not from 5db7209b or 67a0b839 (tried the code before each). A root with two or more separate changes inside it now gets its widget set again. `src/lezer-view.ts`, the field's reconciled-roots loop. The a11y seeds of row 3 that pass now were mostly this (a root that is not drawn is not counted).
3. **a11y set size and position with comments (8 records): two causes.** Six of them were row 2's missing lines. Two (196454, 166412) were a root of no width (a recovered `;`, a zero-width `return`): the editor does not draw it (5db7209b) but still counted it in `aria-setsize` and `aria-posinset`; `counts()` in `src/render.ts` is now the one rule for drawing and renumbering (comments, error roots and roots of no width are not counted). The comment rule itself was not broken.
4. **Tree against its own tree (6 records): fixed, in the "which roots are kept" rule.** A root after the edit was kept because the Lezer errors beyond the touched roots were the old ones, but the parser had read it another way (`[]` as an array or as a pattern; `=>` as an assign or an arrow). Three holes: a zero-width error node at the end of the touched part was not looked at (the scan now takes one more at each end), errors in untouched roots between two touched ones were not compared, and the same errors left beyond an edit that touched an error. Roots up to the last error are now read again when the edit is next to an error; roots after the last error stay kept. The cost: in a broken document an edit beside a broken place reads the roots up to the last error again (a fresh read, not a rebuild: reconcile still keeps the nodes that agree). Python `params` offsets (191658) were the same cause.
5. **Chromium "focusedNode() is only available in block mode" (5 records): OPEN, and not a harness problem.** The page error comes from the editor itself: the close handler of the top-level typing box (`pendingBox` in `src/interact.ts`, the line after `ed.focusEditor()`) calls `ed.focusedNode()`, which throws in text mode, when the box is closed by a blur after the toggle to text mode (seeds 1337, 1606, 3413, 3546; 4569 comes through search, `src/search.ts`, the same reader). The soak's own calls are fine. The fix is one test of `isBlockMode()` there and in search; you said not to change the editor for this row, so it waits for your word.
6. **Chromium: fixed.** 1115, 3576: the popup of a comment is held at the bottom edge by a class (`blocks-comment-above`) set when its block gets focus; it was left on when the focus went away without a blur (undo, drop), and the checker took it for a difference from a fresh drawing. The class is let go with the focus now, and the checker ignores it (it is where the popup is, not what is drawn). 3764: not an editor bug: CodeMirror also draws the line of the selection wherever it is, so a tall program shows roots 1 and 5 to 8; the soak's position rule now wants only increasing positions inside the set size.

**Tests.** 23 new soak regressions in `spec/soak-regressions.test.ts` (one per record that replays; seed 116299 passed on replay before any fix) and 3 in `e2e/soak-regressions.e2e.ts`.

## Forty-fourth round: the summary functions, and the error notice with its report form and watcher (2026-11-24)

Branch `experiment/cm6-summary-errors`, two features of the old editor that were not built.

**Summary.** The old editor's `describeKinds` / `summarizeProgram` (`src/summary.ts`) and its two readers, "Read Ancestors" (`\`) and "Read Children" (Shift-`\`), exist as keys already (the summary itself was said once, when blocks were first drawn, from code inside `lezer-view.ts`). Now `src/summary.ts` has the two as pure functions over `Kind`s (a type, a label, a plural, an orphan flag), and the editor has methods that the keys use: `ed.summarizeProgram()`, `ed.describeKinds(nodes)`, `ed.sayProgramSummary()` (said through `ed.say`, the same live region), `ed.readAncestors(node)`, `ed.readChildren(node)`, `ed.summarizeBlock(node)`. Words come from each table row's `label` (an unparsed piece is "unparsed text") and the language's `describe`. Comments never count (the old editor counted a comment that goes with no node; the pure functions keep that as `orphans: "count"`, the editor never asks). No new key: the old editor binds none for the summary.

**Error notice.** The notice (a key that met an error) now has a "Report this problem" button that opens a form: the report as text in a read-only textarea (the error, the program, the activity log as `ed.exportActivity()` gives it, mode, language, browser; a fenced `cmb-report` JSON block, as the old issue body had), "Copy", "Close", and "Send" only when the page passes `onReport`. NOTHING is sent by the editor and there is no address in it (the old one opened a new issue of the project's GitHub in a tab). `onError(error, report)` is called when the notice is raised. The watcher (`src/error-report.ts`, `watchUncaught`) listens to `error` and `unhandledrejection` on the window, as the old one did, only for an error within 2 seconds of something done to the editor (the recorder's last entry), is on by default as the old one's was (`watchUncaughtErrors: false` turns it off), never cancels the event, and goes with `ed.destroy()`. `reportError` also writes the error to `console.error` (the old editor logged it). Not a Redux anything: the report is a plain value.

**Tests.** `spec/ported/summary.test.ts`: the 2 skipped tests run, plus pure-function and per-language (Scheme, JavaScript, Python) tests of the methods. `spec/ported/error-notice.test.ts`: the 3 empty-bodied skips are real tests (report opens with error and recorded actions and goes away; an uncaught error right after use counts; one long after is ignored), plus Send / onReport / onError, handler failure, rejection, not cancelled, destroy, watcher off. `e2e/error-notice.e2e.ts` (Chromium, 3 languages): a real uncaught error shows the notice, is still an uncaught page error, the form shows the text, no request is made. Old tests not ported: none of these five remain (the old "opens a report" asserts a `window.open` of a GitHub URL; its CM6 form asserts the report text and that `window.open` is not called). `ported-blockers.csv` lost 5 rows.

**Decisions for the user.** (1) Is the watcher on by default? It is, as the old editor's (a library that installs window listeners by default; the 2-second rule keeps it from reporting errors of the page). (2) What the report holds: the whole program and the activity log (as the old report did; the text of a keystroke is not recorded, only committed text and keys), shown to the person before anything can leave. (3) Whether a "Send" is wanted without `onReport` (no: the page decides where it goes). (4) A key for the program summary on request (none today).

## Forty-fifth round: top-level typing is written at the cursor (2026-11-24)

**What.** Text typed or pasted where no block is (`pendingBox`, `ed.topLevelInput`) was committed as "a new root at list index N" (`ed.insertText`), which put the block next to a neighbouring root and ignored blank lines. Probed in Chromium (type "C", Enter): `"A\n\n\n\nB\n"` with the cursor at 3 gave `"A\n\n\n\nC\nB\n"`; `"A\n\n\n"` at 3 gave `"A\nC\n\n\n"`; `"\n\nA\n"` at 0 gave `"\n\nC\nA\n"`. The old editor writes the text AT the cursor (its quarantine range): `"\nB\n\n"` with the cursor at the end, then C and Enter gives `"\nB\n\nC"`.

**Now.** `ed.insertAt(at, text)` / `ed.refuseAt(at, text)` (the refusal check looks at the cursor, not a list index). When the line of `at` holds no block text (a blank line, an end of the document, only whitespace around the cursor) and no root contains `at`, the text is one change `{from: at, to: at, insert: text}` with no line break added; several blocks typed at once go there as typed. Next to a block on its line it is the old rule (`ownLineChange` on the root list: a separator as needed). `insertText(slot, index, text)` is unchanged for API callers. Still one undo step, focus on the first block written, text that does not parse is refused with the box open and red, a paste that parses is committed at once by the same rule. Python: only whitespace follows the cursor on its line, so nothing glues to the next statement; a cursor after indentation writes an indented statement, which the parse refuses as usual.

**Tests.** `spec/typing-at-cursor.test.ts` (Scheme, JavaScript, Python), `e2e/typing-at-cursor.e2e.ts` (the three probes, Chromium), and `e2e/ported/undo-redo.e2e.ts` now expects the old editor's `"\nB\n\nC"` (its EDITED remark is gone).

## Forty-sixth round: the soak generator is widened, and documents can be long (2026-11-24)

**Why.** The 280,000 soak sequences found only the bugs that fit in 3 to 10 lines. A real one (focus lost when the focused block scrolled out of CodeMirror's viewport, seed 3369) needed a long document.

**Long documents.** `randomProgram` now draws a program size first: with the share `longDocs()` (18% by default) the program is a LONG document (`longProgram`) of 60 to 400 top-level forms, built from generated programs, the hand-written ones and chunks of the real corpora, with blank lines and some comments between them, in each language; the rest stay small as before. Turn it off with `--no-long-docs` (or `--long-docs 0`); `--long-docs 1` makes every program long (the flag sets `CMB6_SOAK_LONG_DOCS`, which the workers read). A long document gets fewer steps (`stepsFor`: the invariants read the whole document after every step; 100 steps become about 20 at 400 forms, never fewer than 12). In Chromium its step list also gets more `scroll` steps, and two new ones: `scrollKey` (scroll, then a key: the focused block may be outside the drawn part) and `scrollToggle` (scroll, then the mode button). The steps' fractions still pick among the blocks that exist (jsdom: all; Chromium: those that are drawn). A seed gives the same sequence for a given generator version; this change alters what the existing seeds produce, but recorded regressions replay their stored steps.

**Wider steps (both engines unless noted).** `pasteMulti` (2 to 4 forms pasted at the top level), `brokenText` (text mode, an unclosed bracket or string or a stray token typed, then back to blocks: the error-recovery path of seed 259236), `undoRun` (2 to 5 undos or redos in a row), `collapseBurst` (3 to 8 blocks collapsed or expanded) and `collapseAllThen` (collapse all, then edit a block), `multiSelect` (select 2 to 5 blocks, then Delete, cut, or cut / copy and paste, by keys: Mod+x, Mod+c, Mod+v; jsdom sends the clipboard events the browser sends), `commentNear` (a comment on the block next to another comment), and multi-form snippets in the API's `insertText`, `pasteText`, `replaceText` and `replaceDoc`.

**Invariants.** No new one: the toggle at a scrolled position is covered by `focus` and `consistency`; a rule about the scroll position after a toggle ("it stays about where it was") cannot be stated safely, the morph and the line heights of undrawn lines move it legitimately.

**Tests.** `spec/soak-gen.test.ts` (determinism, the size mix, the 60 to 400 range, scroll weights, each new op with valid fields) and `scripts/soak-lib.test.js` (`--long-docs`).

**The first soak of the wider generator (2026-11-25, code f1f443f1; 141,600 jsdom sequences, 0 failures; 6,906 Chromium sequences, 1 failure).**

- _Fixed:_ Chromium seed 6258 (a "(" pasted at the top level of a 1,455-line JavaScript document). The unclosed paren makes the parser read on over the roots after it, to a zero-width error at the next statement, far from the edit; the fast path for a document with no error (`touchedErr`) looked only at the old roots around the change, saw none, and kept the roots beyond, where `[]` now reads as a pattern. The touched part now goes to the end of the top-level node of the new tree that ends it, and to the start of the next one. Regression: `e2e/soak-regressions.e2e.ts`.
- _Unreproduced (kept as a note, nothing to fix):_ Chromium seed 5495 failed under load and passed on the runner's rerun (counted as a "load flake"; its record was not kept). Replayed with `--replay-seed 5495 --e2e --steps 55` (the ramp's step count for that batch, a guess: the original sequence is not on disk) three times alone, three times beside a jest run and three times beside 2 x ncpu busy loops: it passed every time, in 15 s. No sign of a real intermittent bug; if it comes back, the runner's record of a flake should keep the sequence. jsdom seed 130680 (a "timeout" crash) and seed 130699 ("killed (probably out of memory)", code 72ee36f8, recorded 2026-11-25 07:51 UTC, about 8 hours before the runner was stopped) have empty log files and no steps; neither is in the final run's summary (no crashes). A SIGKILL is how the runner classifies a worker that the system killed for memory; it is not the stop at the end (the runner saves and prints its summary on SIGINT). Run alone with `--replay-seed N --jsdom --steps 70`, both pass (121 ms and 4.4 s), so the timeout and the kill were the batch adding up under load (a batch is 40 sequences in one worker), not one sequence.

## Forty-seventh round: editor options and touch in the soak (2026-11-25)

**Editor options per sequence.** A sequence now has an `editor` (`EditorChoice` in `spec/soak-gen.ts`), chosen from the seed by a generator of its own (`chooseEditor`), so the program and the steps of a seed do not depend on it. Half of the sequences (`CMB6_SOAK_OPTIONS`, 0 turns it off) differ from the default in at least one of: `lineNumbers()` and `EditorView.lineWrapping` (page extensions; the Chromium `line-numbers` invariant then runs over wrapped lines, and jsdom now has a gutter too), `collapseAll` (the editor starts collapsed), the four switches that exist for measuring (`reconcile`, `anchors`, `fastErrors`, `skipRoots`: off, the editor must come to the same blocks the slow way, so every invariant, `reparse` included, is a differential check), and a small `activityLimit` (2, 5 or 20: the log folds its oldest changes into its start text). The choice is stored in the record, so `--replay` and `--promote` reproduce it (`sequenceOf` keeps it; a record without one runs with `defaultEditor(engine)`: line numbers in Chromium, none in jsdom, everything else default). The jsdom runner builds the options with `editorOptions` (`spec/soak-jsdom.ts`); the Chromium page takes them as a fourth argument of `demo.show`.

**No read-only option.** The editor has none: `src/` never reads `EditorState.readOnly` or `EditorView.editable` (the one `readOnly` is a textarea), and programmatic dispatches ignore CodeMirror's read-only anyway. A soak of "edits must be refused" would report a feature that is not there; it belongs with the feature if it is ever built. There is no help option either (the help dialog is a key, not a setting).

**Touch (Chromium only).** The editor's own Pointer Events layer (`src/interact.ts`: a finger's press of 350 ms starts a drag, a finger that moves earlier is scrolling, a second tap on the focused block edits it) is driven with real touch events: `Input.dispatchTouchEvent` over CDP for the long press and the drag (Playwright's touchscreen can only tap), `page.touchscreen.tap` for taps. The context gets `hasTouch` only when a sequence has such a step, so the mouse sequences run as before. Steps: `tap` (optionally twice, 450 ms apart: the second-tap rule), `longPress` (let go where it pressed), `touchDrag` (same targets as `dragBlock`: gap, block, whitespace, end, trash) and `swipe` (a quick vertical move on a block: it must scroll, never drag; the step throws if the program changed). They are not weighted into the step table: `touchify` (own generator, seed-keyed) makes 30% of the Chromium sequences (`CMB6_SOAK_TOUCH`, 0 turns it off) touch sequences, turning 80% of their clicks into taps and 85% of their block drags into touch drags and one other step in nine into a long press or swipe. The other 70% of the sequences, and the other steps of a touch sequence, are what they were. jsdom has none of it: its events have no coordinates a drop could be found from, and the touch rules are tested directly in `spec/touch.test.ts`.

**Seeds.** The steps of every seed are unchanged; the new choices come from separate generators. A jsdom or Chromium seed whose options are the default and that is not a touch sequence runs exactly as before; the others run the same steps under other options (or with some clicks and drags made by a finger).

**Tests.** `spec/soak-gen.test.ts` (same choice per seed, the share, each option takes both values, steps independent of the options, touch share and ops, jsdom has none) and `scripts/soak-lib.test.js` (the record keeps `editor`).

## Forty-eighth round: two findings of the widened soak (2026-11-25)

**jsdom seed 216132, `stuck` at an `undoRun` (22.9 s): load, not a hang.** The record came from a run with two soaks loading the machine. Replayed alone it takes 0.5 s for the whole sequence (the `--replay` and a `--replay-seed` from scratch: 1.1 to 2.1 s with the start of Jest), three times in a row; eight replays at once on a machine with a load of about 3 each take 0.22 s. The step in question undoes five edits of a 12-line program, no quadratic path shows. No regression test (a timing test of a step is flaky by nature); the `stuck` invariant stays as it is (its limit is a wall-clock one, so a heavily loaded or sleeping machine can report it: look at a replay alone before looking at the code).

**Chromium seed 9057, `line-numbers` after a `dragSelection` (`lineWrapping` on): the heights CodeMirror held were 5 px short.** Every line below one block was 5 px lower than its number; the line was 394 px high and CodeMirror held 389 (`contentDOMHeight` 4365.5 against 4370.5 on the page, no measure scheduled). The log of CodeMirror's measure and of the observers showed it: a measure ran during the drag (the page 4365.5 px high, the gap under the mouse still open), and the release of the pointer then laid the blocks out again to 4370.5 px within the same frame, so no resize observer (CodeMirror's, the one of the roots) was told, and the existing check of the gutter (two frames after an update that reports a height change) compares the numbers with CodeMirror's heights, which were the stale ones. Not the "measure loop gives up" case (no warning), and not the harness (the page stayed wrong). The fix is in `src/lezer-view.ts`: `heightsStale` compares the height of each drawn `.cm-line` with `lineBlockAt`, `checkGutterLater` asks for a remeasure when they differ (and still redraws the gutter when only the gutter is old), and it now also runs two frames after the release of a pointer (`pointerup`, `pointercancel`, `mouseup`, `touchend`). Regression in `e2e/soak-regressions.e2e.ts` (seed 9057, the recorded steps and options).

## Forty-ninth round (2026-11-26)

### Focus follows a replaced block; height-check counters

**Focus follows a replaced block (the rule was already built in `a9578ae9`; this round pins its edges).** `restoreFocus` follows the focused block by its place (`placeOf` / `resolvePlace`), and falls back to the position mapped through the edit. The edges, each tested in `spec/focus-edges.test.ts` (three languages) and, for the several-blocks case, in `e2e/ported/focus-dropped.e2e.ts`: a root replaced by several blocks, the first has the focus; a root deleted by a dispatch, the block that took its place (the next one) has it, and the previous one when it was the last; a block inside a root that is replaced whole, the block at the same place; the collapsed root that holds an edit keeps the focus (the focus is on the collapsed block, since nothing inside it can take it). Removal differs from the old editor: its `computeFocusNodeFromChanges` focuses the block before the first deleted one (the first root if none, nothing if the tree is empty); here the block that takes the place of the removed one has it (the previous one at the end). Not changed: it was decided with `removeNode` and has its own tests. The ported `focus-dropped` test stays skipped (N): it removes the focused element by hand and puts a clone back, with no edit, so nothing in the editor can hear it.

**Height-check counters (`ed.heightStats()`).** Plain counters in `lezer-view.ts`: `checks` (`checkGutterLater` calls that scheduled a check), `staleCalls` / `staleTrue` / `staleMs` (`heightsStale`, the clock around it is the only added cost), `remeasures` (all calls of `remeasureHeights`), `repairs` (the check's own), `falsePositives` (a repair after which the heights CodeMirror holds were the same), `stillStale` (a repair after which `heightsStale` still said stale), `capped` / `cappedStale` (a check that wanted a repair and was refused by the cap `gutterRepairs` of 2, the second counting those with stale heights) and `gutterSyncs`. The Chromium runner reads them at the end of each sequence's first run (`onHeightStats` in `soak-run.ts`; `soak.e2e.ts` puts them in the result line as `heights`), and `scripts/soak-lib.js` totals them into the summary (`## Height check`: sums, the most repairs in one sequence, a SLOW flag for a sequence whose `heightsStale` took over 50 ms in all). Tests: `spec/height-stats.test.ts` (jsdom lays nothing out, so every check finds the page stale and every repair is a false positive), `e2e/height-stats.e2e.ts`, `scripts/soak-heights.test.js`.

**The cap of two repairs can stop a needed repair.** `gutterRepairs` is reset only by a check that finds both the heights and the gutter right. It counts the heights repairs and the gutter redraws together and is not reset by a new cause (a drag's pointerup). So after two repairs that did not end in a clean check (a re-measure that changes nothing raises no update, and no update means no further check), or with a disagreement that stays (the gutter), every later check is refused, including one for stale heights. A smoke of 22 Chromium sequences: 19 checks refused by the cap, 1 of them with stale heights (and 1 repair after which the page was still stale). Not changed (the user watches the counters first); the fix would be to reset the count at a pointer release, or after a quiet second.

**Soak runner (round 48b).** One soak per results directory (`soak.lock`, `--stop`, `--status`); Chromium takes half of the workers, at most 6 (`--e2e-cores`), jsdom may use up to 14; `--forever`; a load flake keeps its full record in `flakes.jsonl`, a killed or timed-out batch leaves a record in `lost.jsonl`, and a jsdom `stuck` is rerun alone before it counts; `--ingest-issues` reads the bug-labelled issues (read-only) into `issue-programs.json`.

**Seed 10126 (jsdom, python, a long document, one step: `insertText`) still fails after `lostText`:** `consistency ... roots[65].rest: 1 nodes, expected 2` (the record is from a82b96cf; replayed at 48abf371 with `--replay 10126 --jsdom --no-build`, which has `lostText` in `src/lezer-view.ts`, it fails the same way). It is the old incremental-parse limit, not fixed.

### The soak widened toward what Chromium finds (2026-11-26)

Nearly all real bugs of the last soaks came from Chromium (layout, scrolling, focus), almost none from jsdom. This round widens the generator and the Chromium steps toward that. Everything is in `spec/soak-gen.ts` (what a sequence does), `e2e/soak-run.ts` (how Chromium does it), `e2e/soak.config.ts` (which browser).

**Long documents.** `longDocs(engine)`: 18% for jsdom as before, 40% for Chromium (`CMB6_SOAK_LONG_DOCS` sets both, as `--long-docs` does; `CMB6_SOAK_LONG_DOCS_CHROMIUM` sets Chromium alone). The seeds of Chromium whose first draw falls between 0.18 and 0.4 now start from another (long) program and so run other steps; jsdom seeds are unchanged.

**The browser's own steps (Chromium only).** A third seed-keyed generator, `browserify` (the way `touchify` works: 60% of the Chromium sequences, `CMB6_SOAK_BROWSER_STEPS`, 0 turns it off; it replaces one step in seven), so the other steps of a seed, and every jsdom seed, are what they were (a test says so). The four steps:

- `resize`: the window's width (280 to 1920, half of them phone widths up to 414) and height, and `wrap` on, off or keep. Line wrapping is a choice of the page when the editor is created, so "on" or "off" makes the editor again from the same text with the other option (the history starts over: the undo-all check is then off, like after a return to blocks). The size is applied with `Emulation.setDeviceMetricsOverride`.
- `zoom`: 0.5 to 4, mostly fractional. The headless browser has no page-zoom command; what zoom does to a page is fewer CSS pixels in the same window and more device pixels per CSS pixel (`devicePixelRatio` changes), and that is what the override does (width and height divided by the level, `deviceScaleFactor` set to it). The fractional levels are where the heights round differently. Verified in the page: `innerWidth`, `devicePixelRatio`.
- `ime`: a composition through `Input.imeSetComposition` (the text grows, underlined) then `Input.insertText` (commit) or an empty composition (cancel), into the edit box of a block (leaf: its box is open on the click; the text is selected first, so the composition replaces it) or into the text of the text mode (the step switches to text mode, then optionally back to blocks). Checked by hand: the box value follows the composition, the commit replaces it, the cancel removes it.
- `clipboard`: click the block, select `n` blocks (1 to 3, `n` 1 is the focused block), copy or cut by key (Mod+c, Mod+x), read the SYSTEM clipboard back (`clipboard-read` and `clipboard-write` are granted to the context) and compare it with what the editor says it takes (`copyTexts` of the selected blocks, else of the focused one, joined by newlines; a cut with nothing selected leaves the clipboard alone). A new invariant, `clipboard`, says it differs or that a copy changed the program. Then Mod+v at a gap (the top-level paste), onto a block, or over a selected block; the pending box is accepted or cancelled. A click on a leaf opens its box, so the step closes it first (Escape): the soak's older `multiSelect` and `select` steps type their Space into such a box, which is harmless but wasted.

**A `heights` invariant (Chromium).** Each drawn `.cm-line` is compared with the height CodeMirror holds for it (`lineBlockAt`, 1.5 px, retried like the gutter): the check that `heightsStale` in `src/lezer-view.ts` does for itself, from the outside, so a repair that does not come is a finding.

**A browser option.** `CMB6_SOAK_BROWSER=chromium|firefox|webkit` (default chromium) in `e2e/soak.config.ts`. Installed here: chromium 1248 and its headless shell only (`~/Library/Caches/ms-playwright`); Playwright 1.64.1 wants the matching Firefox and WebKit builds, which were NOT downloaded. To use them: `npx playwright install firefox webkit` (about 200 MB each), then `CMB6_SOAK_BROWSER=firefox npm run soak ...`. Without the DevTools protocol the runner leaves out what needs it (a finger's long press and drag, the IME, zoom, the accessibility-tree check) and the clipboard permissions (a page there cannot read the clipboard: a `topLevelType` paste is skipped when it cannot write it, and the clipboard step does the keys without the comparison). Not tried in Firefox or WebKit: this is the switch, not a result. The record keeps `browser`.

**`replaceDoc` in Chromium** now sets `selection: {anchor: 0}` as the jsdom runner does (CodeMirror maps a selection inside the replaced text to an inverted range, and the editor's own Delete then throws). The Chromium steps after a `replaceDoc` start from a caret at 0, where they started from CodeMirror's mapped selection: sequences with a replaced document change.

**Weak checks, reviewed.**

- _jsdom `reparse`:_ was skipped whenever the editor's tree differed from a fresh parse in where a comment sits (`divergences` rose) or either tree had an error. Tightened for the first case: with no error in either tree, the blocks must still be a fresh parse's in kind, text and nesting (ranges and comments left out). Not tightened: documents with parse errors (the editor reads on from an incremental tree and the recovery differs; no cheap statement is true of both).
- _`removeOracle`:_ skipped the tree comparison when the editor's tree diverged from a fresh parse. Now, in that case, it compares a fresh parse of the text before (the removed blocks left out, found by kind and range) with a fresh parse of the text after, so the editor's state does not enter. The text checks (only the removed blocks and separators may change, no blank or comma before a closer) ran in every case and do. Still skipped: Scheme (its grammar gives a call another shape when an operand goes; the text checks hold), a Python `{x}` that becomes `{}`, and any text with an error. In 250 jsdom seeds (50 steps each) the loosened `reparse` ran in 1 case and the oracle's fresh branch in none, so these checks have little effect until a long soak runs them; neither failed in 600 seeds.
- _`lostText` (`src/lezer-view.ts`):_ only sees text that no TOP-LEVEL node covers. A loss inside a node (a body statement missing from a function's tree) is not seen by it. Not changed: it is in `src/`, which this round leaves alone, and a nested check costs a walk of the tree after every incremental parse. The soak sees such a loss only through `reparse` (jsdom, no error in the text) and `consistency`, both compared with a fresh parse; with an error in the text nothing sees it.

**The smoke (`--hours 0.1 --fresh`, 2026-11-26, code 019afe31, 4,354 sequences: 4,000 jsdom, 0 failures; 354 Chromium, 5 failures, 2 distinct) and what it found (for the editor; nothing fixed here).**

- _`line-numbers` after a window narrower than the text, `lineWrapping` on (Chromium seeds 111, 162, 200, 250, each shrunk to a `zoom` or `resize` step; 4 of the 5 failures; the same with a plain `page.setViewportSize` to 275 px, so it is the width and not the zoom):_ a line of the program ("(define (f a b c) (+ a c))", 86 px at 1100 px) is 106 px high in the narrow window and CodeMirror still holds 86 after 1.6 s; every line below it has its number 20 px above it. `heightsStale` only runs after an update, and a window that changes width is none. Seed 200's record: the program is `(or true false)\n\n(define (f a b c) (+ a c))\n`, `lineNumbers` and `lineWrapping` on, one step `{"op":"zoom","z":0.98}`.
- _`clipboard`: Mod+c of selected blocks copies a LINE (Chromium seed 277, 3 steps: a `pasteMulti` that is cancelled, `Shift+ArrowLeft`, a `clipboard` step that clicks and selects 3 blocks and copies):_ the editor's own copy handler finds no block (`active(e)` is null: the `copy` event's target is a `.cm-line`, where the DOM selection lies, not the focused block), does nothing, and CodeMirror's own handler then copies the line of the caret with `setData`. The selected blocks are `(acc #f #f #f)` and `total` (`copyTexts` of the selection says so), the clipboard holds the text of a whole root. A paste of it goes in as that text. Seen in 5 of 6 replays alone (the step's `a` picks among the blocks drawn, which depends on when the page has drawn them); a simple case (caret on a blank line, click a block, Space, Mod+c) copies the block correctly, so the DOM selection has to be in a line of text. Not diagnosed further.
- _The demo's mode button lies over a toolbar button in a window about 480 px wide_ (the button "if-else" at x 401 to 465, the mode button at x 422 to 456, same y): a press on that template button is a press on the mode button, and the focus goes there. The soak skips a drag that starts on a covered or out-of-window button (seed 222, shrunk: `resize` to 480 px, a click, a `dragTemplate`, `focus` "on the page body"); the cause is the layout of the demo page or the mode button's placement, not checked.
- Not found: a problem in the IME steps (`ime` ran 25 times in a 30-seed check with `CMB6_SOAK_BROWSER_STEPS=1`, and in the smoke), the `heights` invariant never fired alone (a `line-numbers` failure comes first), and no `resize` with line wrapping switched on or off failed beyond the narrow-window finding above.

**Tests.** `spec/soak-gen.test.ts` (Chromium long share 40%, the environment overrides, jsdom unchanged, a share of 60% of the Chromium sequences with browser steps and all four ops, 0 turns them off, the other steps of a seed unchanged, valid fields, phone widths and fractional zoom in the tables). The Chromium steps themselves have no unit test; they were run in the smoke and in about 50 sequences with `CMB6_SOAK_BROWSER_STEPS=1`.

**What was not verified.** Firefox and WebKit (not installed; see above). That `Input.insertText` after `imeSetComposition` is what a real IME's commit looks like to CodeMirror (the box and the text mode took it). The loosened `reparse` and the oracle's fresh branch ran in 1 and 0 cases of 250 seeds: they need a long soak to be tried.

### Net-zero text edits and the undo history: old vs new (2026-11-29)

Compared by reading (no old test run). Old: `packages/codemirror-blocks/src/ui/ToggleEditor.tsx` 82-92 (a `change` listener sets `editedAsTextRef` on ANY change made in text mode, except the mode switch's own) and 152 (`handleEditorMounted`: on entering blocks, `if (editedAsTextRef.current) codemirror.clearHistory()`; the flag is reset at 155). New: `src/lezer-view.ts` `switchMode` 2925-2942 (`textAtEntry` = doc on entering text mode; cleared on return only if `!textAtEntry.eq(doc)`), tests `spec/mode.test.ts` 45-117.

| scenario                                                 | old editor                                                                                                                                                                  | new editor                                                                                                                                       | same?                            |
| -------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------- |
| toggle with no edit                                      | kept (no change, flag false; `edge-cases-test.ts` "undoes in text mode what was done in block mode")                                                                        | kept (`mode.test.ts` 45)                                                                                                                         | yes                              |
| toggle after a real text edit                            | cleared (`historySize()` is 0/0; `edge-cases-test.ts` 133 "starts the history over...")                                                                                     | cleared (`mode.test.ts` 45, "a real edit clears it")                                                                                             | yes                              |
| net-zero edit (letter typed, deleted)                    | cleared: the flag is set by the first change and never compares text (by reading, ToggleEditor 86-90)                                                                       | kept (`mode.test.ts` "a letter typed and deleted", and "replaced by the same text")                                                              | NO, deliberate (user's decision) |
| net-zero edit, then a real edit                          | cleared                                                                                                                                                                     | cleared ("a net-zero edit and then a real one clears it")                                                                                        | yes                              |
| undo in text mode back to the starting text, then blocks | cleared (flag stays set, even though the text is the start's)                                                                                                               | kept ("an undo in text mode that restores the starting text keeps it")                                                                           | NO, same decision                |
| undo after returning to blocks                           | after a clear: nothing to undo (the old test does `undo()` then `cmb.undo()` and the text stays); after no edit: undoes the block edits (history was shared with text mode) | same: the history is the one CM6 history; after a keep it undoes the block edits and, past them, nothing of the text-mode edit (it nets to zero) | yes                              |
| redo                                                     | cleared with the history; kept when kept                                                                                                                                    | same                                                                                                                                             | yes                              |

Other points. The reason for clearing (both editors): a text edit can pass through text that is not a program, which block mode cannot undo to; a net-zero edit leaves the document equal to the one the history was recorded against, so the reason does not apply, which is why the new rule is safe (the documents match exactly: `Text.eq`).

Classification: the two NO rows are one deliberate improvement (the old rule clears on "any change", the new on "text differs"). No accidental gap found: no skipped undo or toggle test in `e2e/ported-blockers.csv` documents a difference of history (its undo and toggle rows are comment reformatting EXCLUDED-D, a toolbar drop DEFERRED-TOOLBAR, a CM5-internals spy EXCLUDED-I, and the multi-selection drag decision).

## Editor state in CM6 state: inventory and plan

(2026-11-30: the tree field is now pure, see [cm6-immutable-tree.md](cm6-immutable-tree.md).)

The editor keeps its state in about 34 closure variables of `createLezerBlockEditor` and two renderer sets, next to the StateFields `field`
(tree, fragments, roots, errs, decorations) and `pendingField`. Wanted: what is state lives in CM6 state as immutable values.

| name (lezer-view.ts unless noted)                                                                                                              | what                                                               | class                                                                        | status                                                                                                                |
| ---------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ | ---------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `blockMode`, `textAtEntry`                                                                                                                     | blocks or text; the text when text mode began (net-zero undo rule) | STATE: one field `{mode, entryDoc}` (phase 1: done)                          | done (phase 1: `modeField`)                                                                                           |
| `Renderer.selection` (render.ts)                                                                                                               | selected nodes                                                     | STATE (phase 2): set of node ids                                             | done (phase 2: `selectionField`, src/id-state.ts; the Renderer keeps a plain set only when it has no editor)          |
| `Renderer.folded` (render.ts)                                                                                                                  | collapsed nodes                                                    | STATE (phase 2): set of node ids                                             | done (phase 2: `collapsedField`, src/id-state.ts)                                                                     |
| `Renderer.marked`                                                                                                                              | nodes marked (search, drop target)                                 | STATE-like, transient: keep with the renderer                                | left: a cache of drawn blocks that show a comment marker, derived from the tree, not editor state                     |
| `soundOn`                                                                                                                                      | sounds on or off (option, toggled)                                 | STATE (small): a field with an effect                                        | done (phase 2: `soundField`, src/sound-state.ts; the `sounds` option is a facet)                                      |
| `lastNode`, `histPending`, `histUndo`, `histRedo`                                                                                              | last focused node; focus pairs for undo/redo                       | STATE if history is to be exact; today LEAVE (they mirror the history field) | left: they mirror the history field and are read inside `dispatchTransactions`, before the state they describe exists |
| `curDoc`                                                                                                                                       | the text the tree was read from                                    | derived: heal resets it; `view.state.doc` once nodes are immutable           | gone (branch `experiment/cm6-immutable-tree`): `curText()` reads `view.state.doc`                                     |
| `lostBlockFocus`, `holdFocus`, `mouseHeld`, `moving`, `dry`, `lastLeaveGesture`                                                                | flags set around one gesture or one dispatch                       | LEAVE: imperative, not document state                                        | left: flags of one gesture or dispatch, not document state                                                            |
| `focusedEl`, `placed`, `notice`, `held`                                                                                                        | DOM element refs                                                   | VIEW/DOM                                                                     | left: DOM element refs                                                                                                |
| `retryTimer`, `redrawReset`, `sayTimer`, `queued`, `laterPending`, `gutterFrame`, `drawnFrame`, `redraws`, `gutterRepairs`, `repairTokens(At)` | timers, frames, counters of the height checks                      | VIEW/DOM (ViewPlugin material)                                               | left: timers, frames and counters of the height checks (view material)                                                |
| `heightWatch`, `sizeWatch`, `stopWatching`                                                                                                     | observers                                                          | VIEW/DOM                                                                     | left: observers                                                                                                       |
| `gone`, `view`, `summarized`, `lastError`                                                                                                      | destroyed flag, the view, once-only announcement, last report      | LEAVE                                                                        | left: lifecycle flags and last reports                                                                                |
| `strays`, `found`... caches                                                                                                                    | WeakMap caches keyed by node                                       | LEAVE (caches)                                                               | left: caches keyed by node                                                                                            |

Purity of `field` (spec/state-purity.test.ts): UPDATE 2026-11-30, branch `experiment/cm6-immutable-tree`: the field is now pure (stage 1 of an
immutable tree; copies of the nodes that an edit moves, patches of the page made after the view has the state, nodes found by id): see
[cm6-immutable-tree.md](cm6-immutable-tree.md). What follows is the state before it: the field edited live BNodes in place (`install` wrote
parent/slot, `reconcile` rewrote old nodes, `shiftTree` moved kept roots, `doc.byId` and the renderer were changed, `curDoc` assigned), so a
state computed with `state.update(...)` and dropped left the live nodes as that state had them. A first version made it safe with a `liveFor`
marker and a `heal` step, but no path in our code produced a dropped state, and the heal lost ids; it was reverted on 2026-11-29 by the user's
decision.

### Phase 2 (design only): selection and collapse as fields of id sets

- Keys: the BNode id. A kept root keeps its BNode; `reconcile` (src/reconcile.ts) lays the new tree over the old BNode objects, so a node
  that matches keeps its id through a reparse, and one that does not gets a fresh id. Today `Renderer.selection` and `folded` are Sets of
  BNode objects and `renderer.forget` drops a node when its root goes: the same rule, with ids.
- Two fields, `selectionField` and `collapsedField`, each a `ReadonlySet<number>` (copy on write), set by effects (`select`, `toggleFold`).
  On a document change: keep the ids that are still in `doc.byId` after the update (the field runs after the tree field and reads its roots),
  so removed nodes drop out as `forget` does now. No mapping of positions is needed: ids are not positions.
- Undo: the old editor (packages/codemirror-blocks/src/state/reducers.ts) keeps `collapsedList` as string ids in a Redux store, outside CM's
  history, and filters the ids that no longer exist after a change. Collapse does not join undo there, and should not here (it is a view of
  the text, not an edit); selection neither. So the fields are not in the history, and an undo that brings a block back does not re-collapse it.
- Cost: the renderer asks `isSelected`/`isCollapsed` per drawn block, so the lookup must stay O(1): a Set per state is fine; the copy on
  each toggle is O(n) in selected blocks (a select-all of 10k blocks copies 10k ids per toggle: use one effect per gesture, not per block).
  The painting (`paintSelected`, `paintCollapsed`) stays imperative and runs from a ViewPlugin update that diffs old and new sets.
- Risks: about 60 call sites read or write the renderer sets (focus, multi-select, search, drag); the checker's `adoptSelection` copies
  them; ordering of the fields against the tree field; the soak's selection oracle. The collapsed set also drives the gutter heights, which
  the height-check code owns.
- Plan: one field + effect + ViewPlugin painter behind the existing `Renderer` methods (keep their signatures, make them dispatch/read),
  then delete the Sets. About 3 to 4 days with the soak: 1 for the fields and painter, 1 to 2 for the call sites and their tests, 1 for
  the soak and the height interplay. Not recommended before the nodes themselves are immutable.

### Phase 2 status (2026-11-29): selection, collapse and sounds are CM6 state

`selectionField` and `collapsedField` (src/id-state.ts) are copy-on-write id sets changed by effects (`changeSelection`/`setSelection`/
`clearSelection`, `changeCollapsed`/`setCollapsed`, `toggleSelect`/`toggleFold`); after a document change they drop the ids that `doc.byId` no
longer has (read through the `aliveIds` facet, after the tree field). They are not in undo. The Renderer keeps its API: reads come from the
fields, `setSelected`/`setCollapsed` (and the new `...Many`, `replaceSelection`) dispatch ONE effect, `attach` gives it the view, and an
update listener (`paintMarks`) paints only the ids that differ. A renderer with no editor (old experiment, checker, unit tests) keeps plain sets.
`soundField` (src/sound-state.ts) holds the sounds on/off value. Remaining cost: each gesture copies the set (O(selected)), and a document change
walks the set once to find dead ids (O(selected)).
