/** @jest-environment jsdom */
/*
 * Stage C of doc/experiments/cm6-plain-mode.md: structural motion and selection in structured mode. Property tests over three languages and
 * several seeds (a random walk of motions in programs the generator started from), plus the key table (no overlap with CodeMirror's defaults
 * or with itself; the shared commands exist in the block table).
 */
import { defaultKeymap, standardKeymap } from "@codemirror/commands";
import type { EditorState } from "@codemirror/state";
import { make } from "./helpers";
import { LANGS, mulberry32 } from "./steps";
import { rangeOf, structureOf, treeOf } from "../src/lezer-view";
import { KEYS, STRUCTURED_KEYS } from "../src/keys";
import {
  MOTIONS,
  historyField,
  motionCommands,
  wholeNodes,
  type Sel,
} from "../src/structured-motion";
import type { BNode } from "../src/types";

const names = Object.keys(LANGS);
const seeds = [1, 2, 3, 4, 5];

function everyNode(ed: Parameters<typeof treeOf>[0], s: EditorState): BNode[] {
  const out: BNode[] = [];
  const go = (n: BNode): void => {
    if (n.kind !== "error") out.push(n);
    for (const sl of n.slots) sl.nodes.forEach(go);
  };
  treeOf(ed, s).forEach(go);
  return out;
}

