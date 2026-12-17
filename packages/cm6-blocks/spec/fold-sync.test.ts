/** @jest-environment jsdom */
/* CodeMirror's folds and the collapsed blocks: the same in every mode (src/editor/fold-sync.ts) */
import {
  codeFolding,
  foldEffect,
  foldService,
  foldedRanges,
  unfoldEffect,
} from "@codemirror/language";
import { pyretFold } from "@bootstrapworld/codemirror-lang-pyret";
import { EditorInternals } from "../src/editor/lezer-view";
import { collapsedField } from "../src/editor/id-state";
import { checkBlockEditor } from "../src/editor/check";
import { walk } from "../src/model/doc";
import type { BNode } from "../src/model/types";
import { pyret as pyretLang } from "../../cmb6-pyret/spec/language";
import { make } from "./helpers";

const PYRET = "fun f(x):\n  x\nend\n\nfun g(y):\n  y\nend\n";
const text = (ed: EditorInternals) => ed.view.state.doc.toString();
const ok = (ed: EditorInternals) => expect(checkBlockEditor(ed)).toEqual([]);
const folds = (ed: EditorInternals) => {
  const out: [number, number][] = [];
  foldedRanges(ed.view.state).between(0, text(ed).length, (a, b) => {
    out.push([a, b]);
  });
  return out;
};
const fnode = (ed: EditorInternals, name: string): BNode => {
  let found: BNode | null = null;
  for (const r of ed.roots())
    walk(r, (n) => {
      if (
        n.kind === "function" &&
        text(ed).slice(n.from).startsWith(`fun ${name}`)
      )
        found = n;
    });
  return found as unknown as BNode;
};
const withFolding = { extensions: [codeFolding(), foldService.of(pyretFold)] };
const lineRange = (ed: EditorInternals, n: number) => {
  const l = ed.view.state.doc.line(n);
  return pyretFold(ed.view.state, l.from, l.to)!;
};

describe("a fold of CodeMirror's collapses the block, in blocks mode", () => {
  test("the gutter's fold of a function collapses it; the unfold expands it", () => {
    const ed = make("pyret", PYRET, withFolding);
    const f = fnode(ed, "f");
    expect(ed.renderer.isCollapsed(f)).toBe(false);
    ed.view.dispatch({ effects: foldEffect.of(lineRange(ed, 1)) });
    expect(ed.renderer.isCollapsed(fnode(ed, "f"))).toBe(true);
    expect(ed.renderer.isCollapsed(fnode(ed, "g"))).toBe(false);
    // (the fold stays, so the gutter's arrow shows it)
    expect(folds(ed)).toEqual([[lineRange(ed, 1).from, lineRange(ed, 1).to]]);
    ed.view.dispatch({ effects: unfoldEffect.of(lineRange(ed, 1)) });
    expect(ed.renderer.isCollapsed(fnode(ed, "f"))).toBe(false);
    expect(folds(ed)).toEqual([]);
    expect(text(ed)).toBe(PYRET);
    ok(ed);
  });
});

describe("a collapse of a block folds its range", () => {
  test("collapse() and expand: the fold follows, the gutter's own range when the page's service has one", () => {
    const ed = make("pyret", PYRET, withFolding);
    ed.collapse(fnode(ed, "f"), true);
    expect(folds(ed)).toEqual([[lineRange(ed, 1).from, lineRange(ed, 1).to]]);
    ed.collapse(fnode(ed, "f"), false);
    expect(folds(ed)).toEqual([]);
    ok(ed);
  });

  test("collapseAll folds every block that has a range, and expands them all again", () => {
    const ed = make("pyret", PYRET, withFolding);
    ed.collapseAll(true);
    expect(folds(ed).length).toBeGreaterThanOrEqual(2);
    expect(ed.renderer.isCollapsed(fnode(ed, "g"))).toBe(true);
    ed.collapseAll(false);
    expect(folds(ed)).toEqual([]);
    ok(ed);
  });

  test("collapseAll on a long program with nested blocks: the folds are made in order, and expandAll takes them all off", () => {
    const ed = make("pyret", pyretLang.sample, withFolding);
    ed.collapseAll(true);
    const n = folds(ed).length;
    expect(n).toBeGreaterThan(5);
    // (each is at the start of a distinct block)
    expect(new Set(folds(ed).map((f) => f.join(":"))).size).toBe(n);
    ed.collapseAll(false);
    expect(folds(ed)).toEqual([]);
    ok(ed);
  });

  test("without a fold service, the block's own range: from its first line's end to inside its closer", () => {
    const ed = make("python", undefined, { extensions: [codeFolding()] });
    const multi = (() => {
      let n: BNode | null = null;
      for (const r of ed.roots())
        walk(r, (m) => {
          if (
            !n &&
            m.slots.length &&
            text(ed).slice(m.from, m.to).includes("\n")
          )
            n = m;
        });
      return n as unknown as BNode | null;
    })();
    if (!multi) return; // (a sample with no multi-line block)
    ed.collapse(multi, true);
    expect(folds(ed).length).toBe(1);
    ed.collapse(multi, false);
    expect(folds(ed)).toEqual([]);
  });
});

describe("the same state in every mode", () => {
  test("a block collapsed in blocks mode is folded in text mode, and a fold made in text mode collapses it in blocks mode", () => {
    const ed = make("pyret", PYRET, withFolding);
    ed.collapse(fnode(ed, "f"), true);
    expect(ed.setMode("text")).toBeNull();
    expect(folds(ed)).toEqual([[lineRange(ed, 1).from, lineRange(ed, 1).to]]);
    // (in text mode: fold the second function by CodeMirror's own)
    ed.view.dispatch({ effects: foldEffect.of(lineRange(ed, 5)) });
    expect(ed.setMode("blocks")).toBeNull();
    expect(ed.renderer.isCollapsed(fnode(ed, "f"))).toBe(true);
    expect(ed.renderer.isCollapsed(fnode(ed, "g"))).toBe(true);
    ok(ed);
  });

  test("a fold that CodeMirror drops as the cursor moves into it expands the block", async () => {
    const ed = make("pyret", PYRET, withFolding);
    const id = fnode(ed, "f").id;
    ed.setMode("text");
    ed.view.dispatch({ effects: foldEffect.of(lineRange(ed, 1)) });
    expect(ed.view.state.field(collapsedField).has(id)).toBe(true);
    // (the cursor goes inside the fold)
    ed.view.dispatch({ selection: { anchor: text(ed).indexOf("x\n") + 1 } });
    expect(folds(ed)).toEqual([]);
    await Promise.resolve();
    expect(ed.view.state.field(collapsedField).has(id)).toBe(false);
  });
});

describe("the collapseAll option", () => {
  test("blocks collapsed as the editor is made are folded (soak seed 473608)", () => {
    const ed = make("pyret", PYRET, { ...withFolding, collapseAll: true });
    expect(folds(ed).length).toBeGreaterThanOrEqual(2);
    expect(ed.renderer.isCollapsed(fnode(ed, "f"))).toBe(true);
  });
});

describe("a page without CodeMirror's folding is as it was", () => {
  test("collapse and expand change no fold, and fold effects are ignored", () => {
    const ed = make("pyret", PYRET);
    ed.collapse(fnode(ed, "f"), true);
    expect(ed.renderer.isCollapsed(fnode(ed, "f"))).toBe(true);
    expect(folds(ed)).toEqual([]);
    ed.view.dispatch({ effects: foldEffect.of(lineRange(ed, 5)) });
    expect(ed.renderer.isCollapsed(fnode(ed, "g"))).toBe(false);
  });
});
