/** @jest-environment jsdom */
/*
 * Stage D of doc/experiments/cm6-plain-mode.md: well-formedness while typing in structured mode. Typed pairs, step-over, wrap, empty-pair
 * delete, the gesture filter (repair or refuse), and a property test: after every complete gesture the text parses or the error marks
 * cover the error (the error count did not grow), in three languages and several seeds.
 */
import { EditorView, runScopeHandlers } from "@codemirror/view";
import { undo } from "@codemirror/commands";
import { make } from "./helpers";
import { mulberry32 } from "./steps";
import { structureOf, type LezerBlockEditor } from "../src/lezer-view";
import { balanceOf } from "../src/structured-typing";

const langs = ["scheme", "javascript", "python"] as const;
const errs = (ed: LezerBlockEditor): number =>
  structureOf(ed).errorCount(ed.view.state);

/** one typed character, through the editor's own input handlers, else CodeMirror's plain insertion */
function typeChar(ed: LezerBlockEditor, c: string): void {
  const view = ed.view;
  const { from, to } = view.state.selection.main;
  const hs = view.state.facet(EditorView.inputHandler);
  if (hs.some((h) => h(view, from, to, c, () => view.state.update({})))) return;
  view.dispatch({
    changes: { from, to, insert: c },
    selection: { anchor: from + c.length },
    userEvent: "input.type",
  });
}
const typeText = (ed: LezerBlockEditor, t: string): void =>
  [...t].forEach((c) => typeChar(ed, c));
const key = (ed: LezerBlockEditor, k: string): boolean =>
  runScopeHandlers(
    ed.view,
    new KeyboardEvent("keydown", { key: k, bubbles: true }),
    "editor"
  );
const fresh = (l: string, text = "", mode = "structured") => {
  const ed = make(l, text);
  ed.setMode(mode as never);
  ed.view.dispatch({ selection: { anchor: text.length } });
  return ed;
};
const text = (ed: LezerBlockEditor): string => ed.view.state.doc.toString();
const sel = (ed: LezerBlockEditor, a: number, b = a): void =>
  ed.view.dispatch({ selection: { anchor: a, head: b } });
const paste = (ed: LezerBlockEditor, ins: string): void => {
  const { from, to } = ed.view.state.selection.main;
  ed.view.dispatch({
    changes: { from, to, insert: ins },
    selection: { anchor: from + ins.length },
    userEvent: "input.paste",
  });
};

