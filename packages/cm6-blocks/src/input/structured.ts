/*
 * Structured mode, stage B (doc/experiments/cm6-plain-mode.md): the tree shown through a plain text view, read-only.
 * Everything here is a pure function of (state, position) built on the state-addressed queries, plus the CM6 extension that draws it:
 * the node under the caret, the brackets of its node, a breadcrumb, folds, error marks and the caret announcements.
 * It is used in structured mode ONLY (block mode draws the structure itself). Nothing here changes the document.
 */
import {
  type EditorState,
  type Extension,
  type Range,
  StateEffect,
  StateField,
} from "@codemirror/state";
import {
  Decoration,
  type DecorationSet,
  EditorView,
  GutterMarker,
  ViewPlugin,
  type ViewUpdate,
  WidgetType,
  gutter,
  keymap,
  showPanel,
} from "@codemirror/view";
import type { BNode, Slot } from "../model/types";
import { structuredMotion, type MotionHost } from "./structured-motion";

/** what the structure needs from the editor: the state-addressed queries (passed in, so this file does not import lezer-view) */
export interface Host extends MotionHost {
  /** the editor can answer (it is not still being built) */
  ready(): boolean;
  nodeAt(state: EditorState, pos: number): BNode | null;
  rangeOf(state: EditorState, n: BNode): { from: number; to: number } | null;
  parentOf(state: EditorState, n: BNode): BNode | null;
  slotOf(state: EditorState, n: BNode): Slot | null;
  /** the table's label of a node (what it is called aloud) */
  label(n: BNode): string;
  /** what a screenreader says of a node */
  describe(n: BNode): string;
  /** the parse's error ranges that touch [from, to] (range-limited) */
  errors(state: EditorState, from: number, to: number): [number, number][];
}

const OPEN = "([{";
const CLOSE = ")]}";
export const MATCH_CLASS = "cmb-struct-match";
export const NODE_CLASS = "cmb-struct-node";
export const ERROR_CLASS = "cmb-struct-error";

/** the kind of a node as the announcements compare it: its table row, or its kind */
export const kindKey = (n: BNode): string => n.rowKey ?? n.kind;

/** the node the caret is in: the innermost one holding `pos`, else the one that ends at it (the caret after a token); null in no node */
export function caretNode(
  h: Host,
  state: EditorState,
  pos: number
): BNode | null {
  const n = h.nodeAt(state, pos);
  if (n) return n;
  return pos > 0 ? h.nodeAt(state, pos - 1) : null;
}

/** the range of the node under the caret (null: none). Always the range of a real node, and it holds `pos` */
export function highlightRange(
  h: Host,
  state: EditorState,
  pos: number
): { from: number; to: number } | null {
  const n = caretNode(h, state, pos);
  return n ? h.rangeOf(state, n) : null;
}

/** the names from the program down to the node under the caret: `["program", "define", "call"]` */
export function pathLabels(h: Host, state: EditorState, pos: number): string[] {
  const out: string[] = [];
  for (let n = caretNode(h, state, pos); n; n = h.parentOf(state, n))
    out.unshift(n.kind === "program" ? "program" : h.label(n));
  if (out[0] !== "program") out.unshift("program");
  return out;
}

/** where the bracket pair of a node is: its first opener outside its children, and its last character when that closes */
function pairOf(
  h: Host,
  state: EditorState,
  n: BNode
): [number, number] | null {
  const r = h.rangeOf(state, n);
  if (!r || n.kind === "program" || r.to - r.from < 2) return null;
  const close = state.doc.sliceString(r.to - 1, r.to);
  const want = CLOSE.indexOf(close);
  if (want < 0) return null;
  const kids: { from: number; to: number }[] = [];
  for (const s of n.slots)
    for (const c of s.nodes) {
      const k = h.rangeOf(state, c);
      if (k) kids.push(k);
    }
  kids.sort((a, b) => a.from - b.from);
  // the first opener of the right kind in the text that is no child's (scanning stops at it, so a long node costs its head only)
  let at = r.from;
  const scan = (to: number): number => {
    if (at >= to) return -1;
    const text = state.doc.sliceString(at, to);
    const i = text.indexOf(OPEN[want]);
    return i < 0 ? -1 : at + i;
  };
  for (const k of kids) {
    const found = scan(Math.min(k.from, r.to - 1));
    if (found >= 0) return [found, r.to - 1];
    at = Math.max(at, k.to);
  }
  const found = scan(r.to - 1);
  return found >= 0 ? [found, r.to - 1] : null;
}

