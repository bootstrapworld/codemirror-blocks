/*
 * EXPERIMENT (stage C of doc/experiments/cm6-plain-mode.md). Structural motion and selection for structured mode: pure functions
 * `(state, selection) -> selection | null` over the state-addressed queries (so they follow the node model of every language, comments
 * attached to a node count as part of its range), a small selection history for grow / shrink in a StateField, and the keymap made from the
 * `STRUCTURED_KEYS` table of `keys.ts`. The result of a motion is always whole nodes; at an edge of the tree it is null (a no-op, not an error).
 */
import {
  EditorSelection,
  type EditorState,
  StateEffect,
  Prec,
  StateField,
  type Extension,
} from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import type { BNode, Slot } from "./types";
import { DEFAULT_KEYS, chordMatches, type StructuredCommand } from "./keys";
import type { SoundEvent } from "./sound";

export interface MotionHost {
  nodeAt(state: EditorState, pos: number): BNode | null;
  rangeOf(state: EditorState, n: BNode): { from: number; to: number } | null;
  parentOf(state: EditorState, n: BNode): BNode | null;
  slotOf(state: EditorState, n: BNode): Slot | null;
  /** the top-level nodes of the state */
  roots(state: EditorState): readonly BNode[];
  /** a comment that goes with a node (block mode does not reach it by itself: it is part of its node's range) */
  attached(n: BNode): boolean;
  /** is the node folded (block mode: collapsed)? What is inside a closed node is skipped by next / previous, as in block mode */
  closed(state: EditorState, n: BNode): boolean;
  /** what the folds of a state are, as one value that changes when they do (the list of visible nodes is cached by it, per tree); absent: no caching */
  foldKey?(state: EditorState): unknown;
  /** a command that cannot apply: beep (the event) and say why; absent: nothing */
  refuse?(event: SoundEvent, text: string): void;
}
export interface Sel {
  anchor: number;
  head: number;
}

const isProgram = (n: BNode | null): boolean => !n || n.kind === "program";
const lo = (s: Sel): number => Math.min(s.anchor, s.head);
const hi = (s: Sel): number => Math.max(s.anchor, s.head);
const same = (a: Sel, b: Sel): boolean =>
  a.anchor === b.anchor && a.head === b.head;

/** the node of the state, then its ancestors (not the program) */
function chain(h: MotionHost, s: EditorState, pos: number): BNode[] {
  const out: BNode[] = [];
  let n = h.nodeAt(s, pos);
  while (n && !isProgram(n)) {
    out.push(n);
    n = h.parentOf(s, n);
  }
  return out;
}

/** the sibling nodes (one slot, in order) whose ranges together are exactly [from, to), or null: the selection is not whole nodes */
export function wholeNodes(
  h: MotionHost,
  s: EditorState,
  from: number,
  to: number
): BNode[] | null {
  if (from >= to) return null;
  return wholeInSlot(h, s, from, to) ?? acrossSlots(h, s, from, to);
}
/** siblings of different slots of one owner (a function and its first arguments), selected together: the owner has its own brackets round them */
function acrossSlots(
  h: MotionHost,
  s: EditorState,
  from: number,
  to: number
): BNode[] | null {
  const run = siblingRun(h, s, { anchor: from, head: to });
  if (!run) return null;
  const out = run.list.slice(run.i, run.j + 1);
  for (let k = 1; k < out.length; k++)
    if (!joined(h, s, out[k - 1], out[k])) return null;
  return out;
}
function wholeInSlot(
  h: MotionHost,
  s: EditorState,
  from: number,
  to: number
): BNode[] | null {
  for (const at of [from, from + 1]) {
    const cands = chain(h, s, at).filter((n) => h.rangeOf(s, n)?.from === from);
    for (let c = cands.length - 1; c >= 0; c--) {
      const sl = h.slotOf(s, cands[c])?.nodes;
      if (!sl) continue;
      const i = sl.indexOf(cands[c]);
      for (let j = i; j < sl.length; j++) {
        const r = h.rangeOf(s, sl[j]);
        if (!r || r.to > to) break;
        if (r.to === to) return sl.slice(i, j + 1);
      }
    }
  }
  return null;
}

