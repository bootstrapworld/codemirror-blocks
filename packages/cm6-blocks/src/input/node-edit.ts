/*
 * Stage E of doc/experiments/cm6-plain-mode.md: what block mode and structured mode share of the structural edits (delete, cut, copy, paste).
 * The decisions (which text changes, with what spacing, how comments, separators and holes are handled) are the editor's own `removeNodes`,
 * `copyTexts`, `replaceWithTexts`, `pasteTexts` and `pasteText`; these functions are the few lines around them that both modes call. What
 * stays mode-specific is what happens afterwards (block mode focuses a block, structured mode selects a node or puts the caret there).
 */
import { trialState } from "../editor/language-skips";
import type { EditorInternals } from "../editor/internals";
import type { SoundEvent } from "../feedback/sound";
import type { BNode, Slot, TextChange } from "../model/types";
import type { BlockTable } from "../language/lezer";
import { outermost, siblingsAcross, type EyeHost } from "./eye-siblings";

const OPERATOR_NOT_MOVED =
  "Cannot move: an operator stays between its operands";
const READ_DIFFERENTLY = "Cannot move there: the code would read differently";
const NOT_SEPARATED = "Cannot move: the two are not separated";
const NO_BLOCK = "That would leave part of the program in no block";
/** what is said when blocks may not be deleted or cut, and when they may not be dragged away: by the reason (`whyStays`, `planDelete`) */
export const STAYS = {
  operator: {
    delete: "Cannot delete: an operator stays between its operands",
    move: OPERATOR_NOT_MOVED,
  },
  name: {
    delete:
      "Cannot delete: this name says how the rest of its element is read; edit it, or delete the whole element",
    move: "Cannot move: this name says how the rest of its element is read",
  },
  words: { delete: NO_BLOCK, move: NO_BLOCK },
};

/** a beep for `event`, and why blocks may not be deleted */
export function refuseDelete(
  ed: Pick<EditorInternals, "sound" | "say">,
  why: keyof typeof STAYS,
  event: SoundEvent
): void {
  ed.sound("beep", event);
  ed.say(STAYS[why].delete);
}

/** a beep, and why blocks may not be moved: it would take words out of the blocks, or make other words of them */
export function refuseMove(
  ed: Pick<EditorInternals, "sound" | "say">,
  why: "words" | "read" = "words"
): void {
  ed.sound("beep", "drop-refused");
  ed.say(why === "words" ? NO_BLOCK : READ_DIFFERENTLY);
}

/**
 * Take `nodes` out for the user (with their comments: a cut, or a drop on the trash can). It is worked out first: where they have to stay, that is
 * said and nothing changes, neither the text nor the selection, and `first` (what is said, what goes on the clipboard) is not run.
 */
export function takeOut(
  ed: EditorInternals,
  nodes: BNode[],
  withComments: boolean,
  event: SoundEvent,
  first?: () => void
): void {
  const go = ed.whyStays(nodes) ?? ed.planDelete(nodes, withComments);
  if (typeof go === "string") return refuseDelete(ed, go, event);
  first?.();
  ed.clearSelection();
  go();
}

/** Delete: say what goes, clear the block selection, remove the nodes (comments that go with them stay, as in the old editor) */
export function deleteNodes(
  ed: EditorInternals,
  nodes: BNode[],
  event: SoundEvent
): void {
  const what = nodes.map((x) => ed.language.describe(x)).join(ed.msg.and);
  takeOut(ed, nodes, false, event, () => ed.say(ed.msg.deleted(what)));
}

/** Copy (or the copy half of a cut): the clipboard items, one per node (with its comment), and what is said */
export function copyNodes(
  ed: EditorInternals,
  nodes: BNode[],
  cut: boolean
): string[] {
  const items = ed.copyTexts(nodes);
  const what = nodes.map((n) => ed.language.describe(n)).join(ed.msg.and);
  ed.say(cut ? ed.msg.cut(what) : ed.msg.copied(what));
  return items;
}

