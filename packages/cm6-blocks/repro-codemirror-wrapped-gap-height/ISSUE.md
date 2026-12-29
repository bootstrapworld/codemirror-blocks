# With line wrapping, the space for one undrawn line is higher than its height in the height map

**Version:** @codemirror/view 6.44.3, @codemirror/state 6.7.6 (Chromium and WebKit, through Playwright)

## Steps

1. Create an editor with `lineWrapping` and `lineNumbers()`: 100 short lines, one line that wraps, 300 short lines. Scroll it to its end.
2. Put the cursor on the line before the long one, then on the line after it. Both are drawn and measured; the long line never is.

Self-contained reproduction: `repro.js`, `repro.html` and `repro.test.mjs` (Playwright). `repro.js` imports only from `@codemirror/view` and uses no private API. It also runs a control, in which the line does not wrap.

## Expected

The lines on screen are drawn where `lineBlockAt` says, beside their line numbers.

## Actual

All the lines below the long one are drawn lower than `lineBlockAt` says and than their numbers. It stays like that until the long line is measured.

| the long line  | space above the cursor (`.cm-gap`) | the cursor's line in the height map | off by |
| -------------- | ---------------------------------- | ----------------------------------- | ------ |
| 10 (control)   | 1836.94px                          | 1836.94px                           | 0      |
| 60 characters  | 1874.56px                          | 1873.31px                           | 1.25px |
| 200 characters | 1947.16px                          | 1946.06px                           | 1.09px |

We saw 2.17px in a real document.

## Cause

`HeightMapGap.heightMetrics` divides the height that wrapping adds among the characters of the gap:

```js
if (this.length > lines + 1)
  perChar = (this.height - totalPerLine) / (this.length - lines - 1);
```

A gap of `lines` lines has `lines - 1` line breaks, so `this.length - lines + 1` characters. The divisor is two too small, and the heights of the lines add up to `2 * perChar` more than the gap. `lineAt` hides that for the last line of a gap of several lines (it moves its top up), but a gap of one line has its top at the top of the gap already, so its `bottom` is `2 * perChar` too low. `computeBlockGapDeco` takes the height of the space from that `bottom`.

With `this.length - lines + 1` as the divisor the difference is gone (tried on the document where we saw it).
