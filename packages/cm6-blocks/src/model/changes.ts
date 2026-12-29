import type { Tree } from "@lezer/common";
import { walk } from "./doc";
import {
  DEFAULT_BLANK,
  keyOfNode,
  type BlockTable,
  type LezerLanguage,
} from "../language/lezer";
import {
  insertChange,
  insertEmptyChange,
  isLineComment as isLineCommentOf,
} from "../language/writing";
import type { Glue } from "./glued";
import type { BNode, Slot, TextChange } from "./types";

/** what the text edits are worked out from */
export interface ChangesHost {
  table: BlockTable;
  language: LezerLanguage;
  /** the document's text now, its length, and its parse */
  text(): string;
  docLength(): number;
  tree(): Tree;
  /** the roots of the state the view holds, and the program's one slot */
  roots(): BNode[];
  topSlot(): Slot;
  parentOf(n: BNode): BNode | null;
  slotOf(n: BNode): Slot | null;
  /** a block with the comments that go with it (comments.ts), and the last of them not after it on its line */
  groupOf(n: BNode): { from: number; to: number; nodes: BNode[] };
  tailOf(n: BNode): BNode;
  /** the comments in a block that no list of it holds (comments.ts) */
  strayComments(owner: BNode): BNode[];
  /** which blocks are pieces of one word (glued.ts) */
  glue: Glue;
}

/**
 * The text edits the editor's operations write: where a block goes in a list, in place of another, at the top level or beside a root; the
 * blank of a list that is emptied; indentation kept and changed. They only work out the changes: the editor dispatches them.
 */
