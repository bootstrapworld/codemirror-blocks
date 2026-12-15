/** @jest-environment jsdom */
/*
 * Stage B of doc/experiments/cm6-plain-mode.md: the structured mode shows the tree through the text, read-only. The pure functions
 * (pathLabels, highlightRange, bracketPairs, announcement, the quiet rule, folds, error ranges) in three languages, and the decorations,
 * which exist in structured mode only.
 */
import { make, TEXT } from "./helpers";
import { mulberry32 } from "./steps";
import {
  nodeAt,
  rangeOf,
  structureOf,
  type EditorInternals,
} from "../src/editor/lezer-view";
import { shouldAnnounce } from "../src/input/structured";

const langs = ["scheme", "wescheme", "javascript", "python"] as const;
const at = (text: string, s: string, n = 0): number => {
  let i = -1;
  for (let k = 0; k <= n; k++) i = text.indexOf(s, i + 1);
  return i;
};

describe("structured mode: the pure reads", () => {
  test.each(langs)(
    "%s: pathLabels runs from the program to the caret node",
    (l) => {
      const ed = make(l);
      const q = structureOf(ed);
      const s = ed.view.state;
      const p = q.pathLabels(s, at(TEXT[l], "g") + 0);
      expect(p[0]).toBe("program");
      expect(p.length).toBeGreaterThan(2);
      expect(q.pathLabels(s, TEXT[l].length)[0]).toBe("program");
    }
  );

  test.each(langs)(
    "%s: the highlight is the range of the node at the caret",
    (l) => {
      const ed = make(l);
      const q = structureOf(ed);
      const s = ed.view.state;
      const pos = at(TEXT[l], "g");
      const n = nodeAt(ed, s, pos)!;
      expect(q.highlightRange(s, pos)).toEqual(rangeOf(ed, s, n));
    }
  );

  test("scheme: brackets pair by the tree, next to an opener or a closer, and not elsewhere", () => {
    const ed = make("scheme", "(f 1 (g 2) 3)");
    const q = structureOf(ed);
    const s = ed.view.state;
    expect(q.bracketPairs(s, 0)).toEqual([0, 12]);
    expect(q.bracketPairs(s, 13)).toEqual([0, 12]);
    expect(q.bracketPairs(s, 5)).toEqual([5, 9]);
    expect(q.bracketPairs(s, 10)).toEqual([5, 9]);
    expect(q.bracketPairs(s, 3)).toBeNull();
  });

  test("javascript and python: a call's parentheses pair though the node starts at its name", () => {
    for (const [l, text] of [
      ["javascript", "f(1, g(2));"],
      ["python", "f(1, g(2))"],
    ] as const) {
      const ed = make(l, text);
      const q = structureOf(ed);
      const s = ed.view.state;
      expect(q.bracketPairs(s, 2)).toEqual([1, at(text, ")", 1)]);
      expect(q.bracketPairs(s, 1)).toEqual([1, at(text, ")", 1)]);
    }
  });

  test.each(langs)(
    "%s: announcement says the node, its place and its level",
    (l) => {
      const ed = make(l);
      const a = structureOf(ed).announcement(ed.view.state, at(TEXT[l], "g"));
      expect(a?.text).toMatch(/at level \d/);
      expect(a?.key).toBeTruthy();
    }
  );

  test("the quiet rule: not while typing, not for the same kind, yes for another", () => {
    expect(shouldAnnounce("call", { key: "call" }, false)).toBe(false);
    expect(shouldAnnounce("call", { key: "number" }, false)).toBe(true);
    expect(shouldAnnounce("call", { key: "number" }, true)).toBe(false);
    expect(shouldAnnounce("call", null, false)).toBe(false);
    expect(shouldAnnounce(null, { key: "call" }, false)).toBe(true);
  });

  test("folds: a node of several lines can fold, one of a line cannot", () => {
    const ed = make("scheme", "(define (f x)\n  (g x))\n(h 1)");
    const q = structureOf(ed);
    const s = ed.view.state;
    expect(q.foldAtLine(s, 0)).toEqual({ from: 13, to: 21 });
    expect(q.foldAtLine(s, 23)).toBeNull();
  });

  test("error ranges: the unparsed text is reported, a clean program has none", () => {
    const ed = make("scheme", "(f 1)\n(g 2");
    ed.setMode("structured");
    const q = structureOf(ed);
    expect(q.errors(ed.view.state).length).toBeGreaterThan(0);
    const ok = make("scheme", "(f 1)");
    expect(structureOf(ok).errors(ok.view.state)).toEqual([]);
  });

  test.each(langs)(
    "%s property: the highlight is a real node's range and holds the caret",
    (l) => {
      const ed = make(l, TEXT[l]);
      const q = structureOf(ed);
      const s = ed.view.state;
      const rnd = mulberry32(5);
      for (let i = 0; i < 200; i++) {
        const pos = Math.floor(rnd() * (s.doc.length + 1));
        const r = q.highlightRange(s, pos);
        if (!r) continue;
        expect(r.from <= pos && pos <= r.to).toBe(true);
        const n = nodeAt(ed, s, r.from)!;
        // some node of the state has exactly this range
        let c: ReturnType<typeof nodeAt> =
          nodeAt(ed, s, pos) ?? nodeAt(ed, s, pos - 1);
        let found = false;
        for (; c; c = (ed as EditorInternals).parentOfNode(c))
          if (c.kind !== "program") {
            const rr = rangeOf(ed, s, c);
            if (rr && rr.from === r.from && rr.to === r.to) found = true;
          }
        expect(found || !!n).toBe(true);
        expect(found).toBe(true);
      }
    }
  );
});