/** the nodes a motion starts from: the node at the caret, the whole nodes selected, or the innermost node around a partial selection */
function focus(h: MotionHost, s: EditorState, sel: Sel): BNode[] {
  if (lo(sel) === hi(sel)) {
    const n = h.nodeAt(s, sel.head);
    return n && !isProgram(n) ? [n] : [];
  }
  const w = wholeNodes(h, s, lo(sel), hi(sel));
  if (w) return w;
  const c = chain(h, s, lo(sel)).find((n) => {
    const r = h.rangeOf(s, n);
    return !!r && r.from <= lo(sel) && r.to >= hi(sel);
  });
  return c ? [c] : [];
}

function around(h: MotionHost, s: EditorState, ns: BNode[]): Sel | null {
  const a = ns[0] && h.rangeOf(s, ns[0]);
  const b = ns.length && h.rangeOf(s, ns[ns.length - 1]);
  return a && b ? { anchor: a.from, head: b.to } : null;
}
const nodeSel = (h: MotionHost, s: EditorState, n: BNode): Sel | null =>
  around(h, s, [n]);
const sibs = (h: MotionHost, s: EditorState, n: BNode): BNode[] =>
  (h.slotOf(s, n)?.nodes ?? []).filter((m) => m.kind !== "error");

/** a caret in no node (between top-level forms): the roots either side of it */
function betweenRoots(
  h: MotionHost,
  s: EditorState,
  sel: Sel,
  dir: 1 | -1
): Sel | null {
  if (lo(sel) !== hi(sel) || focus(h, s, sel).length) return null;
  const rs = h.roots(s);
  const at = (dir === 1 ? rs : Array.from(rs).reverse()).find((n) => {
    const r = h.rangeOf(s, n);
    return !!r && (dir === 1 ? r.from >= sel.head : r.to <= sel.head);
  });
  return at ? nodeSel(h, s, at) : null;
}

/* ---- tree order: the order of block mode's Down / Up (pre-order over the nodes, skipping what is inside a closed node) */

interface Entry {
  node: BNode;
  from: number;
  to: number;
}
/**
 * The nodes the keyboard reaches, in document pre-order: block mode's rule (`nextBlock` in interact.ts): no error or program node, no
 * comment that goes with a node, nothing inside a closed (folded) node. A node of the very same range as the one before it (a wrapper and
 * its only child) is one node to the eye and is listed once, as the outer one.
 */
export function visibleNodes(h: MotionHost, s: EditorState): Entry[] {
  // stage D: a key press that only moves the selection leaves the tree and the folds as they were; 30 ms a press on 3000 lines before
  const roots = h.roots(s);
  const key = h.foldKey?.(s);
  const hit = key === undefined ? undefined : listCache.get(roots);
  if (hit && hit.key === key && hit.doc === s.doc) return hit.list;
  const out = build(h, s);
  if (key !== undefined) listCache.set(roots, { key, doc: s.doc, list: out });
  return out;
}
const listCache = new WeakMap<
  readonly BNode[],
  { key: unknown; doc: unknown; list: Entry[] }
>();
function build(h: MotionHost, s: EditorState): Entry[] {
  const out: Entry[] = [];
  const go = (n: BNode): void => {
    const r = h.rangeOf(s, n);
    if (r && n.kind !== "error" && n.kind !== "program" && !h.attached(n)) {
      const l = out[out.length - 1];
      if (!l || l.from !== r.from || l.to !== r.to)
        out.push({ node: n, from: r.from, to: r.to });
    }
    if (!h.closed(s, n)) for (const sl of n.slots) sl.nodes.forEach(go);
  };
  h.roots(s).forEach(go);
  return out;
}
const asSel = (e: Entry | undefined): Sel | null =>
  e ? { anchor: e.from, head: e.to } : null;
