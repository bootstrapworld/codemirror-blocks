/** @jest-environment jsdom */
/*
 * Stage E of doc/experiments/cm6-plain-mode.md: structural edits in structured mode (delete, cut, copy, paste, move, wrap of nodes). The
 * SAME cases run against block mode (through its own keys and clipboard events on the focused block) and structured mode (through the
 * keys and clipboard events of the text), and the resulting text must be the same: both call the editor's own edit functions.
 */
import { runScopeHandlers } from "@codemirror/view";
import { undo, undoDepth, redoDepth } from "@codemirror/commands";
import { make } from "./helpers";
import { walk } from "../src/model/doc";
import { structureOf, type EditorInternals } from "../src/editor/lezer-view";
import { selectedNodes } from "../src/input/structured-edit";
import type { BNode } from "../src/model/types";

const langs = ["scheme", "wescheme", "javascript", "python"] as const;
type Lang = (typeof langs)[number];

/** per language: the program and the source of the nodes the cases use */
const F: Record<
  Lang,
  {
    prog: string;
    g: string;
    h: string;
    k: string;
    commented: string;
    commentedProg: string;
    up: string;
    down: string;
  }
> = {
  scheme: {
    prog: "(f 1 (g 2) 3)\n(h 4)\n(k 5)",
    g: "(g 2)",
    h: "(h 4)",
    k: "(k 5)",
    commentedProg: "; about h\n(h 4)\n(k 5)",
    commented: "(h 4)",
    up: "(f (g 2) 1 3)\n(h 4)\n(k 5)",
    down: "(f 1 3 (g 2))\n(h 4)\n(k 5)",
  },
  wescheme: {
    prog: "(f 1 (g 2) 3)\n(h 4)\n(k 5)",
    g: "(g 2)",
    h: "(h 4)",
    k: "(k 5)",
    commentedProg: "; about h\n(h 4)\n(k 5)",
    commented: "(h 4)",
    up: "(f (g 2) 1 3)\n(h 4)\n(k 5)",
    down: "(f 1 3 (g 2))\n(h 4)\n(k 5)",
  },
  javascript: {
    prog: "f(1, g(2), 3);\nh(4);\nk(5);",
    g: "g(2)",
    h: "h(4);",
    k: "k(5);",
    commentedProg: "// about h\nh(4);\nk(5);",
    commented: "h(4);",
    up: "f(g(2), 1, 3);\nh(4);\nk(5);",
    down: "f(1, 3, g(2));\nh(4);\nk(5);",
  },
  python: {
    prog: "f(1, g(2), 3)\nh(4)\nk(5)",
    g: "g(2)",
    h: "h(4)",
    k: "k(5)",
    commentedProg: "# about h\nh(4)\nk(5)",
    commented: "h(4)",
    up: "f(g(2), 1, 3)\nh(4)\nk(5)",
    down: "f(1, 3, g(2))\nh(4)\nk(5)",
  },
};

const clipEvent = (type: string, data: { v: string }): Event => {
  const e = new Event(type, { bubbles: true, cancelable: true });
  Object.defineProperty(e, "clipboardData", {
    value: {
      setData: (_t: string, v: string) => (data.v = v),
      getData: () => data.v,
    },
  });
  return e;
};

/** one driver per mode: the same operations, in that mode's own gestures */
interface Driver {
  ed: EditorInternals;
  text(): string;
  /** select sibling nodes by their source (nth: which of equal sources) */
  select(srcs: string[], nth?: number): void;
  press(key: string): void;
  copy(): string;
  cut(): string;
  /** paste after a node (`gap`: structured mode puts the caret that many characters after the node) */
  pasteAfter(src: string, nth?: number, gap?: number): void;
  /** paste over the selected nodes */
  pasteOver(): void;
  moveUp(): void;
  moveDown(): void;
  extendNext(): void;
  extendPrevious(): void;
  selectSiblings(): void;
  /** the text from the start of the selection to its end (block mode: the outermost selected blocks) */
  selected(): string;
}
const all = (ed: EditorInternals): BNode[] => {
  const o: BNode[] = [];
  structureOf(ed)
    .host.roots(ed.view.state)
    .forEach((r) => walk(r, (n) => o.push(n)));
  return o;
};
const find = (ed: EditorInternals, src: string, nth = 0): BNode => {
  const t = ed.view.state.doc.toString();
  const n = all(ed).filter(
    (m) =>
      m.kind !== "comment" &&
      t.slice(m.from, m.to) === src &&
      // (a wrapper and its only child are one node to the eye)
      !(m.parent && m.parent.from === m.from && m.parent.to === m.to)
  )[nth];
  if (!n) throw new Error("no node " + JSON.stringify(src));
  return n;
};
const blockKey = (el: Element, k: string): void => {
  el.dispatchEvent(
    new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true })
  );
};

