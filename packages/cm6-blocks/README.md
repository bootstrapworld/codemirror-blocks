# @bootstrapworld/cm6-blocks

A block editor on CodeMirror 6 and Lezer, without a UI framework. A Lezer
grammar and a table of how its nodes are drawn make a language; the editor
draws the program as blocks, edits it by structure, and can show the same text
as plain structured text or as ordinary CodeMirror text.

This package is not published yet (`private`): use it from this repository.
Design records are in [`doc/experiments`](../../doc/experiments/) (start with
`cm6-direct-tree.md`).

## Running it

From the repository root:

```
npm install
npm run serve -w @bootstrapworld/cm6-blocks   # demo page and Hour of Code, http://localhost:8177
                                              # (its panel, bottom left, shows what a screen reader is given)
npm run build -w @bootstrapworld/cm6-blocks   # minified bundles in demo/
```

The demo (`demo/demo.ts`, `demo/index.html`) has a language picker (every
language of `spec/languages.ts`), the mode button (text, structured, blocks), a toolbar of
templates to drag into the program, and a help dialog (Shift-Ctrl-/). "Second
view" (or `?second` in the address) opens another editor on the same document,
with a mode of its own, and a bar between the two to resize them;
`demo/shared-document.ts` shows how a page links two.
`demo/scheme-only.ts`, `javascript-only.ts` and `python-only.ts` are entries
for one language, to measure what a single-language build weighs.

The hour-of-code playground (`demo/hour-of-code.ts`, `demo/hour-of-code.html`)
is a guided sequence of small programs, with the work of each step kept while
the person moves between steps. It uses a limited table over the Scheme parser:
only calls, if, definitions and the three kinds of literal are in its toolbar,
so a beginner sees a small language rather than every block. Its steps, checks
and the limited table are in `demo/hour-of-code-activities.ts`, which the tests
in `spec/hour-of-code.test.ts` exercise on their own.

## Using the editor

```ts
import { createBlockEditor, mountModeToggle } from "@bootstrapworld/cm6-blocks";
import { schemeParser, schemeTable } from "@bootstrapworld/cmb6-scheme";

const ed = createBlockEditor(
  document.getElementById("editor")!,
  "(define (f x) (* x x))\n(f 3)\n",
  {
    parser: schemeParser as never,
    table: schemeTable,
  }
);
const toggle = mountModeToggle(ed, document.getElementById("app")!, {
  cycle: true,
});
```

