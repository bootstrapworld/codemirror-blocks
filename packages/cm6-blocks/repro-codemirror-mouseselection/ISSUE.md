# MouseSelection uses stale atomic ranges when the document changes during a mouse selection (RangeError: Selection points outside of document)

**Version:** @codemirror/view 6.43.15, @codemirror/state 6.7.6 (Chromium)

## Steps

1. Create an editor with a `Decoration.replace({widget})` range at the end of the document, also provided through `EditorView.atomicRanges`. The widget's `ignoreEvent()` returns false.
2. Press the mouse button on the widget and keep it down.
3. Dispatch a change that deletes a few characters before the widget (an edit from outside the mouse handling: collaboration, an async fix, a button handler).
4. Move the mouse to the end of the document.

Self-contained reproduction: `repro.js`, `repro.html`, and `repro.test.mjs` (Playwright). Build with
`esbuild repro.js --bundle --format=iife --outfile=repro.bundle.js`, then `node repro.test.mjs`.

## Expected

The atomic ranges used by the ongoing mouse selection follow the document changes (mapped through them, or recomputed from the facet), or the mouse selection is ended or clamped. Dispatching the selection should not fail.

## Actual

```
Uncaught RangeError: Selection points outside of document
    at checkSelection
    at Transaction.create
    at resolveTransaction
    at EditorView.update
    at EditorView.dispatch
    at MouseSelection.select
    at MouseSelection.move
```

## Cause

`MouseSelection`'s constructor snapshots the atomic ranges once:

```js
this.atoms = view.state.facet(atomicRanges).map((f) => f(view)); // dist/index.js:4802
```

and `select()` applies them to the new selection (`skipAtomsForSelection(this.atoms, ...)`, dist/index.js:4880) on every move until the button is released. `update()` (dist/index.js:4876) destroys the selection only for `input.type` transactions and otherwise only asks `this.style` to update. `this.atoms` is not mapped through `update.changes`, so after a change that shortens the document, a position inside a stale atom is moved to that atom's far end, which can lie past `doc.length`. In the reproduction, the atom was `[188,196)` before the edit and the document is 196 - 4 = 192 long afterwards, so a head at the end of the document (192) is moved to 196.

A related case: the same happens on `up`, which calls `select` too.