/** the next node in tree order after the focused one (a caret in no node: the first node at or after it) */
export function nextNode(h: MotionHost, s: EditorState, sel: Sel): Sel | null {
  const order = visibleNodes(h, s);
  const f = focus(h, s, sel);
  const r = f.length ? h.rangeOf(s, f[f.length - 1]) : null;
  if (!f.length) return asSel(order.find((e) => e.from >= hi(sel)));
  return r
    ? asSel(
        order.find((e) => e.from > r.from || (e.from === r.from && e.to < r.to))
      )
    : null;
}
/** the previous node in tree order (the last of the node before it, drilled down, or the parent: block mode's Up) */
export function previousNode(
  h: MotionHost,
  s: EditorState,
  sel: Sel
): Sel | null {
  const order = visibleNodes(h, s);
  const f = focus(h, s, sel);
  const r = f.length ? h.rangeOf(s, f[0]) : null;
  let found: Entry | undefined;
  for (const e of order) {
    const before = f.length
      ? !!r && (e.from < r.from || (e.from === r.from && e.to > r.to))
      : e.from < lo(sel);
    if (!before) break;
    found = e;
  }
  return asSel(found);
}
/** the first node of the document */
export function firstNode(h: MotionHost, s: EditorState): Sel | null {
  return asSel(visibleNodes(h, s)[0]);
}
/** the last visible node of the document */
export function lastNode(h: MotionHost, s: EditorState): Sel | null {
  const o = visibleNodes(h, s);
  return asSel(o[o.length - 1]);
}

/* ---- siblings (kept, not bound to a key: the keys are the tree-order ones above) */

export function nextSibling(
  h: MotionHost,
  s: EditorState,
  sel: Sel
): Sel | null {
  const f = focus(h, s, sel);
  if (!f.length) return betweenRoots(h, s, sel, 1);
  const n = f[f.length - 1];
  const sl = sibs(h, s, n);
  const i = sl.indexOf(n);
  return i >= 0 && i + 1 < sl.length ? nodeSel(h, s, sl[i + 1]) : null;
}
export function previousSibling(
  h: MotionHost,
  s: EditorState,
  sel: Sel
): Sel | null {
  const f = focus(h, s, sel);
  if (!f.length) return betweenRoots(h, s, sel, -1);
  const sl = sibs(h, s, f[0]);
  const i = sl.indexOf(f[0]);
  return i > 0 ? nodeSel(h, s, sl[i - 1]) : null;
}
/** nodes of the same range look like one node (a wrapper and its only child), so into goes to the first child that is smaller */
export function firstChild(
  h: MotionHost,
  s: EditorState,
  sel: Sel
): Sel | null {
  const n = focus(h, s, sel)[0];
  const same0 = (m: BNode): boolean => {
    const r = h.rangeOf(s, m);
    return !!r && r.from === lo(sel) && r.to === hi(sel);
  };
  const down = (m: BNode): Sel | null => {
    for (const sl of m.slots)
      for (const c of sl.nodes) {
        if (c.kind === "error") continue;
        if (!same0(c)) return nodeSel(h, s, c);
        const d = down(c);
        if (d) return d;
      }
    return null;
  };
  return n ? down(n) : null;
}
/** out to the nearest ancestor whose range is larger (an ancestor of the same range is the same node to the eye) */
export function parent(h: MotionHost, s: EditorState, sel: Sel): Sel | null {
  const n = focus(h, s, sel)[0];
  let p = n && h.parentOf(s, n);
  while (p && !isProgram(p)) {
    const r = h.rangeOf(s, p);
    if (r && (r.from < lo(sel) || r.to > hi(sel)))
      return { anchor: r.from, head: r.to };
    p = h.parentOf(s, p);
  }
  return null;
}
export function firstSibling(
  h: MotionHost,
  s: EditorState,
  sel: Sel
): Sel | null {
  const n = focus(h, s, sel)[0];
  return n ? nodeSel(h, s, sibs(h, s, n)[0] ?? n) : null;
}
export function lastSibling(
  h: MotionHost,
  s: EditorState,
  sel: Sel
): Sel | null {
  const n = focus(h, s, sel)[0];
  const sl = n ? sibs(h, s, n) : [];
  return n ? nodeSel(h, s, sl[sl.length - 1] ?? n) : null;
}
/** the node at the caret, or (a partial selection) the innermost node around it; nothing when the selection already is whole nodes */
export function selectNode(
  h: MotionHost,
  s: EditorState,
  sel: Sel
): Sel | null {
  if (lo(sel) !== hi(sel) && wholeNodes(h, s, lo(sel), hi(sel))) return null;
  const n = focus(h, s, sel)[0];
  const r = n && nodeSel(h, s, n);
  return r && !same(r, sel) ? r : null;
}
/** the smallest node range strictly around the selection (a caret: the node at it); null at the top */
export function grow(h: MotionHost, s: EditorState, sel: Sel): Sel | null {
  if (lo(sel) === hi(sel)) return selectNode(h, s, sel);
  for (const n of chain(h, s, lo(sel))) {
    const r = h.rangeOf(s, n);
    if (
      r &&
      r.from <= lo(sel) &&
      r.to >= hi(sel) &&
      (r.from < lo(sel) || r.to > hi(sel))
    )
      return { anchor: r.from, head: r.to };
  }
  return null;
}
/* ---- siblings across slots (extend, select siblings) */

