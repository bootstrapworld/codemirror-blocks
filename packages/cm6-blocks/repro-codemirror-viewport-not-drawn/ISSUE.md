# The editor stays blank after "Viewport failed to stabilize": the last viewport that was chosen is not drawn

**Version:** @codemirror/view 6.44.3, @codemirror/state 6.7.6 (Chromium and WebKit, through Playwright)

## Steps

1. Create an editor of 400px with 100 short lines and a block widget above each. The widgets are 20px high; their `estimatedHeight` says 500.
2. Set `scrollDOM.scrollTop` to a quarter of `scrollHeight`.

Self-contained reproduction: `repro.js`, `repro.html` and `repro.test.mjs` (Playwright). `repro.js` imports only from `@codemirror/view` and uses no private API. It also runs a control, in which the estimate is right (20).

## Expected

The lines at the new scroll position are drawn, if need be with a height that is still off.

## Actual

`Viewport failed to stabilize` is logged, and nothing is on screen. It stays like that until something updates the editor: the next scroll, an edit, or `view.dispatch({})`.

| `estimatedHeight` | lines on screen after the scroll | one second later | after `view.dispatch({})` |
| ----------------- | -------------------------------- | ---------------- | ------------------------- |
| 20 (control)      | 11                               | 11               | 11                        |
| 500               | 0                                | 0                | 11                        |

## Cause

In `EditorView.measure`, `this.viewState.measure()` has already set the new viewport when the loop gives up:

```js
let changed = this.viewState.measure();
if (!changed && !this.measureRequests.length && this.viewState.scrollTarget == null)
    break;
if (i > 5) {
    console.warn(...);
    break;
}
```

The `break` comes before `this.docView.update(update)`, so the content DOM is still that of the viewport before. The next `measure()` finds nothing changed (the view state has the new viewport), and so does not draw it either.

Drawing once more before the `break` when `changed` has the viewport flag makes the reproduction pass: 11 lines on screen, with the warning still logged. That was a quick patch of the built file, to check the cause, and not a proposal for how to write it.

A wrong estimate is our side's mistake, and it is fine that the loop gives up. The report is about the blank editor afterwards.

## Workaround

An empty `view.dispatch({})` when, after a measure, no drawn line is in the visible part of the editor.

## Where this comes up

An editor that draws code as nested blocks, whose heights are only guessed until they are drawn. In a long document a scroll or a jump could leave the page empty.
