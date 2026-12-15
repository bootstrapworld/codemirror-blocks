/** @jest-environment jsdom */
/*
 * Stage C correction (doc/experiments/cm6-plain-mode.md): block mode takes the structured chords too. Alt-Space, Ctrl-Alt-Right and
 * Ctrl-Alt-Left are aliases of Space, Right and Left; Alt-= (grow), Alt-- (shrink), Shift-Ctrl-Alt-Down / Up (extend by the next /
 * previous sibling) and Alt-S (select all siblings) are commands of block mode too, working on the block selection.
 */
import { walk } from "../src/model/doc";
import type { EditorInternals } from "../src/editor/lezer-view";
import { make, TEXT } from "./helpers";
import type { BNode } from "../src/model/types";

const LANGS = ["scheme", "wescheme", "javascript", "python"];
const text = (ed: EditorInternals) => ed.view.state.doc.toString();
const all = (ed: EditorInternals): BNode[] => {
  const o: BNode[] = [];
  ed.roots().forEach((r) => walk(r, (n) => o.push(n)));
  return o;
};
const lit = (ed: EditorInternals, src: string): BNode =>
  all(ed).find(
    (n) => n.kind === "literal" && text(ed).slice(n.from, n.to) === src
  )!;
const press = (ed: EditorInternals, init: KeyboardEventInit) => {
  const n = ed.focusedNode()!;
  ed.renderer
    .element(n)
    .dispatchEvent(
      new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init })
    );
};
const ALT = { altKey: true };
const grow = (ed: EditorInternals) =>
  press(ed, { key: "=", code: "Equal", ...ALT });
const shrink = (ed: EditorInternals) =>
  press(ed, { key: "-", code: "Minus", ...ALT });
const extend = (ed: EditorInternals, dir: "Down" | "Up") =>
  press(ed, {
    key: `Arrow${dir}`,
    ctrlKey: true,
    shiftKey: true,
    ...ALT,
  });
const siblings = (ed: EditorInternals) =>
  press(ed, { key: "s", code: "KeyS", ...ALT });
const picked = (ed: EditorInternals) =>
  ed.selectedBlocks().map((n) => text(ed).slice(n.from, n.to));
const ids = (ed: EditorInternals) => ed.selectedBlocks().map((n) => n.id);