/** why the last motion that returned null did, when it knows better than the command's general words (read once by the command) */
let why: string | null = null;
const no = (text: string): null => {
  why = text;
  return null;
};

/** the outermost ancestor-or-self of the very same range (a wrapper and its only child are one node to the eye) */
function outermost(h: MotionHost, s: EditorState, n: BNode): BNode {
  const r = h.rangeOf(s, n);
  let m = n;
  for (;;) {
    const p = h.parentOf(s, m);
    if (!p || isProgram(p) || !r) return m;
    const pr = h.rangeOf(s, p);
    if (!pr || pr.from !== r.from || pr.to !== r.to) return m;
    m = p;
  }
}
/** the siblings the eye sees: all the children of the owner, across its slots (function and arguments, name, parameters and body), in text order; the roots at the top */
function siblingsAcross(h: MotionHost, s: EditorState, n: BNode): BNode[] {
  const top = outermost(h, s, n);
  const p = h.parentOf(s, top);
  const all =
    p && !isProgram(p) ? p.slots.flatMap((sl) => sl.nodes) : sibs(h, s, top);
  return all
    .filter((m) => m.kind !== "error" && !h.attached(m) && h.rangeOf(s, m))
    .sort(
      (x, y) => (h.rangeOf(s, x)?.from ?? 0) - (h.rangeOf(s, y)?.from ?? 0)
    );
}
/** one selection: the siblings (across slots) that it is exactly, as indices i..j of `list`; null when it is not whole siblings */
function siblingRun(
  h: MotionHost,
  s: EditorState,
  sel: Sel
): { list: BNode[]; i: number; j: number } | null {
  if (lo(sel) === hi(sel)) return null;
  for (const at of [lo(sel), lo(sel) + 1])
    for (const c of chain(h, s, at)) {
      if (h.rangeOf(s, c)?.from !== lo(sel)) continue;
      const list = siblingsAcross(h, s, c);
      const i = list.findIndex((m) => h.rangeOf(s, m)?.from === lo(sel));
      const j = list.findIndex((m) => h.rangeOf(s, m)?.to === hi(sel));
      if (i >= 0 && j >= i) return { list, i, j };
    }
  return null;
}
/** can two neighbouring siblings be selected together: no bracket between them (`square x) (* x x)` would be half a form) */
function joined(h: MotionHost, s: EditorState, a: BNode, b: BNode): boolean {
  const ra = h.rangeOf(s, a);
  const rb = h.rangeOf(s, b);
  return !!ra && !!rb && !/[()[\]{}]/.test(s.sliceDoc(ra.to, rb.from));
}
/** what a command needs from a caret or a partial selection: the node first (the same selection is `null`: say what is wanted) */
function startRun(
  h: MotionHost,
  s: EditorState,
  sel: Sel,
  dir: 1 | -1
): { sel: Sel | null; run: ReturnType<typeof siblingRun> } {
  const run = siblingRun(h, s, sel);
  if (run) return { sel: null, run };
  if (lo(sel) === hi(sel) && !focus(h, s, sel).length) {
    // a caret between top-level forms: the next / previous one
    return { sel: betweenRoots(h, s, sel, dir), run: null };
  }
  return { sel: selectNode(h, s, sel), run: null };
}

