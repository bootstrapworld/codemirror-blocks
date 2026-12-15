/** @jest-environment jsdom */
/*
 * Mac keyboards: Option changes `key` (Option-= is "≠", Option-- is an en dash, Option-s is "ß", Option-Space is a no-break
 * space) while `code` stays physical. Every Alt chord of the shared defaults and of structured mode's move keys must fire with those values,
 * in structured mode (the text) and in block mode (a focused block); the shared defaults are one table, so both modes do the same.
 * Playwright's `Alt+Equal` gives key "=", which is why the browser tests never saw it.
 */
import { walk } from "../src/model/doc";
import type { EditorInternals } from "../src/editor/lezer-view";
import { chordMatches, DEFAULT_KEYS, KEYS } from "../src/input/keys";
import type { SoundEvent } from "../src/feedback/sound";
import type { BNode } from "../src/model/types";
import { make, TEXT } from "./helpers";

const text = (ed: EditorInternals) => ed.view.state.doc.toString();
const at = (ed: EditorInternals, s: string): number => text(ed).indexOf(s);
const selected = (ed: EditorInternals): string => {
  const r = ed.view.state.selection.main;
  return text(ed).slice(r.from, r.to);
};

// the events a Mac keyboard sends (Option = Alt)
const ALT = { altKey: true };
const KEY = {
  space: { key: " ", code: "Space", keyCode: 32, ...ALT },
  grow: { key: "≠", code: "Equal", keyCode: 187, ...ALT },
  shrink: { key: "–", code: "Minus", keyCode: 189, ...ALT },
  siblings: { key: "ß", code: "KeyS", keyCode: 83, ...ALT },
  up: { key: "PageUp", code: "PageUp", keyCode: 33, ...ALT },
  down: { key: "PageDown", code: "PageDown", keyCode: 34, ...ALT },
  home: { key: "Home", code: "Home", keyCode: 36, ...ALT },
  end: { key: "End", code: "End", keyCode: 35, ...ALT },
  extNext: {
    key: "PageDown",
    code: "PageDown",
    keyCode: 34,
    ctrlKey: true,
    shiftKey: true,
    ...ALT,
  },
  extNextArrow: {
    key: "ArrowDown",
    code: "ArrowDown",
    keyCode: 40,
    ctrlKey: true,
    shiftKey: true,
    ...ALT,
  },
  extPrev: {
    key: "PageUp",
    code: "PageUp",
    keyCode: 33,
    ctrlKey: true,
    shiftKey: true,
    ...ALT,
  },
  right: { key: "ArrowRight", code: "ArrowRight", ctrlKey: true, ...ALT },
  left: { key: "ArrowLeft", code: "ArrowLeft", ctrlKey: true, ...ALT },
  cadown: { key: "ArrowDown", code: "ArrowDown", ctrlKey: true, ...ALT },
  caup: { key: "ArrowUp", code: "ArrowUp", ctrlKey: true, ...ALT },
  capgup: { key: "PageUp", code: "PageUp", ctrlKey: true, ...ALT },
  capgdown: { key: "PageDown", code: "PageDown", ctrlKey: true, ...ALT },
};

describe("chordMatches", () => {
  const ev = (init: KeyboardEventInit) => new KeyboardEvent("keydown", init);
  test("Option characters are found by their code; plain keys by their key; modifiers are exact", () => {
    expect(chordMatches("Alt-=", ev(KEY.grow))).toBe(true);
    expect(chordMatches("Alt--", ev(KEY.shrink))).toBe(true);
    expect(chordMatches("Alt-s", ev(KEY.siblings))).toBe(true);
    expect(chordMatches("Alt-Space", ev(KEY.space))).toBe(true);
    expect(
      chordMatches("Alt-Space", ev({ key: " ", code: "Space", ...ALT }))
    ).toBe(true);
    expect(chordMatches("Alt-=", ev({ key: "=", ...ALT }))).toBe(true);
    // (not another chord)
    expect(chordMatches("Alt-=", ev({ ...KEY.grow, shiftKey: true }))).toBe(
      false
    );
    expect(chordMatches("Alt-=", ev({ ...KEY.grow, ctrlKey: true }))).toBe(
      false
    );
    expect(chordMatches("Alt-=", ev({ key: "=", code: "Equal" }))).toBe(false);
    expect(chordMatches("Alt-s", ev({ key: "t", code: "KeyT", ...ALT }))).toBe(
      false
    );
    expect(chordMatches("Alt-PageUp", ev({ ...KEY.up, shiftKey: true }))).toBe(
      false
    );
    expect(chordMatches("Alt-PageUp", ev(KEY.up))).toBe(true);
  });
});