const chord = (el: Element, k: string, code: string, shift = false): void => {
  el.dispatchEvent(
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
};
const blockAlt = (el: Element, k: string, code = k): void => chord(el, k, code);

function blockDriver(l: Lang, prog: string): Driver {
  const ed = make(l, prog);
  const data = { v: "" };
  let sel: BNode[] = [];
  const el = (n: BNode): Element => ed.renderer.element(n);
  const d: Driver = {
    ed,
    text: () => ed.view.state.doc.toString(),
    select(srcs, nth = 0) {
      sel = srcs.map((s) => find(ed, s, nth));
      sel.forEach((n) => ed.renderer.setSelected(n, true));
      ed.focusNode(sel[0]);
    },
    press: (k) => blockKey(el(ed.focusedNode() as BNode), k),
    copy() {
      el(sel[0]).dispatchEvent(clipEvent("copy", data));
      return data.v;
    },
    cut() {
      el(sel[0]).dispatchEvent(clipEvent("cut", data));
      return data.v;
    },
    pasteAfter(src, nth = 0) {
      const n = find(ed, src, nth);
      ed.focusNode(n);
      el(n).dispatchEvent(clipEvent("paste", data));
    },
    pasteOver() {
      ed.focusNode(sel[0]);
      el(sel[0]).dispatchEvent(clipEvent("paste", data));
    },
    // (block mode has the same chords now: Alt-PageUp / Alt-PageDown on the focused block)
    moveUp: () => blockAlt(el(ed.focusedNode() as BNode), "PageUp"),
    moveDown: () => blockAlt(el(ed.focusedNode() as BNode), "PageDown"),
    extendNext: () =>
      chord(el(ed.focusedNode() as BNode), "PageDown", "PageDown", true),
    extendPrevious: () =>
      chord(el(ed.focusedNode() as BNode), "PageUp", "PageUp", true),
    selectSiblings: () => blockAlt(el(ed.focusedNode() as BNode), "s", "KeyS"),
    selected() {
      const bs = ed.selectedBlocks();
      if (!bs.length) return "";
      return d
        .text()
        .slice(
          Math.min(...bs.map((b) => b.from)),
          Math.max(...bs.map((b) => b.to))
        );
    },
  };
  return d;
}

function structDriver(l: Lang, prog: string): Driver {
  const ed = make(l, prog);
  ed.setMode("structured");
  const view = ed.view;
  const data = { v: "" };
  const fire = (type: string): void => {
    view.contentDOM.dispatchEvent(clipEvent(type, data));
  };
  const d: Driver = {
    ed,
    text: () => view.state.doc.toString(),
    select(srcs, nth = 0) {
      const ns = srcs.map((s) => find(ed, s, nth));
      view.dispatch({
        selection: { anchor: ns[0].from, head: ns[ns.length - 1].to },
      });
      expect(selectedNodes(structureOf(ed).host as never, view.state)).not.toBe(
        null
      );
    },
    press: (k) => {
      runScopeHandlers(
        view,
        new KeyboardEvent("keydown", { key: k, bubbles: true }),
        "editor"
      );
    },
    copy() {
      fire("copy");
      return data.v;
    },
    cut() {
      fire("cut");
      return data.v;
    },
    pasteAfter(src, nth = 0, gap = 0) {
      const n = find(ed, src, nth);
      view.dispatch({ selection: { anchor: n.to + gap } });
      fire("paste");
    },
    pasteOver: () => fire("paste"),
    moveUp: () => altKey(view, "PageUp"),
    moveDown: () => altKey(view, "PageDown"),
    extendNext: () => chord(view.contentDOM, "PageDown", "PageDown", true),
    extendPrevious: () => chord(view.contentDOM, "PageUp", "PageUp", true),
    selectSiblings: () => chord(view.contentDOM, "s", "KeyS"),
    selected: () => {
      const m = view.state.selection.main;
      return view.state.sliceDoc(m.from, m.to);
    },
  };
  return d;
}
const altKey = (view: EditorInternals["view"], k: string): void => {
  view.contentDOM.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: k,
      code: k,
      altKey: true,
      bubbles: true,
      cancelable: true,
    })
  );
};