/** the selected siblings plus the next one (the end moves); a caret or a partial selection first takes the node */
export function extendNext(
  h: MotionHost,
  s: EditorState,
  sel: Sel
): Sel | null {
  const { sel: first, run } = startRun(h, s, sel, 1);
  if (!run)
    return (
      first ??
      no(
        lo(sel) === hi(sel) && !focus(h, s, sel).length
          ? "No next node after the caret"
          : "Nothing to select here"
      )
    );
  const { list, i, j } = run;
  if (list.length === 1)
    return no("No next sibling: this node is the only one here");
  if (j + 1 >= list.length) return no("No next sibling: this is the last one");
  if (!joined(h, s, list[j], list[j + 1]))
    return no(
      "No next sibling inside these brackets: the next one is past the closing bracket"
    );
  return around(h, s, [list[i], list[j + 1]]);
}
/** the selected siblings plus the previous one (the start moves) */
export function extendPrevious(
  h: MotionHost,
  s: EditorState,
  sel: Sel
): Sel | null {
  const { sel: first, run } = startRun(h, s, sel, -1);
  if (!run)
    return (
      first ??
      no(
        lo(sel) === hi(sel) && !focus(h, s, sel).length
          ? "No previous node before the caret"
          : "Nothing to select here"
      )
    );
  const { list, i, j } = run;
  if (list.length === 1)
    return no("No previous sibling: this node is the only one here");
  if (i === 0) return no("No previous sibling: this is the first one");
  if (!joined(h, s, list[i - 1], list[i]))
    return no(
      "No previous sibling inside these brackets: the previous one is before the opening bracket"
    );
  return around(h, s, [list[i - 1], list[j]]);
}
/** all the siblings that can be selected together with the focused node (those between the same brackets) */
export function selectSiblings(
  h: MotionHost,
  s: EditorState,
  sel: Sel
): Sel | null {
  let run = siblingRun(h, s, sel);
  if (!run) {
    const n = focus(h, s, sel)[0];
    if (!n) {
      // a caret between top-level forms: all of them
      const rs = h.roots(s).filter((m) => m.kind !== "error" && !h.attached(m));
      if (lo(sel) === hi(sel) && rs.length)
        return around(h, s, [rs[0], rs[rs.length - 1]]);
      return no("No node here: put the caret in a node first");
    }
    const list = siblingsAcross(h, s, n);
    const i = list.indexOf(outermost(h, s, n));
    run = { list, i, j: i };
    if (i < 0) return no("Nothing to select here");
  }
  const { list, i, j } = run;
  let a = i;
  let b = j;
  while (a > 0 && joined(h, s, list[a - 1], list[a])) a--;
  while (b + 1 < list.length && joined(h, s, list[b], list[b + 1])) b++;
  if (list.length === 1)
    return no("No siblings: this node is the only one here");
  const r = around(h, s, [list[a], list[b]]);
  if (r && !same(r, sel)) return r;
  return no(
    a === b
      ? "No siblings inside these brackets: this node is the only one here"
      : "The siblings are selected already"
  );
}

/** the sibling motions of stage C as first built: pure functions, UNBOUND (no key) since the keys follow block mode's tree order */
export const SIBLING_MOTIONS = {
  next: nextSibling,
  previous: previousSibling,
  first: firstSibling,
  last: lastSibling,
};

/** the pure motions by command id (grow and shrink also touch the history, below) */
export const MOTIONS: Record<
  Exclude<StructuredCommand, "shrink">,
  (h: MotionHost, s: EditorState, sel: Sel) => Sel | null
> = {
  next: nextNode,
  previous: previousNode,
  expandOrChild: firstChild,
  collapseOrParent: parent,
  first: (h, s) => firstNode(h, s),
  last: (h, s) => lastNode(h, s),
  toggleSelection: selectNode,
  grow,
  extendNext,
  extendPrevious,
  selectSiblings,
};