/**
 * Paste `items` at `anchor`: over it (and through `through`, the last of the selected siblings) when `over`, else after (or `before`) it;
 * several items go in as separate elements of one list. Throws when there is nowhere for them to go.
 */
export function placeTexts(
  ed: EditorInternals,
  anchor: BNode,
  items: string[],
  before: boolean,
  over: boolean,
  through?: BNode
): void {
  if (over) ed.replaceWithTexts(anchor, items, through);
  else if (items.length > 1) ed.pasteTexts(anchor, items, before);
  else ed.pasteText(anchor, items[0], before);
}

/** what the move needs to know about the nodes, from whichever tree the mode reads (block mode's nodes carry their ranges, structured mode's are asked) */
export interface MoveInfo {
  slotOf(n: BNode): Slot | null;
  attached(n: BNode): boolean;
  /** `n` and the blocks of its list that are pieces of one word with it (glued.ts) */
  wordOf(n: BNode): BNode[];
  isWhole(n: BNode): boolean;
  isClear(slot: Slot, index: number): boolean;
  range(n: BNode): { from: number; to: number } | null;
  /** the text between two offsets */
  between(from: number, to: number): string;
  /** the tree as the eye sees it (eye-siblings.ts): what a move's neighbours are */
  eye: EyeHost;
  /** a statement list with no brackets of its own (`isOpenBody`): where it ends is said only by the word that comes after it */
  openBody(n: BNode): boolean;
}

/** whether `table` reads `n` as a statement list with no brackets of its own (Pyret's bodies) */
export const isOpenBody = (table: BlockTable, n: BNode): boolean =>
  n.kind === "body" && !!table.nodes[n.rowKey ?? ""]?.openList;

/**
 * The units of a slot: a node with the comments that go with it (a comment on a line of its own above it, one after it on its line).
 * Moving a node moves its units' neighbours over whole units, so a comment is never parted from its node.
 */
function units(
  info: MoveInfo,
  nodes: readonly BNode[]
): { start: number; end: number }[] {
  const out: { start: number; end: number }[] = [];
  let pending: number | null = null;
  nodes.forEach((n, i) => {
    if (info.attached(n)) {
      const prev = out[out.length - 1];
      const pr = prev ? info.range(nodes[prev.end]) : null;
      const r = info.range(n);
      if (
        prev &&
        pr &&
        r &&
        prev.end === i - 1 &&
        pr.to <= r.from &&
        !info.between(pr.to, r.from).includes("\n")
      )
        prev.end = i; // (after its node on its line)
      else if (pending === null) pending = i; // (above its node)
      return;
    }
    // (a comment that goes with no block, on a line of its own right below another: one more line of a block of comments, which a move
    // hops over whole; seed 11404247)
    const before = out[out.length - 1];
    if (
      n.kind === "comment" &&
      pending === null &&
      before &&
      before.end === i - 1 &&
      nodes[before.end].kind === "comment"
    ) {
      const a = info.range(nodes[before.end]);
      const b = info.range(n);
      if (
        a &&
        b &&
        (info.between(a.to, b.from).match(/\n/g) ?? []).length === 1
      ) {
        before.end = i;
        return;
      }
    }
    // (a piece of a word that an error cuts is moved past with the rest of the word)
    const [head] = info.wordOf(n);
    const start = head === n ? i : nodes.indexOf(head);
    while (out.length && out[out.length - 1].end >= start)
      pending = Math.min(pending ?? i, out.pop()!.start);
    out.push({ start: Math.min(pending ?? i, start), end: i });
    pending = null;
  });
  return out;
}

