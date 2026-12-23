/** @jest-environment jsdom */
/*
 * Two editors on one document, each in a mode of its own (demo/shared-document.ts: what is done in one is dispatched in the other). What the
 * editor owes such a page: a change that comes from outside is taken in every mode as it is, and leaves alone what the person is doing there.
 */
import { redo, undo } from "@codemirror/commands";
import { sharedDocument } from "../demo/shared-document";
import { checkBlockEditor } from "../src/editor/check";
import {
  createBlockEditor,
  type EditorInternals,
} from "../src/editor/lezer-view";
import type { Mode } from "../src/editor/mode-state";
import { all, key, text } from "./helpers";
import { LANGUAGES } from "./languages";
import { int, pick } from "./soak-random";
import { mulberry32 } from "./steps";

const MODES: Mode[] = ["blocks", "structured", "text"];
const PAIRS = MODES.flatMap((a) => MODES.map((b): [Mode, Mode] => [a, b]));
const made: EditorInternals[] = [];
afterEach(() => {
  made.splice(0).forEach((ed) => ed.destroy());
  document.body.textContent = "";
});

type Views = [EditorInternals, EditorInternals];
const views = (lang: string, src: string, modes: [Mode, Mode]): Views => {
  const l = LANGUAGES.find((x) => x.id === lang)!;
  const doc = sharedDocument();
  return modes.map((mode) => {
    const parent = document.createElement("div");
    document.body.appendChild(parent);
    const ed = createBlockEditor(parent, src, {
      parser: l.parser as never,
      table: l.table,
      freezeTrees: true,
      detectStale: true,
      extensions: [doc.extension],
    });
    made.push(ed);
    doc.add(ed.view);
    ed.setMode(mode);
    return ed;
  }) as Views;
};

const expectTexts = (eds: Views, want: string): void =>
  expect(eds.map(text)).toEqual([want, want]);
/**
 * Both views hold `want`, and the blocks of each are what a new editor would draw. (Each goes to blocks and back for this, which starts its undo
 * history over when it was edited as text.)
 */
const expectBoth = (eds: Views, want: string): void => {
  expectTexts(eds, want);
  for (const ed of eds) {
    const { mode } = ed;
    ed.setMode("blocks");
    expect(checkBlockEditor(ed)).toEqual([]);
    ed.setMode(mode);
  }
};
/** what the person at `ed` types in place of `old` */
const type = (ed: EditorInternals, old: string, insert: string): void => {
  const from = text(ed).indexOf(old);
  ed.view.dispatch({
    changes: { from, to: from + old.length, insert },
    userEvent: "input.type",
  });
};
/** the block written `src`, in blocks mode */
const block = (ed: EditorInternals, src: string) =>
  all(ed).find((n) => text(ed).slice(n.from, n.to) === src)!;
const focusOn = (ed: EditorInternals, src: string): HTMLElement => {
  const el = ed.view.contentDOM.querySelector<HTMLElement>(
    `[data-id="${block(ed, src).id}"]`
  )!;
  el.focus();
  return el;
};
const later = () => new Promise((r) => setTimeout(r, 0));

describe.each(PAIRS)("a view in %s mode beside one in %s mode", (...modes) => {
  test("what is typed in one is in the other, and each undoes its own", () => {
    const eds = views("javascript", "f(1, 2);\ng(3);", modes);
    const [a, b] = eds;
    type(a, "1", "10");
    expectTexts(eds, "f(10, 2);\ng(3);");
    type(b, "3", "30");
    expectTexts(eds, "f(10, 2);\ng(30);");
    undo(a.view);
    expectTexts(eds, "f(1, 2);\ng(30);");
    undo(b.view);
    expectTexts(eds, "f(1, 2);\ng(3);");
    redo(a.view);
    expectBoth(eds, "f(10, 2);\ng(3);");
  });

  test("a text that is not a program yet, and then is one", async () => {
    const eds = views("javascript", "f(1, 2);\ng(3);", modes);
    type(eds[0], "(3", "((3");
    await later();
    expectBoth(eds, "f(1, 2);\ng((3);");
    type(eds[0], "((3", "(3");
    await later();
    expectBoth(eds, "f(1, 2);\ng(3);");
  });
});

