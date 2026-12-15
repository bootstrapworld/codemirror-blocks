/** @jest-environment jsdom */
import { redo, undo } from "@codemirror/commands";
import { walk } from "../src/model/doc";
import { EditorInternals } from "../src/editor/lezer-view";
import { checkBlockEditor } from "../src/editor/check";
import type { BNode } from "../src/model/types";
import { fuzz, make } from "./fuzz";
import { LANGS } from "./steps";

const textOf = (ed: EditorInternals) => ed.view.state.doc.toString();
const ok = (ed: EditorInternals) => expect(checkBlockEditor(ed)).toEqual([]);
const els = (ed: EditorInternals) =>
  ed
    .roots()
    .filter((r) => r.kind !== "error")
    .map((r) => ed.renderer.element(r));

// (these are about several top-level blocks, and a JSON document is one value)

const MANY_ROOTS = Object.keys(LANGS).filter((l) => l !== "json");

describe.each(MANY_ROOTS)("lezer editor: %s", (name) => {
  const L = LANGS[name];
  const START = L.start[0];

  test("construct: roots, decorations, elements", () => {
    const ed = make(L.opts, START);
    expect(ed.roots().length).toBeGreaterThan(1);
    ok(ed);
    expect(ed.view.dom.querySelectorAll(".blocks-node").length).toBeGreaterThan(
      ed.roots().length
    );
  });

  test("typing between roots and inside a root: roots away from the edit keep node and element", () => {
    const ed = make(L.opts, L.start[0] + "\n" + L.start[0]);
    const all = ed.roots().slice();
    const last = all[all.length - 1];
    const lastEl = ed.renderer.element(last);
    const first = all[0];
    ed.view.dispatch({
      changes: { from: first.to, insert: "\n" + L.snippets[0] },
    });
    ok(ed);
    // (a root after the edit is a copy with new offsets: the same id and the same element)
    expect(ed.roots()[ed.roots().length - 1].id).toBe(last.id);
    expect(ed.renderer.element(ed.roots()[ed.roots().length - 1])).toBe(lastEl);
    expect(ed.roots().length).toBeGreaterThan(all.length);
    const second = ed.roots()[1];
    ed.view.dispatch({ changes: { from: second.from, insert: "x" } });
    ok(ed);
    // (HTML, XML: what is typed before an element is a text of its own, and the element is the one it was)
    expect(ed.roots().some((r) => r.id === second.id)).toBe(
      name === "html" || name === "xml"
    );
    expect(ed.roots()[ed.roots().length - 1].id).toBe(last.id);
    expect(ed.renderer.element(ed.roots()[ed.roots().length - 1])).toBe(lastEl);
  });

  test("insert and remove through the editor", () => {
    const ed = make(L.opts, START);
    const n0 = ed.roots().length;
    ed.insertText(ed.doc.program.slots[0], 1, L.snippets[1]);
    ok(ed);
    expect(ed.roots().length).toBe(n0 + 1);
    expect(textOf(ed)).toContain(L.snippets[1]);
    ed.removeNode(ed.roots()[1]);
    ok(ed);
    expect(ed.roots().length).toBe(n0);
    // (a root that goes leaves its line, blank, as in the old editor)
    expect(textOf(ed)).not.toBe(START);
    expect(textOf(ed).replace("\n\n", "\n")).toBe(START);
    ed.view.dispatch({
      changes: { from: 0, to: textOf(ed).length, insert: START },
    });
    ok(ed);
    // into / out of a list slot below a root
    let target: BNode | null = null;
    for (const r of ed.roots())
      walk(r, (n) => {
        if (
          !target &&
          n.slots.some(
            (s) => s.kind === "list" && s.name !== "rest" && s.nodes.length >= 2
          )
        )
          target = n;
      });
    expect(target).not.toBeNull();
    const slot = (target as unknown as BNode).slots.find(
      (s) => s.kind === "list" && s.name !== "rest" && s.nodes.length >= 2
    )!;
    const count = slot.nodes.length;
    const t0 = textOf(ed);
    ed.insertText(slot, 1, L.item ?? L.snippets[0]);
    ok(ed);
    const slot2 = ed
      .roots()
      .flatMap((r) => {
        const o: BNode[] = [];
        walk(r, (n) => o.push(n));
        return o;
      })
      .flatMap((n) => n.slots)
      .find((s) => s.name === slot.name && s.nodes.length === count + 1);
    expect(slot2).toBeDefined();
    ed.removeNode(slot2!.nodes[1]);
    ok(ed);
    expect(textOf(ed)).toBe(t0);
  });

  test("undo and redo", () => {
    const ed = make(L.opts, START);
    ed.insertText(ed.doc.program.slots[0], 0, L.snippets[0]);
    ed.removeNode(ed.roots()[2]);
    const after = textOf(ed);
    undo(ed.view);
    ok(ed);
    undo(ed.view);
    ok(ed);
    expect(textOf(ed)).toBe(START);
    redo(ed.view);
    redo(ed.view);
    ok(ed);
    expect(textOf(ed)).toBe(after);
  });

  test("a root far from the edit keeps its node and element", () => {
    const ed = make(L.opts, L.start[0] + "\n" + L.start[0] + "\n" + L.start[0]);
    const roots = ed.roots().slice();
    const elements = els(ed);
    ed.view.dispatch({
      changes: { from: roots[0].from, to: roots[0].to, insert: L.snippets[0] },
    });
    ok(ed);
    const now = ed.roots();
    const keptCount = now.filter((r) =>
      roots.some((o) => o.id === r.id)
    ).length;
    // the edited root and its next neighbour are read again and laid over the old nodes (reconcile.ts); the rest keep node and element untouched
    expect(keptCount).toBeGreaterThanOrEqual(roots.length - 2);
    expect(
      els(ed).filter((e) => elements.includes(e)).length
    ).toBeGreaterThanOrEqual(roots.length - 2);
    expect(ed.stats().rootsKept).toBe(roots.length - 2);
  });

  test("block mode off and on", () => {
    const ed = make(L.opts, START);
    ed.setMode(false);
    expect(ed.view.dom.querySelectorAll(".blocks-node").length).toBe(0);
    ed.view.dispatch({ changes: { from: 0, insert: L.snippets[0] + "\n" } });
    ed.setMode(true);
    ok(ed);
    expect(ed.view.dom.querySelectorAll(".blocks-node").length).toBeGreaterThan(
      0
    );
  });
});

/* ---------------------------------------------------------------- fuzzer */

describe("fuzzer", () => {
  test.each(Object.keys(LANGS))(
    "%s: 60 seeds x 25 steps, oracle after each step",
    (name) => {
      const L = LANGS[name];
      fuzz(name, L, L.start, Number(process.env.CMB_SEEDS) || 60);
    }
  );
});

describe("a document with CR LF line breaks", () => {
  test.each(["javascript", "python"] as const)(
    "%s: the comments are drawn as the checker's fresh drawing has them (the nodes' offsets are the document's, in which CR LF is one break)",
    (l) => {
      const code =
        l === "javascript"
          ? "var a = f(1)\r\n    // note\r\n    .g(2);\r\n"
          : "x = f(1)\r\n# note\r\ny = 2\r\n";
      const ed = make(LANGS[l].opts, code);
      ok(ed);
      ed.destroy();
    }
  );
});
