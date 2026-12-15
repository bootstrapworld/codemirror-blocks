/** @jest-environment jsdom */
/*
 * Policy: a parse error is DAMAGE that invalidates the tree, so a tree-based edit is refused while any error remains (announced
 * "Fix the parse errors first", with a beep; nothing changes, nothing reaches the history). Text edits and read-only commands still work.
 */
import { undoDepth, redoDepth } from "@codemirror/commands";
import { make } from "./helpers";
import { structureOf, type EditorInternals } from "../src/editor/lezer-view";
import { FIX_ERRORS } from "../src/input/edit-guard";
import { walk } from "../src/model/doc";
import type { BNode } from "../src/model/types";

const P = {
  scheme: { prog: "(f 1 (g 2) 3)\n(h 4)", junk: "\n)", g: "(g 2)", h: "(h 4)" },
  wescheme: {
    prog: "(f 1 (g 2) 3)\n(h 4)",
    junk: "\n)",
    g: "(g 2)",
    h: "(h 4)",
  },
  javascript: {
    prog: "f(1, g(2), 3);\nh(4);",
    junk: "\n)",
    g: "g(2)",
    h: "h(4);",
  },
  python: { prog: "f(1, g(2), 3)\nh(4)", junk: "\n)", g: "g(2)", h: "h(4)" },
} as const;
type Lang = keyof typeof P;
const langs = Object.keys(P) as Lang[];

const clip = (type: string, data: { v: string }): Event => {
  const e = new Event(type, { bubbles: true, cancelable: true });
  Object.defineProperty(e, "clipboardData", {
    value: {
      setData: (_t: string, v: string) => (data.v = v),
      getData: () => data.v,
    },
  });
  return e;
};
const find = (ed: EditorInternals, src: string): BNode => {
  const t = ed.view.state.doc.toString();
  let out: BNode | null = null;
  structureOf(ed)
    .host.roots(ed.view.state)
    .forEach((r) =>
      walk(r, (n) => {
        if (!out && n.kind !== "comment" && t.slice(n.from, n.to) === src)
          out = n;
      })
    );
  if (!out) throw new Error("no node " + src);
  return out;
};
const alt = (el: Element, k: string): void => {
  el.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: k,
      code: k,
      altKey: true,
      bubbles: true,
      cancelable: true,
    })
  );
};
const key = (el: Element, k: string): void => {
  el.dispatchEvent(
    new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true })
  );
};

/** a structured-mode editor with `src` selected, then the document damaged by a stray closer (no user event: no typing filter) */
function setup(l: Lang, src: string) {
  const ed = make(l, P[l].prog);
  ed.setMode("structured");
  const view = ed.view;
  const n = find(ed, src);
  view.dispatch({ selection: { anchor: n.from, head: n.to } });
  const sel = view.state.selection.main;
  view.dispatch({
    changes: { from: view.state.doc.length, insert: P[l].junk },
  });
  expect(structureOf(ed).errorCount(view.state)).toBeGreaterThan(0);
  return { ed, view, sel };
}
function snap(ed: EditorInternals) {
  const v = ed.view;
  const m = v.state.selection.main;
  return {
    doc: v.state.doc.toString(),
    a: m.anchor,
    h: m.head,
    u: undoDepth(v.state),
    r: redoDepth(v.state),
  };
}
const fix = (ed: EditorInternals, l: Lang): void => {
  ed.view.dispatch({
    changes: {
      from: ed.view.state.doc.length - P[l].junk.length,
      to: ed.view.state.doc.length,
    },
  });
  expect(structureOf(ed).errorCount(ed.view.state)).toBe(0);
};

describe.each(langs)("a damaged document refuses tree edits (%s)", (l) => {
  const cases: Record<
    string,
    (v: ReturnType<typeof setup>, d: { v: string }) => void
  > = {
    "move down": (s) => alt(s.view.contentDOM, "PageDown"),
    "move up": (s) => alt(s.view.contentDOM, "PageUp"),
    delete: (s) => key(s.view.contentDOM, "Delete"),
    backspace: (s) => key(s.view.contentDOM, "Backspace"),
    cut: (s, d) => s.view.contentDOM.dispatchEvent(clip("cut", d)),
  };
  for (const [name, run] of Object.entries(cases)) {
    test(name, () => {
      const s = setup(l, P[l].g);
      const before = snap(s.ed);
      s.ed.said.length = 0;
      const d = { v: "" };
      run(s, d);
      expect(snap(s.ed)).toEqual(before);
      expect(s.ed.said[s.ed.said.length - 1]).toBe(FIX_ERRORS);
      fix(s.ed, l);
      // the same edit works once the error is fixed
      s.view.dispatch({ selection: { anchor: s.sel.from, head: s.sel.to } });
      s.ed.said.length = 0;
      run(s, d);
      expect(s.view.state.doc.toString()).not.toBe(
        before.doc.slice(0, -P[l].junk.length)
      );
      expect(s.ed.said).not.toContain(FIX_ERRORS);
    });
  }

  test("a node paste falls back to the plain-text paste, which is not refused", () => {
    const s = setup(l, P[l].g);
    const d = { v: "" };
    s.view.contentDOM.dispatchEvent(clip("copy", d));
    s.ed.said.length = 0;
    const ev = clip("paste", d);
    s.view.contentDOM.dispatchEvent(ev);
    expect(s.ed.said).not.toContain(FIX_ERRORS);
  });

  test("text edits, undo and read-only commands still work", () => {
    const s = setup(l, P[l].g);
    s.view.dispatch({
      changes: { from: 0, insert: " " },
      userEvent: "input.type",
    });
    expect(s.view.state.doc.toString().startsWith(" ")).toBe(true);
    s.ed.said.length = 0;
    // motion and grow/shrink keep a selection of whole nodes or leave it alone, and never announce the refusal
    const doc = s.view.state.doc.toString();
    const ch = (k: string, code: string, shift: boolean) =>
      s.view.contentDOM.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: k,
          code,
          altKey: true,
          ctrlKey: shift,
          shiftKey: shift,
          bubbles: true,
          cancelable: true,
        })
      );
    ch("PageDown", "PageDown", true);
    ch("PageUp", "PageUp", true);
    ch("s", "KeyS", false);
    expect(s.view.state.doc.toString()).toBe(doc);
    expect(s.ed.said).not.toContain(FIX_ERRORS);
  });
});

describe("block mode", () => {
  test.each(langs)(
    "move and delete of a selected block are refused while an edit left errors (%s)",
    (l) => {
      const ed = make(l, P[l].prog);
      const n = find(ed, P[l].g);
      ed.focusNode(n);
      ed.view.dispatch({
        changes: { from: ed.view.state.doc.length, insert: P[l].junk },
      });
      expect(structureOf(ed).errorCount(ed.view.state)).toBeGreaterThan(0);
      const g = find(ed, P[l].g);
      ed.focusNode(g);
      const el = ed.renderer.element(g);
      const before = snap(ed);
      ed.said.length = 0;
      alt(el, "PageDown");
      expect(snap(ed)).toEqual(before);
      expect(ed.said[ed.said.length - 1]).toBe(FIX_ERRORS);
    }
  );
});
