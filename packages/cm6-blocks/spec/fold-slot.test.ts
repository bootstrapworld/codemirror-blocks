/** @jest-environment jsdom */
/*
 * The fold markers of structured mode are where the page's fold gutter puts them (src/input/structured.ts, `foldSlot`): the same place among
 * the other gutters and the same width in every mode, so a change of mode moves neither the markers nor the line numbers.
 */
import { foldGutter } from "@codemirror/language";
import { lineNumbers } from "@codemirror/view";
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
const go = (ed: EditorInternals, mode: "text" | "structured" | "blocks") => {
  ed.setMode(mode);
  measure(ed);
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
});