const near = (pos: number, at: number): boolean => pos === at || pos === at + 1;
/** the delimiters of the node whose opener or closer the caret is next to (before or after it): [open, close] positions of the two characters; null when it is next to none */
export function bracketPairs(
  h: Host,
  state: EditorState,
  pos: number
): [number, number] | null {
  const seen = new Set<BNode>();
  for (const at of [pos, pos - 1]) {
    if (at < 0 || at > state.doc.length) continue;
    let n = h.nodeAt(state, at);
    for (let hops = 0; n && n.kind !== "program" && hops < 40; hops++) {
      if (!seen.has(n)) {
        seen.add(n);
        const p = pairOf(h, state, n);
        if (p && (near(pos, p[0]) || near(pos, p[1]))) return p;
      }
      n = h.parentOf(state, n);
    }
  }
  return null;
}

/** how deep a node is: 1 for a top-level one */
const levelOf = (h: Host, state: EditorState, n: BNode): number => {
  let c = 0;
  for (
    let p: BNode | null = n;
    p && p.kind !== "program";
    p = h.parentOf(state, p)
  )
    c++;
  return c;
};

/**
 * What the caret announces: the node under it, as `{ key, text }` ("call, 2 of 5, at level 2"). The decision to say it is `shouldAnnounce`.
 */
export function announcement(
  h: Host,
  state: EditorState,
  pos: number,
  to: number = pos
): { key: string; text: string; node: BNode } | null {
  // a selected range reads as the node it is (a move to a parent selects the parent: the caret at its end is in its last child)
  let n = caretNode(h, state, pos);
  if (to !== pos) {
    const [a, b] = [Math.min(pos, to), Math.max(pos, to)];
    let c = h.nodeAt(state, a);
    let found: BNode | null = null;
    for (let hops = 0; c && c.kind !== "program" && hops < 200; hops++) {
      const r = h.rangeOf(state, c);
      if (r && r.from <= a && b <= r.to) {
        found = c;
        if (r.from === a && r.to === b) {
          // (the outermost of the nodes with exactly this range)
          let o = c;
          for (
            let q = h.parentOf(state, c);
            q && q.kind !== "program";
            q = h.parentOf(state, q)
          ) {
            const qr = h.rangeOf(state, q);
            if (qr && qr.from === a && qr.to === b) o = q;
            else break;
          }
          found = o;
          break;
        }
        if (r.from < a || r.to > b) break;
      }
      c = h.parentOf(state, c);
    }
    if (found) n = found;
  }
  if (!n || n.kind === "program") return null;
  const sl = h.slotOf(state, n);
  const where =
    sl && sl.nodes.length > 1
      ? `, ${sl.nodes.indexOf(n) + 1} of ${sl.nodes.length}`
      : "";
  return {
    key: kindKey(n),
    text: `${h.describe(n)}${where}, at level ${levelOf(h, state, n)}`,
    node: n,
  };
}

/**
 * The quiet rule: nothing is said while the text changes (typing), nor for a move to a node of the same kind as the last one announced;
 * a move to a node of another kind says it. `last` is the key of the last announced (or silently entered) node. A move OUT to the
 * parent (`out`) is always said, whatever its kind: a call inside a call is another call, and the reader needs to hear that.
 */
export function shouldAnnounce(
  last: string | null,
  now: { key: string } | null,
  docChanged: boolean,
  out = false
): boolean {
  return !docChanged && now !== null && (out || now.key !== last);
}

/* ---- folds */