describe.each(["scheme", "wescheme", "javascript", "python"])(
  "structured mode, Mac key values: %s",
  (l) => {
    const rig = () => {
      const heard: SoundEvent[] = [];
      const ed = make(l, TEXT[l], { playSound: (_s, e) => heard.push(e) });
      ed.setMode("structured");
      return { ed, heard };
    };
    const fire = (ed: EditorInternals, init: KeyboardEventInit): boolean =>
      !ed.view.contentDOM.dispatchEvent(
        new KeyboardEvent("keydown", {
          bubbles: true,
          cancelable: true,
          ...init,
        })
      );
    const caret = (ed: EditorInternals, s: string, off = 0) =>
      ed.view.dispatch({ selection: { anchor: at(ed, s) + off } });

    test("Alt-Space, Alt-=, Alt--, Alt-s, from a plain caret", () => {
      const { ed } = rig();
      caret(ed, "2");
      expect(fire(ed, KEY.space)).toBe(true);
      expect(selected(ed)).toBe("2");
      caret(ed, "2");
      expect(fire(ed, KEY.grow)).toBe(true); // (a caret: grow selects the node at it)
      expect(selected(ed)).toBe("2");
      fire(ed, KEY.grow);
      const g = selected(ed);
      expect(g).toMatch(/g\(?\s*2|\(g 2\)/);
      fire(ed, KEY.shrink);
      expect(selected(ed)).toBe("2");
      fire(ed, KEY.siblings);
      expect(selected(ed)).toMatch(/^(g )?2$/); // JS and Python have the bracket between the function and its arguments; (the siblings are the function and its arguments, across the two slots)
      caret(ed, "1");
      fire(ed, KEY.siblings);
      expect(selected(ed)).toMatch(/^(f )?1.*3$/s);
    });

    test("Alt-Home / Alt-End, Ctrl-Alt-Right / Left", () => {
      const { ed } = rig();
      const line0 = text(ed).split("\n")[0];
      caret(ed, "2");
      fire(ed, KEY.home);
      expect(selected(ed)).toBe(line0);
      fire(ed, KEY.right);
      expect(selected(ed).length).toBeLessThan(line0.length);
      fire(ed, KEY.left);
      expect(selected(ed)).toBe(line0);
      fire(ed, KEY.end);
      expect(selected(ed)).toBe("5");
    });

    test("Ctrl-Alt-PageDown next node; Alt-PageUp / PageDown move the node, from a caret too", () => {
      const { ed } = rig();
      caret(ed, "1");
      fire(ed, KEY.capgdown);
      expect(selected(ed)).not.toBe("");
      const src = text(ed);
      caret(ed, "1");
      fire(ed, KEY.down); // (1 moves after (g 2))
      expect(text(ed)).not.toBe(src);
      expect(text(ed).indexOf("1")).toBeGreaterThan(text(ed).indexOf("g"));
      fire(ed, KEY.up);
      expect(text(ed)).toBe(src);
    });

    test("extend from a caret first selects the node, then adds the sibling", () => {
      const { ed } = rig();
      caret(ed, "1");
      fire(ed, KEY.extNext);
      expect(selected(ed)).toBe("1");
      fire(ed, KEY.extNext);
      expect(selected(ed)).toMatch(/^1.*\)$/s);
      expect(selected(ed)).toContain("g");
      // (a text selection that is not whole nodes also selects its node first)
      ed.view.dispatch({
        selection: { anchor: at(ed, "g(2)") + 1, head: at(ed, "g(2)") + 2 },
      });
      fire(ed, KEY.extPrev);
      expect(selected(ed).length).toBeGreaterThan(0);
    });

    test("a command that cannot apply beeps instead of doing nothing", () => {
      const { ed, heard } = rig();
      caret(ed, "5");
      fire(ed, KEY.end);
      fire(ed, KEY.end);
      expect(heard).toContain("no-next");
      heard.length = 0;
      fire(ed, KEY.shrink); // (nothing was grown)
      expect(heard).toContain("no-previous");
      heard.length = 0;
      ed.view.dispatch({ selection: { anchor: 1, head: 3 } }); // not whole nodes
      fire(ed, KEY.up);
      expect(heard).toContain("select-refused");
    });
  }
);

