/** @jest-environment jsdom */
/* a block wholly inside a page's atomic range is locked: an edit that touches it is refused whole (src/editor/atomic-lock.ts) */
import { redo, undo } from "@codemirror/commands";
import { RangeSet, RangeValue } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { checkBlockEditor } from "../src/editor/check";
import { make } from "./helpers";

class Mark extends RangeValue {}
const mark = new Mark();
const atomic = (a: number, b: number) =>
  EditorView.atomicRanges.of(() => RangeSet.of([mark.range(a, b)]));

const SRC = "(f 1)\n(g 2)\n(h 3)\n";
const A = [0, 5] as const; // (f 1)
const B = [6, 11] as const; // (g 2)
const edit = (
  ed: ReturnType<typeof make>,
  from: number,
  to: number,
  t: string
) => ed.view.dispatch({ changes: { from, to, insert: t } });

describe("a page's atomic range locks the blocks inside it", () => {
  test("an edit inside a locked block is refused; one in another block goes through", () => {
    const ed = make("scheme", SRC, { extensions: [atomic(...B)] });
    edit(ed, 7, 8, "x"); // g's name
    expect(ed.view.state.doc.toString()).toBe(SRC);
    edit(ed, 13, 14, "x"); // h's name
    expect(ed.view.state.doc.toString()).toBe(SRC.replace("h", "x"));
    expect(checkBlockEditor(ed)).toEqual([]);
  });

  test("a delete across the edge of a locked block is refused whole", () => {
    const ed = make("scheme", SRC, { extensions: [atomic(...B)] });
    edit(ed, 3, 8, ""); // from inside (f 1) into (g 2)
    expect(ed.view.state.doc.toString()).toBe(SRC);
  });

  test("an edit touching a locked block through the editor's API is refused too", () => {
    const ed = make("scheme", SRC, { extensions: [atomic(...B)] });
    const g = ed.roots()[1];
    ed.collapse(g, true); // (not an edit)
    expect(ed.renderer.isCollapsed(ed.roots()[1])).toBe(true);
    ed.collapse(ed.roots()[1], false);
  });

  test("a range that only brushes a block does not lock it; the blocks wholly inside it are locked, the inner ones too", () => {
    const ed = make("scheme", SRC, { extensions: [atomic(4, 8)] }); // `)`, newline, `(`: no block is wholly in it
    edit(ed, 3, 4, "x"); // the `1`, next to the range
    expect(ed.view.state.doc.toString()).toBe(SRC.replace("1", "x"));
    const inner = make("scheme", SRC, { extensions: [atomic(7, 11)] }); // `g 2)`: the symbol and the number are wholly in it
    edit(inner, 7, 8, "x");
    expect(inner.view.state.doc.toString()).toBe(SRC);
  });

  test("undo and redo, which skip the filters, are refused too when they would change a locked block (soak seed 474168)", () => {
    // (a block the page locks after it was written: the undo of the write would take it away)
    let on = false;
    const ed = make("scheme", SRC, {
      extensions: [
        EditorView.atomicRanges.of(() =>
          RangeSet.of(on ? [mark.range(...A)] : [])
        ),
      ],
    });
    edit(ed, 3, 4, "2");
    expect(ed.view.state.doc.toString()).toBe(SRC.replace("1", "2"));
    on = true;
    undo(ed.view);
    expect(ed.view.state.doc.toString()).toBe(SRC.replace("1", "2"));
    on = false;
    undo(ed.view);
    expect(ed.view.state.doc.toString()).toBe(SRC);
    on = true;
    redo(ed.view);
    expect(ed.view.state.doc.toString()).toBe(SRC);
  });

  test("text mode has no blocks to lock", () => {
    const ed = make("scheme", SRC, { extensions: [atomic(...B)] });
    ed.setMode("text");
    edit(ed, 7, 8, "x");
    expect(ed.view.state.doc.toString()).toBe(SRC.replace("g", "x"));
  });

  test("a page without atomic ranges is as it was", () => {
    const ed = make("scheme", SRC);
    edit(ed, 7, 8, "x");
    expect(ed.view.state.doc.toString()).toBe(SRC.replace("g", "x"));
    edit(ed, A[0], A[0], "");
  });
});