/** the fold of the multi-line node that starts on the line holding `lineFrom`..: from the end of its first line to just inside its closer */
export function foldAtLine(
  h: Host,
  state: EditorState,
  lineStart: number
): { from: number; to: number } | null {
  const line = state.doc.lineAt(lineStart);
  const m = /\S/.exec(line.text);
  if (!m) return null;
  const first = line.from + m.index;
  let n = h.nodeAt(state, first);
  if (!n) return null;
  // the outermost node that starts there
  for (
    let p = h.parentOf(state, n);
    p && p.kind !== "program";
    p = h.parentOf(state, p)
  ) {
    const r = h.rangeOf(state, p);
    if (!r || r.from !== first) break;
    n = p;
  }
  return foldOf(h, state, n, line.to);
}
function foldOf(
  h: Host,
  state: EditorState,
  n: BNode,
  lineTo: number
): { from: number; to: number } | null {
  const r = h.rangeOf(state, n);
  if (!r || r.to <= lineTo) return null; // (one line)
  const last = state.doc.sliceString(r.to - 1, r.to);
  const to = CLOSE.includes(last) ? r.to - 1 : r.to;
  return to > lineTo ? { from: lineTo, to } : null;
}
/** the fold of the smallest multi-line node that holds `pos` (for the key) */
export function foldAround(
  h: Host,
  state: EditorState,
  pos: number
): { from: number; to: number } | null {
  for (
    let n = caretNode(h, state, pos);
    n && n.kind !== "program";
    n = h.parentOf(state, n)
  ) {
    const r = h.rangeOf(state, n);
    if (!r) break;
    const f = foldOf(h, state, n, state.doc.lineAt(r.from).to);
    if (f) return f;
  }
  return null;
}

/** the value of the folds in a state: it changes when they do */
export const foldKeyOf = (state: EditorState): unknown =>
  state.field(foldField, false) ?? null;
/** is the node folded (its own fold, the one the gutter and the keys make)? */
export function isClosed(h: Host, state: EditorState, n: BNode): boolean {
  if (!n.slots.length) return false;
  const r = h.rangeOf(state, n);
  const f = r && foldOf(h, state, n, state.doc.lineAt(r.from).to);
  const w = f && foldedAt(state, f.from);
  return !!w && w.to === f.to;
}

const foldEffect = StateEffect.define<{ from: number; to: number }>();
const unfoldEffect = StateEffect.define<{ from: number; to: number }>();
class Placeholder extends WidgetType {
  toDOM(view: EditorView): HTMLElement {
    const s = document.createElement("span");
    s.className = "cmb-struct-folded";
    s.textContent = "…";
    s.title = "Unfold";
    s.addEventListener("mousedown", (e) => {
      e.preventDefault();
      const at = view.posAtDOM(s);
      view.state.field(foldField).between(at, at, (f, t) => {
        view.dispatch({ effects: unfoldEffect.of({ from: f, to: t }) });
      });
    });
    return s;
  }
  eq(): boolean {
    return true;
  }
  ignoreEvent(): boolean {
    return true;
  }
}
const placeholder = Decoration.replace({ widget: new Placeholder() });
const foldField = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(set, tr) {
    set = set.map(tr.changes);
    for (const e of tr.effects) {
      if (e.is(foldEffect))
        set = set.update({
          add: [placeholder.range(e.value.from, e.value.to)],
        });
      else if (e.is(unfoldEffect))
        set = set.update({
          filter: (f, t) => !(f === e.value.from && t === e.value.to),
        });
    }
    return set;
  },
  provide: (f) => EditorView.decorations.from(f),
});
/** is there a fold at exactly this range? */
const foldedAt = (
  state: EditorState,
  from: number
): { from: number; to: number } | null => {
  let found: { from: number; to: number } | null = null;
  state.field(foldField, false)?.between(from, from, (f, t) => {
    if (f === from) found = { from: f, to: t };
  });
  return found;
};
const head = (view: EditorView): number => view.state.selection.main.head;

