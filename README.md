[![Build Status](https://github.com/bootstrapworld/codemirror-blocks/actions/workflows/run-tests.yml/badge.svg)](https://github.com/bootstrapworld/codemirror-blocks/actions)
[![Coverage Status](https://coveralls.io/repos/bootstrapworld/codemirror-blocks/badge.svg?branch=master&service=github)](https://coveralls.io/github/bootstrapworld/codemirror-blocks?branch=master)

# codemirror-blocks

codemirror-blocks edits programs as visual blocks, in the browser. It is built on
[CodeMirror 6](https://codemirror.net/) and [Lezer](https://lezer.codemirror.net/)
grammars, with no UI framework. A program can be shown and edited in three modes,
and the same text, undo history and selection carry over between them:

- **blocks**: each expression is a block that you navigate, select, drag and
  edit by structure;
- **structured**: plain-looking text in which the structure is still edited as a
  unit (move, select and delete whole expressions from the keyboard);
- **text**: ordinary CodeMirror text editing.

It is made to be usable with a keyboard and a screen reader as well as a mouse.

## About this repository

The editor is the package [`packages/cm6-blocks`](packages/cm6-blocks/), with
each language in a package of its own beside it (`packages/cmb6-scheme`,
`cmb6-javascript`, `cmb6-python`, `cmb6-html`, `cmb6-json`, `cmb6-xml`, `cmb6-sql`, `cmb6-java`, `cmb6-csharp`, `cmb6-wescheme`, `cmb6-pyret`, `cmb6-lua`). Its README covers how to
use it, how to add a language, and how it is tested. The earlier CodeMirror 5 /
React editor, with its language packages, lives on the
[`CM5` branch](https://github.com/bootstrapworld/codemirror-blocks/tree/CM5).

## Developing

You need Node 24 or later (`.nvmrc` pins the version CI uses) and npm 11.

```
npm install
npm test                 # jest (jsdom): the editor's specs and the scripts' tests
npm run lint             # ESLint
npm run typecheck        # TypeScript, strict
npm run format:check     # Prettier; `npx prettier --write .` fixes
npm run test:e2e         # Playwright, in Chromium (first: npx playwright install chromium)
npm run serve -w @bootstrapworld/cm6-blocks   # the demo page, http://localhost:8177
npm run serve:hoc -w @bootstrapworld/cm6-blocks  # the hour-of-code playground, same port
```

`npm test -- --coverage` writes a coverage report to `.coverage/`. `npm run
coverage` also counts what the browser tests run (the layout code that jsdom
cannot) and writes the sum to `.coverage/lcov.info`. CI does not run the browser
tests, so the number it reports is jest's alone.

## Design notes

How the editor came to be the way it is, round by round, with what was measured:

- [Direct tree](doc/experiments/cm6-direct-tree.md): the main design record: one tree edited directly, with the tests ported from the old editor.
- [Plain mode](doc/experiments/cm6-plain-mode.md) (and, for the original idea, [plain-mode.md](doc/experiments/plain-mode.md)): the structured and text modes.
- [Immutable tree](doc/experiments/cm6-immutable-tree.md): states whose nodes are never changed, and what it cost.
- [API map](doc/experiments/cm6-api-map.md): the old editor's API and its counterparts here.
- [CodeMirror 6 + Lezer spike](doc/experiments/cm6-lezer-spike.md): the feasibility study that started it.
- [Profiling large documents](doc/experiments/profile-large-doc.md): measured on the old editor.

## Keyboard shortcuts

These work when a block has focus (press **Shift-Ctrl-/** in the editor to show
the same list in a dialog). On a Mac, **Cmd** takes the place of **Ctrl** for
undo, redo, the clipboard, search and "edit anything"; every other key is the
same on all platforms.

**Moving around**

| Key                              | Action                                                                 |
| -------------------------------- | ---------------------------------------------------------------------- |
| Down / Up                        | Next / previous visible block                                          |
| Home / End                       | First / last visible block                                             |
| Left                             | Collapse the block, or move to its parent if it is already collapsed   |
| Right                            | Expand the block, or move to its first child if it is already expanded |
| Shift-Left / Shift-Right         | Collapse / expand all blocks                                           |
| Shift-Alt-Left / Shift-Alt-Right | Collapse / expand the whole top-level expression you are in            |
| Shift-,                          | Jump to the top-level expression you are in                            |
| \\                               | Read the block's ancestors aloud                                       |
| Shift-\\                         | Read the block's children aloud                                        |
| Shift-Tab                        | Move focus to the toolbar                                              |

**Editing**

| Key                                           | Action                                                                                                   |
| --------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| Enter                                         | Edit a literal (the box opens with its text selected). On a block with children, collapses or expands it |
| Ctrl-Enter (Cmd-Enter)                        | Edit any block as text                                                                                   |
| Enter, while editing                          | Save the edit                                                                                            |
| Esc or Alt-Q, while editing                   | Cancel the edit                                                                                          |
| Ctrl-[ / Ctrl-]                               | Insert a new block before / after the focused block                                                      |
| Shift-Ctrl-]                                  | Add a comment to the focused block, or edit the one it has                                               |
| Delete or Backspace                           | Delete the selected blocks                                                                               |
| Ctrl-Z / Ctrl-Y (Cmd-Z / Cmd-Y), Shift-Ctrl-Z | Undo / redo                                                                                              |

**Selecting and the clipboard**

| Key                                              | Action                                               |
| ------------------------------------------------ | ---------------------------------------------------- |
| Space                                            | Add the focused block to the selection, or remove it |
| Esc, Ctrl-Esc or Alt-Q                           | Clear the selection                                  |
| Ctrl-X / Ctrl-C / Ctrl-V (Cmd-X / Cmd-C / Cmd-V) | Cut, copy, paste                                     |
| Shift-Ctrl-V (Shift-Cmd-V)                       | Paste before the focused block, instead of after     |

**Search**

| Key                        | Action                      |
| -------------------------- | --------------------------- |
| Ctrl-F or F3 (Cmd-F or F3) | Open the search dialog      |
| PageDown / PageUp          | Next / previous match       |
| Ctrl-F3 / Shift-Ctrl-F3    | Next / previous search type |

**Moving blocks and selecting by structure** (these work in blocks and structured
mode, and from a caret in structured mode; on a Mac laptop, Fn-Option-Up/Down
for the two Page keys)

| Key                                | Action                                                         |
| ---------------------------------- | -------------------------------------------------------------- |
| Alt-Page Up / Alt-Page Down        | Move the block(s) before the previous / after the next sibling |
| Alt-= / Alt--                      | Select the parent / go back to the selection before            |
| Shift-Ctrl-Alt-Page Down / Page Up | Add the next / previous sibling to the selection               |
| Alt-S                              | Select all the siblings                                        |
| Alt-Space                          | Select (or unselect) the node at the caret                     |
| Ctrl-Alt-Page Down / Page Up       | Next / previous node in tree order                             |
| Ctrl-Alt-Right / Ctrl-Alt-Left     | Into the first child / out to the parent                       |
| Alt-Home / Alt-End                 | First / last node                                              |

The bindings are defined in
[`packages/cm6-blocks/src/keys.ts`](packages/cm6-blocks/src/keys.ts).

### Screen readers

The first time a program is shown as blocks, the editor says what is at its top
level, for example "At the top level, this program contains 10 function
definitions, 2 variable definitions, and 3 function applications." It is said once per
editor, not on every switch between modes.

Whether a block is expanded or collapsed is exposed as `aria-expanded` on its
tree item, and NVDA and JAWS announce a change in it on their own, so the editor
does not speak "expanded" or "collapsed" itself. VoiceOver does not reliably
announce it, and we have chosen not to add our own announcement for that
platform: it is a minority for our users, and a second announcement would
repeat what NVDA and JAWS already say. (We tried it and reverted it; see the
commit "feat(a11y): say collapsed or expanded" and its revert in the history if
this is worth revisiting.)

### What blocks are called

Each row of a language's table declares a human-readable `label`, for example
"function definition", and optionally a `describe` template (with `${slot}`,
`${slot.length|one|many}` and `${value}`) for what a screen reader says. The
label is also what the program summary calls that kind of node.

See [CONTRIBUTING.md](CONTRIBUTING.md) for how to send a change.