type Case = (d: Driver, f: (typeof F)[Lang]) => void;
const cases: Record<
  string,
  { prog?: (f: (typeof F)[Lang]) => string; run: Case }
> = {
  "delete one sibling": { run: (d, f) => (d.select([f.g]), d.press("Delete")) },
  "delete one sibling (Backspace)": {
    run: (d, f) => (d.select([f.g]), d.press("Backspace")),
  },
  "delete several siblings": {
    run: (d, f) => (d.select(["1", f.g]), d.press("Delete")),
  },
  "delete the first sibling": {
    run: (d) => (d.select(["1"]), d.press("Delete")),
  },
  "delete the last sibling": {
    run: (d) => (d.select(["3"]), d.press("Delete")),
  },
  "delete a top-level node": {
    run: (d, f) => (d.select([f.h]), d.press("Delete")),
  },
  "delete the last top-level node": {
    run: (d, f) => (d.select([f.k]), d.press("Delete")),
  },
  "delete a node that has a comment": {
    prog: (f) => f.commentedProg,
    run: (d, f) => (d.select([f.commented]), d.press("Delete")),
  },
  "cut a sibling": { run: (d, f) => (d.select([f.g]), d.cut()) },
  "cut a node with its comment": {
    prog: (f) => f.commentedProg,
    run: (d, f) => (d.select([f.commented]), d.cut()),
  },
  "cut, then paste after another top-level node": {
    run: (d, f) => {
      d.select([f.k]);
      d.cut();
      d.pasteAfter(f.h);
    },
  },
  "cut a sibling, paste after another one in the list": {
    run: (d, f) => {
      d.select(["1"]);
      d.cut();
      d.pasteAfter(f.g, 0, 1);
    },
  },
  "copy, then paste after another node": {
    run: (d, f) => {
      d.select([f.h]);
      d.copy();
      d.pasteAfter(f.k);
    },
  },
  "copy two siblings, paste them elsewhere": {
    run: (d, f) => {
      d.select(["1", f.g]);
      d.copy();
      d.pasteAfter(f.k);
    },
  },
  "copy, then paste over a selection": {
    run: (d, f) => {
      d.select([f.k]);
      d.copy();
      d.select([f.h]);
      d.pasteOver();
    },
  },
  "paste over a sibling": {
    run: (d, f) => {
      d.select([f.g]);
      d.copy();
      d.select(["3"]);
      d.pasteOver();
    },
  },
  "move a sibling up": { run: (d, f) => (d.select([f.g]), d.moveUp()) },
  "move a sibling down": { run: (d, f) => (d.select([f.g]), d.moveDown()) },
  "move a top-level node down": {
    run: (d, f) => (d.select([f.h]), d.moveDown()),
  },
  "move a top-level node up": {
    run: (d, f) => (d.select([f.k]), d.moveUp()),
  },
  "move two siblings down": {
    run: (d, f) => (d.select(["1", f.g]), d.moveDown()),
  },
  "move up at the edge changes nothing": {
    run: (d) => (d.select([d.text().split("\n")[0]]), d.moveUp()),
  },
  "move a commented node down": {
    prog: (f) => f.commentedProg,
    run: (d, f) => (d.select([f.commented]), d.moveDown()),
  },
};