/** make (`fold`) or remove the fold at the range's start; false when there is no such range */
function foldAt(
  view: EditorView,
  f: { from: number; to: number } | null,
  fold: boolean
): boolean {
  if (!f) return false;
  const was = foldedAt(view.state, f.from);
  if (fold === !!was) return true; // (already so: the key is still ours)
  view.dispatch({ effects: (fold ? foldEffect : unfoldEffect).of(was ?? f) });
  return true;
}

/** fold (or unfold) every outermost multi-line node: walk the lines, skipping the ones inside a fold just made */
function foldEvery(h: Host, view: EditorView, fold: boolean): boolean {
  if (!h.ready()) return false;
  const st = view.state;
  const effects: StateEffect<{ from: number; to: number }>[] = [];
  let upto = -1;
  for (let i = 1; i <= st.doc.lines; i++) {
    const line = st.doc.line(i);
    if (line.from <= upto) continue;
    const f = foldAtLine(h, st, line.from);
    if (!f) continue;
    upto = f.to;
    const was = foldedAt(st, f.from);
    if (fold && !was) effects.push(foldEffect.of(f));
    else if (!fold && was) effects.push(unfoldEffect.of(was));
  }
  if (effects.length) view.dispatch({ effects });
  return true;
}

/** fold or unfold: the fold at the range if there is one, else make it. Returns whether it changed anything */
function toggleFold(
  view: EditorView,
  f: { from: number; to: number } | null
): boolean {
  if (!f) return false;
  const was = foldedAt(view.state, f.from);
  view.dispatch({ effects: (was ? unfoldEffect : foldEffect).of(was ?? f) });
  return true;
}

class FoldMarker extends GutterMarker {
  constructor(readonly open: boolean) {
    super();
  }
  eq(o: FoldMarker): boolean {
    return o.open === this.open;
  }
  toDOM(): Node {
    const s = document.createElement("span");
    s.textContent = this.open ? "▾" : "▸";
    s.title = this.open ? "Fold" : "Unfold";
    s.setAttribute("aria-hidden", "true");
    return s;
  }
}
const OPEN_MARK = new FoldMarker(true);
const SHUT_MARK = new FoldMarker(false);

/*
 * Where the fold markers are. Gutters are ordered by extension order, and the page's own fold gutter (`foldGutter()`) is placed by the
 * page, so a gutter of ours would sit wherever this extension is, and the markers would jump when the mode changes. When the page has a
 * fold gutter, ours takes its place: it is moved to its position among the other gutters, takes its width, and the page's is hidden
 * (its markers are of CodeMirror's folds, ours are of the structure's). With no fold gutter on the page ours stays where it was put.
 */
const PAGE_FOLDS = ".cm-gutter.cm-foldGutter";
const OURS = ".cm-gutter.cmb-struct-folds";
const foldSlot = ViewPlugin.fromClass(
  class {
    page: HTMLElement | null = null;
    /** the page's fold gutter's width, as last measured while it showed (it cannot be measured once hidden) */
    width = 0;
    constructor(readonly view: EditorView) {
      this.place();
    }
    update(u: ViewUpdate): void {
      // (the gutters are drawn again when the extensions change, which is what a change of mode is; and with no width yet, the editor may
      // only now have a layout)
      if (
        u.transactions.some((t) => t.reconfigured) ||
        (!this.width && (u.geometryChanged || u.docChanged || u.selectionSet))
      )
        this.place();
    }
    place(): void {
      const view = this.view;
      view.requestMeasure({
        key: this,
        read: () => {
          const ours = view.dom.querySelector<HTMLElement>(OURS);
          const page = view.dom.querySelector<HTMLElement>(PAGE_FOLDS);
          // (measured while it shows, and only then: hidden, it has no width. A width of 0 is no layout yet, not a measure)
          const width =
            page && page.style.display !== "none"
              ? page.getBoundingClientRect().width
              : 0;
          return { ours, page, width };
        },
        write: ({ ours, page, width }) => {
          if (this.page && this.page !== page) this.page.style.display = "";
          this.page = page;
          if (width > 0) this.width = width;
          if (!ours || !page) return;
          if (ours.nextSibling !== page)
            page.parentNode?.insertBefore(ours, page);
          // (the page's gutter stays until there is a width to take: two gutters for a moment, and none can be seen with no layout)
          if (!this.width) return;
          ours.style.width = `${this.width}px`;
          page.style.setProperty("display", "none", "important"); // (CodeMirror's own rule for a gutter is `!important`)
        },
      });
    }
    destroy(): void {
      if (this.page) this.page.style.display = "";
    }
  }
);

