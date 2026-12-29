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
    table.directive ?? "",
    "#|",
    "/*",
    table.syntax?.blockComment?.[0] ?? "",
  ].filter(Boolean);
  /**
   * Comments inside a block that no list of it holds (in a Scheme `define`, which has none; beside the sign of a place for one block, as in
   * `x = /* c *\/ 1`; alone in an empty list, `[/* c *\/]`) are not blocks: they are read from the owner's text (the parser, run on that text
   * alone, finds the comments; those inside a child are the child's) and stand for the comment of the child next to them, or of the owner when
   * it has none. They are made up (no id, no slot), and cached while the owner's text is the same.
   */
  const strays = new WeakMap<
    BNode,
    { doc: string; src: string; at: number; list: BNode[] }
  >();
  const childrenOf = (o: BNode): BNode[] =>
    o.slots.flatMap((s) => s.nodes).sort((a, b) => a.from - b.from);
  /** is there a comment's sign in the block's own text, between its children? (Asked of every drawn block after an edit: no parse, no copy) */
  const hasSign = (owner: BNode, kids: BNode[]): boolean => {
    let at = owner.from;
    const signBefore = (to: number): boolean => {
      const own = to > at ? curText().slice(at, to) : "";
      return (
        SIGNS.some((g) => own.includes(g)) ||
        !!table.otherLineComment?.test(own)
      );
    };
    for (const k of kids) {
      if (signBefore(k.from)) return true;
      at = Math.max(at, k.to);
    }
    return signBefore(owner.to);
  };
  const strayComments = (owner: BNode): BNode[] => {
    if (owner.kind === "program" || !owner.slots.length) return [];
    const doc = curText();
    const at = owner.from;
    const have = strays.get(owner);
    // (each child of a long list asks this of its parent: the children are looked through once for each text of the document)
    if (have && have.doc === doc && have.at === at) return have.list;
    const keep = (src: string, list: BNode[]): BNode[] => {
      strays.set(owner, { doc, src, at, list });
      return list;
    };
    const kids = childrenOf(owner);
    if (!hasSign(owner, kids)) return keep("", []);
    const src = doc.slice(at, owner.to);
    if (have && have.src === src && have.at === at) return keep(src, have.list);
    /** the comments in the owner's own text that a parse of `within` (the owner, or a block around it) finds */
    const read = (within: BNode): BNode[] => {
      const list: BNode[] = [];
      parser.parse(curText().slice(within.from, within.to)).iterate({
        enter(n) {
          if (!commentNames.has(n.name)) return;
          const from = n.from + within.from;
          const to = n.to + within.from;
          if (from < owner.from || to > owner.to) return;
          if (kids.some((k) => k.from <= from && to <= k.to)) return;
          list.push({
            id: -1,
            kind: "comment",
            from,
            to,
            parent: owner,
            slot: null,
            slots: [],
            value: curText().slice(from, to),
          });
        },
      });
      return list;
    };
    let list = read(owner);
    if (!list.length) {
      // (a part that does not parse alone, Pyret's `r #| c |# :: Number`: the top-level block it is in does)
      let root = owner;
      for (let p = parentOfN(root); p && p.kind !== "program"; p = parentOfN(p))
        root = p;
      if (root !== owner) list = read(root);
    }
    return keep(src, list);
  };
  /**
   * The text change that removes a stray comment: it, and the line break and indentation after it (its whole line when it is alone on it: what
   * follows stays as it is indented, the bracket of `[\n  // c\n]`), or the blanks before it where what follows needs none (`x = 1 /* c *\/;`, but `of /* c *\/[1]`: the blank stays, and two words that only the comment kept apart get one)
   */
  const strayRemoval = (n: BNode): TextChange => {
    const t = curText();
    const line = /^([ \t]*\r?\n)[ \t]*/.exec(t.slice(n.to, n.to + 400));
    const start = t.lastIndexOf("\n", n.from - 1) + 1;
    if (line && !t.slice(start, n.from).trim())
      return { from: start, to: n.to + line[1].length, insert: "" };
    const to = n.to + (line ? line[0].length : 0);
    let from = n.from;
    if (!line && /^[\s)\]},;]?$/.test(t.charAt(to)))
      while (from > 0 && /[ \t]/.test(t[from - 1])) from--;
    const glued = /^\w\w$/.test(t.charAt(from - 1) + t.charAt(to));
    return { from, to, insert: glued ? " " : "" };
  };
  /** does this block have a comment of the kind above in its own text (the renderer repaints the children of such a block after an edit)? */
  const hasStrays = (o: BNode): boolean => strayComments(o).length > 0;
  /** the siblings of a block or comment, in order: those in its list, or for a made-up comment all that is in the block around it */
  const sibsOf = (n: BNode): BNode[] | null => {
    const slot = slotOfN(n);
    if (slot) return slot.nodes;
    const owner = parentOfN(n);
    return owner
      ? [...childrenOf(owner), ...strayComments(owner)].sort(
          (a, b) => a.from - b.from
        )
      : null;
  };
  // (a language that writes the `;` between its statements, outside their blocks: `width: 1px; /* c *\/`)
  const beside = table.terminator ? /^[ \t,]*;?[ \t]*$/ : /^[ \t,]*$/;
  const trailing = (a: BNode | undefined, c: BNode): boolean =>
    !!a &&
    a.kind !== "comment" &&
    beside.test(curText().slice(a.to, c.from)) &&
    // (a Python statement owns its line break: a comment right after it is on the next line, not its)
    !curText().slice(a.from, a.to).endsWith("\n");
  /**
   * The ONE place that says which block a comment goes with (everything else asks `ownerOf` / `commentsOf`): the generic rule is the block
   * before it when the comment is after that block on its line, else the block directly after it (only a line break and indentation between).
   * A made-up comment cannot be shown as a block of its own, so it goes with a block all the same: the next one, else the one before, else the
   * block that it is in.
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
    // (not for a made-up one: it has to go with a block, or nothing shows it)
    if (table.attach && slotOfN(c)) {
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
    if (slotOfN(c)) return null;
    // (a hole that is not in the text is no block to see the comment on, unless there is no other)
    const near = [...sibs.slice(j + 1), ...sibs.slice(0, j).reverse()];
    const around = parentOfN(c) ?? undefined;
    return (
      near.find((x) => ok(x) && x.kind !== "blank") ??
      near.find(ok) ??
      (ok(around) ? around : null)
    );
  };
  /** the comments that go with a block, in text order (the one above it, the one after it on its line; those in it when nothing else is) */
  const commentsOf = (n: BNode): BNode[] => {
    const slot = slotOfN(n);
    if (!slot || n.kind === "comment" || n.kind === "error") return [];
    const sibs = slot.nodes;
    const i = sibs.indexOf(n);
    // (a rule may attach a comment to a block that is not next to it: every comment of the list is asked)
    const near = table.attach ? sibs : [sibs[i - 1], sibs[i + 1]];
    const parent = parentOfN(n);
    const made = parent ? strayComments(parent) : [];
    const empty = n.slots.every((s) =>
      s.nodes.every((k) => k.kind === "comment" || k.kind === "error")
    );
    const inside = empty ? strayComments(n) : [];
    const own = [...near, ...made, ...inside].filter(
      (c) => c && c.kind === "comment" && ownerOf(c) === n
    );
    return made.length || inside.length
      ? own.sort((a, b) => a.from - b.from)
      : own;
  };
  /** those of them that are not in the block's own text already: what is copied and cut with it */
  const commentsBeside = (n: BNode): BNode[] =>
    commentsOf(n).filter((c) => c.to <= n.from || c.from >= n.to);
  /** the first of them (the one a block shows and edits) */
  const commentOf = (n: BNode): BNode | null => commentsOf(n)[0] ?? null;
  /** the last node of a block and its comments (a paste after the block goes after that) */
  const tailOf = (n: BNode): BNode => {
    const { nodes } = groupOf(n);
    return nodes[nodes.length - 1];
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
    strayComments,
    strayRemoval,
    hasStrays,
    ownerOf,
    commentsOf,
    commentsBeside,
    commentOf,
    tailOf,
    groupOf,
    isAttached,
  };
}