describe.each(langs)(
  "structural edits, block mode and structured mode: %s",
  (l) => {
    const f = F[l];
    test.each(Object.keys(cases))("%s: the same text", (name) => {
      const c = cases[name];
      const prog = c.prog ? c.prog(f) : f.prog;
      const b = blockDriver(l, prog);
      c.run(b, f);
      const s = structDriver(l, prog);
      c.run(s, f);
      expect(s.text()).toBe(b.text());
      // it did something (but for the edge case), and the result parses in both
      if (!/edge/.test(name)) expect(s.text()).not.toBe(prog);
      expect(structureOf(s.ed).errorCount(s.ed.view.state)).toBe(0);
      // one undo step restores the text in structured mode
      if (s.text() !== prog) {
        const before = undoDepth(s.ed.view.state);
        expect(before).toBeGreaterThan(0);
        for (let i = 0; i < before && s.text() !== prog; i++) undo(s.ed.view);
        expect(s.text()).toBe(prog);
      }
    });

    test("known texts: delete, move up and move down", () => {
      const run = (c: Case, prog = f.prog) => {
        const s = structDriver(l, prog);
        c(s, f);
        return s.text();
      };
      expect(run((d) => (d.select([f.g]), d.moveUp()))).toBe(f.up);
      expect(run((d) => (d.select([f.g]), d.moveDown()))).toBe(f.down);
      const del = run((d) => (d.select([f.g]), d.press("Delete")));
      expect(del.replace(/\s+/g, "")).toBe(
        f.prog.replace(f.g, "").replace(/\s+/g, "").replace(/,,/, ",")
      );
    });

    test("a deleted node's comment stays, a cut one's goes with it (as in block mode)", () => {
      const d = structDriver(l, f.commentedProg);
      d.select([f.commented]);
      d.press("Delete");
      expect(d.text()).toMatch(/about h/);
      const c = structDriver(l, f.commentedProg);
      c.select([f.commented]);
      expect(c.cut()).toMatch(/about h/);
      expect(c.text()).not.toMatch(/about h/);
    });

    test("the caret goes to the neighbour after a delete or a cut, and the clipboard holds the node text", () => {
      const s = structDriver(l, f.prog);
      s.select([f.g]);
      const clip = s.copy();
      expect(clip).toBe(f.g);
      expect(s.text()).toBe(f.prog); // (copy changes nothing)
      s.press("Delete");
      const sel = s.ed.view.state.selection.main;
      expect(sel.empty).toBe(true);
      const next = find(s.ed, "3");
      expect(sel.head).toBe(next.from); // (the node now at the place of the removed one)
    });

    test("a caret or a text selection keeps the ordinary behaviour", () => {
      const s = structDriver(l, f.prog);
      const at = f.prog.indexOf("1") + 1;
      s.ed.view.dispatch({ selection: { anchor: at } });
      s.press("Delete"); // (CodeMirror: one character)
      expect(s.text()).toBe(f.prog.slice(0, at) + f.prog.slice(at + 1));
      const c = structDriver(l, f.prog);
      const from = f.prog.indexOf("g");
      c.ed.view.dispatch({ selection: { anchor: from, head: from + 2 } }); // ("(g" or "g(": not whole nodes)
      const data = { v: "" };
      c.ed.view.contentDOM.dispatchEvent(clipEvent("copy", data));
      expect(data.v).toBe(""); // (left to the browser)
    });

    test("a caret inside a token pastes as text; unbalanced text is repaired or refused as in stage D", () => {
      const s = structDriver(l, f.prog);
      const data = { v: "9" };
      const at = f.prog.indexOf("k") + 1; // (at the end of the token k)
      s.ed.view.dispatch({ selection: { anchor: at } });
      const ev = clipEvent("paste", data);
      s.ed.view.contentDOM.dispatchEvent(ev);
      // (no structural paste: no space was added, the text went into the token as CodeMirror's own paste writes it)
      expect(s.text()).toBe(f.prog.slice(0, at) + "9" + f.prog.slice(at));
    });

    test("wrap: an opener over whole nodes keeps the spacing and the parse", () => {
      const s = structDriver(l, f.prog);
      s.select(["1", f.g]);
      const { from, to } = s.ed.view.state.selection.main;
      const typeOpen = (): void => {
        const view = s.ed.view;
        const hs = view.state.facet(
          (require("@codemirror/view") as typeof import("@codemirror/view"))
            .EditorView.inputHandler
        );
        expect(
          hs.some((h) => h(view, from, to, "(", () => view.state.update({})))
        ).toBe(true);
      };
      typeOpen();
      expect(s.text()).toBe(
        f.prog.slice(0, from) +
          "(" +
          f.prog.slice(from, to) +
          ")" +
          f.prog.slice(to)
      );
      expect(structureOf(s.ed).errorCount(s.ed.view.state)).toBe(0);
    });
  }
);