/** where moving `nodes` (siblings of one slot) one unit up (dir -1) or down (dir 1) puts them: the target gap, or the reason it cannot be done */
export function planMove(
  info: MoveInfo,
  nodes: BNode[],
  dir: 1 | -1
): { slot: Slot; index: number } | string {
  const slot = info.slotOf(nodes[0]);
  if (!slot) return "This node cannot be moved";
  if (nodes.some((n) => info.slotOf(n) !== slot))
    return "Select siblings of one list to move them";
  if (slot.pieces || slot.kind === "one")
    return "Cannot move: this node has no siblings in its list";
  const us = units(info, slot.nodes);
  const idx = (n: BNode): number => slot.nodes.indexOf(n);
  const a = us.findIndex(
    (u) => u.start <= idx(nodes[0]) && idx(nodes[0]) <= u.end
  );
  const last = idx(nodes[nodes.length - 1]);
  const b = us.findIndex((u) => u.start <= last && last <= u.end);
  if (a < 0 || b < 0) return "This node cannot be moved";
  // (past an error that is one word with something outside the list, the `@` of `for@ x`, there is no gap)
  const toGap = (index: number): { slot: Slot; index: number } | string =>
    info.isClear(slot, index) ? { slot, index } : NOT_SEPARATED;
  if (dir < 0)
    return a > 0
      ? toGap(us[a - 1].start)
      : "Already first: nothing before it to move past";
  // (comments that go with no block, after the last block: a block is put before them, where it already is. Seed 17201345)
  const restIsComments = slot.nodes
    .slice(us[b].end + 1)
    .every((n) => n.kind === "comment" && !info.attached(n));
  return b + 1 < us.length && !restIsComments
    ? toGap(us[b + 1].end + 1)
    : "Already last: nothing after it to move past";
}

type Rng = { from: number; to: number };

/** a node's range without the white space it may own (a Python statement owns its line break): the text a swap exchanges */
function trimmed(info: MoveInfo, r: Rng): Rng {
  const t = info.between(r.from, r.to);
  const lead = t.length - t.trimStart().length;
  const body = t.trim();
  return body ? { from: r.from + lead, to: r.from + lead + body.length } : r;
}

