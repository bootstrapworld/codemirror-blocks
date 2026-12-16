# `requestMeasure()` keeps stale line heights when a stylesheet resizes a widget and the content box keeps its height

**Version:** @codemirror/view 6.44.3, @codemirror/state 6.7.6 (Chromium and WebKit, through Playwright)

Related to #1786. Its reproduction passes in 6.44.3; this is the same situation with the size change made from outside the editor's DOM.

## Steps

1. Create an editor with a block widget whose size comes from CSS, in one of two layouts where the content box cannot change height:
   - `.cm-content` has a `min-height` larger than the content, or
   - two widgets, where one grows as much as the other shrinks.
2. Change the widget sizes by adding a rule to a stylesheet in `<head>`. Nothing inside the editor's DOM changes.
3. Call `view.requestMeasure()` and wait.

Self-contained reproduction: `repro.js`, `repro.html` and `repro.test.mjs` (Playwright). `repro.js` imports only from `@codemirror/view`. It also runs a control, which makes the same size changes through the widgets' `style` attributes.

## Expected

After `requestMeasure()`, `lineBlockAt()` matches where the lines are drawn.

## Actual

The height map keeps the old heights, so `lineBlockAt()` and the line-number gutter are wrong. It was still wrong two seconds later.

| size change                 | layout     | line 2 recorded at | drawn at |
| --------------------------- | ---------- | ------------------ | -------- |
| `style` attribute (control) | min-height | 258.19px           | 258.19px |
| `style` attribute (control) | balanced   | 158.19px           | 158.19px |
| stylesheet                  | min-height | 58.19px            | 258.19px |
| stylesheet                  | balanced   | 58.19px            | 158.19px |

## Cause

`measure()` re-reads the line heights only when

```js
let measureContent =
  refresh || this.mustMeasureContent || this.contentDOMHeight != domRect.height;
```

(or on a change of scale, of width with line wrapping, or of being in view). `requestMeasure()` sets none of these. A change in the content DOM does set `mustMeasureContent`, which is why the control passes, but a stylesheet change is not one, and here the content box's height is the same.

## Workaround

Setting the private flag first makes all four cases right:

```js
view.viewState.mustMeasureContent = true;
view.requestMeasure();
```

A public way to ask for this would be enough for us: either `requestMeasure()` re-reading line heights, or an explicit method or option saying that they may have changed.

## Where this comes up

A host page or a theme that loads or swaps a stylesheet after the editor is drawn, in an editor with block widgets whose sizes depend on it.