describe.each(LANGS)("block mode keys from structured mode: %s", (l) => {
  test("Alt-Space is Space; Ctrl-Alt-Right / Left are Right / Left", () => {
    const ed = make(l, TEXT[l]);
    const one = lit(ed, "1");
    ed.focusNode(one);
    press(ed, { key: " ", ...ALT });
    expect(picked(ed)).toEqual(["1"]);
    press(ed, { key: " ", ...ALT });
    expect(picked(ed)).toEqual([]);
    const call = one.parent!;
    ed.focusNode(call);
    press(ed, { key: "ArrowRight", ctrlKey: true, ...ALT });
    expect(ed.focusedNode()!.parent).toBe(call);
    press(ed, { key: "ArrowLeft", ctrlKey: true, ...ALT });
    expect(ed.focusedNode()).toBe(call);
    // (the same effect as the plain keys)
    press(ed, { key: "ArrowRight" });
    const viaPlain = ed.focusedNode();
    ed.focusNode(call);
    press(ed, { key: "ArrowRight", ctrlKey: true, ...ALT });
    expect(ed.focusedNode()).toBe(viaPlain);
  });

  test("grow selects the block, then its parents; shrink restores the selections exactly", () => {
    const ed = make(l, TEXT[l]);
    const two = lit(ed, "2");
    ed.focusNode(two);
    const seen: number[][] = [ids(ed)];
    for (let i = 0; i < 6; i++) {
      grow(ed);
      const now = ids(ed);
      if (now.join() === seen[seen.length - 1].join()) break; // the top
      if (now.length > 1) {
        // (past the first top-level form: all the top-level blocks, the last step)
        seen.push(now);
        break;
      }
      if (i > 0) {
        const n = ed.doc.byId.get(now[0])!;
        const p = ed.doc.byId.get(seen[i][0])!;
        expect(n.from <= p.from && n.to >= p.to && n.id !== p.id).toBe(true);
      }
      seen.push(now);
    }
    expect(text(ed).split("\n")[0]).toContain(picked(ed)[0]); // (the first top-level form: the top)
    expect(seen.length).toBeGreaterThan(3);
    grow(ed); // (the top: stays)
    expect(ids(ed)).toEqual(seen[seen.length - 1]);
    for (let i = seen.length - 2; i >= 0; i--) {
      shrink(ed);
      expect(ids(ed)).toEqual(seen[i]);
    }
    shrink(ed); // (nothing to go back to)
    expect(ids(ed)).toEqual([]);
  });

  test("a selection changed by something else is not shrunk", () => {
    const ed = make(l, TEXT[l]);
    ed.focusNode(lit(ed, "2"));
    grow(ed);
    grow(ed);
    press(ed, { key: " " }); // (Space unselects the focused block: the selection is no longer what grow left)
    const after = ids(ed);
    shrink(ed);
    expect(ids(ed)).toEqual(after);
  });

  test("extend adds the next / previous sibling; select siblings takes them all", () => {
    const ed = make(l, TEXT[l]);
    const one = lit(ed, "1");
    const parent = one.parent!;
    const kids = parent.slots.flatMap((s) => s.nodes);
    const at = kids.indexOf(one);
    ed.focusNode(one);
    extend(ed, "Down");
    expect(ed.selectedBlocks().map((n) => n.id)).toEqual([
      one.id,
      kids[at + 1].id,
    ]);
    extend(ed, "Down");
    expect(ids(ed)).toEqual(kids.slice(at, at + 3).map((n) => n.id));
    extend(ed, "Up");
    // (the siblings the eye sees include the function, but never across a bracket: `f(1, 2)` refuses, `(f 1 2)` takes it)
    const lo = /scheme$/.test(l) ? at - 1 : at;
    expect(ids(ed)).toEqual(kids.slice(lo, at + 3).map((n) => n.id));
    // (the end of the siblings: nothing more, the selection stays)
    for (let i = 0; i < kids.length; i++) extend(ed, "Down");
    expect(ids(ed)).toEqual(kids.slice(lo).map((n) => n.id));
    ed.clearSelection();
    siblings(ed);
    expect(ids(ed)).toEqual(
      kids.slice(/scheme$/.test(l) ? 0 : at).map((n) => n.id)
    );
    // the descendants are selected with them, as with Space
    expect(ed.selection().length).toBeGreaterThanOrEqual(kids.length);
    // extend from a selection that is not siblings does nothing
    ed.clearSelection();
    ed.focusNode(one);
    press(ed, { key: " " });
    ed.focusNode(lit(ed, "4"));
    press(ed, { key: " " });
    const before = ids(ed);
    extend(ed, "Down");
    expect(ids(ed)).toEqual(before);
  });
});

describe("refusals say why (block mode)", () => {
  const beeps = (ed: EditorInternals): string[] => {
    const b: string[] = [];
    ed.options.playSound = (s: string, e: string) => {
      if (s === "beep") b.push(e);
    };
    ed.setSounds(true);
    return b;
  };
  const last = (ed: EditorInternals) => ed.said[ed.said.length - 1];
  const mac = { code: "Equal", key: "≠" };
  test("grow: a top-level block selects itself, then all the top-level blocks, then refuses", () => {
    const ed = make("scheme", "(f 1)\n(g 2)\n");
    const b = beeps(ed);
    ed.focusNode(ed.roots()[0]);
    press(ed, { ...mac, ...ALT });
    expect(picked(ed)).toEqual(["(f 1)"]);
    press(ed, { ...mac, ...ALT });
    expect(picked(ed)).toEqual(["(f 1)", "(g 2)"]);
    expect(b).toEqual([]);
    press(ed, { ...mac, ...ALT });
    expect(b).toEqual(["no-parent"]);
    expect(last(ed)).toBe("No parent block to select");
  });
  test("shrink with no history, extend at the edge", () => {
    const ed = make("scheme", "(f 1 2)\n");
    const b = beeps(ed);
    ed.focusNode(lit(ed, "2"));
    press(ed, { key: "–", code: "Minus", ...ALT });
    expect(b).toEqual(["select-refused"]);
    expect(last(ed)).toBe("Nothing to shrink back to");
    extend(ed, "Down");
    expect(last(ed)).toBe("No next sibling: this is the last one");
    ed.clearSelection();
    ed.focusNode(lit(ed, "f"));
    extend(ed, "Up");
    expect(last(ed)).toBe("No previous sibling: this is the first one");
  });
});
