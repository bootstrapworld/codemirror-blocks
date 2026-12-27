/*
 * Deletes that the language still reads. The table's rules say what goes with a block and what is left in its place (writing.ts, changes.ts), but
 * they are written by hand, one place of one language at a time: where one was missing, a delete left a program that does not parse, and nobody
 * was told. So the parser is asked before a delete is made. Where it says no, a few plain ways to take a block out are tried, and if none of
 * them will do, the blocks stay.
 */
import type { BlockTable } from "../language/lezer";
import type { BNode, Slot, TextChange } from "./types";

export interface Removal {
  changes: TextChange[];
  /** a hole is left where one of the blocks was */
  leaves: boolean;
}

/** blocks that go, with none that stays between them; where the block that stays before them ends, if there is one, and where what follows starts */
interface Stretch {
  start?: number;
  first: BNode;
  last: BNode;
  end: number;
}

export interface RemovalHost {
  table: BlockTable;
  text(): string;
  /** the roots now, and whether the text has parse errors */
  roots(): readonly BNode[];
  damaged(): boolean;
  /** the roots after `changes`, which are not made; null: the text would have parse errors */
  rootsAfter(changes: TextChange[]): readonly BNode[] | null;
  parentOf(n: BNode): BNode | null;
  slotOf(n: BNode): Slot | null;
  isBlank(n: BNode): boolean;
  /** what the table's rules say */
  byRules(nodes: BNode[]): Removal;
  leaveBlank(n: BNode): TextChange;
  mergeChanges(cs: TextChange[]): TextChange[];
}

export function createCheckedRemoval(host: RemovalHost) {
  /**
   * What `nodes` are and hold, without the blocks in `gone`, and without holes and blocks that hold nothing else (the statement `___;`): two
   * programs with the same outline have the same blocks
   */
  const outline = (nodes: readonly BNode[], gone?: Set<BNode>): string =>
    nodes
      .map((n) => {
        if (gone?.has(n) || host.isBlank(n)) return "";
        const name = n.rowKey ?? n.kind;
        if (!n.slots.length) return `${name} ${n.value ?? n.keyword}`;
        const parts = n.slots.map((s) => outline(s.nodes, gone));
        return parts.some(Boolean) ? `${name}(${parts.join(";")})` : "";
      })
      .filter(Boolean)
      .join();

  /** the outline of the roots that are not among `others` too: one that the edit did not touch is the same in the state before and after it */
  function outlineOfNew(
    roots: readonly BNode[],
    others: readonly BNode[],
    gone?: Set<BNode>
  ): string {
    const same = new Set(others);
    return outline(
      roots.filter((r) => !same.has(r)),
      gone
    );
  }

  /** `nodes`, all of one list and in the order of the text, in stretches with no block that stays between their blocks */
  function stretchesOf(nodes: BNode[], gone: Set<BNode>): Stretch[] {
    const owner = host.parentOf(nodes[0])!;
    const stay = owner.slots
      .flatMap((s) => s.nodes)
      .filter((k) => !gone.has(k) && k.from < k.to);
    const out: Stretch[] = [];
    for (const n of nodes) {
      let start: number | undefined;
      let end = owner.to;
      for (const k of stay)
        if (k.to <= n.from) start = Math.max(start ?? 0, k.to);
        else if (k.from >= n.to) end = Math.min(end, k.from);
      const same = out.find((s) => s.start === start);
      if (same) same.last = n;
      else out.push({ start, end, first: n, last: n });
    }
    return out;
  }
  const text = (from: number, to: number): string =>
    host.text().slice(from, to);

  /**
   * The ways that are tried where the rules leave text that does not parse, the first that will do is taken:
   *  - neighbours go with what is between them (`(a; b)` minus both);
   *  - the sign after the block before goes too (`raise A from b` minus `b`), unless what follows would then belong to that block (`int x, y = 0`
   *    minus `y`);
   *  - the sign after goes too, where it only separates (`(a; b)` minus `a`): any other belongs to what follows (`raise A from b` minus `A`);
   *  - the blank is left there (`with a as b` minus `a`), or the blank as a statement (`if (a) b(); else c();` minus `b();`).
   */
  const WAYS: ((s: Stretch) => TextChange | null)[] = [
    ({ first, last }) => ({ from: first.from, to: last.to, insert: "" }),
    ({ start, end, last }) =>
      start !== undefined && /^[\s,;)\]}]*$/.test(text(last.to, end))
        ? { from: start, to: last.to, insert: "" }
        : null,
    ({ end, first, last }) =>
      /^\s*[,;]\s*$/.test(text(last.to, end))
        ? { from: first.from, to: end, insert: "" }
        : null,
    ({ first, last }) => ({
      ...host.leaveBlank(first),
      to: host.leaveBlank(last).to,
    }),
    ({ first, last }) => {
      const { statementSuffix } = host.table;
      const { from, insert } = host.leaveBlank(first);
      const { to } = host.leaveBlank(last);
      return statementSuffix
        ? { from, to, insert: insert + statementSuffix }
        : null;
    },
  ];

  const { lineComment, syntax } = host.table;
  /** does `c` take a comment along with those of `nodes` that are in it? (One that no list holds is in no outline) */
  function takesComment(c: TextChange, nodes: BNode[]): boolean {
    const inIt = nodes.filter((n) => n.from >= c.from && n.from < c.to);
    const signs = inIt.reduceRight(
      (t, n) => t.slice(0, n.from - c.from) + t.slice(n.to - c.from),
      text(c.from, c.to)
    );
    return [lineComment, syntax?.blockComment?.[0]].some(
      (sign) => !!sign && signs.includes(sign)
    );
  }

  /** the first way to take `nodes`, all of one list, out of a program that parses, after which all the other blocks are what they were */
  function repaired(nodes: BNode[]): Removal | null {
    const gone = new Set(nodes);
    const stretches = stretchesOf(nodes, gone);
    const roots = host.roots();
    // (the plan of the rules is known not to parse, and two ways can come to the same)
    const tried = new Set([JSON.stringify(host.byRules(nodes).changes)]);
    for (const way of WAYS) {
      const changes = stretches.map(way);
      const key = JSON.stringify(changes);
      if (
        tried.has(key) ||
        !changes.every((c): c is TextChange => !!c && !takesComment(c, nodes))
      )
        continue;
      tried.add(key);
      const left = host.rootsAfter(changes);
      if (left && outlineOfNew(left, roots) === outlineOfNew(roots, left, gone))
        return { changes, leaves: changes.some((c) => c.insert !== "") };
    }
    return null;
  }

  /**
   * How `nodes` (in the order of the text) are taken out; null: whatever goes with them, what is left would not parse. A text that has parse
   * errors already is not asked about: they say nothing of the delete, and it may be the way to mend them.
   */
  return function checkedRemoval(nodes: BNode[]): Removal | null {
    const plan = host.byRules(nodes);
    if (host.damaged() || host.rootsAfter(plan.changes)) return plan;
    const slots = [...new Set(nodes.map(host.slotOf))];
    if (slots.length === 1) return repaired(nodes);
    // (blocks of several lists: only what the rules get wrong is done another way)
    const parts = slots.map((s) => {
      const own = nodes.filter((n) => host.slotOf(n) === s);
      const byRules = host.byRules(own);
      return host.rootsAfter(byRules.changes) ? byRules : repaired(own);
    });
    if (parts.some((p) => !p)) return null;
    const each = parts as Removal[];
    const changes = host.mergeChanges(each.flatMap((p) => p.changes));
    return host.rootsAfter(changes)
      ? { changes, leaves: each.some((p) => p.leaves) }
      : null;
  };
}