/** the selections grow came from (shrink restores the last exactly), valid while the selection is what the last grow / shrink left and the text is unchanged */
interface History {
  stack: Sel[];
  at: Sel | null;
}
const pushed = StateEffect.define<{ prev: Sel; next: Sel }>();
const popped = StateEffect.define<Sel>();
export const historyField = StateField.define<History>({
  create: () => ({ stack: [], at: null }),
  update(v, tr) {
    for (const e of tr.effects) {
      if (e.is(pushed))
        return { stack: [...v.stack, e.value.prev], at: e.value.next };
      if (e.is(popped)) return { stack: v.stack.slice(0, -1), at: e.value };
    }
    if (!v.stack.length) return v;
    const m = tr.state.selection.main;
    if (
      tr.docChanged ||
      (v.at && !same(v.at, { anchor: m.anchor, head: m.head }))
    )
      return { stack: [], at: null };
    return v;
  },
});

const selOf = (view: EditorView): Sel => {
  const m = view.state.selection.main;
  return { anchor: m.anchor, head: m.head };
};
const apply = (
  view: EditorView,
  sel: Sel,
  effect?: StateEffect<unknown>
): void =>
  view.dispatch({
    selection: EditorSelection.single(sel.anchor, sel.head),
    scrollIntoView: true,
    effects: effect ? [effect] : [],
  });

/** what a motion that cannot apply says (the sound event of block mode's same refusal, and the words) */
const REFUSALS: Record<StructuredCommand, [SoundEvent, string]> = {
  next: ["no-next", "No next node"],
  previous: ["no-previous", "No previous node"],
  expandOrChild: ["no-child", "No child"],
  collapseOrParent: ["no-parent", "No parent"],
  first: ["no-previous", "Already at the first node"],
  last: ["no-next", "Already at the last node"],
  toggleSelection: [
    "select-refused",
    "No node to select here, or it is selected already",
  ],
  grow: ["no-parent", "Nothing larger to select"],
  shrink: ["no-previous", "Nothing to shrink back to"],
  extendNext: ["no-next", "No next sibling to add"],
  extendPrevious: ["no-previous", "No previous sibling to add"],
  selectSiblings: ["select-refused", "The siblings are selected already"],
};

/** the commands, as CodeMirror commands (true when the selection moved) */
export function motionCommands(
  h: MotionHost
): Record<StructuredCommand, (v: EditorView) => boolean> {
  const out = {} as Record<StructuredCommand, (v: EditorView) => boolean>;
  for (const [id, f] of Object.entries(MOTIONS)) {
    out[id as StructuredCommand] = (view) => {
      const prev = selOf(view);
      why = null;
      const next = f(h, view.state, prev);
      if (!next || same(next, prev)) {
        // (an edge of the tree, or nothing to do: the key is still ours, and it says so)
        const [ev, text] = REFUSALS[id as StructuredCommand];
        h.refuse?.(ev, why ?? text);
        why = null;
        return true;
      }
      apply(view, next, id === "grow" ? pushed.of({ prev, next }) : undefined);
      return true;
    };
  }
  out.shrink = (view) => {
    const v = view.state.field(historyField);
    const to = v.stack[v.stack.length - 1];
    if (to) apply(view, to, popped.of(to));
    else h.refuse?.("no-previous", REFUSALS.shrink[1]);
    return true;
  };
  return out;
}

/**
 * the extension: the history field and the keys of `DEFAULT_KEYS` (the chord of the platform), matched on `code` as well as `key` (a Mac's
 * Option changes `key`: Option-= is a different character) by a keydown handler before the keymaps
 */
export function structuredMotion(h: MotionHost, mac: boolean): Extension {
  const cmds = motionCommands(h);
  return [
    historyField,
    Prec.high(
      EditorView.domEventHandlers({
        keydown(e, view) {
          for (const k of DEFAULT_KEYS) {
            if (!chordMatches(mac ? k.mac : k.other, e)) continue;
            const cmd = cmds[k.command as StructuredCommand];
            if (!cmd) continue; // (an edit: structured-edit.ts has it)
            e.preventDefault();
            cmd(view);
            return true;
          }
          return false;
        },
      })
    ),
  ];
}