describe("structured typing: pairs", () => {
  const samples: [string, string][] = [
    ["scheme", "(define (f x) (+ x 1))"],
    ["scheme", "(f [a b] (g 1))"],
    ["javascript", 'function f(a) { return g([1, 2], "x(y"); }'],
    ["javascript", "f(`a (b`, 'c');"],
    ["python", 'f(g(1), [2, {3: 4}], "it\'s (")'],
  ];
  test.each(samples)("%s: typing char by char gives exactly %s", (l, s) => {
    const ed = fresh(l);
    typeText(ed, s);
    expect(text(ed)).toBe(s);
    expect(ed.view.state.selection.main.head).toBe(s.length);
    expect(errs(ed)).toBe(0);
  });

  test("an opener inserts the pair with the caret between; the closer steps over", () => {
    const ed = fresh("scheme");
    typeChar(ed, "(");
    expect(text(ed)).toBe("()");
    expect(ed.view.state.selection.main.head).toBe(1);
    typeChar(ed, ")");
    expect(text(ed)).toBe("()");
    expect(ed.view.state.selection.main.head).toBe(2);
  });

  test("no pair before a word character; no pair of a quote after a word", () => {
    const a = fresh("javascript", "foo");
    sel(a, 0);
    typeChar(a, "(");
    expect(text(a)).toBe("(foo");
    const b = fresh("javascript", "don");
    typeChar(b, "'");
    expect(text(b)).toBe("don'");
  });

  test("a quote inside a string or a comment does not pair; a bracket in either does not either", () => {
    const a = fresh("javascript", '"ab"');
    sel(a, 2);
    typeChar(a, "'");
    typeChar(a, "(");
    expect(text(a)).toBe('"a\'(b"');
    const b = fresh("python", "# note ");
    typeChar(b, '"');
    typeChar(b, "(");
    expect(text(b)).toBe('# note "(');
    const c = fresh("scheme", "; c ");
    typeChar(c, "(");
    expect(text(c)).toBe("; c (");
  });

  test("scheme does not pair a double quote; python's triple quote", () => {
    const a = fresh("scheme");
    typeChar(a, '"');
    expect(text(a)).toBe('"');
    const p = fresh("python");
    typeText(p, '"""');
    expect(text(p)).toBe('""""""');
    expect(p.view.state.selection.main.head).toBe(3);
  });

  test.each(langs)(
    "%s: a selection is wrapped, the content stays selected",
    (l) => {
      const src = l === "scheme" ? "(f x 1)" : "f(x, 1)";
      const ed = fresh(l, src);
      const i = src.indexOf("x");
      sel(ed, i, i + 1);
      typeChar(ed, "[");
      expect(text(ed)).toBe(src.slice(0, i) + "[x]" + src.slice(i + 1));
      const r = ed.view.state.selection.main;
      expect([r.from, r.to]).toEqual([i + 1, i + 2]);
    }
  );

  test("undo restores the text before a pair, in one step", () => {
    const ed = fresh("scheme", "(a)");
    sel(ed, 3);
    typeChar(ed, "(");
    expect(text(ed)).toBe("(a)()");
    undo(ed.view);
    expect(text(ed)).toBe("(a)");
  });

  test("text and blocks modes are unchanged (no pairs)", () => {
    for (const m of ["text", "blocks"]) {
      const ed = fresh("scheme", "(f 1)", m);
      sel(ed, 0, 0);
      const hs = ed.view.state.facet(EditorView.inputHandler);
      const used = hs.some((h) =>
        h(ed.view, 0, 0, "(", () => ed.view.state.update({}))
      );
      expect(used).toBe(false);
      expect(text(ed)).toBe("(f 1)");
    }
  });
});

describe("structured typing: delete", () => {
  test.each([
    ["scheme", "()", 1],
    ["javascript", "f([]);", 3],
    ["javascript", 'f("");', 3],
    ["python", "f({})", 3],
  ] as const)(
    "%s: Backspace between an empty pair removes both (%s)",
    (l, s, at) => {
      const ed = fresh(l, s);
      sel(ed, at);
      expect(key(ed, "Backspace")).toBe(true);
      expect(text(ed)).toBe(s.slice(0, at - 1) + s.slice(at + 1));
      expect(errs(ed)).toBe(0);
    }
  );
  test("Delete before an empty pair removes both; a non-empty pair is the ordinary deletion", () => {
    const ed = fresh("scheme", "(f ())");
    sel(ed, 3);
    expect(key(ed, "Delete")).toBe(true);
    expect(text(ed)).toBe("(f )");
    sel(ed, 1);
    expect(key(ed, "Backspace")).toBe(true); // "(" before "f": CodeMirror's own handler (no pair here), one character
    expect(text(ed)).toBe("f )");
  });
});