export function createChanges(host: ChangesHost) {
  const { table, language } = host;
  const currentText = host.text;
  const parentOfN = host.parentOf;
  const slotOfN = host.slotOf;
  const groupOf = host.groupOf;
  const tailOf = host.tailOf;
  const lastOf = (nodes: BNode[]): BNode => nodes[nodes.length - 1];
  const endsInComment = Object.values(table.nodes).some((r) => r.lastComment);
  /** does the last line of `snippet`, which has others before it, end in a line comment? */
  const hasCommentAtEnd = (snippet: string): boolean => {
    const at = snippet.lastIndexOf("\n") + 1;
    if (!endsInComment || !at) return false;
    let found = false;
    language.comments(snippet).forEach(([from, to]) => {
      found ||=
        from > at &&
        to === snippet.trimEnd().length &&
        isLineComment(snippet.slice(from, to));
    });
    return found;
  };
  /** `change`, which writes `snippet`: what is after a block that ends in a line comment (`BlockRow.lastComment`) goes on the next line */
  function belowComment(change: TextChange, snippet: string): TextChange {
    if (!hasCommentAtEnd(snippet)) return change;
    const t = currentText();
    const { insert } = change;
    const end = insert.indexOf(snippet) + snippet.length;
    const after = insert.slice(end) + t.slice(change.to);
    if (!after.split("\n")[0].trim()) return change;
    const rest = insert.slice(end).trimStart();
    return {
      ...change,
      insert: insert.slice(0, end) + "\n" + indentAt(change.from) + rest,
    };
  }
  /** the text change that writes `snippet` as element `index` of a list slot (an empty list too) */
  const changeFor = (slot: Slot, index: number, snippet: string): TextChange =>
    belowComment(changeIn(slot, index, snippet), snippet);
  function changeIn(slot: Slot, index: number, snippet: string): TextChange {
    if (slot.pieces)
      throw new Error(
        `nothing can be inserted into the ${slot.name} of a ${slot.owner.kind}: it is text with blocks in it`
      );
    if (slot.nodes.length === 0) {
      if (slot.owner.kind === "program")
        return {
          from: 0,
          to: 0,
          insert: snippet + (host.docLength() ? "\n" : ""),
        };
      return insertEmptyChange(
        currentText(),
        slot,
        snippet,
        host.tree(),
        table
      );
    }
    const change = insertChange(table, currentText(), slot, index, snippet);
    return { ...change, list: slot };
  }
  /** can a block be put into `slot`? Not into every empty list: a function with no `()` has no place for a parameter */
  function hasPlace(slot: Slot): boolean {
    if (slot.pieces) return false;
    if (slot.nodes.length) return true;
    try {
      return !!changeFor(slot, 0, "x");
    } catch {
      return false;
    }
  }
  /** a line comment (not a block comment: it ends at the line's end, which is what makes it swallow what follows) */
  const isLineComment = (text: string): boolean => isLineCommentOf(table, text);
  /** the text on the line of `pos` before it, in the text as `before` ends with it */
  const lineBefore = (before: string): string =>
    before.slice(before.lastIndexOf("\n") + 1);
  /** `change` with a line break before `snippet`, which it writes, when there is something before that on its line */
  function onOwnLine(
    change: TextChange,
    snippet: string,
    indent: string
  ): TextChange {
    const t = currentText();
    const at = change.insert.indexOf(snippet);
    const lead = change.insert.slice(0, at);
    if (!lineBefore(t.slice(0, change.from) + lead).trim()) return change;
    // (no space is left at the end of the line before it)
    let from = change.from;
    if (at === 0) while (/[ \t]/.test(t[from - 1] ?? "")) from--;
    return {
      ...change,
      from,
      insert:
        lead.replace(/[ \t]+$/, "") + "\n" + indent + change.insert.slice(at),
    };
  }
  /**
   * Decision (TO BE REVISITED, doc/experiments/cm6-api-map.md): a block that goes with a line comment AFTER it on its line
   * (`x = 1  # c`) is written with the comment on its own line directly above the block (`# c`, a line break, the indentation, the
   * block) when the comment would swallow the text after it, so that the comment still goes with the block (`ownerOf`) and the text
   * still parses. The comment starts its line too (a comment after another block on its line would go with that block).
   */
  function ownLineChange(
    slot: Slot,
    index: number,
    snippet: string
  ): TextChange {
    const change = changeFor(slot, index, snippet);
    if (!table.lineComment || slot.pieces) return change;
    let c: BNode | undefined;
    try {
      const roots = language.parse(snippet);
      c = roots[roots.length - 1];
    } catch {
      return change;
    }
    const last = snippet.replace(/\s+$/, "");
    if (
      !c ||
      c.kind !== "comment" ||
      c.to !== last.length ||
      !isLineComment(snippet.slice(c.from, c.to)) ||
      !snippet.slice(0, c.from).trim() ||
      lineBefore(snippet.slice(0, c.from)).trim() === ""
    )
      return change;
    const t = currentText();
    const off = change.insert.indexOf(snippet);
    if (off < 0) return change;
    const after = (change.insert.slice(off + c.to) + t.slice(change.to)).split(
      "\n"
    )[0];
    if (!after.trim()) return change;
    const ref = slot.nodes[Math.min(index, slot.nodes.length - 1)];
    const ind = indentAt(ref ? ref.from : slot.owner.from);
    const above =
      snippet.slice(c.from, c.to) +
      "\n" +
      ind +
      snippet.slice(0, c.from).replace(/\s+$/, "");
    return onOwnLine(changeFor(slot, index, above), above, ind);
  }
  /**
   * The change for text typed or pasted at the top level at `at`: exactly there when its line holds no block text (and no block
   * contains the position), else a new root at that place in the list.
   */
  function topLevelChange(at: number, snippet: string): TextChange {
    const roots = host.roots();
    const t = currentText();
    const ls = t.lastIndexOf("\n", at - 1) + 1;
    const le = t.indexOf("\n", at);
    const line = t.slice(ls, le < 0 ? t.length : le);
    if (!line.trim() && !roots.some((r) => r.from < at && at < r.to))
      return { from: at, to: at, insert: snippet };
    const index = roots.filter((r) => r.to <= at).length;
    return ownLineChange(host.topSlot(), index, snippet);
  }
  /** the text that stands for a missing part of `slot`: the slot's own (`blank` in its table row), else the table's */
  const blankOf = (slot: Slot | null): string =>
    (slot &&
      table.nodes[slot.owner.rowKey ?? ""]?.slots?.find(
        (q) => q.name === slot.name
      )?.blank) ??
    table.blank ??
    DEFAULT_BLANK;

  /** a hole: a block that is not there (zero width) or is the blank text of where it is */
  const isBlank = (n: BNode): boolean =>
    n.kind === "blank" ||
    (n.slots.length === 0 && n.value === blankOf(slotOfN(n)));

  /** the change that takes `n` out of a place that has to hold a block: what stands for the missing part is written there */
  function leaveBlank(n: BNode): TextChange {
    const t = currentText();
    const rowOf = (key?: string) => table.nodes[key ?? ""];
    const slot = slotOfN(n);
    const own = rowOf(slot?.owner.rowKey)?.slots?.find(
      (q) => q.name === slot?.name
    )?.blank;
    const ofRow = rowOf(n.rowKey)?.blank;
    const left =
      own ??
      (typeof ofRow === "function" ? ofRow(t.slice(n.from, n.to)) : ofRow) ??
      blankOf(slot);
    // (a Python body ends with the line break after it, which stays)
    const to = n.from + t.slice(n.from, n.to).trimEnd().length;
    if (!left) {
      const end = to + /^[ \t]*/.exec(t.slice(to))![0].length;
      // (`return!a` minus its `!`: the words stay apart)
      const glued = /\w$/.test(t.slice(0, n.from)) && /^\w/.test(t.slice(end));
      return { from: n.from, to: end, insert: glued ? " " : "" };
    }
    // (`auto& n` minus `& n`: the hole must not run into the word before it, nor into the one after it, as in `-x`)
    const lead = /\w$/.test(t.slice(0, n.from)) && /^\w/.test(left) ? " " : "";
    const trail = /^\w/.test(t.slice(to)) && /\w$/.test(left) ? " " : "";
    return { from: n.from, to, insert: lead + left + trail };
  }
  /** the indentation at `pos`, for the lines of `block` if that is going to stand there and not what does now */
  const indentAt = (pos: number, block?: string): string => {
    const t = currentText();
    if (table.indentation)
      return table.indentation(t, pos, block ?? t.slice(pos));
    return (
      t
        .slice(t.lastIndexOf("\n", pos - 1) + 1, pos)
        .match(/^[ \t]*/) as RegExpMatchArray
    )[0];
  };
  /**
   * The lines of `text` (after its first) that start inside a string that runs over several lines. They are the string's own text:
   * moving, copying or pasting the block must neither indent nor dedent them (soak seeds 68858, 267164, 510560).
   */
  const literalLines = (text: string): Set<number> => {
    const skip = new Set<number>();
    if (table.indentation || !text.includes("\n")) return skip;
    const lineOf = (pos: number): number => {
      let n = 0;
      for (
        let i = text.indexOf("\n");
        i >= 0 && i < pos;
        i = text.indexOf("\n", i + 1)
      )
        n++;
      return n;
    };
    try {
      for (const root of language.parse(text))
        walk(root, (n) => {
          if (n.kind === "comment") return;
          if (n.slots.length > 0 && n.kind !== "template") return;
          // (a Python statement's range ends with its line break: that one is not inside it)
          const body = text.slice(n.from, n.to).replace(/\s+$/, "");
          const first = lineOf(n.from);
          for (let l = first + 1; l <= first + body.split("\n").length - 1; l++)
            skip.add(l);
        });
    } catch {
      // (text that does not read: all its lines are indented)
    }
    return skip;
  };
  const dedent = (s: string, indent: string, skip?: Set<number>): string =>
    indent
      ? s
          .split("\n")
          .map((l, i) =>
            i > 0 && !skip?.has(i) && l.startsWith(indent)
              ? l.slice(indent.length)
              : l
          )
          .join("\n")
      : s;
  /** `text` with `indent` added to each of its lines after the first that has text, except the lines inside a string (`literalLines`) */
  const reindent = (
    text: string,
    indent: string,
    skip?: Set<number>
  ): string => {
    if (!indent || !text.includes("\n")) return text;
    const lines = skip ?? literalLines(text);
    return text
      .split("\n")
      .map((l, i) => (i > 0 && l !== "" && !lines.has(i) ? indent + l : l))
      .join("\n");
  };
  /** the change that writes `snippet` in place of a node (a missing one, zero-width, also gets its connector and spaces) */
  const replaceChange = (node: BNode, snippet: string): TextChange =>
    belowComment(changeOf(node, snippet), snippet);
  function changeOf(node: BNode, snippet: string): TextChange {
    if (node.from !== node.to)
      return { from: node.from, to: node.to, insert: snippet };
    const t = currentText();
    const row =
      parentOfN(node) && table.nodes[keyOfNode(parentOfN(node)!) ?? ""];
    const slot = slotOfN(node);
    const isSigned = !!slot?.glue && t.slice(0, node.from).endsWith(slot.glue);
    const before = isSigned
      ? undefined
      : row?.slots?.find((q) => q.name === slot?.name)?.before;
    const prev = t[node.from - 1] ?? "";
    const next = t[node.to] ?? "";
    const left = before ?? (prev === "" || /[\s([{]/.test(prev) ? "" : " ");
    const right = next === "" || /[\s)\]};,]/.test(next) ? "" : " ";
    return { from: node.from, to: node.to, insert: left + snippet + right };
  }
  /** bare whitespace: no top-level block has `pos` strictly inside it */
  const isWhitespaceAt = (pos: number): boolean =>
    pos >= 0 &&
    pos <= host.docLength() &&
    !host.roots().some((r) => r.from < pos && pos < r.to);
  /** the change that writes `snippet` at a bare-whitespace position, as the old editor's drop on whitespace: exactly there; a line break is added only where text of the same line would run into it (the old editor did not, and glued the blocks together) */
  function atChange(pos: number, snippet: string): TextChange {
    if (!isWhitespaceAt(pos)) throw new Error("not between blocks");
    const t = currentText();
    // (between two top-level pieces of one word: after the word)
    const touched = host.roots().find((r) => r.to === pos && r.from < pos);
    if (touched) pos = lastOf(host.glue.wordOf(touched)).to;
    const before = t.slice(t.lastIndexOf("\n", pos - 1) + 1, pos);
    const eol = t.indexOf("\n", pos);
    const after = t.slice(pos, eol < 0 ? t.length : eol);
    return {
      from: pos,
      to: pos,
      insert:
        (/\S/.test(before) ? "\n" : "") +
        snippet +
        (/\S/.test(after) ? "\n" : ""),
    };
  }
  /**
   * The range of all the blocks of a list, with the parentheses in it that are no blocks and are open to one side (`[(x + 1) for x in l]`), and
   * without the line break that the last one ends with (a statement of a Python `def`)
   */
  function withParens(
    from: number,
    to: number,
    owner: BNode
  ): { from: number; to: number } {
    const t = currentText();
    to = from + t.slice(from, to).trimEnd().length;
    let open = 0;
    let missing = 0;
    const code = t
      .slice(from, to)
      .replace(/"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'/g, "");
    for (const c of code)
      if (c === "(") open++;
      else if (c === ")" && open-- === 0) {
        open = 0;
        missing++;
      }
    for (; missing > 0; missing--) {
      const at = t.slice(0, from).trimEnd().length - 1;
      if (at <= owner.from || t[at] !== "(") break;
      from = at;
    }
    for (; open > 0; open--) {
      const at = to + /^\s*/.exec(t.slice(to))![0].length;
      if (at >= owner.to || t[at] !== ")") break;
      to = at + 1;
    }
    return { from, to };
  }

  const isSign = (n: BNode): boolean =>
    n.kind === "operator" || n.kind === "keyword";
  /** the operands and operators of an operation whose list is `slot`: the first operand can be in a place of its own before the list */
  function operation(slot: Slot): { items: BNode[]; first?: BNode } {
    const before = slot.owner.slots[slot.owner.slots.indexOf(slot) - 1] as
      Slot | undefined;
    const first = before?.kind === "one" ? before.nodes[0] : undefined;
    const items = [...(first ? [first] : []), ...slot.nodes].filter(
      (n) => n.kind !== "comment"
    );
    return { items, first };
  }
  const hasOperands = (slot: Slot | null): slot is Slot =>
    !!slot &&
    !!table.nodes[slot.owner.rowKey ?? ""]?.slots?.find(
      (q) => q.name === slot.name
    )?.operands;
  /**
   * The operators that would go from between two operands that stay (`a + b` minus `+`), with those beside them that go too. An operator of two
   * words can lose one of them (`a not in b`, `a is not b`): that is for the parser to say, and `words` is true.
   */
  function loneOperators(going: BNode[]): { run: BNode[]; words: boolean }[] {
    const goes = new Set(going);
    const out: { run: BNode[]; words: boolean }[] = [];
    for (const slot of new Set(going.map((n) => slotOfN(n)))) {
      if (!hasOperands(slot)) continue;
      const { items } = operation(slot);
      for (let i = 0; i < items.length; i++) {
        if (!goes.has(items[i])) continue;
        let j = i;
        while (j + 1 < items.length && goes.has(items[j + 1])) j++;
        const run = items.slice(i, j + 1);
        const prev = items[i - 1] as BNode | undefined;
        const next = items[j + 1] as BNode | undefined;
        i = j;
        if (!prev || !next || !isSign(run[0]) || !isSign(run[run.length - 1]))
          continue;
        out.push({ run, words: isSign(prev) || isSign(next) });
      }
    }
    return out;
  }
  /**
   * What is written where operands of `slot` go (`operands`). The blocks go in runs of neighbours: a run with an operator at one end is as good
   * as gone (`a + b` minus `+ b`), and one with an operand at both ends leaves the blank for its first (`a + b` minus `b`: `a + ___`); the
   * others of the run go as from any list. The first operand can be in a place of its own before the list: with the operator after it, it goes
   * whole (`a + b` minus `a +`: `b`), and alone it leaves its blank as every such block does.
   */
  function operandsGone(
    slot: Slot,
    going: Set<BNode>
  ): { changes: TextChange[]; done: BNode[] } {
    const changes: TextChange[] = [];
    const done: BNode[] = [];
    const { items, first } = operation(slot);
    for (let i = 0; i < items.length; i++) {
      if (!going.has(items[i])) continue;
      let j = i;
      while (j + 1 < items.length && going.has(items[j + 1])) j++;
      const run = items.slice(i, j + 1);
      const next = items[j + 1] as BNode | undefined;
      i = j;
      if (isSign(run[0])) continue;
      if (!isSign(run[run.length - 1])) {
        if (run[0] === first) continue;
        changes.push(leaveBlank(run[0]));
        done.push(run[0]);
      } else if (run[0] === first && next) {
        const { from } = first;
        // (a comment or a bracket that is no block is not ours to take: `(a) + b`)
        const all = [...run, next];
        if (
          all.some(
            (n, k) =>
              k > 0 &&
              currentText()
                .slice(all[k - 1].to, n.from)
                .trim() !== ""
          )
        )
          continue;
        changes.push({ from, to: next.from, insert: "" });
        done.push(...run);
      }
    }
    return { changes, done };
  }

  /**
   * The comments between the blocks of `slot`, all of which go, that do not go themselves (`from`-`to`: the first block to the last), as they
   * are written after the blank: with the space that was before each, and a line comment with the line break after it
   */
  function commentsKept(
    slot: Slot,
    goes: Set<BNode>,
    from: number,
    to: number
  ): string {
    const t = currentText();
    const between = (n: BNode): boolean => n.from >= from && n.to <= to;
    const gone = [...goes].filter(between);
    const strays = host
      .strayComments(slot.owner)
      .filter((c) => !gone.some((n) => n.from <= c.from && c.to <= n.to));
    const kept = [
      ...slot.nodes.filter((n) => n.kind === "comment" && !goes.has(n)),
      ...strays,
    ].filter(between);
    let out = "";
    let lineBreak = ""; // (what ends the line comment before)
    for (const c of kept.sort((a, b) => a.from - b.from)) {
      const own = t.slice(c.from, c.to);
      const before = t.slice(from, c.from);
      const space = before.slice(before.trimEnd().length);
      out += space.includes("\n") ? space : lineBreak || space || " ";
      out += own.trimEnd();
      // (its line break and the indentation of what comes next, with no blank lines between)
      const next = /^[ \t]*(\r?\n)(?:\s*\n)?([ \t]*)/.exec(
        t.slice(c.from + own.trimEnd().length)
      );
      lineBreak = isLineComment(own) && next ? next[1] + next[2] : "";
    }
    const rest = t.slice(to);
    if (/^[ \t]*(\r?\n|$)/.test(rest)) return out;
    return (
      out + (/^[ \t]/.test(rest) ? lineBreak.replace(/[ \t]+$/, "") : lineBreak)
    );
  }

  /**
   * The blocks of `going` that leave something else than their list closed up, and what is written for them; they (`blanked`) need no other
   * removal. The lists that cannot be empty (`required`) and that all go: the blank is written where each was. Operands: see `operandsGone`.
   */
  function emptiedLists(
    going: BNode[],
    refilled?: Slot
  ): {
    changes: TextChange[];
    blanked: Set<BNode>;
  } {
    const changes: TextChange[] = [];
    const blanked = new Set<BNode>();
    const goes = new Set(going);
    for (const slot of new Set(going.map((n) => slotOfN(n)))) {
      if (!slot || slot === refilled || slot.kind === "one" || slot.pieces)
        continue;
      const row = table.nodes[slot.owner.rowKey ?? ""];
      const of = row?.slots?.find((q) => q.name === slot.name);
      const items = slot.nodes.filter((k) => k.kind !== "comment");
      const required = of?.required;
      if (!required || !items.length || !items.every((k) => goes.has(k))) {
        if (of?.needed) {
          for (const n of items) {
            if (!goes.has(n)) continue;
            const i = items.indexOf(n);
            const left = of.needed({
              text: currentText(),
              node: n,
              prev: items
                .slice(0, i)
                .filter((k) => !goes.has(k))
                .pop(),
              next: items.slice(i + 1).find((k) => !goes.has(k)),
            });
            if (left === undefined) continue;
            blanked.add(n);
            changes.push(
              typeof left === "string"
                ? {
                    from: n.from,
                    to:
                      n.from +
                      currentText().slice(n.from, n.to).trimEnd().length,
                    insert: left,
                  }
                : left
            );
          }
        }
        if (of?.operands !== true) continue;
        const gone = operandsGone(slot, goes);
        changes.push(...gone.changes);
        for (const n of gone.done) blanked.add(n);
        continue;
      }
      const { from, to } = withParens(
        items[0].from,
        items[items.length - 1].to,
        slot.owner
      );
      const left =
        required === true ? blankOf(slot) : required(currentText(), from, to);
      if (left === false) continue;
      for (const n of items) blanked.add(n);
      const insert = left + commentsKept(slot, goes, from, to);
      changes.push({ from, to, insert });
    }
    return { changes, blanked };
  }

  /** changes sorted, and those that overlap made one (two blanks cannot be merged: at most one of two that overlap writes text) */
  function mergeChanges(cs: TextChange[]): TextChange[] {
    const sorted = [...cs].sort((a, b) => a.from - b.from || a.to - b.to);
    const out: TextChange[] = [];
    for (const c of sorted) {
      const last = out[out.length - 1];
      if (last && c.from < last.to) {
        // (only a text that does not parse has blocks that overlap: a blank and a deletion that reaches into it make one change, which
        // writes the blank; two blanks cannot be merged)
        if (last.insert && c.insert)
          throw new Error(
            "two of the blocks overlap: they cannot be changed together"
          );
        if (c.insert) last.insert = c.insert;
        last.to = Math.max(last.to, c.to);
      } else out.push({ ...c });
    }
    return out;
  }
  /**
   * where text pasted after (or before) `anchor` goes: the gap of the list that holds it. A block that is not an element of a list
   * (the operator of a call, a condition) has no index to go by: as in the old editor (`findAdjacentDropTargetId`) it is the nearest gap of
   * its PARENT on that side with no other child of the parent between, so after the operator is the first argument; null (refused: "Cannot
   * paste before this node") when there is none. A block inside a slot of pieces (a template string) goes up to the block around it, and further up through blocks that are not list elements.
   */
  function pasteSpot(
    anchor: BNode | null,
    before = false
  ): { slot: Slot; index: number; indent: string } | null {
    let slot = host.topSlot();
    let ref: BNode | null = host.roots()[host.roots().length - 1] ?? null;
    let index = host.roots().length;
    for (let n: BNode | null = anchor; n; n = parentOfN(n)) {
      if (slotOfN(n) && slotOfN(n)!.kind === "list" && !slotOfN(n)!.pieces) {
        slot = slotOfN(n)!;
        ref = n;
        // (before a block that has a comment is above it, after is below it: the comments go with the block)
        const at = n !== anchor ? n : before ? groupOf(n).nodes[0] : tailOf(n);
        index = host.glue.clearGap(
          slot,
          slotOfN(n)!.nodes.indexOf(at) + (before ? 0 : 1),
          before
        );
        break;
      }
      if (
        n === anchor &&
        slotOfN(n) &&
        slotOfN(n)!.kind === "one" &&
        parentOfN(n)
      ) {
        const p = parentOfN(n)!;
        const at = p.slots.indexOf(slotOfN(n)!);
        const step = before ? -1 : 1;
        for (let i = at + step; i >= 0 && i < p.slots.length; i += step) {
          const s = p.slots[i];
          if (s.pieces) return null;
          if (s.kind === "list")
            return {
              slot: s,
              index: before ? s.nodes.length : 0,
              indent: indentAt((s.nodes[0] ?? n).from),
            };
          if (s.nodes.length) return null; // (another child of the parent is in between)
        }
        return null;
      }
    }
    return { slot, index, indent: ref ? indentAt(ref.from) : "" };
  }
  /**
   * Text pasted beside a root (the old editor's `OverwriteEdit`, whatever the language): the text goes at the end (or start) of the root, with a
   * line break before it when something other than blanks comes before it on its line, and one after it when something does after it. So
   * `a b` pasted after `a` is `a\nzzz\n b`, and `a` then a line break then `b` takes only `zzz` and its line break after `a`.
   */
  function rootPasteChange(
    anchor: BNode,
    before: boolean,
    snippet: string
  ): TextChange {
    const t = currentText();
    const pos = before
      ? host.glue.wordOf(groupOf(anchor).nodes[0])[0].from
      : lastOf(host.glue.wordOf(tailOf(anchor))).to;
    const ls = t.lastIndexOf("\n", pos - 1) + 1;
    let le = t.indexOf("\n", pos);
    if (le < 0) le = t.length;
    const lead = /\S/.test(t.slice(ls, pos)) ? "\n" : "";
    const trail = /\S/.test(t.slice(pos, le)) ? "\n" : "";
    return { from: pos, to: pos, insert: lead + snippet + trail };
  }
  return {
    isLineComment,
    lineBefore,
    changeFor,
    hasPlace,
    onOwnLine,
    ownLineChange,
    topLevelChange,
    leaveBlank,
    isBlank,
    indentAt,
    literalLines,
    dedent,
    reindent,
    replaceChange,
    isWhitespaceAt,
    atChange,
    emptiedLists,
    loneOperators,
    mergeChanges,
    pasteSpot,
    rootPasteChange,
  };
}
