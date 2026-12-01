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
