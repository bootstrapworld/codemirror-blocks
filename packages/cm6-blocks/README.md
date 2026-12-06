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
npm run serve -w @bootstrapworld/cm6-blocks   # demo page on http://localhost:8177
npm run build -w @bootstrapworld/cm6-blocks   # minified bundles in demo/
```

The demo (`demo/demo.ts`, `demo/index.html`) has a language picker (Scheme,
JavaScript, Python), the mode button (text, structured, blocks), a toolbar of
templates to drag into the program, and a help dialog (Shift-Ctrl-/).
`demo/scheme-only.ts`, `javascript-only.ts` and `python-only.ts` are entries
for one language, to measure what a single-language build weighs.

## Using the editor

```ts
import { createLezerBlockEditor } from "./src/lezer-view";
import { schemeParser, schemeTable } from "./src/lang-scheme";
import { mountModeToggle } from "./src/mode";

const ed = createLezerBlockEditor(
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

CodeMirror's own style also works: `createLezerBlockEditor({ parent, doc,
extensions, parser, table })`. `ed.view` is the `EditorView`, and the editor
forwards the usual `EditorView` members (`state`, `dispatch`, `focus`, ...).

Options (`LezerOptions` in `src/lezer-view.ts`, each documented there) include
`collapseAll`, `sounds`, `focusToolbar` (what Shift-Tab calls), and the
error-report hooks `onReport`, `onError`, `reportRepo` and
`watchUncaughtErrors`. When something throws, the editor shows a notice with a
report (the error, program, activity log, browser) that the person can copy or
open as a GitHub issue; nothing is sent by the editor itself.

### The editor's API

`LezerBlockEditor` (`src/lezer-view.ts`) has, among others:

| for                  | members                                                                                                               |
| -------------------- | --------------------------------------------------------------------------------------------------------------------- |
| the tree             | `roots()`, `parentOfNode`, `slotOfNode`, `latest` (the current version of a node you hold), `hold`/`held`             |
| editing              | `edit`, `insertText`, `insertTemplate`, `insertTemplateAt`, `removeNode(s)`, `replaceText`, `moveNodes`, `setComment` |
| selection and focus  | `selection()`, `toggleSelect`, `clearSelection`, `focusNode`, `focusedNode`, `focusEditor`                            |
| collapsing           | `collapse`, `collapseAll`, `collapseRoot`                                                                             |
| clipboard            | `copyText(s)`, `pasteText(s)`                                                                                         |
| modes                | `setMode("blocks" \| "structured" \| "text")`, `onModeChange`, `isBlockMode`                                          |
| history and activity | `clearHistory`, `activityLog`, `exportActivity`                                                                       |
| sound and speech     | `sound`, `setSounds`, `say`, `summarizeProgram`, `readAncestors`, `readChildren`                                      |
| lifecycle            | `reconfigure(extensions)`, `destroy()`                                                                                |

A node (`BNode`, `src/types.ts`) has an `id` that stays the same across edits,
a `kind`, `from`/`to`, `value` (for leaves) and `slots`. An edit gives the
blocks it moves new copies, so keep an id (`ed.hold(node)`) or call
`ed.latest(node)` rather than holding a node across edits.

## Languages

`src/lang-scheme.ts`, `lang-javascript.ts` and `lang-python.ts` each export a
Lezer parser and a `BlockTable`, and come with the editor. Other languages are
packages of their own, as CodeMirror's are (`@codemirror/lang-*`): see
[`packages/cm6-wescheme`](../cm6-wescheme/), a second Scheme mode.

What a language package may import is `src/index.ts` (the package root):
`createLezerBlockEditor`, `mountModeToggle`, `lezerLanguage`, the `BlockTable`
and `BlockRow` types, `explainError`, and the three languages above.

### Adding a language

Make it a package of its own (copy `packages/cm6-wescheme`), with a peer
dependency on this one. You need a Lezer parser (an existing `@lezer/*` package, or one you generate
with `@lezer/generator`) and a table (`BlockTable` in `src/lezer.ts`, with every
field documented):

- `nodes`: for each Lezer node type that is a block, a row with its `kind`, its
  spoken `label`, its `slots` (the children, picked by type name or position, as
  a single `one` or a `list`), its `keyword`, whether it is a `leaf`, and how a
  screen reader says it (`describe`). A Lezer type that is not in the table is
  looked through; punctuation is dropped.
- `templates`: blocks that can be written without having been parsed, as source
  text with `${name}` holes: they fill the toolbar and the "insert" keys.
- `lineComment`, `blank`, `statementSlots` and `statementSuffix`, `opaque` (types
  drawn as their own text) and `attach` (which block a comment goes with).
- `messages` and `words`: what the editor says that is not in a row, in the
  language's own words (English when absent). `messages` is a `Partial<Messages>`
  (`src/messages.ts`): functions for what has words of the program in it ("changed
  x", the program summary, "UNDID: ...", the search announcements, the joiner
  `and`), and `phrases`, a dictionary from a fixed English sentence ("Nothing
  selected") to its translation; a sentence that is not in it is said in English, so
  a translation can grow a few sentences at a time.
- `locales`, `baseLocale`, `defaultLocale`: the language in other spoken languages, by
  code (`es`): each `Locale` gives the rows' `label` and `describe`, `words`, `messages`
  and the `explain` rule, and what it leaves out is the table's (English). The editor's
  `locale` option and `ed.setLocale(code)` choose one; `ed.locales()` lists them for a
  menu. The editor's own words are not the language's: they are an `EditorLocale` pack
  (`editorLocales: { es: spanishEditor }`, `src/locales/es.ts`), good for every
  language, picked by the same code. Every locale is a named export of its own and the
  package is `sideEffects: false`, so a bundle carries only the ones it imports
  (`withLocales(table, { es })` adds a language's). `packages/cm6-wescheme` exports
  `weschemeEs` (`src/spanish.ts`) and is the example.
- `css`: the language's own stylesheet, injected with the core one
  (`src/css/core.css`), under the class `blocks-lang-<lang>` that the editor
  gets from `lang`.

The Scheme, JavaScript and Python tables are complete examples; a quick way in
is to copy the smallest and run the spec helpers over a few programs
(`spec/soak-gen.ts` has a generator per language).

## Tests

From the repository root:

```
npm test                       # jest, jsdom: spec/*.test.ts and spec/ported/ (the old editor's specs, ported)
npm run test:e2e               # Playwright in Chromium: e2e/*.e2e.ts
npx playwright test -c packages/cm6-blocks/e2e/playwright.config.ts <name>   # one e2e file
```

`CMB6_PORT` changes the port the e2e server uses (default 8177). The e2e tests
build the demo first.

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
