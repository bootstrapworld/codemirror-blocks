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
import { rangeOf, structureOf, treeOf } from "../src/editor/lezer-view";
import { KEYS, DEFAULT_KEYS } from "../src/input/keys";
import { nextBlock, prevBlock, lastBlock } from "../src/input/interact";
import {
  MOTIONS,
  SIBLING_MOTIONS,
  visibleNodes,
  historyField,
  motionCommands,
  wholeNodes,
  type Sel,
} from "../src/input/structured-motion";
import type { BNode } from "../src/model/types";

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
    "seed %i: the (unbound) sibling motions visit the siblings in order and stop at the ends",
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
          const nx = SIBLING_MOTIONS.next(h, s, sel);
          if (!nx) break;
          sel = nx;
          seen.push([nx.anchor, nx.head]);
        }
        expect(seen.length).toBe(sl.length);
        expect(seen).toEqual(
          sl.map((m) => [rangeOf(ed, s, m)!.from, rangeOf(ed, s, m)!.to])
        );
        expect(SIBLING_MOTIONS.next(h, s, sel)).toBeNull();
        while (true) {
          const pv = SIBLING_MOTIONS.previous(h, s, sel);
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
  // (tree order: the node before the empty line is the last node of the first form, drilled down)
  expect(MOTIONS.previous(h, s, { anchor: 6, head: 6 })).toEqual({
    anchor: 3,
    head: 4,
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
const sKey = (k: { mac: string; other: string }, mac: boolean): string =>
  mac ? k.mac : k.other;

const FOLDY: Record<string, string> = {
  sql: "SELECT a,\n  f(b)\nFROM t\nWHERE a > 1\n  AND b IN (1, 2);\nDELETE FROM t;",
  scheme:
    "(define (f x)\n  (let ((a 1))\n    (g a)\n    (h x)))\n(k 1)\n(m\n  (n 2)\n  3)",
  wescheme:
    "(define (f x)\n  (let ([a 1])\n    (cond [(g a) (h x)]\n          [else 0])))\n(k 1)\n(m\n  (n 2)\n  3)",
  javascript:
    "function f(x) {\n  if (x) {\n    g(x);\n  }\n  return h(x);\n}\nk(1);",
  python: "def f(a):\n    if a:\n        g(a)\n    return a\nf(1)",
  pyret: "fun f(a):\n  if a:\n    g(a)\n  else:\n    h(a)\n  end\nend\nk(1)",
  xml: '<a n="1">\n  <l>\n    <i>one <b>two</b></i>\n  </l>\n  <!-- c -->\n  <e/>\n</a>\n<p>1</p>',
  json: '{\n  "a": {\n    "b": [1, 2],\n    "c": 3\n  }\n}',
  html: '<div class="a">\n  <ul>\n    <li>one <b>two</b></li>\n  </ul>\n  <!-- c -->\n  <br>\n</div>\n<p>1</p>',
  java: "class A {\n  void f(int a) {\n    if (a > 0) {\n      g(a);\n    }\n    h(a);\n  }\n}\nclass B {}",
  rust: "fn f(a: i32) {\n    if a > 0 {\n        g(a);\n    }\n    h(a)\n}\nfn k() {}",
  cpp: "int f(int a) {\n    if (a > 0) {\n        g(a);\n    }\n    return h(a);\n}\nvoid k() {}",
  css: "@media print {\n  a {\n    b: c;\n    d: f(g);\n  }\n}\nk { l: 1 }\nm {\n  n: 2 3;\n}",
  csharp:
    "class A {\n    void F(int a) {\n        if (a > 0) {\n            G(a);\n        }\n        H(a);\n    }\n}\nclass B {}",
  go: "func f(a int) int {\n\tif a > 0 {\n\t\tg(a)\n\t}\n\treturn h(a)\n}\nfunc k() {}",
  php: "<?php\nfunction f($a) {\n    if ($a > 0) {\n        g($a);\n    }\n    return h($a);\n}\nk(1);",
  wast: "(func $f (param $a i32)\n  local.get $a\n  if\n    call $g\n  end\n  call $h)\n(func $k)",
  yaml: "a:\n  b:\n    - c: 1\n      d: 2\n    - e\n  f: [g, h]\ni: 3",
  sass: "@mixin m($a) {\n  b {\n    c: d;\n    e: f($a);\n  }\n}\n$k: 1;\n@if $k {\n  m {\n    n: 2 3;\n  }\n}",
  lua: "local function f(a)\n  if a then\n    g(a)\n  end\n  return h(a)\nend\nk(1)",
};
const rk = (r: { from: number; to: number }): string => `${r.from}-${r.to}`;
/** the ranges of a block editor's blocks in the order of Down from the first block, one entry for blocks of the same range */
function blockOrder(ed: ReturnType<typeof make>): string[] {
  const hid = (n: BNode): boolean => ed.isAttachedComment(n);
  const closed = (n: BNode): boolean => ed.renderer.isCollapsed(n);
  const out: string[] = [];
  for (
    let n: BNode | null = ed.roots()[0];
    n;
    n = nextBlock(n, closed, hid, ed.roots())
  )
    if (out[out.length - 1] !== rk(n)) out.push(rk(n));
  return out;
}

describe.each(names)(
  "structured next / previous follow block mode (%s)",
  (name) => {
    test.each([0, 1, 2, 3, 4, 5, 6, 7])(
      "seed %i: the walk equals block mode's Down order, with folded content skipped; Home / End agree",
      (seed) => {
        const text = seed % 2 ? FOLDY[name] : LANGS[name].start[seed % 3];
        const a = make(name, text);
        a.setMode("structured");
        const h = structureOf(a).host;
        const rnd = mulberry32(seed * 7919);
        for (let i = 0; i < (seed >> 1) * 2; i++) {
          const p = Math.floor(rnd() * text.length);
          a.view.dispatch({ selection: { anchor: p } });
          a.view.contentDOM.dispatchEvent(
            new KeyboardEvent("keydown", {
              key: "{",
              ctrlKey: true,
              shiftKey: true,
              bubbles: true,
              cancelable: true,
            })
          );
        }
        const s = a.view.state;
        const folded = everyNode(a, s)
          .filter((n) => h.closed(s, n))
          .map((n) => rk(rangeOf(a, s, n)!));
        const b = make(name, text);
        for (const k of folded) {
          const n = (() => {
            const o: BNode[] = [];
            const go = (m: BNode): void => {
              o.push(m);
              m.slots.forEach((q) => q.nodes.forEach(go));
            };
            b.roots().forEach(go);
            return o.find((m) => m.slots.length && rk(m) === k);
          })();
          if (n) b.collapse(n, true);
        }
        const expected = blockOrder(b);
        const order = visibleNodes(h, s).map((e) => rk(e));
        expect(order).toEqual(expected);
        expect(order.length).toBeGreaterThan(3);
        // stepping with the motions: next from the first to the last, previous back
        let sel = MOTIONS.first(h, s, { anchor: 0, head: 0 })!;
        const walked = [rk({ from: sel.anchor, to: sel.head })];
        for (
          let nx = MOTIONS.next(h, s, sel);
          nx;
          nx = MOTIONS.next(h, s, sel)
        ) {
          sel = nx;
          walked.push(rk({ from: sel.anchor, to: sel.head }));
        }
        expect(walked).toEqual(expected);
        expect(MOTIONS.last(h, s, { anchor: 0, head: 0 })).toEqual({
          anchor: sel.anchor,
          head: sel.head,
        });
        const lb = lastBlock(
          b.roots(),
          (n) => b.renderer.isCollapsed(n),
          (n) => b.isAttachedComment(n)
        )!;
        expect(rk(lb)).toBe(expected[expected.length - 1]);
        const back = [rk({ from: sel.anchor, to: sel.head })];
        for (
          let pv = MOTIONS.previous(h, s, sel);
          pv;
          pv = MOTIONS.previous(h, s, sel)
        ) {
          sel = pv;
          back.push(rk({ from: sel.anchor, to: sel.head }));
        }
        expect(back).toEqual([...expected].reverse());
        // (block mode's own Up agrees: from the last, prevBlock walks the same list)
        let c: BNode | null = lb;
        const up: string[] = [];
        while (c) {
          if (up[up.length - 1] !== rk(c)) up.push(rk(c));
          c = prevBlock(
            c,
            (n) => b.renderer.isCollapsed(n),
            (n) => b.isAttachedComment(n),
            b.roots()
          );
        }
        expect(up).toEqual(back);
      }
    );
  }
);

describe("the structured key table", () => {
  test.each([true, false])(
    "mac=%s: no key overlaps CodeMirror's defaults or another structured key",
    (mac) => {
      const cm = cmKeys(mac);
      const seen = new Set<string>();
      for (const k of DEFAULT_KEYS) {
        const n = norm(sKey(k, mac), mac);
        expect([k.command, n, cm.has(n)]).toEqual([k.command, n, false]);
        expect(seen.has(n)).toBe(false);
        seen.add(n);
      }
    }
  );
  test("a structured key is never a plain text-editing key", () => {
    for (const k of DEFAULT_KEYS)
      for (const mac of [true, false])
        expect(sKey(k, mac)).toMatch(/(Alt|Ctrl|Cmd|Mod)-/);
  });
  test("shared commands exist in the block table, with the same id", () => {
    const ids = new Set(KEYS.map((k) => k.command));
    for (const k of DEFAULT_KEYS) expect(ids.has(k.command)).toBe(true);
    expect(new Set(DEFAULT_KEYS.map((k) => k.command)).size).toBe(
      DEFAULT_KEYS.length
    );
    expect(Object.keys(MOTIONS).length + 1 + 2).toBe(DEFAULT_KEYS.length); // (+ shrink, + the two moves)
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
    const k = DEFAULT_KEYS.find((x) => x.command === "next")!;
    expect(sKey(k, mac)).toBeTruthy();
    fire({ key: "ArrowRight" });
    expect(ed.view.state.selection.main.empty).toBe(true); // (a plain arrow selects no node)
    ed.view.dispatch({ selection: { anchor: 3 } });
    fire({
      key: "PageDown",
      keyCode: 34,
      ctrlKey: true,
      altKey: true,
    });
    const m = ed.view.state.selection.main;
    expect(ed.view.state.sliceDoc(m.from, m.to)).toBe("(g 2)");
  });
});

describe("siblings across slots (the real states of the demo's Scheme sample)", () => {
  const SRC = "(define (square x) (* x x))\n(f)\n(g 1)";
  const setup = () => {
    const ed = make("scheme", SRC);
    const h = structureOf(ed).host;
    const said: string[] = [];
    const host = { ...h, refuse: (_e: unknown, t: string) => said.push(t) };
    const cmds = motionCommands(host as never);
    const at = (t: string, k = 0) => SRC.indexOf(t, k);
    const sel = (a: number, b = a) => {
      ed.view.dispatch({ selection: { anchor: a, head: b } });
    };
    const text = () => {
      const m = ed.view.state.selection.main;
      return ed.view.state.sliceDoc(m.from, m.to);
    };
    return { ed, cmds, said, at, sel, text };
  };
  const body = "(* x x)";
  test("caret in x of (* x x): extend takes the node, then the siblings of the call, function included", () => {
    const { ed, cmds, at, sel, text } = setup();
    sel(at(body) + 3);
    cmds.extendNext(ed.view);
    expect(text()).toBe("x");
    cmds.extendNext(ed.view);
    expect(text()).toBe("x x");
    cmds.extendPrevious(ed.view);
    expect(text()).toBe("* x x");
  });
  test("select siblings from the operator, a parameter, the name", () => {
    const { ed, cmds, at, sel, text } = setup();
    sel(at(body) + 1);
    cmds.selectSiblings(ed.view);
    expect(text()).toBe("* x x");
    sel(at("(square x)") + 8);
    cmds.selectSiblings(ed.view);
    expect(text()).toBe("square x"); // (the body is past the header's bracket)
    sel(at("square") + 2);
    cmds.selectSiblings(ed.view);
    expect(text()).toBe("square x");
  });
  test("every refusal says why", () => {
    const { ed, cmds, said, at, sel, text } = setup();
    sel(at("x x") + 2, at("x x") + 3); // the last x
    cmds.extendNext(ed.view);
    expect(said.pop()).toMatch(/last one/);
    sel(at(body), at(body) + body.length); // the body: the header's bracket is before it
    cmds.extendPrevious(ed.view);
    expect(said.pop()).toMatch(/before the opening bracket/);
    cmds.selectSiblings(ed.view);
    expect(said.pop()).toMatch(/only one/);
    sel(at("(f)"), at("(f)") + 3);
    cmds.extendNext(ed.view); // roots: the next form is a sibling
    expect(text()).toBe("(f)\n(g 1)");
    cmds.extendNext(ed.view);
    expect(said.pop()).toMatch(/last one/);
    sel(at("(f)") + 1, at("(f)") + 2); // the lone f of (f)
    cmds.extendNext(ed.view);
    expect(said.pop()).toMatch(/only one/);
    cmds.extendPrevious(ed.view);
    expect(said.pop()).toMatch(/only one/);
    sel(27); // the gap between forms
    cmds.selectSiblings(ed.view);
    expect(text()).toBe(SRC);
    sel(0);
    ed.view.dispatch({ selection: { anchor: SRC.length } });
    cmds.extendNext(ed.view);
    expect(said.pop()).toMatch(/./);
  });
  test("a selection after grow, and across-slot selections are whole nodes", () => {
    const { ed, cmds, at, sel, text } = setup();
    sel(at("x x") + 2);
    cmds.grow(ed.view); // x
    cmds.grow(ed.view); // (* x x)
    expect(text()).toBe(body);
    sel(at(body) + 1, at(body) + 6);
    const m = ed.view.state.selection.main;
    const h = structureOf(ed).host;
    expect(wholeNodes(h, ed.view.state, m.from, m.to)).not.toBeNull();
  });
});