/* ---- the extension */

const theme = EditorView.baseTheme({
  ".cmb-struct-node": {
    backgroundColor: "rgba(80, 140, 255, 0.10)",
    borderRadius: "2px",
  },
  ".cmb-struct-match": {
    backgroundColor: "rgba(255, 170, 0, 0.45)",
    outline: "1px solid rgba(255, 140, 0, 0.8)",
  },
  ".cmb-struct-error": {
    textDecoration: "underline wavy red",
    textDecorationSkipInk: "none",
  },
  ".cmb-struct-folded": {
    cursor: "pointer",
    padding: "0 4px",
    border: "1px solid #999",
    borderRadius: "3px",
    color: "#555",
  },
  // (the width is the spacer's, or the page's fold gutter's when this gutter takes its place: see `foldSlot`)
  // (the box of CodeMirror's own fold marker, so that the width is the same if the page's gutter cannot be measured)
  ".cmb-struct-folds span": { padding: "0 1px" },
  ".cmb-struct-folds": { cursor: "pointer", userSelect: "none" },
  ".cmb-struct-panel": {
    padding: "2px 8px",
    fontSize: "85%",
    borderTop: "1px solid #ccc",
    position: "relative",
  },
  ".cmb-struct-live": {
    position: "absolute",
    width: "1px",
    height: "1px",
    overflow: "hidden",
    clip: "rect(0 0 0 0)",
    whiteSpace: "nowrap",
  },
});

export const ANNOUNCE_DELAY = 150;