describe.each(MODES)("blocks changed beside a view in %s mode", (mode) => {
  test("a block is moved, put in and taken out", () => {
    const eds = views("scheme", "(f 1 (g 2) 3)\n(h 4)", ["blocks", mode]);
    const [a] = eds;
    const args = () => block(a, "3").slot!;
    a.moveNode(block(a, "3"), { slot: args(), index: 0 });
    expectBoth(eds, "(f 3 1 (g 2))\n(h 4)");
    a.insertText(args(), 1, "(k 5)");
    expectBoth(eds, "(f 3 (k 5) 1 (g 2))\n(h 4)");
    a.removeNode(block(a, "(g 2)"));
    expectBoth(eds, "(f 3 (k 5) 1)\n(h 4)");
  });

  test("the focused block keeps the focus when the other view changes the program before it", async () => {
    const [a, b] = views("scheme", "(f 1)\n(h 4)", ["blocks", mode]);
    focusOn(a, "(h 4)");
    type(b, "(f 1)", "(f 1 2 3)");
    await later();
    const at = a.focusedNode()!;
    expect(text(a).slice(at.from, at.to)).toBe("(h 4)");
    expect(a.view.dom.contains(document.activeElement)).toBe(true);
  });

  test("an open box stays when the other view changes something else, and writes in the right place", async () => {
    const eds = views("scheme", "(f 1)\n(h 4)", ["blocks", mode]);
    const [a, b] = eds;
    key(focusOn(a, "4"), "Enter");
    const box = a.view.dom.querySelector<HTMLInputElement>(".blocks-edit")!;
    box.value = "44";
    type(b, "(f 1)", "(f 1 2 3)");
    await later();
    expect(document.activeElement).toBe(box);
    key(box, "Enter");
    expectBoth(eds, "(f 1 2 3)\n(h 44)");
  });

  test("a box whose block the other view takes away closes, and writes nothing", async () => {
    const eds = views("scheme", "(f 1)\n(h 4)", ["blocks", mode]);
    const [a, b] = eds;
    key(focusOn(a, "4"), "Enter");
    a.view.dom.querySelector<HTMLInputElement>(".blocks-edit")!.value = "44";
    type(b, "(h 4)", "(h)");
    await later();
    expect(a.view.dom.querySelector(".blocks-edit")).toBeNull();
    expectBoth(eds, "(f 1)\n(h)");
  });
});

// a person at each view, who types, deletes, undoes and changes the mode at random (a test for each program: one that is cut off for being slow
// runs on, and must have nothing left to do to the editors of the next)
test.each(
  LANGUAGES.flatMap((l) =>
    [1, 2, 3].map((seed): [string, number] => [l.id, seed])
  )
)(
  "at random: %s, program %i",
  async (lang, seed) => {
    const l = LANGUAGES.find((x) => x.id === lang)!;
    const rnd = mulberry32(seed);
    const src = l.soak.program(rnd);
    const eds = views(lang, src, pick(rnd, PAIRS));
    const done: string[] = [];
    for (let i = 0; i < 12; i++) {
      const ed = pick(rnd, eds);
      const len = text(ed).length;
      const from = int(rnd, 0, len);
      const what = int(rnd, 0, 6);
      if (what < 2)
        ed.view.dispatch({
          changes: { from, insert: pick(rnd, l.soak.words) },
        });
      else if (what === 2)
        ed.view.dispatch({
          changes: { from, to: Math.min(len, from + int(rnd, 1, 8)) },
        });
      else if (what === 3) ed.setMode(pick(rnd, MODES));
      else if (what === 4) undo(ed.view);
      else if (what === 5) redo(ed.view);
      else if (ed.mode === "blocks") {
        const n = all(ed).filter((x) => x.slot && x.kind !== "blank");
        if (n.length) ed.removeNode(pick(rnd, n));
      }
      done.push(`${eds.indexOf(ed)}:${what}`);
      await later();
      expect([lang, seed, done, text(eds[0])]).toEqual([
        lang,
        seed,
        done,
        text(eds[1]),
      ]);
    }
    expectBoth(eds, text(eds[0]));
  },
  60000
);