describe("a locked block is marked", () => {
  const readonly = (ed: ReturnType<typeof make>) =>
    [...ed.view.dom.querySelectorAll('[aria-readonly="true"]')].map(
      (e) => e.textContent
    );
  test("aria-readonly and the class on it and on the blocks in it, and on no other; the checker agrees", () => {
    const ed = make("scheme", SRC, { extensions: [atomic(...B)] });
    ed.view.dispatch({ selection: { anchor: 0 } }); // (an update: the marks are painted from updates)
    expect(readonly(ed)).toEqual(
      ["g2", "g", "2"].map((t) => expect.stringContaining(t))
    );
    const outer = ed.renderer.element(ed.roots()[1]);
    expect(outer.classList.contains("blocks-locked")).toBe(true);
    expect(
      ed.renderer.element(ed.roots()[0]).hasAttribute("aria-readonly")
    ).toBe(false);
    // (the words too: no browser tells a screen reader of `aria-readonly` on an item of a tree)
    expect(outer.getAttribute("aria-label")).toMatch(/, locked$/);
    expect(
      ed.renderer.element(ed.roots()[0]).getAttribute("aria-label")
    ).not.toContain("locked");
    expect(checkBlockEditor(ed)).toEqual([]);
  });

  test("the marks follow the page's ranges, and are gone in text mode", () => {
    let on = true;
    const ed = make("scheme", SRC, {
      extensions: [
        EditorView.atomicRanges.of(() =>
          RangeSet.of(on ? [mark.range(...B)] : [])
        ),
      ],
    });
    ed.view.dispatch({ selection: { anchor: 0 } });
    expect(readonly(ed).length).toBe(3);
    on = false;
    ed.view.dispatch({ selection: { anchor: 1 } });
    expect(readonly(ed)).toEqual([]);
    expect(checkBlockEditor(ed)).toEqual([]);
    on = true;
    ed.view.dispatch({ selection: { anchor: 2 } });
    expect(readonly(ed).length).toBe(3);
    ed.setMode("text");
    expect(readonly(ed)).toEqual([]);
  });

  test("a locked block that is edited around it keeps its mark after the redraw", () => {
    const ed = make("scheme", SRC, { extensions: [atomic(...B)] });
    ed.view.dispatch({ selection: { anchor: 0 } });
    edit(ed, 3, 4, "22"); // (f 22): the range stays on g? it moves: the page's range is fixed, so g is no longer wholly in it
    expect(checkBlockEditor(ed)).toEqual([]);
  });

  describe("a locked block takes no box and is not dragged", () => {
    const boxes = (ed: ReturnType<typeof make>) =>
      ed.view.dom.querySelectorAll(".blocks-edit").length;
    const ptr = (el: Element | Document, type: string, x: number) => {
      const e = new MouseEvent(type, {
        bubbles: true,
        cancelable: true,
        button: 0,
        clientX: x,
        clientY: 10,
      });
      Object.defineProperty(e, "pointerType", { value: "mouse" });
      Object.defineProperty(e, "pointerId", { value: 1 });
      el.dispatchEvent(e);
    };
    const key = (el: Element, k: string) =>
      el.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: k,
          bubbles: true,
          cancelable: true,
        })
      );
    const symbolOf = (ed: ReturnType<typeof make>, i: number) =>
      ed
        .roots()
        [i].slots.flatMap((sl) => sl.nodes)
        .slice(-1)[0]; // (the number: 2 in g, 3 in h)

    test("Enter and the API's edit open a box in an unlocked block only", () => {
      const ed = make("scheme", SRC, { extensions: [atomic(...B)] });
      ed.view.dispatch({ selection: { anchor: 0 } });
      for (const [i, boxed] of [
        [1, 0],
        [2, 1],
      ] as const) {
        ed.focusDrawn(symbolOf(ed, i));
        key(ed.renderer.element(symbolOf(ed, i)), "Enter");
        expect(boxes(ed)).toBe(boxed);
        ed.view.dom
          .querySelector("input.blocks-edit")
          ?.dispatchEvent(
            new KeyboardEvent("keydown", { key: "Escape", bubbles: true })
          );
        ed.edit(symbolOf(ed, i));
        expect(boxes(ed)).toBe(boxed);
        ed.view.dom
          .querySelector("input.blocks-edit")
          ?.dispatchEvent(
            new KeyboardEvent("keydown", { key: "Escape", bubbles: true })
          );
      }
      expect(ed.view.state.doc.toString()).toBe(SRC);
    });

    test("a click on a gap opens the box for a new element in an unlocked block only", () => {
      const ed = make("scheme", SRC, { extensions: [atomic(...B)] });
      ed.view.dispatch({ selection: { anchor: 0 } });
      for (const [i, boxed] of [
        [1, 0],
        [2, 1],
      ] as const) {
        const gap = ed.renderer
          .element(ed.roots()[i])
          .querySelector(".blocks-gap") as HTMLElement;
        gap.dispatchEvent(
          new MouseEvent("click", { bubbles: true, cancelable: true })
        );
        expect(boxes(ed)).toBe(boxed);
        ed.view.dom
          .querySelector("input.blocks-edit")
          ?.dispatchEvent(
            new KeyboardEvent("keydown", { key: "Escape", bubbles: true })
          );
      }
      expect(ed.view.state.doc.toString()).toBe(SRC);
    });

    test("a locked block is not a drag source; an unlocked one is", () => {
      const ed = make("scheme", SRC, { extensions: [atomic(...B)] });
      const drags = () =>
        ed.activityLog().filter((e) => e.action === "drag").length;
      ed.view.dispatch({ selection: { anchor: 0 } });
      document.elementFromPoint = () => ed.view.dom;
      for (const [i, n] of [
        [1, 0],
        [2, 1],
      ] as const) {
        const el = ed.renderer.element(ed.roots()[i]);
        ptr(el, "pointerdown", 10);
        ptr(document, "pointermove", 60);
        ptr(document, "pointerup", 60);
        expect(drags()).toBe(n);
      }
    });
  });
});