describe.each(["scheme", "wescheme", "javascript", "python"])(
  "block mode, the shared defaults: %s",
  (l) => {
    const all = (ed: EditorInternals): BNode[] => {
      const o: BNode[] = [];
      ed.roots().forEach((r) => walk(r, (n) => o.push(n)));
      return o;
    };
    const press = (ed: EditorInternals, init: KeyboardEventInit) =>
      ed.renderer.element(ed.focusedNode()!).dispatchEvent(
        new KeyboardEvent("keydown", {
          bubbles: true,
          cancelable: true,
          ...init,
        })
      );
    const lit = (ed: EditorInternals, s: string): BNode =>
      all(ed).find(
        (n) => n.kind === "literal" && text(ed).slice(n.from, n.to) === s
      )!;
    const picked = (ed: EditorInternals) =>
      ed.selectedBlocks().map((n) => text(ed).slice(n.from, n.to));

    test("Mac key values select, grow, shrink, select siblings", () => {
      const ed = make(l, TEXT[l]);
      ed.focusNode(lit(ed, "2"));
      press(ed, KEY.space);
      expect(picked(ed)).toEqual(["2"]);
      press(ed, KEY.space);
      expect(picked(ed)).toEqual([]);
      ed.focusNode(lit(ed, "1"));
      press(ed, KEY.siblings);
      expect(picked(ed).length).toBeGreaterThan(1);
      const e2 = make(l, TEXT[l]);
      e2.focusNode(lit(e2, "2"));
      press(e2, KEY.grow);
      const one = picked(e2);
      press(e2, KEY.grow);
      expect(picked(e2)).not.toEqual(one);
      press(e2, KEY.shrink);
      expect(picked(e2)).toEqual(one);
    });

    test("Alt-Home / Alt-End, Ctrl-Alt-PageDown / PageUp as Down / Up, Down / Up", () => {
      const ed = make(l, TEXT[l]);
      const first = ed.roots()[0];
      ed.focusNode(lit(ed, "2"));
      press(ed, KEY.home);
      expect(ed.focusedNode()).toBe(first);
      press(ed, KEY.end);
      const last = ed.focusedNode()!;
      expect(text(ed).slice(last.from, last.to)).toMatch(/^k|5/);
      // next / previous: the same block as the plain Down / Up
      ed.focusNode(first);
      press(ed, { key: "ArrowDown", code: "ArrowDown" });
      const viaDown = ed.focusedNode();
      ed.focusNode(first);
      press(ed, KEY.capgdown);
      expect(ed.focusedNode()).toBe(viaDown);
      press(ed, KEY.capgup);
      expect(ed.focusedNode()).toBe(first);
    });

    test("the shared defaults are not listed twice in the block table (they are one table)", () => {
      for (const k of DEFAULT_KEYS) {
        const own = KEYS.find((x) => x.command === k.command)!;
        for (const c of [k.mac, k.other]) expect(own.keys).not.toContain(c);
      }
    });
  }
);