/** a string that never closes (a triple quote to the end of the file) takes in whatever is put after it: a move past it would put the moved text inside it */
function unclosed(info: MoveInfo, r: Rng, kind: string): boolean {
  const t = info.between(r.from, r.to).trim();
  // (a lone `'` starts a string, except in Scheme, where it is the quote form `'x`)
  const m = (
    kind === "quote"
      ? /^[a-zA-Z]{0,2}(?:"""|'''|"|`)/
      : /^[a-zA-Z]{0,2}(?:"""|'''|"|'|`)/
  ).exec(t);
  if (!m) return false;
  const q = m[0].replace(/^[a-zA-Z]+/, "");
  return !(t.length >= m[0].length + q.length && t.endsWith(q));
}

const SEPARATOR = /^[\s,;()[\]{}]?$/;

/**
 * Why moving past a neighbour (the two blocks are \`a\` then \`b\` in the text, \`mid\` between them) would glue or re-lex text, or "": the two
 * must have a separator between them (\`3d-point\` is \`3\` and \`d-point\` with none: the eye sees one word), and the pair must have
 * separators on its outside, since it gets new neighbours.
 */
function unseparated(info: MoveInfo, a: Rng, b: Rng, mid: string): string {
  if (!/[\s,;()[\]{}]/.test(mid)) return NOT_SEPARATED;
  const before = a.from > 0 ? info.between(a.from - 1, a.from) : "";
  const after = info.between(b.to, b.to + 1);
  if (!SEPARATOR.test(before) || !SEPARATOR.test(after)) return NOT_SEPARATED;
  return "";
}

/** a move that swaps texts across slots: the one text change, and how far the moved nodes are from where they were */
export interface SwapPlan {
  change: TextChange;
  /** the pieces of `change.insert`, in order (the two swapped texts and what lay between them): a line break inside a piece is not a place for `;` */
  parts?: string[];
  shift: number;
}

/**
 * The block of own-line comments that the comment at `r` is part of (a run of lines that start with the same comment sign, one line break
 * between them; a blank line, a node or a comment after a node on its line ends it), as a range; null for a comment that is not on a line of
 * its own, or a kind that is not a line comment.
 */
function commentBlock(info: MoveInfo, r: Rng): Rng | null {
  const text = info.between(r.from, r.to);
  const p = text.startsWith("//")
    ? "//"
    : text[0] === ";"
      ? ";"
      : text[0] === "#"
        ? "#"
        : "";
  if (!p) return null;
  const reach = 400;
  let base = Math.max(0, r.from - reach);
  let head = info.between(base, r.from);
  const own = head.slice(head.lastIndexOf("\n") + 1);
  if (own.trim() || (!head.includes("\n") && base > 0)) return null;
  let from = r.from;
  for (;;) {
    base = Math.max(0, from - reach);
    head = info.between(base, from);
    const nl = head.lastIndexOf("\n");
    if (nl < 0) break;
    const rest = head.slice(0, nl);
    const startRel = rest.lastIndexOf("\n") + 1;
    const line = rest.slice(startRel);
    if (!line.trimStart().startsWith(p)) break;
    from = base + startRel + (line.length - line.trimStart().length);
  }
  let to = r.to;
  for (;;) {
    const tail = info.between(to, to + reach);
    const m = /^[ \t]*\n[ \t]*/.exec(tail);
    if (!m || !tail.slice(m[0].length).startsWith(p)) break;
    const line = tail.slice(m[0].length).split("\n")[0].trimEnd();
    to += m[0].length + line.length;
  }
  return { from, to };
}

/**
 * A comment block moves as one unit and its lines never change order: a move that takes some lines of a block and leaves the rest (the
 * selection covers a comment, but not all of its block) is refused. Returns the reason, or "".
 */
function splitsCommentBlock(info: MoveInfo, nodes: readonly BNode[]): string {
  const rs = nodes.map((n) => info.range(n)).filter((r): r is Rng => !!r);
  if (!rs.length) return "";
  const from = Math.min(...rs.map((r) => r.from));
  const to = Math.max(...rs.map((r) => r.to));
  for (const n of nodes) {
    const r = info.range(n);
    if (n.kind !== "comment" || !r) continue;
    const block = commentBlock(info, r);
    if (block && (block.from < from || block.to > to))
      return "Cannot move: a comment line belongs to its block; select the whole block to move it";
  }
  return "";
}

/**
 * Where moving `nodes` one place up or down puts them, by the siblings the eye sees (eye-siblings.ts: all the children of the owner, across
 * its slots, never across a bracket). Neighbours in the nodes' own slot: the target gap of `planMove` (as a drag drops them). Neighbours of
 * another slot (`x` past `*` in `(* x x)`): the two texts swap, whatever their roles (the guard refuses a result that parses worse).
 * Or the reason it cannot be done.
 */
export function planEyeMove(
  info: MoveInfo,
  asked: BNode[],
  dir: 1 | -1
): { slot: Slot; index: number } | SwapPlan | string {
  const eye = info.eye;
  // (a word that an error cuts moves whole: its other pieces come along)
  const nodes = [
    ...new Set(asked.flatMap((n) => [n, ...info.wordOf(n)])),
  ].filter((n) => n.kind !== "error" || asked.includes(n));
  const rng = (n: BNode) => info.range(n) as { from: number; to: number };
  const sorted = [...nodes].sort((a, b) => rng(a).from - rng(b).from);
  if (sorted.some((n) => !info.slotOf(n))) return "This node cannot be moved";
  const outs = sorted.map((n) => outermost(eye, n));
  const list = siblingsAcross(eye, outs[0]);
  const idx = outs.map((n) => list.indexOf(n));
  if (idx.some((i) => i < 0)) return "Select siblings of one list to move them";
  const split = splitsCommentBlock(info, sorted);
  if (split) return split;
  const i = idx[0];
  const j = idx[idx.length - 1];
  const nb = dir < 0 ? list[i - 1] : list[j + 1];
  if (!nb)
    return dir < 0
      ? "Already first: no previous sibling to move past"
      : "Already last: no next sibling to move past";
  // (an infix operator stays between its operands: `* h (f)` is another program, which Python reads without a parse error. Seed 15007531;
  // a prefix operator, `(* x x)`, is a form's head and its text swaps as the others do)
  if (
    [...outs, nb].some(
      (n) => n.kind === "operator" && eye.parentOf(n)?.kind === "binary"
    )
  )
    return OPERATOR_NOT_MOVED;
  if ([...outs, nb].some((n) => unclosed(info, rng(n), n.kind)))
    return "Cannot move: a string is not closed";
  const own = info.slotOf(sorted[0]);
  if (
    own &&
    sorted.every((n) => info.slotOf(n) === own) &&
    info.slotOf(nb) === own
  ) {
    const word = (n: BNode): Rng => {
      const pieces = info.wordOf(n);
      const to = rng(pieces[pieces.length - 1]).to;
      return trimmed(info, { from: rng(pieces[0]).from, to });
    };
    const a = word(sorted[0]);
    const z = word(sorted[sorted.length - 1]);
    const b = word(nb);
    const glued =
      dir < 0
        ? unseparated(info, b, z, info.between(b.to, a.from))
        : unseparated(info, a, b, info.between(z.to, b.from));
    if (glued) return glued;
    if (![...sorted, nb].every((n) => info.isWhole(n))) return NOT_SEPARATED;
    return planMove(info, sorted, dir);
  }
  // another slot: the texts swap
  // (not a body with no brackets: `else:` swapped with the statements above it still parses, with them in the other branch. Seed 51363)
  if ([...outs, nb].some((n) => info.openBody(n)))
    return "Cannot move: statements would change which part they belong to";
  if (j - i + 1 !== idx.length)
    return "Select siblings that are next to each other to move them";
  const first = trimmed(info, rng(outs[0]));
  const last = trimmed(info, rng(outs[outs.length - 1]));
  const nbr = trimmed(info, rng(nb));
  const mid =
    dir < 0
      ? info.between(nbr.to, first.from)
      : info.between(last.to, nbr.from);
  if (/[()[\]{}]/.test(mid))
    return dir < 0
      ? "Cannot move up: the previous sibling is before the opening bracket"
      : "Cannot move down: the next sibling is past the closing bracket";
  if (mid.replace(/[\s,;]/g, "")) return "Cannot move: a comment is in the way";
  const glued =
    dir < 0
      ? unseparated(info, nbr, last, mid)
      : unseparated(info, first, nbr, mid);
  if (glued) return glued;
  const mFrom = first.from;
  const mTo = last.to;
  const m = info.between(mFrom, mTo);
  const n = info.between(nbr.from, nbr.to);
  return dir < 0
    ? {
        change: { from: nbr.from, to: mTo, insert: m + mid + n },
        parts: [m, mid, n],
        shift: nbr.from - mFrom,
      }
    : {
        change: { from: mFrom, to: nbr.to, insert: n + mid + m },
        parts: [n, mid, m],
        shift: nbr.to - mTo,
      };
}

/**
 * JavaScript without semicolons: a swap may put a line that starts with `[`, `(` or a backtick after a statement, or a statement before one. The
 * `;` goes in the same change (so it is one undo step); `shift`, how far the nodes moved, grows by the `;` that is added before them.
 */
export function swapAdjusted(
  adjust: NonNullable<BlockTable["adjustChanges"]>,
  text: string,
  change: TextChange,
  shift: number,
  /** where the moved nodes started: with it, `shift` is where they END UP, `;` and all (a `;` between the two swapped statements comes before them) */
  start?: number,
  /** the pieces of `change.insert` (see `Move`): a line break inside one is not looked at, a statement that holds a `[` on its second line is one */
  parts?: string[]
): { change: TextChange; shift: number } {
  // (`adjustChanges` looks at the ends of a change: the swapped text is given to it line by line, so that a line the swap puts after another inside it
  // is looked at too: `h` + `[1]` swapped is `[1]` + `h`, and the one that follows is the one that needs it)
  const lines = parts ?? change.insert.split(/(?<=\n)/);
  const pieces = lines.map((insert, i) =>
    i === 0 ? { ...change, insert } : { from: change.to, to: change.to, insert }
  );
  const fixed = adjust(text, pieces);
  if (
    fixed.length === pieces.length &&
    fixed.every((c, i) => c.insert === pieces[i].insert)
  )
    return { change, shift };
  const from = Math.min(...fixed.map((c) => c.from));
  const to = Math.max(...fixed.map((c) => c.to));
  let out = "";
  let at = from;
  for (const c of fixed) {
    out += text.slice(at, c.from) + c.insert;
    at = c.to;
  }
  out += text.slice(at, to);
  if (start !== undefined) {
    // the same region with no `;` added, and where the nodes start in it: walk the two texts together, each extra character of the fixed one
    // that comes before that place moves the nodes on
    const plain =
      text.slice(from, change.from) + change.insert + text.slice(change.to, to);
    const place = start + shift - from;
    let i = 0;
    let j = 0;
    while (j < out.length && (i < place || out[j] !== plain[place])) {
      if (i < plain.length && out[j] === plain[i] && i < place) i++;
      j++;
    }
    return { change: { from, to, insert: out }, shift: from + j - start };
  }
  for (const c of fixed)
    if (c.from < change.from) shift += c.insert.length - (c.to - c.from);
  return { change: { from, to, insert: out }, shift };
}

/** a beep, and why blocks may not be pasted: words would be in no block */
export function refusePaste(ed: Pick<EditorInternals, "sound" | "say">): void {
  ed.sound("beep", "paste-refused");
  ed.say(NO_BLOCK);
}

/**
 * Move `nodes` one place up or down among their siblings (the ones the eye sees): the text change is the editor's `moveNodes` (drag uses it
 * too), or a swap of the two texts across slots. When it cannot, or when words would be in no block afterwards, it beeps and says why. Returns
 * null when it did not move, else `shift`: how far a swap moved the nodes (null for a move within a slot); the "Moved up" / "Moved down" and
 * what is selected or focused afterwards are the caller's.
 */
export function moveNodesBy(
  ed: EditorInternals,
  info: MoveInfo,
  nodes: BNode[],
  dir: 1 | -1
): { shift: number | null } | null {
  const target = planEyeMove(info, nodes, dir);
  if (typeof target === "string") {
    ed.sound("beep", "drop-refused");
    ed.say(target);
    return null;
  }
  if ("change" in target) {
    let change = target.change;
    let shift = target.shift;
    const adjust = ed.options.table.adjustChanges;
    if (adjust) {
      const text = ed.view.state.doc.toString();
      ({ change, shift } = swapAdjusted(
        adjust,
        text,
        change,
        shift,
        Math.min(...nodes.map((n) => info.range(n)?.from ?? Infinity)),
        target.parts
      ));
      // (the parts of one block, not two statements: where they need a `;` or `,` between or around them to be read, they are no longer that
      // block. `if (a) b(); else c();` would be `if (a); else c(); b();`, and `x += 1` would be `x; 1 +=`)
      const signs = (t: string): number => t.replace(/[^;,]/g, "").length;
      if (signs(change.insert) > signs(text.slice(change.from, change.to))) {
        refuseMove(ed, "read");
        return null;
      }
    }
    // (a swap across slots is a text change: the text read again may hold other nodes. Seed 18171, SQL: the name and the type of a column,
    // `id INTEGERIMARY KEY`, swapped, read as the name `INTEGERIMARY` and the type `KEY id`; no parse error, but what the code says changed
    // and the moved node was no node. Such a move is refused before it is made)
    const after = trialState(ed.view.state, { changes: change });
    const sh = shift;
    if (
      nodes.some((n) => {
        const r = info.range(n);
        return !!r && !ed.isNodeIn(after, r.from + sh, r.to + sh);
      })
    ) {
      refuseMove(ed, "read");
      return null;
    }
    if (ed.loosens([change])) {
      refuseMove(ed);
      return null;
    }
    ed.change(change);
    return { shift };
  }
  const { doc } = ed.view.state;
  ed.moveNodes(nodes, target, true);
  return ed.view.state.doc === doc ? null : { shift: null };
}
