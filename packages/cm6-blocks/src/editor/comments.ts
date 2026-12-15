import type { Parser } from "@lezer/common";
import type { BlockTable } from "../language/lezer";
import type { BNode, Slot, TextChange } from "../model/types";

/** what the comment rules read from the editor */
export interface CommentHost {
  table: BlockTable;
  parser: Parser;
  /** the text of the document now */
  text(): string;
  /** the parent and the slot of a node in the state the view holds */
  parentOf(n: BNode): BNode | null;
  slotOf(n: BNode): Slot | null;
}

/** which block each comment goes with, and the comments of a block: the editor's one source for that */
export function createComments(host: CommentHost) {
  const { table, parser } = host;
  const curText = host.text;
  const parentOfN = host.parentOf;
  const slotOfN = host.slotOf;
  /**
   * The comment that goes with a block: a comment block that is the sibling directly above it (only a line break and indentation between,
   * and that comment is not the trailing comment of the block before it), or one on the same line after it. Comments stay blocks of their own.
   */
  const commentNames = new Set(
    Object.entries(table.nodes)
      .filter(([, r]) => r.kind === "comment")
      .map(([k]) => k)
  );
  const SIGNS = [
    table.lineComment ?? "",
    "#|",
    "/*",
    table.syntax?.blockComment?.[0] ?? "",
  ].filter(Boolean);
  /**
   * Comments inside a block whose slots are all "one" (a Scheme `define`) are not blocks (there is no list to hold them): they are read from
   * the owner's text (the parser, run on that text alone, finds the comments; those inside a child are the child's) and stand for the
   * comment of the child next to them. They are made up (no id, no slot), and cached while the owner's text is the same.
   */
  const strays = new WeakMap<
    BNode,
    { src: string; at: number; list: BNode[] }
  >();
  const allOne = (o: BNode): boolean =>
    o.kind !== "program" &&
    o.slots.length > 0 &&
    o.slots.every((s) => s.kind === "one" && !s.pieces);
  const strayComments = (owner: BNode): BNode[] => {
    if (!allOne(owner)) return [];
    const src = curText().slice(owner.from, owner.to);
    if (!SIGNS.some((g) => src.includes(g))) return [];
    const have = strays.get(owner);
    if (have && have.src === src && have.at === owner.from) return have.list;
    const kids = owner.slots.flatMap((s) => s.nodes);
    const list: BNode[] = [];
    parser.parse(src).iterate({
      enter(n) {
        if (!commentNames.has(n.name)) return;
        const a = n.from + owner.from;
        const b = n.to + owner.from;
        if (kids.some((k) => k.from <= a && b <= k.to)) return;
        list.push({
          id: -1,
          kind: "comment",
          from: a,
          to: b,
          parent: owner,
          slot: null,
          slots: [],
          value: curText().slice(a, b),
        });
      },
    });
    strays.set(owner, { src, at: owner.from, list });
    return list;
  };
  /** the text change that removes a stray comment: it, and the line break and indentation after it (or the spaces before it) */
  const strayRemoval = (n: BNode): TextChange => {
    const after = /^[ \t]*\r?\n[ \t]*/.exec(curText().slice(n.to, n.to + 400));
    let from = n.from;
    if (!after) while (from > 0 && /[ \t]/.test(curText()[from - 1])) from--;
    return { from, to: n.to + (after ? after[0].length : 0), insert: "" };
  };
  /** does this block have a comment of the kind above in its own text (the renderer repaints the children of such a block after an edit)? */
  const hasStrays = (o: BNode): boolean => strayComments(o).length > 0;
  /** the siblings of a block or comment, in order (the made-up comments of an all-"one" owner among them) */
  const sibsOf = (n: BNode): BNode[] | null => {
    const owner = parentOfN(n);
    if (owner && allOne(owner)) {
      const st = strayComments(owner);
      if (!st.length) return null;
      return [...owner.slots.flatMap((s) => s.nodes), ...st].sort(
        (a, b) => a.from - b.from
      );
    }
    return slotOfN(n) ? slotOfN(n)!.nodes : null;
  };
  const trailing = (a: BNode | undefined, c: BNode): boolean =>
    !!a &&
    a.kind !== "comment" &&
    /^[ \t,]*$/.test(curText().slice(a.to, c.from)) &&
    // (a Python statement owns its line break: a comment right after it is on the next line, not its)
    !curText().slice(a.from, a.to).endsWith("\n");
  /**
   * The ONE place that says which block a comment goes with (everything else asks `ownerOf` / `commentsOf`): the generic rule is the block
   * before it when the comment is after that block on its line, else the block directly after it (only a line break and indentation between).
   */
  const ownerOf = (c: BNode): BNode | null => {
    if (c.kind !== "comment") return null;
    const sibs = sibsOf(c);
    if (!sibs) return null;
    const j = sibs.indexOf(c);
    const ok = (x: BNode | undefined): x is BNode =>
      !!x && x.kind !== "comment" && x.kind !== "error" && !!slotOfN(x);
    const prev = sibs[j - 1];
    const next = sibs[j + 1];
    if (table.attach) {
      const r = table.attach({
        comment: c,
        before: ok(prev) ? prev : null,
        after: ok(next) ? next : null,
        siblings: sibs,
        text: {
          length: curText().length,
          slice: (a, b) => curText().slice(a, b),
        },
      });
      if (r === null) return null;
      // (the language is given the nodes read only: what it hands back is one of them)
      const own = r as BNode | "default";
      if (own !== "default") return ok(own) && sibs.includes(own) ? own : null;
    }
    if (ok(prev) && trailing(prev, c)) return prev;
    if (
      ok(next) &&
      /^[ \t]*\r?\n[ \t]*$/.test(curText().slice(c.to, next.from))
    )
      return next;
    return null;
  };
  /** the comments that go with a block, in text order (the one above it, then the one after it on its line) */
  const commentsOf = (n: BNode): BNode[] => {
    if (!slotOfN(n) || n.kind === "comment" || n.kind === "error") return [];
    const sibs = sibsOf(n);
    if (!sibs) return [];
    const i = sibs.indexOf(n);
    // (a rule may attach a comment to a block that is not next to it: every comment of the list is asked)
    const near = table.attach ? sibs : [sibs[i - 1], sibs[i + 1]];
    return near.filter((c) => c && c.kind === "comment" && ownerOf(c) === n);
  };
  /** the first of them (the one a block shows and edits) */
  const commentOf = (n: BNode): BNode | null => commentsOf(n)[0] ?? null;
  /** the last node of a block and its comments, not counting a comment after the block on its line (a paste goes before that) */
  const tailOf = (n: BNode): BNode => {
    const ns = groupOf(n).nodes.filter(
      (c) => c === n || curText().slice(n.to, c.from).includes("\n")
    );
    return ns[ns.length - 1];
  };
  /** a block with the comments that go with it (those in a list: made-up ones are in its text already): the text range and the nodes */
  const groupOf = (n: BNode): { from: number; to: number; nodes: BNode[] } => {
    const cs = commentsOf(n).filter((c) => slotOfN(c));
    const nodes = [...cs, n].sort((a, b) => a.from - b.from);
    return { from: nodes[0].from, to: nodes[nodes.length - 1].to, nodes };
  };
  /** a comment that goes with a block: it is drawn only as that block's popup */
  const isAttached = (n: BNode): boolean =>
    n.kind === "comment" && !!slotOfN(n) && ownerOf(n) !== null;
  return {
    strayRemoval,
    hasStrays,
    ownerOf,
    commentsOf,
    commentOf,
    tailOf,
    groupOf,
    isAttached,
  };
}

export type Comments = ReturnType<typeof createComments>;