describe("structured mode: the view", () => {
  const marks = (ed: EditorInternals, cls: string) =>
    ed.view.dom.querySelectorAll("." + cls).length;

  test("decorations and panel exist in structured mode only", () => {
    const ed = make("scheme", "(f 1 (g 2) 3)");
    for (const m of ["text", "blocks"] as const) {
      ed.setMode(m);
      ed.view.dispatch({ selection: { anchor: 0 } });
      expect(marks(ed, "cmb-struct-node")).toBe(0);
      expect(ed.view.dom.querySelector(".cmb-struct-panel")).toBeNull();
    }
    ed.setMode("structured");
    ed.view.dispatch({ selection: { anchor: 0 } });
    expect(marks(ed, "cmb-struct-node")).toBeGreaterThan(0);
    expect(marks(ed, "cmb-struct-match")).toBe(2);
    const path = ed.view.dom.querySelector(".cmb-struct-path")!;
    expect(path.getAttribute("role")).toBe("status");
    expect(path.getAttribute("aria-live")).toBe("off");
    expect(path.textContent).toMatch(/^program > /);
    ed.setMode("text");
    expect(marks(ed, "cmb-struct-node")).toBe(0);
    expect(ed.view.dom.querySelector(".cmb-struct-panel")).toBeNull();
  });

  test("the caret announces a node of another kind once, after the debounce, and not while typing", () => {
    jest.useFakeTimers();
    try {
      const ed = make("scheme", "(f 1 (g 2) 3)");
      ed.setMode("structured");
      const live = ed.view.dom.querySelector(".cmb-struct-live")!;
      expect(live.getAttribute("aria-live")).toBe("polite");
      ed.view.dispatch({ selection: { anchor: 3 } }); // the number 1
      jest.advanceTimersByTime(200);
      const first = live.textContent;
      expect(first).toMatch(/at level/);
      ed.view.dispatch({ selection: { anchor: 11 } }); // the number 3: the same kind
      jest.advanceTimersByTime(200);
      expect(live.textContent).toBe(first);
      live.textContent = "";
      ed.view.dispatch({ selection: { anchor: 6 } }); // inside (g 2): a call
      jest.advanceTimersByTime(200);
      expect(live.textContent).not.toBe("");
      live.textContent = "";
      ed.view.dispatch({
        changes: { from: 7, insert: "x" },
        selection: { anchor: 8 },
      });
      jest.advanceTimersByTime(200);
      expect(live.textContent).toBe("");
    } finally {
      jest.useRealTimers();
    }
  });

  test("folds: the key folds the node around the caret and unfolds it", () => {
    const ed = make("scheme", "(define (f x)\n  (g x))\n(h 1)");
    ed.setMode("structured");
    ed.view.dispatch({ selection: { anchor: 2 } });
    const key = (init: KeyboardEventInit) =>
      ed.view.contentDOM.dispatchEvent(
        new KeyboardEvent("keydown", {
          bubbles: true,
          cancelable: true,
          ...init,
        })
      );
    key({
      key: "{",
      code: "BracketLeft",
      keyCode: 219,
      shiftKey: true,
      ctrlKey: true,
    });
    expect(ed.view.dom.querySelectorAll(".cmb-struct-folded").length).toBe(1);
    expect(ed.view.state.doc.toString()).toBe("(define (f x)\n  (g x))\n(h 1)");
    key({
      key: "}",
      code: "BracketRight",
      keyCode: 221,
      shiftKey: true,
      ctrlKey: true,
    });
    expect(ed.view.dom.querySelectorAll(".cmb-struct-folded").length).toBe(0);
    // fold all / unfold all (Ctrl-Alt-[ / ]): the two multi-line top-level nodes would fold; here one
    key({
      key: "[",
      code: "BracketLeft",
      keyCode: 219,
      altKey: true,
      ctrlKey: true,
    });
    expect(ed.view.dom.querySelectorAll(".cmb-struct-folded").length).toBe(1);
    key({
      key: "]",
      code: "BracketRight",
      keyCode: 221,
      altKey: true,
      ctrlKey: true,
    });
    expect(ed.view.dom.querySelectorAll(".cmb-struct-folded").length).toBe(0);
  });

  test("error marks underline the unparsed text", () => {
    const ed = make("scheme", "(f 1)\n(g 2");
    ed.setMode("structured");
    expect(marks(ed, "cmb-struct-error")).toBeGreaterThan(0);
  });
});

test("a move out to a parent of the same kind is announced", () => {
  expect(shouldAnnounce("call", { key: "call" }, false, true)).toBe(true);
  expect(shouldAnnounce("call", { key: "call" }, false, false)).toBe(false);
  expect(shouldAnnounce("call", { key: "call" }, true, true)).toBe(false);
});

test("moving to a parent of the same kind reads the parent, not its last child", () => {
  const text = "(f (g 1) (g 2))";
  const ed = make("scheme", text);
  const q = structureOf(ed);
  // the inner call `(g 2)` selected, then its parent `(f ...)`... : the whole program's call
  const inner = text.indexOf("(g 2)");
  const sel = { anchor: inner, head: inner + 5 };
  const a = q.announcement(ed.view.state, sel.anchor, sel.head);
  expect(a?.text).toMatch(/2 of 2/);
  const outer = q.announcement(ed.view.state, 0, text.length);
  expect(outer?.node.from).toBe(0);
  expect(outer?.node.to).toBe(text.length);
  expect(outer?.text).toMatch(/at level 1/);
});