CodeMirror's own style also works: `createBlockEditor({ parent, doc,
extensions, parser, table })`. `ed.view` is the `EditorView`, and the editor
forwards the usual `EditorView` members (`state`, `dispatch`, `focus`, ...).

Options (`BlockEditorOptions` in `src/editor/api.ts`, each documented there) include
`collapseAll`, `sounds`, `focusToolbar` (what Shift-Tab calls), and the
error-report hooks `onReport`, `onError`, `reportRepo` and
`watchUncaughtErrors`. When something throws, the editor shows a notice with a
report (the error, program, activity log, browser) that the person can copy or
open as a GitHub issue; nothing is sent by the editor itself.

### In a web component

The editor works in a shadow root, open or closed, as it does in the page: its
styles go into the root, and the focus, drag and drop, the clipboard and the
dialogs know what is around it.

- The `parent` can be an element in the root, or the root itself. Make the editor
  when that element is in the root: that is when it is decided where the styles
  go. The component itself need not be in the page yet.
- A trash can (class `TrashCan`) can be in the same root or in the page around
  it. In another component, the class goes on the component's own element. It
  has the class `blocks-drop-target` while a block is over it, and outside the
  editor's root a small sheet with the look of that class goes where it is.
- `mountModeToggle` can take an element in the editor's root or one around it.
  Outside the root, the editor's core sheet goes there too, for the button, its
  dialog and the toolbar.
- A dialog gives the focus back also to a field in another component's closed
  shadow root.
- The picture that follows a drag is drawn over the whole page, whatever the
  component hides or transforms. A browser without popovers (Chrome before 114,
  Safari before 17, Firefox before 125) cuts it off where a component with a
  `transform` hides its overflow.

### The editor's API

The public API is `BlockEditor` and `BlockEditorOptions` in `src/editor/api.ts`, and the
forwarded `EditorView` members. The object has more (`EditorInternals`), which is
the editor's own and may change.

| for                 | members                                                                                                        |
| ------------------- | -------------------------------------------------------------------------------------------------------------- |
| the tree            | `roots()`, `parentOfNode`, `slotOfNode`, `latest`, `isBlank`, `commentOf`, `commentsOf`, `errorCount`          |
| editing             | `insertText`, `replaceText`, `removeNodes`, `moveNodes`, `pasteText`, `copyText`, `setComment`, `edit`         |
| a toolbar           | `templates()`, `insertTemplate`, `beginTemplateDrag`                                                           |
| selection and focus | `selection()`, `selectedBlocks()`, `toggleSelect`, `clearSelection`, `focusNode`, `focusedNode`, `focusEditor` |
| collapsing          | `collapse`, `collapseAll`, `collapseRoot`                                                                      |
| modes and languages | `setMode("blocks" \| "structured" \| "text")`, `mode`, `onModeChange`, `setLocale`, `locales`                  |
| sound and speech    | `setSounds`, `say`, `summarizeProgram`, `readAncestors`, `readChildren`                                        |
| lifecycle           | `reconfigure(extensions)`, `clearHistory`, `destroy()`                                                         |

Where a call takes a block, it also takes the block's `id`.

### What differs in block mode

To CodeMirror, a program drawn as blocks is one widget for each top-level block.
So, while blocks are shown:

- **Decorations.** A page's `Decoration.mark` shows only when its range is
  exactly one block's: the block takes the mark's `class`, and the `style` and
  `title` of its `attributes` (what `markText` did in the old editor). A text
  `color` loses to a literal's own syntax color. Other marks show again in text
  mode. The page's widgets, line decorations and gutters are drawn as usual.
- **Positions and coordinates** (`coordsAtPos`, `posAtCoords`, `posAtDOM`,
  `domAtPos`, the `move...` calls) answer for the whole top-level block,
  `coordsForChar` is null inside one, and `visibleRanges` leaves out what is
  drawn as blocks. The editor object warns once in the console for each;
  `ed.view` does not warn.
- **Selection.** A `dispatch({ selection })` that is exactly whole blocks also
  selects them: one block, a run of siblings, or several ranges that are each
  one of those (CodeMirror itself keeps only the main range unless the page
  allows several). Any other selection, such as a cursor, moves CodeMirror's text
  selection only and leaves the selected blocks alone (`clearSelection` clears
  them). A transaction that changes the text, or that has a `userEvent`, selects
  no block. The block focus does not move: use `focusNode`.
- **Scrolling** works as usual (`scrollIntoView: true`,
  `EditorView.scrollIntoView`), to the top-level block that holds the position.
  `focusNode` scrolls to its block. A focused block that is scrolled far away
  hands the focus to the editor.
- **Focus.** `ed.focus()` and `ed.hasFocus` count the blocks too.

A node (`BNode`) is read only. It has an `id` that stays the same across edits,
a `kind`, `from`/`to`, `value` (for leaves) and `slots`. An edit gives the
blocks it moves new copies, so keep an id (`ed.hold(node)`) or call
`ed.latest(node)` rather than holding a node across edits, or pass the id.

## Languages

The editor comes with no language. Each one is a package of its own, as
CodeMirror's are (`@codemirror/lang-*`), and exports a parser, a `BlockTable`
built on it and its translations:
[`cmb6-scheme`](../cmb6-scheme/), [`cmb6-javascript`](../cmb6-javascript/),
[`cmb6-python`](../cmb6-python/), [`cmb6-html`](../cmb6-html/), [`cmb6-json`](../cmb6-json/), [`cmb6-xml`](../cmb6-xml/), [`cmb6-java`](../cmb6-java/),
[`cmb6-csharp`](../cmb6-csharp/),
[`cmb6-lua`](../cmb6-lua/) (Roblox's Luau), [`cmb6-sass`](../cmb6-sass/) (SCSS), [`cmb6-yaml`](../cmb6-yaml/), [`cmb6-wast`](../cmb6-wast/) (WebAssembly text), [`cmb6-php`](../cmb6-php/), [`cmb6-wescheme`](../cmb6-wescheme/) (a second
Scheme mode) and [`cmb6-pyret`](../cmb6-pyret/).

What a language package may import is `src/index.ts` (the package root):
`createBlockEditor`, `mountModeToggle`, `lezerLanguage`, the `BlockTable`
and `BlockRow` types, what most tables are written with (`leaf`, `list`, `one`
and `rows`, and `rowWords` for a locale: `src/language/rows.ts`),
`explainError` and `explainBrackets`, and the shared stylesheet `statementsCss` (the Schemes' look, `schemeCss`, is
exported by `cmb6-scheme`, which `cmb6-wescheme` takes it from).

### Adding a language

Make it a package of its own (copy `packages/cmb6-python`), with a peer
dependency on this one. You need a Lezer parser (an existing `@lezer/*` package, one you generate
with `@lezer/generator`, or a reader written by hand that `readerParser` makes one of) and a
table (`BlockTable` in `src/language/lezer.ts`, with every field documented):

- `nodes`: for each Lezer node type that is a block, a row with its `kind`, its
  spoken `label`, its `slots` (the children, picked by type name or position, as
  a single `one` or a `list`), its `keyword`, whether it is a `leaf`, and how a
  screen reader says it (`describe`). A Lezer type that is not in the table is
  looked through. A word of the node's own text that no slot takes is drawn where it
  stands, unless it is in `quiet`; a sign is drawn only where the row `shows` it.
- `templates`: blocks that can be written without having been parsed, as source
  text with `${name}` holes: they fill the toolbar and the "insert" keys.
- `lineComment` (and `otherLineComment`), `blank`, `statementSlots` and `statementSuffix`, `opaque` (types
  drawn as their own text) and `attach` (which block a comment goes with).
- `kindOf` (the row of a Lezer node whose name does not say it),
  `separatorFor` (what is written between the items of a list; `lineSeparator()`
  is one) and `explain` (a sentence for a parse error). A list with another sign
  than a comma between its items has it in its own `sep` (the `" = "` of Python's
  `x = y = 5`), and an item that is taken out takes it along.
- Experimental, may change after 1.0: `split`, `openList`, `groups`, `chunks`
  and `pairs`.
- `syntax`: how comments, strings and brackets are written, for typing and
  pasting in structured mode.
- `adjustChanges`: what to add to an edit so that no statement runs into its
  neighbour (JavaScript's `;`). A language of tags has it ready made: `tagChanges`.
- An empty list takes its first block before its closing bracket. One with no brackets
  of its own (`else`, `-> int`, `extends B`) takes it after the part of the block that
  comes before it, with the sign the slot has in `before`, or as the slot's `first`
  writes it: `afterElse(";")`, `afterWord("where")`, `afterSign(":")`, `afterSpace`,
  `between("<", ">")`, or a function of your own. A list with neither, or with
  `first: false`, takes no block: a drop there is refused. `emptyChange` is for what
  this does not cover; for `name(...) { ... }` (Java, C#) there is `bracedEmptyChange`.
- When the last block of a list is removed, the sign goes with it. `keepSign` keeps it
  (Pyret's `extend t using x: end`), and `required` leaves a blank in the block's place,
  for a part that cannot be missing (the `x` of `x = 5`).
- `rules`: the block of this place says how the rest of its owner is read (the name of a
  `<script>`). It cannot be deleted, cut or dragged away where the rest would not parse.
- `signs`: bare tokens that make one block with what follows them (Python's `*args`,
  JavaScript's `...xs`). `trailingComma`: a line of a list ends in a comma (Go).
- `messages` and `words`: what the editor says that is not in a row, in the
  language's own words (English when absent). `messages` is a `Partial<Messages>`
  (`src/feedback/messages.ts`): functions for what has words of the program in it ("changed
  x", the program summary, "UNDID: ...", the search announcements, the joiner
  `and`), and `phrases`, a dictionary from a fixed English sentence ("Nothing
  selected") to its translation; a sentence that is not in it is said in English, so
  a translation can grow a few sentences at a time.
- `locales`, `baseLocale`, `defaultLocale`: the language in other spoken languages, by
  code (`es`): each `Locale` gives the rows' `label` and `describe`, `words`, `messages`
  and the `explain` rule, and what it leaves out is the table's (English). The editor's
  `locale` option and `ed.setLocale(code)` choose one; `ed.locales()` lists them for a
  menu. The editor's own words are not the language's: they are an `EditorLocale` pack
  (`editorLocales: { es: spanishEditor }`, `src/feedback/locales/es.ts`), good for every
  language, picked by the same code. Every locale is a named export of its own and the
  package is `sideEffects: false`, so a bundle carries only the ones it imports
  (`withLocales(table, { es })` adds a language's). `packages/cmb6-wescheme` exports
  `weschemeEs` (`src/spanish.ts`) and is the example.
- `css`: the language's own stylesheet, injected with the core one
  (`src/draw/css/core.css`), under the class `blocks-lang-<lang>` that the editor
  gets from `lang`.

The Scheme, JavaScript and Python packages are complete examples; a quick way in
is to copy the smallest and run the spec helpers over a few programs.

The demo page and the fuzzers learn of a language in one place. Its package
describes it in `spec/language.ts` (a `LanguageEntry`, `spec/language-entry.ts`:
the demo's programs and spoken languages, and what the fuzzers type; its
generator is `spec/soak.ts`), and `cm6-blocks/spec/languages.ts` lists it: one
import and one name. The workspace and `build:lib` find the package by its folder.

## Publishing

The workspace packages (`cm6-blocks` and the `cmb6-*` languages) stay `private`
and resolve each other by name to their source, so tests and the demo need no
build. From the repository root:

```
npm run build:lib              # packages/<name>/dist/: index.js (one ES module), types/, package.json, README.md
```

Publish, or `npm pack`, from a package's `dist/`; nothing in the build publishes.
The `dist/package.json` has an `exports` map (types first), and lists as
`dependencies` only what the bundle imports (the build fails on an import the
source `package.json` does not declare). The stylesheets are inlined as text, so
an installed package needs no CSS loader. A language package is checked against
the editor's built declarations, so `cm6-blocks` is built first.

## Tests

From the repository root:

```
npm test                       # jest, jsdom: spec/*.test.ts and spec/ported/ (the old editor's specs, ported)
npm run test:e2e               # Playwright in Chromium: e2e/*.e2e.ts
npm run test:firefox           # most of the same in Firefox (first: npx playwright install firefox); GitHub runs it once a week
npx playwright test -c packages/cm6-blocks/e2e/playwright.config.ts <name>   # one e2e file
```

`CMB6_PORT` changes the port the e2e server uses (default 8177). The e2e tests
build the demo first.

Specs import `test` and `expect` from `./fixtures` (`../fixtures` in `ported/`), not from
`@playwright/test`, so that they can be counted. With `CMB6_COVERAGE=1` the demo
is built unminified and instrumented (`scripts/build-coverage.js`) and the
counts go to `.coverage/e2e/`; `npm run coverage:merge` adds them to jest's
(run jest with `--coverage` first, or `npm run coverage` for all three steps).
That instrumented `demo/demo.js` stays until the next build.

### The soak

A soak runs random sequences of edits and keys on random programs and checks
the editor's invariants after each step; a failure is shrunk and written with a
seed so it replays. From the repository root:

```
npm run soak -- --hours 1              # jsdom
npm run soak -- --hours 1 --e2e        # in a real browser (--browser chromium|webkit, or --browsers a,b)
npm run soak -- --status               # what a running soak has done
npm run soak -- --stop
npm run soak -- --replay <seed> --out <dir>
```

Failures go to `<out>/failures.jsonl`. A failure that is a real bug becomes a
test in `spec/soak-regressions.test.ts`. `--field-min` also folds in the
crash reports that people filed as GitHub issues (`scripts/field-reports.js`).
The header of `scripts/soak.js` lists every flag.

### How long a person waits

`e2e/latency/` makes real input events in a real browser and times each one to
the frame that shows its result: loading, arrow keys, typing, edit boxes, cut and
paste, undo, dragging, folding, searching, scrolling, the mode switch, and two
views of one document. Run it before and after a change that is about speed. It is
no test: nothing fails when a number is high, and CI does not run it. From the
repository root:

```
npm run latency -- --langs scheme --docs 300,2000 --cpu 1,4 --out /tmp/before.jsonl
npm run latency -- --langs scheme --docs 2000 --only paste,boxCommit
npm run latency:show -- /tmp/before.jsonl cpu=4 action=paste,boxCommit
```

`--docs` takes numbers of lines, `deep` (40 blocks inside each other) and `list`
(1,000 numbers); `--cpu 4` is a computer four times slower (Chromium only). The
table shows the median / 95th percentile in ms: `first` is the next frame,
`settled` the last frame in which the page changed. Rows are added to the `--out`
file, so give each version a file of its own, and use absolute paths. The timings
depend on what else the computer is doing (`load` in the table): to compare two
versions, build the pages of each (`--build --pages <dir>`) and measure them in
turn (`--pages <dir>`). The header of `e2e/latency/run.js` lists the other flags.