describe.each(names)("structured motion (%s)", (name) => {
  test.each(seeds)(
    "seed %i: every motion lands on whole nodes, and edges are no-ops",
    (seed) => {
      const rnd = mulberry32(seed * 104729);
      const ed = make(name, LANGS[name].start[seed % LANGS[name].start.length]);
      const h = structureOf(ed).host;
      const s = ed.view.state;
      const nodes = everyNode(ed, s);
      const ranges = nodes.map((n) => rangeOf(ed, s, n)!);
      const ids = Object.keys(MOTIONS) as (keyof typeof MOTIONS)[];
      const len = s.doc.length;
      let sel: Sel = { anchor: Math.floor(rnd() * len), head: 0 };
      sel.head = sel.anchor;
      for (let i = 0; i < 80; i++) {
        const id = ids[Math.floor(rnd() * ids.length)];
        const next = MOTIONS[id](h, s, sel);
        if (!next) continue;
        const a = Math.min(next.anchor, next.head);
        const b = Math.max(next.anchor, next.head);
        expect(a).toBeGreaterThanOrEqual(0);
        expect(b).toBeLessThanOrEqual(len);
        expect(ranges.some((r) => r.from === a)).toBe(true);
        expect(ranges.some((r) => r.to === b)).toBe(true);
        expect(wholeNodes(h, s, a, b)).not.toBeNull();
        sel = next;
        if (rnd() < 0.15) {
          const p = Math.floor(rnd() * len);
          sel = { anchor: p, head: p };
        }
      }
    }
  );

  test.each(seeds)(
    "seed %i: grow reaches the root and stops; shrink round-trips",
    (seed) => {
      const ed = make(name, LANGS[name].start[seed % LANGS[name].start.length]);
      ed.setMode("structured");
      const cmds = motionCommands(structureOf(ed).host);
      const v = ed.view;
      const rnd = mulberry32(seed * 31);
      const p = Math.floor(rnd() * v.state.doc.length);
      v.dispatch({ selection: { anchor: p } });
      const seen = [{ anchor: p, head: p }];
      for (let i = 0; i < 40; i++) {
        const before = v.state.selection.main;
        cmds.grow(v);
        const m = v.state.selection.main;
        if (m.anchor === before.anchor && m.head === before.head) break; // the top
        expect(Math.min(m.anchor, m.head)).toBeLessThanOrEqual(
          Math.min(before.anchor, before.head)
        );
        expect(Math.max(m.anchor, m.head)).toBeGreaterThanOrEqual(
          Math.max(before.anchor, before.head)
        );
        seen.push({ anchor: m.anchor, head: m.head });
      }
      // the top is a top-level node, and one more grow stays there
      const top = v.state.selection.main;
      cmds.grow(v);
      expect(v.state.selection.main.from).toBe(top.from);
      expect(v.state.selection.main.to).toBe(top.to);
      if (seen.length > 1)
        expect(v.state.field(historyField).stack.length).toBe(seen.length - 1);
      for (let i = seen.length - 2; i >= 0; i--) {
        cmds.shrink(v);
        const m = v.state.selection.main;
        expect({ anchor: m.anchor, head: m.head }).toEqual(seen[i]);
      }
      cmds.shrink(v); // (empty history: nothing)
      expect(v.state.selection.main.anchor).toBe(seen[0].anchor);
    }
  );

  test.each(seeds)(
    "seed %i: next / previous visit the siblings in order and stop at the ends",
    (seed) => {
      const ed = make(name, LANGS[name].start[seed % LANGS[name].start.length]);
      const h = structureOf(ed).host;
      const s = ed.view.state;
      for (const n of everyNode(ed, s)) {
        const sl = h.slotOf(s, n)!.nodes.filter((m) => m.kind !== "error");
        if (sl[0] !== n) continue;
        // (a node inside a parent of the very same range is the same node to the eye: the motion starts from the outer one)
        const par = h.parentOf(s, n);
        const pr = par && par.kind !== "program" && rangeOf(ed, s, par);
        const nr = rangeOf(ed, s, n)!;
        if (pr && pr.from === nr.from && pr.to === nr.to) continue;
        const seen: [number, number][] = [];
        const cur = rangeOf(ed, s, n)!;
        let sel: Sel = { anchor: cur.from, head: cur.to };
        seen.push([cur.from, cur.to]);
        for (let k = 0; k < sl.length + 2; k++) {
          const nx = MOTIONS.next(h, s, sel);
          if (!nx) break;
          sel = nx;
          seen.push([nx.anchor, nx.head]);
        }
        expect(seen.length).toBe(sl.length);
        expect(seen).toEqual(
          sl.map((m) => [rangeOf(ed, s, m)!.from, rangeOf(ed, s, m)!.to])
        );
        expect(MOTIONS.next(h, s, sel)).toBeNull();
        while (true) {
          const pv = MOTIONS.previous(h, s, sel);
          if (!pv) break;
          sel = pv;
        }
        expect([sel.anchor, sel.head]).toEqual(seen[0]);
      }
    }
  );

  test.each(seeds)(
    "seed %i: into then out returns to the node; select-all-siblings and extend are whole",
    (seed) => {
      const ed = make(name, LANGS[name].start[seed % LANGS[name].start.length]);
      const h = structureOf(ed).host;
      const s = ed.view.state;
      for (const n of everyNode(ed, s)) {
        const r = rangeOf(ed, s, n)!;
        const sel = { anchor: r.from, head: r.to };
        const c = MOTIONS.expandOrChild(h, s, sel);
        if (c) {
          const back = MOTIONS.collapseOrParent(h, s, c);
          expect(back).toEqual(sel);
        }
        for (const id of [
          "selectSiblings",
          "extendNext",
          "extendPrevious",
        ] as const) {
          const x = MOTIONS[id](h, s, sel);
          if (x)
            expect(
              wholeNodes(
                h,
                s,
                Math.min(x.anchor, x.head),
                Math.max(x.anchor, x.head)
              )
            ).not.toBeNull();
        }
      }
    }
  );
});

test("a motion at an edge or outside any node is a no-op, not an error", () => {
  const ed = make("scheme", "(a b)\n\n(c)");
  const h = structureOf(ed).host;
  const s = ed.view.state;
  expect(MOTIONS.collapseOrParent(h, s, { anchor: 0, head: 5 })).toBeNull();
  expect(MOTIONS.expandOrChild(h, s, { anchor: 6, head: 6 })).toBeNull();
  expect(MOTIONS.previous(h, s, { anchor: 6, head: 6 })).toEqual({
    anchor: 0,
    head: 5,
  });
  expect(MOTIONS.next(h, s, { anchor: 6, head: 6 })).toEqual({
    anchor: 7,
    head: 10,
  });
  expect(MOTIONS.next(h, s, { anchor: 10, head: 10 })).toBeNull();
});