describe("block mode move keys (Alt-PageUp / Alt-PageDown)", () => {
  const prog = "(f 1 2 3)";
  const setup = () => {
    const ed = make("scheme", prog);
    const n2 = find(ed, "2");
    ed.focusNode(n2);
    return ed;
  };
  test("the focused block moves with nothing selected, keeps the focus, and says so", () => {
    const ed = setup();
    const key = (k: string) =>
      blockAlt(ed.renderer.element(ed.focusedNode() as BNode), k);
    key("PageUp");
    expect(ed.view.state.doc.toString()).toBe("(f 2 1 3)");
    expect(ed.said[ed.said.length - 1]).toBe("Moved up");
    const f = ed.focusedNode() as BNode;
    expect(ed.view.state.sliceDoc(f.from, f.to)).toBe("2");
    key("PageUp"); // (the function is a sibling the eye sees: the texts swap across slots)
    expect(ed.view.state.doc.toString()).toBe("(2 f 1 3)");
    const w = ed.focusedNode() as BNode;
    expect(ed.view.state.sliceDoc(w.from, w.to)).toBe("2");
    key("PageUp");
    expect(ed.view.state.doc.toString()).toBe("(2 f 1 3)");
    expect(ed.said[ed.said.length - 1]).toMatch(/Already first/);
    key("PageDown");
    key("PageDown");
    key("PageDown");
    expect(ed.view.state.doc.toString()).toBe("(f 1 3 2)");
    key("PageDown");
    expect(ed.said[ed.said.length - 1]).toMatch(/Already last/);
    const g = ed.focusedNode() as BNode;
    expect(ed.view.state.sliceDoc(g.from, g.to)).toBe("2");
  });
  test("a lone child (a slot of one) says why it cannot move", () => {
    const ed = make("scheme", "(define x 5)");
    const n = find(ed, "5");
    ed.focusNode(n);
    blockAlt(ed.renderer.element(n), "PageDown");
    expect(ed.view.state.doc.toString()).toBe("(define x 5)");
    expect(ed.said[ed.said.length - 1]).toMatch(/Already last/);
  });
  test("structured mode says Moved down and the same refusals", () => {
    const ed = make("scheme", prog);
    ed.setMode("structured");
    const n = find(ed, "2");
    ed.view.dispatch({ selection: { anchor: n.from, head: n.to } });
    altKey(ed.view, "PageDown");
    expect(ed.view.state.doc.toString()).toBe("(f 1 3 2)");
    expect(ed.said[ed.said.length - 1]).toBe("Moved down");
    altKey(ed.view, "PageDown");
    expect(ed.said[ed.said.length - 1]).toMatch(/Already last/);
  });
});

/** cross-slot cases: the siblings the eye sees (a call's function and its arguments are one list) in both modes */
describe.each(langs)(
  "siblings across slots, block mode and structured mode: %s",
  (l) => {
    const f = F[l];
    const both = (
      prog: string,
      run: (d: Driver) => void
    ): { b: Driver; s: Driver } => {
      const b = blockDriver(l, prog);
      run(b);
      const s = structDriver(l, prog);
      run(s);
      return { b, s };
    };
    const scheme = /scheme$/.test(l);
    test("extend previous from the first argument: the function in Scheme, a refusal past the bracket elsewhere", () => {
      const { b, s } = both(
        f.prog,
        (d) => (d.select(["1"]), d.extendPrevious())
      );
      expect(s.selected()).toBe(b.selected());
      expect(s.selected()).toBe(scheme ? "f 1" : "1");
    });
    test("extend next from the function, and select siblings from an argument", () => {
      const { b, s } = both(f.prog, (d) => (d.select(["f"]), d.extendNext()));
      expect(s.selected()).toBe(b.selected());
      expect(s.selected()).toBe(scheme ? "f 1" : "f");
      const x = both(f.prog, (d) => (d.select(["1"]), d.selectSiblings()));
      expect(x.s.selected()).toBe(x.b.selected());
      expect(x.s.selected()).toBe(
        scheme
          ? "f 1 (g 2) 3"
          : f.prog.slice(f.prog.indexOf("1"), f.prog.indexOf("3") + 1)
      );
    });
    test("move the first argument up past the function, and the function down past it", () => {
      const up = both(f.prog, (d) => (d.select(["1"]), d.moveUp()));
      expect(up.s.text()).toBe(up.b.text());
      expect(up.s.text()).toBe(scheme ? "(1 f (g 2) 3)\n(h 4)\n(k 5)" : f.prog);
      if (scheme) expect(up.b.ed.focusedNode()?.from).toBe(1); // (the moved block keeps the focus)
      const down = both(f.prog, (d) => (d.select(["f"]), d.moveDown()));
      expect(down.s.text()).toBe(down.b.text());
      expect(down.s.text()).toBe(
        scheme ? "(1 f (g 2) 3)\n(h 4)\n(k 5)" : f.prog
      );
      if (scheme) {
        // the moved node stays selected (structured) / focused and selected (block), and one undo restores the text
        expect(up.s.selected()).toBe("1");
        expect(up.b.selected()).toBe("1");
        for (const d of [up.s, up.b]) {
          undo(d.ed.view);
          expect(d.text()).toBe(f.prog);
        }
      }
    });
    test("a swap that would not parse is refused, and the end of the list says so", () => {
      const d = blockDriver(l, f.prog);
      d.select([f.k]);
      d.moveDown();
      expect(d.text()).toBe(f.prog);
      expect(d.ed.said.pop()).toMatch(/Already last/);
      const u = structDriver(l, f.prog);
      u.select([f.h]);
      u.moveUp();
      u.moveUp();
      expect(u.ed.said.pop()).toMatch(/Already first/);
    });
  }
);