/** the extension of the structured mode's presentation (not in block mode); `ed` is read when it first draws, as the editor does not exist yet when this is built */
export function structuredView(h: Host): Extension {
  const decorate = (view: EditorView): DecorationSet => {
    const { state } = view;
    if (!h.ready()) return Decoration.none;
    const pos = state.selection.main.head;
    const out: Range<Decoration>[] = [];
    const r = state.selection.main.empty ? highlightRange(h, state, pos) : null;
    if (r && r.to > r.from)
      out.push(Decoration.mark({ class: NODE_CLASS }).range(r.from, r.to));
    const p = state.selection.main.empty ? bracketPairs(h, state, pos) : null;
    if (p)
      for (const at of p)
        out.push(Decoration.mark({ class: MATCH_CLASS }).range(at, at + 1));
    {
      const { from, to } = view.viewport;
      const seen = new Set<string>();
      for (const [a0, b] of h.errors(state, from, to)) {
        // (a missing closer is an empty range at the end: mark the character before it)
        const a = a0 === b ? Math.max(0, a0 - 1) : a0;
        if (b > a && !seen.has(a + "-" + b)) {
          seen.add(a + "-" + b);
          out.push(Decoration.mark({ class: ERROR_CLASS }).range(a, b));
        }
      }
    }
    return Decoration.set(out, true);
  };
  const marks = ViewPlugin.fromClass(
    class {
      decorations: DecorationSet;
      constructor(view: EditorView) {
        this.decorations = decorate(view);
      }
      update(u: ViewUpdate): void {
        if (u.docChanged || u.selectionSet || u.viewportChanged)
          this.decorations = decorate(u.view);
      }
    },
    { decorations: (v) => v.decorations }
  );

  // the breadcrumb and the live region, in one panel below the editor
  const panel = showPanel.of((view) => {
    const dom = document.createElement("div");
    dom.className = "cmb-struct-panel";
    const crumb = document.createElement("div");
    crumb.className = "cmb-struct-path";
    crumb.setAttribute("role", "status");
    crumb.setAttribute("aria-live", "off");
    const live = document.createElement("div");
    live.className = "cmb-struct-live";
    live.setAttribute("role", "status");
    live.setAttribute("aria-live", "polite");
    dom.append(crumb, live);
    const showPath = (state: EditorState): void => {
      if (!h.ready()) return;
      crumb.textContent = pathLabels(h, state, state.selection.main.head).join(
        " > "
      );
    };
    showPath(view.state);
    let last: string | null =
      announcement(
        h,
        view.state,
        view.state.selection.main.anchor,
        view.state.selection.main.head
      )?.key ?? null;
    let lastNode: BNode | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    return {
      dom,
      update(u: ViewUpdate) {
        if (!u.docChanged && !u.selectionSet) return;
        showPath(u.state);
        const pos = u.state.selection.main.head;
        if (u.docChanged) {
          // typing is quiet: no announcement, and the node the caret ends in is the new "last"
          if (timer) clearTimeout(timer);
          timer = undefined;
          const a = announcement(
            h,
            u.state,
            u.state.selection.main.anchor,
            pos
          );
          last = a?.key ?? null;
          lastNode = a?.node ?? null;
          return;
        }
        if (timer) clearTimeout(timer);
        timer = setTimeout(() => {
          timer = undefined;
          const now = announcement(
            h,
            view.state,
            view.state.selection.main.anchor,
            view.state.selection.main.head
          );
          // (the node the caret came from is inside the one it is in now: a move out, to a parent)
          let out = false;
          if (now && lastNode && now.node !== lastNode)
            for (
              let p: BNode | null = h.parentOf(view.state, lastNode);
              p && !out;
              p = h.parentOf(view.state, p)
            )
              out = p === now.node;
          if (shouldAnnounce(last, now, false, out) && now) {
            live.textContent = "";
            live.textContent = now.text;
          }
          last = now?.key ?? last;
          lastNode = now?.node ?? lastNode;
        }, ANNOUNCE_DELAY);
      },
      destroy() {
        if (timer) clearTimeout(timer);
      },
      bottom: true,
    };
  });

  const folds = gutter({
    class: "cmb-struct-folds",
    lineMarker(view, line) {
      if (!h.ready() || !foldAtLine(h, view.state, line.from)) return null;
      return foldedAt(view.state, line.to) ? SHUT_MARK : OPEN_MARK;
    },
    lineMarkerChange: (u) =>
      u.docChanged ||
      u.viewportChanged ||
      u.transactions.some((t) =>
        t.effects.some((e) => e.is(foldEffect) || e.is(unfoldEffect))
      ),
    domEventHandlers: {
      mousedown(view, line) {
        return toggleFold(view, foldAtLine(h, view.state, line.from));
      },
    },
    initialSpacer: () => OPEN_MARK,
  });

  return [
    foldSlot,
    structuredMotion(
      h,
      typeof navigator !== "undefined" &&
        /Mac|iPhone|iPad/.test(navigator.platform || "")
    ),
    theme,
    foldField,
    marks,
    panel,
    folds,
    // CodeMirror's own fold keys (foldKeymap), shared with block mode: fold / unfold the node around the caret, fold / unfold all.
    // "All" means every outermost multi-line node (the nested ones fold with them)
    keymap.of([
      {
        key: "Ctrl-Shift-[",
        mac: "Cmd-Alt-[",
        run: (view) =>
          foldAt(view, foldAround(h, view.state, head(view)), true),
      },
      {
        key: "Ctrl-Shift-]",
        mac: "Cmd-Alt-]",
        run: (view) =>
          foldAt(view, foldAround(h, view.state, head(view)), false),
      },
      {
        key: "Ctrl-Alt-[",
        run: (view) => foldEvery(h, view, true),
      },
      {
        key: "Ctrl-Alt-]",
        run: (view) => foldEvery(h, view, false),
      },
    ]),
  ];
}