/** a key written in CodeMirror's syntax, normalised: modifiers sorted, Mod resolved, key lower-case */
function norm(k: string, mac: boolean): string {
  const parts = k.split(/-(?!$)/);
  let key = parts.pop()!;
  if (key.length === 1 && key !== key.toLowerCase()) parts.push("Shift");
  key = key.toLowerCase();
  const mods = new Set(
    parts.map((m) =>
      m === "Mod" ? (mac ? "Meta" : "Ctrl") : m === "Cmd" ? "Meta" : m
    )
  );
  return [...mods].sort().concat(key).join("-");
}
function cmKeys(mac: boolean): Set<string> {
  const out = new Set<string>();
  for (const b of [...defaultKeymap, ...standardKeymap]) {
    const k = mac ? (b.mac ?? b.key) : (b.linux ?? b.win ?? b.key);
    if (k) out.add(norm(k, mac));
    const k2 = b.key && !mac ? b.key : undefined;
    if (k2) out.add(norm(k2, mac));
    if (k && b.shift) out.add(norm("Shift-" + k, mac));
  }
  return out;
}
const sKey = (k: (typeof STRUCTURED_KEYS)[number], mac: boolean): string =>
  mac ? k.mac : k.other;

describe("the structured key table", () => {
  test.each([true, false])(
    "mac=%s: no key overlaps CodeMirror's defaults or another structured key",
    (mac) => {
      const cm = cmKeys(mac);
      const seen = new Set<string>();
      for (const k of STRUCTURED_KEYS) {
        const n = norm(sKey(k, mac), mac);
        expect([k.command, n, cm.has(n)]).toEqual([k.command, n, false]);
        expect(seen.has(n)).toBe(false);
        seen.add(n);
      }
    }
  );
  test("a structured key is never a plain text-editing key", () => {
    for (const k of STRUCTURED_KEYS)
      for (const mac of [true, false])
        expect(sKey(k, mac)).toMatch(/(Alt|Ctrl|Cmd|Mod)-/);
  });
  test("shared commands exist in the block table, with the same id", () => {
    const ids = new Set(KEYS.map((k) => k.command));
    for (const k of STRUCTURED_KEYS)
      if (k.block) expect(ids.has(k.block)).toBe(true);
    for (const k of STRUCTURED_KEYS)
      if (k.block) expect(k.block).toBe(k.command);
    expect(new Set(STRUCTURED_KEYS.map((k) => k.command)).size).toBe(
      STRUCTURED_KEYS.length
    );
    expect(Object.keys(MOTIONS).length + 1).toBe(STRUCTURED_KEYS.length);
  });
  test("the keymap is live in structured mode and the plain arrows are left to CodeMirror", () => {
    const ed = make("scheme", "(f 1 (g 2) 3)");
    ed.setMode("structured");
    ed.view.dispatch({ selection: { anchor: 3 } });
    const fire = (init: KeyboardEventInit) =>
      ed.view.contentDOM.dispatchEvent(
        new KeyboardEvent("keydown", {
          bubbles: true,
          cancelable: true,
          ...init,
        })
      );
    const mac = /Mac|iPhone|iPad/.test(navigator.platform || "");
    const k = STRUCTURED_KEYS.find((x) => x.command === "next")!;
    expect(sKey(k, mac)).toBeTruthy();
    fire({ key: "ArrowRight" });
    expect(ed.view.state.selection.main.empty).toBe(true); // (a plain arrow selects no node)
    ed.view.dispatch({ selection: { anchor: 3 } });
    fire({
      key: mac ? "ArrowDown" : "PageDown",
      keyCode: mac ? 40 : 34,
      ctrlKey: true,
      altKey: true,
    });
    const m = ed.view.state.selection.main;
    expect(ed.view.state.sliceDoc(m.from, m.to)).toBe("(g 2)");
  });
});