describe("Scheme: operands and operator of a call, and the parts of a definition", () => {
  const SRC = "(define (square x) (* x x))";
  test("moves, extends and select-siblings agree in both modes", () => {
    const cases: [string, (d: Driver) => void, string][] = [
      [
        "*",
        (d) => (d.select(["*"]), d.moveDown()),
        "(define (square x) (x * x))",
      ],
      [
        "x",
        (d) => (d.select(["x"], 1), d.moveUp()),
        "(define (square x) (x * x))",
      ],
      [
        "square",
        (d) => (d.select(["square"]), d.moveDown()),
        "(define (x square) (* x x))",
      ],
      [
        "x param",
        (d) => (d.select(["x"], 0), d.moveUp()),
        "(define (x square) (* x x))",
      ],
      [
        "body up: past the bracket",
        (d) => (d.select(["(* x x)"]), d.moveUp()),
        SRC,
      ],
      [
        "x param down: past the bracket",
        (d) => (d.select(["x"], 0), d.moveDown()),
        SRC,
      ],
    ];
    for (const [name, run, want] of cases) {
      const b = blockDriver("scheme", SRC);
      run(b);
      const s = structDriver("scheme", SRC);
      run(s);
      expect([name, b.text()]).toEqual([name, want]);
      expect([name, s.text()]).toEqual([name, want]);
    }
    const sel = (run: (d: Driver) => void): string[] => {
      const b = blockDriver("scheme", SRC);
      run(b);
      const s = structDriver("scheme", SRC);
      run(s);
      return [b.selected(), s.selected()];
    };
    expect(sel((d) => (d.select(["x"], 1), d.extendPrevious()))).toEqual([
      "* x",
      "* x",
    ]);
    expect(sel((d) => (d.select(["x"], 1), d.selectSiblings()))).toEqual([
      "* x x",
      "* x x",
    ]);
    expect(sel((d) => (d.select(["x"], 0), d.selectSiblings()))).toEqual([
      "square x",
      "square x",
    ]);
    expect(sel((d) => (d.select(["(* x x)"]), d.extendPrevious()))).toEqual([
      "(* x x)",
      "(* x x)",
    ]);
  });
});