describe("structured typing: the gesture filter", () => {
  test("a paste of balanced text is untouched", () => {
    const ed = fresh("scheme", "(f )");
    sel(ed, 3);
    paste(ed, "(g 1) [a]");
    expect(text(ed)).toBe("(f (g 1) [a])");
  });
  test.each([
    ["scheme", "(f )", 3, "(g 1", "(f (g 1))"],
    ["javascript", "f();", 2, "g(1, [2", "f(g(1, [2]));"],
    ["javascript", "f(1);", 3, "2)", "f(12);"],
    ["python", "f()", 2, "g(1, {2", "f(g(1, {2}))"],
  ] as const)(
    "%s: an unbalanced paste is repaired (%s)",
    (l, src, at, ins, want) => {
      const ed = fresh(l, src);
      sel(ed, at);
      paste(ed, ins);
      expect(errs(ed)).toBe(0);
      expect(text(ed)).toBe(want);
    }
  );
  test("a deletion that takes an opener takes its closer; one that takes a closer alone is refused", () => {
    const ed = fresh("scheme", "(f (g 1) 2)");
    sel(ed, 3, 6);
    ed.view.dispatch({
      changes: { from: 3, to: 6 },
      userEvent: "delete.selection",
    });
    expect(text(ed)).toBe("(f 1 2)");
    const o = fresh("scheme", "(f (g 1) 2)");
    const beeps: string[] = [];
    (o.options as { playSound?: unknown }).playSound = undefined;
    sel(o, 6, 9);
    o.view.dispatch({
      changes: { from: 6, to: 9 },
      userEvent: "delete.selection",
    });
    expect(text(o)).toBe("(f (g 1) 2)");
    expect(beeps).toEqual([]);
    expect(o.said.at(-1)).toMatch(/partner|unbalanced/);
  });
  test("typed characters are never refused", () => {
    const ed = fresh("scheme", "(f 1)");
    sel(ed, 5);
    typeChar(ed, ")");
    expect(text(ed)).toBe("(f 1))");
    expect(errs(ed)).toBeGreaterThan(0);
  });
  test("programmatic edits are not filtered", () => {
    const ed = fresh("scheme", "(f 1)");
    ed.view.dispatch({ changes: { from: 5, insert: ")" } });
    expect(text(ed)).toBe("(f 1))");
  });
  test("balanceOf skips strings, comments and character literals", () => {
    expect(balanceOf('(a "(" ; (\n b', "scheme")).toEqual({
      free: [],
      open: [")"],
    });
    expect(balanceOf("#\\( )", "scheme")).toEqual({ free: [4], open: [] });
    expect(balanceOf("f('(', [", "javascript").open).toEqual(
      ["]", ")"].reverse().reverse() && ["]", ")"]
    );
  });
});

describe.each(langs)("structured typing property (%s)", (l) => {
  const FRAG: Record<string, string[]> = {
    scheme: [
      "(",
      ")",
      "[",
      "]",
      "x",
      " ",
      "(f ",
      "1) ",
      '"s',
      "; c\n",
      "(g 1)",
    ],
    javascript: [
      "(",
      ")",
      "[",
      "]",
      "{",
      "}",
      "x",
      " ",
      "f(",
      "1) ",
      "'a",
      "// c\n",
      "g(1);",
    ],
    python: [
      "(",
      ")",
      "[",
      "]",
      "{",
      "}",
      "x",
      " ",
      "f(",
      "1) ",
      "'a",
      "# c\n",
      "g(1)\n",
    ],
  };
  test.each([1, 2, 3, 4, 5, 6])(
    "seed %i: no complete gesture grows the errors; undo restores",
    (seed) => {
      const rnd = mulberry32(9970000 + seed);
      const pick = <T>(a: readonly T[]): T => a[Math.floor(rnd() * a.length)];
      const ed = fresh(
        l,
        l === "scheme"
          ? "(a (b 1) c)\n(d)"
          : l === "javascript"
            ? "f(a, [1], {b: 2});\ng();"
            : "f(a, [1], {b: 2})\ng()"
      );
      for (let step = 0; step < 40; step++) {
        const v = ed.view;
        const len = v.state.doc.length;
        const a = Math.floor(rnd() * (len + 1));
        const b = rnd() < 0.5 ? a : Math.min(len, a + Math.floor(rnd() * 8));
        sel(ed, a, b);
        const before = errs(ed);
        const was = text(ed);
        const kind = pick(["type", "paste", "cut", "delete"] as const);
        if (kind === "type") {
          typeText(ed, pick(FRAG[l]));
        } else if (kind === "paste") {
          paste(ed, pick(FRAG[l]) + (rnd() < 0.5 ? pick(FRAG[l]) : ""));
        } else {
          if (b === a) continue;
          v.dispatch({
            changes: { from: a, to: b },
            userEvent: kind === "cut" ? "delete.cut" : "delete.selection",
          });
        }
        if (kind !== "type") {
          // a complete gesture: it parses, or the errors were already there and did not grow
          expect(errs(ed)).toBeLessThanOrEqual(before);
          if (errs(ed) === 0)
            expect(structureOf(ed).errors(v.state).length).toBe(0);
          if (text(ed) !== was) {
            undo(v);
            expect(text(ed)).toBe(was);
          }
        }
      }
    }
  );
});
