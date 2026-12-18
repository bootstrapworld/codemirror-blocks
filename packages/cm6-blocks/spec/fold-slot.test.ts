/** @jest-environment jsdom */
/*
 * The fold markers of structured mode are where the page's fold gutter puts them (src/input/structured.ts, `foldSlot`): the same place among
 * the other gutters and the same width in every mode, so a change of mode moves neither the markers nor the line numbers.
 */
import { foldGutter } from "@codemirror/language";
import { StateEffect } from "@codemirror/state";
import { gutter, lineNumbers } from "@codemirror/view";
import { EditorInternals } from "../src/editor/lezer-view";
import { make } from "./helpers";

const SRC = "(define (f x)\n  (+ x 1))\n(define (g y)\n  y)\n";
/** the gutters that show, in the order they are drawn */
const shown = (ed: EditorInternals): string[] =>
  [...ed.view.dom.querySelectorAll<HTMLElement>(".cm-gutters .cm-gutter")]
    .filter((g) => g.style.display !== "none")
    .map((g) =>
      g.classList.contains("cm-foldGutter")
        ? "page-folds"
        : g.classList.contains("cmb-struct-folds")
          ? "struct-folds"
          : g.classList.contains("cm-lineNumbers")
            ? "lines"
            : "other"
    );
/** the measure that CodeMirror runs before the next frame, now (`measure` is not in its declarations) */
const measure = (ed: EditorInternals) =>
  (ed.view as unknown as { measure(): void }).measure();
/** a change of mode: the gutters are in place when the dispatch returns, with no measure or frame (what the first paint has) */
const go = (ed: EditorInternals, mode: "text" | "structured" | "blocks") => {
  ed.setMode(mode);
};

describe("the fold markers of structured mode take the page's fold gutter's place", () => {
  let width = 10;
  const orig = HTMLElement.prototype.getBoundingClientRect;
  beforeEach(() => {
    HTMLElement.prototype.getBoundingClientRect = function () {
      const w = this.classList.contains("cm-foldGutter") ? width : 0;
      return {
        x: 0,
        y: 0,
        left: 0,
        top: 0,
        right: w,
        bottom: 0,
        width: w,
        height: 0,
        toJSON() {},
      } as DOMRect;
    };
  });
  afterEach(() => {
    HTMLElement.prototype.getBoundingClientRect = orig;
  });

  test("with the fold gutter before the line numbers, so are the markers, in every mode, and as wide", () => {
    const ed = make("scheme", SRC, {
      extensions: [foldGutter(), lineNumbers()],
    });
    measure(ed);
    expect(shown(ed)).toEqual(["page-folds", "lines"]);
    go(ed, "structured");
    expect(shown(ed)).toEqual(["struct-folds", "lines"]);
    const ours = ed.view.dom.querySelector<HTMLElement>(".cmb-struct-folds")!;
    expect(ours.style.width).toBe("10px");
    go(ed, "blocks");
    expect(shown(ed)).toEqual(["page-folds", "lines"]);
    go(ed, "text");
    expect(shown(ed)).toEqual(["page-folds", "lines"]);
    go(ed, "structured");
    expect(shown(ed)).toEqual(["struct-folds", "lines"]);
  });

  test("with the fold gutter after the line numbers, so are the markers", () => {
    width = 12;
    const ed = make("scheme", SRC, {
      extensions: [lineNumbers(), foldGutter()],
    });
    go(ed, "structured");
    expect(shown(ed)).toEqual(["lines", "struct-folds"]);
    expect(
      ed.view.dom.querySelector<HTMLElement>(".cmb-struct-folds")!.style.width
    ).toBe("12px");
    go(ed, "text");
    expect(shown(ed)).toEqual(["lines", "page-folds"]);
    width = 10;
  });

  test("with no fold gutter on the page, the structured gutter still appears, with its own width", () => {
    const ed = make("scheme", SRC, { extensions: [lineNumbers()] });
    go(ed, "structured");
    expect(shown(ed)).toContain("struct-folds");
    expect(shown(ed)).toContain("lines");
    expect(
      ed.view.dom.querySelector<HTMLElement>(".cmb-struct-folds")!.style.width
    ).toBe("");
    go(ed, "text");
    expect(shown(ed)).not.toContain("struct-folds");
  });

  test("the width is kept when the gutters are drawn again while the page's gutter is hidden, and when nothing can be measured yet", () => {
    const ed = make("scheme", SRC, {
      extensions: [foldGutter(), lineNumbers()],
    });
    go(ed, "structured");
    const ours = () =>
      ed.view.dom.querySelector<HTMLElement>(".cmb-struct-folds")!;
    expect(ours().style.width).toBe("10px");
    // (a page that adds a gutter: CodeMirror draws the gutters again; the page's fold gutter is hidden by now and cannot be measured)
    ed.view.dispatch({
      effects: StateEffect.appendConfig.of(gutter({ class: "page-extra" })),
    });
    measure(ed);
    expect(ours().style.width).toBe("10px");
    expect(shown(ed).filter((g) => g === "page-folds")).toEqual([]);
    // (no layout at the time of the first measure: the page's gutter stays, and is replaced when it can be measured)
    width = 0;
    const ed2 = make("scheme", SRC, {
      extensions: [foldGutter(), lineNumbers()],
    });
    go(ed2, "structured");
    expect(shown(ed2)).toContain("page-folds");
    width = 10;
    ed2.view.dispatch({ selection: { anchor: 1 } });
    ed2.view.requestMeasure();
    measure(ed2);
    expect(shown(ed2)).toEqual(["struct-folds", "lines"]);
  });
});
