/** @jest-environment jsdom */
/*
 * A parse error somewhere does not lock the program: Delete, a cut, the move keys, a paste and a template from the toolbar do there what they do
 * in the program without the error, and undo gives the text back. What such an edit may not do: checked-removal.test.ts.
 */
import { undo, undoDepth, redoDepth } from "@codemirror/commands";
import { make, key } from "./helpers";
import { structureOf, type EditorInternals } from "../src/editor/lezer-view";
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

describe.each(langs)("the edits of a damaged document (%s)", (l) => {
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
      const after = s.view.state.doc.toString();
      expect(after).not.toBe(before.doc);
      expect(after.endsWith(P[l].junk)).toBe(true);
      undo(s.view);
      expect(s.view.state.doc.toString()).toBe(before.doc);
      // the same edit without the error comes to the same
      fix(s.ed, l);
      s.view.dispatch({ selection: { anchor: s.sel.from, head: s.sel.to } });
      run(s, d);
      expect(s.view.state.doc.toString() + P[l].junk).toBe(after);
    });
  }

  test("a paste goes in as a block, and a cut pasted back gives the same program", () => {
    const s = setup(l, P[l].g);
    const { doc } = snap(s.ed);
    const d = { v: "" };
    s.view.contentDOM.dispatchEvent(clip("copy", d));
    s.view.contentDOM.dispatchEvent(clip("paste", { v: "7" }));
    expect(snap(s.ed).doc).toBe(doc.replace(P[l].g, "7"));
    undo(s.view);
    expect(snap(s.ed).doc).toBe(doc);
    s.view.dispatch({ selection: { anchor: s.sel.from, head: s.sel.to } });
    s.view.contentDOM.dispatchEvent(clip("cut", d));
    expect(snap(s.ed).doc).not.toBe(doc);
    // (between the blocks, where the caret is in no word)
    const one = find(s.ed, "1");
    s.view.dispatch({ selection: { anchor: one.to + 1 } });
    s.view.contentDOM.dispatchEvent(clip("paste", d));
    expect(snap(s.ed).doc).toBe(doc);
  });

  test("beside text that is in no block a paste is ordinary text: it goes where the caret is", () => {
    const s = setup(l, P[l].g);
    const end = s.view.state.doc.length;
    s.view.dispatch({
      changes: { from: end, insert: " " },
      selection: { anchor: end + 1 },
    });
    const { doc } = snap(s.ed);
    s.view.contentDOM.dispatchEvent(clip("paste", { v: "7" }));
    expect(snap(s.ed).doc).toBe(doc + "7");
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
  });
});

describe("block mode", () => {
  test.each(langs)(
    "a selected block is moved and deleted while an edit left errors (%s)",
    (l) => {
      const ed = make(l, P[l].prog);
      ed.focusNode(find(ed, P[l].g));
      ed.view.dispatch({
        changes: { from: ed.view.state.doc.length, insert: P[l].junk },
      });
      expect(structureOf(ed).errorCount(ed.view.state)).toBeGreaterThan(0);
      const { doc } = snap(ed);
      for (const act of [
        (el: HTMLElement) => alt(el, "PageDown"),
        (el: HTMLElement) => {
          key(el, " ");
          key(ed.renderer.element(find(ed, P[l].g))!, "Delete");
        },
      ]) {
        const g = find(ed, P[l].g);
        ed.focusNode(g);
        act(ed.renderer.element(g) as HTMLElement);
        expect(snap(ed).doc).not.toBe(doc);
        undo(ed.view);
        expect(snap(ed).doc).toBe(doc);
      }
    }
  );

  test.each(langs)(
    "a cut is pasted back, and a template goes in, while an edit left errors (%s)",
    (l) => {
      const ed = make(l, P[l].prog + P[l].junk);
      const { doc } = snap(ed);
      const d = { v: "" };
      const g = find(ed, P[l].g);
      ed.focusNode(g);
      key(ed.renderer.element(g)!, " ");
      ed.renderer.element(find(ed, P[l].g))!.dispatchEvent(clip("cut", d));
      expect(d.v).toBe(P[l].g);
      expect(snap(ed).doc).not.toBe(doc);
      const one = find(ed, "1");
      ed.focusNode(one);
      ed.renderer.element(one)!.dispatchEvent(clip("paste", d));
      expect(snap(ed).doc).toBe(doc);
      ed.insertTemplate("number", find(ed, "1"));
      expect(snap(ed).doc).not.toBe(doc);
      undo(ed.view);
      expect(snap(ed).doc).toBe(doc);
    }
  );

  test("a block that has an error itself is cut and pasted back; a copy of it opens the red box", () => {
    for (const how of ["cut", "copy"] as const) {
      const doc = "(f 1 (g ]) 3)";
      const ed = make("scheme", doc);
      const d = { v: "" };
      const g = find(ed, "(g ])");
      ed.focusNode(g);
      key(ed.renderer.element(g)!, " ");
      ed.renderer.element(find(ed, "(g ])"))!.dispatchEvent(clip(how, d));
      expect(d.v).toBe("(g ])");
      const { doc: left } = snap(ed);
      ed.clearSelection();
      const one = find(ed, "1");
      ed.focusNode(one);
      ed.renderer.element(one)!.dispatchEvent(clip("paste", d));
      expect(!!ed.view.dom.querySelector(".blocks-edit")).toBe(how === "copy");
      expect(snap(ed).doc).toBe(how === "cut" ? doc : left);
    }
  });
});