describe("moves keep the separators between nodes (soak keys op, seeds 27, 118, 10556)", () => {
  type C = [string, string, string, number, "moveUp" | "moveDown", string];
  // [language, text, node selected, which one of that text, key, the text afterwards: the same text when it is refused]
  const cases: C[] = [
    // adjacent without a separator (`3d-point` is `3` and `d-point`): not movable, nothing glued
    [
      "scheme",
      "(define-struct 3d-point (x y z))",
      "define-struct",
      0,
      "moveDown",
      "(define-struct 3d-point (x y z))",
    ],
    ["scheme", "(f 3d-point)", "d-point", 0, "moveUp", "(f 3d-point)"],
    ["scheme", "(f 3d-point)", "3", 0, "moveDown", "(f 3d-point)"],
    ["scheme", "(f 3d-point g)", "g", 0, "moveUp", "(f 3d-point g)"],
    // separated: still moves, comments in the way refuse
    ["scheme", "(f a b)", "a", 0, "moveDown", "(f b a)"],
    ["scheme", "(f a ; c\n b)", "a", 0, "moveDown", "(f b\n ; c\n a)"],
    ["javascript", "f(a,b);", "a", 0, "moveDown", "f(b, a);"],
    [
      "javascript",
      "function g() {\n  x = 1;\n  y = 2;\n}\n",
      "x = 1;",
      0,
      "moveDown",
      "function g() {\n  y = 2;\n  x = 1;\n}\n",
    ],
    [
      "javascript",
      "function g() {\n  x = 1;\n  // c\n  y = 2;\n}\n",
      "y = 2;",
      0,
      "moveUp",
      "function g() {\n  // c\n  y = 2;\n  x = 1;\n}\n",
    ],
    // python: statements move with their line breaks and indentation
    [
      "python",
      "def g():\n    a = 1\n    b = 2\nw\n",
      "a = 1",
      0,
      "moveDown",
      "def g():\n    b = 2\n    a = 1\nw\n",
    ],
    [
      "python",
      "def f():\n    a = 1\n    b = 2\n",
      "b = 2",
      0,
      "moveUp",
      "def f():\n    b = 2\n    a = 1\n",
    ],
    [
      "python",
      "def f():\n    a = 1\n    for x in y:\n        z\nw\n",
      "for x in y:\n        z\n",
      0,
      "moveUp",
      "def f():\n    for x in y:\n        z\n    a = 1\nw\n",
    ],
    [
      "python",
      'def f():\n    "s"\n    for x in y:\n        z\n[a, b]\n',
      "for x in y:\n        z\n",
      0,
      "moveUp",
      'def f():\n    for x in y:\n        z\n    "s"\n[a, b]\n',
    ],
  ];
  test.each(cases)("%s %j: %j %i %s", (lang, text, src, nth, key, want) => {
    for (const d of [
      blockDriver(lang as never, text),
      structDriver(lang as never, text),
    ]) {
      d.select([src], nth);
      d[key]();
      expect(d.text()).toBe(want);
    }
  });
});

describe("a refused move leaves nothing to redo (soak seed 10400738)", () => {
  // a move that would leave a parse error is refused before it reaches the history: undo-then-redo used to bring it back
  const SRC = "acc(null) + fact(3);\nfact(1);";
  for (const [name, mk] of [
    ["block mode", blockDriver],
    ["structured mode", structDriver],
  ] as const) {
    test(name, () => {
      const d = mk("javascript", SRC);
      let refused = 0;
      for (const [pick, move] of [
        ["acc(null)", "moveUp"],
        ["acc(null)", "moveDown"],
        ["fact(3)", "moveUp"],
        ["+", "moveUp"],
        ["+", "moveDown"],
      ] as const) {
        d.select([pick]);
        const before = d.text();
        const depth = undoDepth(d.ed.view.state);
        d[move]();
        if (d.text() === before) {
          refused++;
          expect(undoDepth(d.ed.view.state)).toBe(depth);
        }
        expect(redoDepth(d.ed.view.state)).toBe(0);
        while (undoDepth(d.ed.view.state)) undo(d.ed.view);
        expect(d.text()).toBe(SRC);
      }
      expect(refused).toBeGreaterThan(0);
    });
  }
});

describe("a swap that the text would read differently is refused (soak seed 18171)", () => {
  // SQL reads a column's type as any run of words: the name and the type of `id INTEGERIMARY KEY` swapped read as the name `INTEGERIMARY` and
  // the type `KEY id`, with no parse error; the moved type was no node any more and `id` was part of a type. Refused before it is made
  const SRC = "CREATE TABLE students (\n  id INTEGERIMARY KEY,\n  name __\n);";
  for (const [name, mk] of [
    ["block mode", blockDriver],
    ["structured mode", structDriver],
  ] as const) {
    test(name, () => {
      const d = mk("sql" as never, SRC);
      const depth = undoDepth(d.ed.view.state);
      d.select(["INTEGERIMARY KEY"]);
      d.moveUp();
      expect(d.text()).toBe(SRC);
      expect(undoDepth(d.ed.view.state)).toBe(depth);
      expect(d.ed.said[d.ed.said.length - 1]).toBe(
        "Cannot move there: the code would read differently"
      );
    });
  }
  // (a type of one word swaps as before: the text reads the same nodes)
  test("a one-word type still swaps", () => {
    for (const mk of [blockDriver, structDriver]) {
      const d = mk("sql" as never, "CREATE TABLE t (\n  id INTEGER\n);");
      d.select(["INTEGER"]);
      d.moveUp();
      expect(d.text()).toBe("CREATE TABLE t (\n  INTEGER id\n);");
    }
  });
});
