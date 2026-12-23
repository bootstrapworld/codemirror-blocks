/*
 * What moving blocks changes in the text: `createMovePlanner`. It decides what goes with the blocks (their comments), what is left where they
 * were, and how they are written at the new place (indentation, separators, line breaks). Nothing here changes the document: the editor
 * dispatches the plan, and then finds the moved blocks again by it.
 */
import type { BlockTable } from "../language/lezer";
import { removeChanges, separatorFor, terminatorOf } from "../language/writing";
import type { createChanges } from "./changes";
import type { BNode, Slot, TextChange } from "./types";

/** where blocks go: a gap of a list, the place of another block (a hole), or a bare place between the top-level blocks */
export type MoveTarget =
  { slot: Slot; index: number } | { blank: BNode } | { at: number };

export interface MovePlan {
  changes: TextChange[];
  /** all that moves (the blocks asked for, and the comments that go with them), in the order of the text, and where each starts afterwards */
  moved: { node: BNode; at: number }[];
  /** where the last of the blocks asked for starts afterwards: it gets the focus, as in the old editor */
  focus: number;
}

export interface MoveHost {
  table: BlockTable;
  /** the document's text now */
  text(): string;
  parentOf(n: BNode): BNode | null;
  slotOf(n: BNode): Slot | null;
  /** which block a comment goes with, and the comments of a block (comments.ts) */
  ownerOf(c: BNode): BNode | null;
  commentsOf(n: BNode): BNode[];
  /** the edits all the editor's operations are made of (changes.ts) */
  edits: ReturnType<typeof createChanges>;
}

/** a node that moves, and its text without the indentation of the place it leaves */
interface Piece {
  node: BNode;
  text: string;
  isComment: boolean;
  /** the lines of the text that are inside a string: they are the string's text, and are not indented */
  literal: Set<number>;
}

/** the change that writes the pieces, the text it writes them as, and where in that text each starts */
interface Written {
  change: TextChange;
  text: string;
  starts: number[];
}

const byPlace = (
  a: { from: number; to: number },
  b: { from: number; to: number }
): number => a.from - b.from || a.to - b.to;
const firstLine = (text: string): string => text.split("\n")[0];
const REFUSED = "cannot move a block there";

/** where each character of `own` is in `grown`, which is the same text with signs added in it by the language; null when it is another text */
function placesIn(own: string, grown: string): number[] | null {
  const places: number[] = [];
  for (let i = 0; i < grown.length && places.length < own.length; i++)
    if (grown[i] === own[places.length]) places.push(i);
  return places.length === own.length ? places : null;
}

export function createMovePlanner(host: MoveHost) {
  const { table, parentOf, slotOf, ownerOf, commentsOf, edits } = host;
  const { indentAt, blankOf, isLineComment } = edits;
  const textOf = (n: BNode): string => host.text().slice(n.from, n.to);
  const isInside = (n: BNode, outer: BNode): boolean => {
    for (let c: BNode | null = n; c; c = parentOf(c))
      if (c === outer) return true;
    return false;
  };

  /** is the target where the block `n` already is? */
  function isThere(n: BNode, target: MoveTarget): boolean {
    if (!("slot" in target) || target.slot !== slotOf(n)) return false;
    const i = target.slot.nodes.indexOf(n);
    return target.index === i || target.index === i + 1;
  }

  /** are the blocks to move (with their comments) neighbours in the target's list, and the gap beside or between them? Then they stay */
  function areThere(moving: BNode[], target: MoveTarget): boolean {
    if (!("slot" in target)) return false;
    const at = moving.map((n) => target.slot.nodes.indexOf(n));
    return (
      at.every((i, k) => i >= 0 && (k === 0 || i === at[k - 1] + 1)) &&
      target.index >= at[0] &&
      target.index <= at[at.length - 1] + 1
    );
  }

  /** the same gap in the list as it is without the blocks to move; null: none of its blocks stays */
  function amongKept(target: MoveTarget, moving: BNode[]): MoveTarget | null {
    if (!("slot" in target)) return null;
    const { slot, index } = target;
    const kept = (nodes: BNode[]): BNode[] =>
      nodes.filter((n) => !moving.includes(n));
    const nodes = kept(slot.nodes);
    return nodes.length
      ? {
          slot: { ...slot, nodes },
          index: kept(slot.nodes.slice(0, index)).length,
        }
      : null;
  }

  /** the blocks, and the comments that go with them (as in the old editor; into a hole goes the block alone), in the order of the text */
  function withComments(nodes: BNode[], target: MoveTarget): BNode[] {
    const comments =
      "blank" in target ? [] : nodes.flatMap(commentsOf).filter(slotOf);
    return [...new Set([...nodes, ...comments])].sort(byPlace);
  }

  function pieceOf(node: BNode): Piece {
    const text = textOf(node);
    // (a comment is moved as it is written: the lines inside a block comment are its text, and are not dedented or indented again. Seed 17602141)
    const isComment = node.kind === "comment";
    const literal = isComment ? new Set<number>() : edits.literalLines(text);
    const own = isComment
      ? text
      : edits.dedent(text, indentAt(node.from), literal);
    return { node, text: own.replace(/\s+$/, ""), isComment, literal };
  }

  /** the changes that take the nodes out of where they are: a blank is left where a block has to be */
  function takeOut(nodes: BNode[]): TextChange[] {
    const inList = (n: BNode): boolean =>
      slotOf(n)!.kind !== "one" && !slotOf(n)!.pieces;
    const listed = nodes.filter(inList);
    const emptied = edits.emptiedLists(listed);
    return edits.mergeChanges([
      ...nodes
        .filter((n) => !inList(n) && n.kind !== "blank")
        .map((n) => ({ from: n.from, to: n.to, insert: blankOf(slotOf(n)) })),
      ...emptied.changes,
      ...removeChanges(
        listed.filter((n) => !emptied.blanked.has(n)),
        host.text(),
        table
      ),
    ]);
  }

  /**
   * A move is not a delete: a block that was alone on its line takes the line with it, and no blank line is left where it was. (A delete keeps
   * the line, as the old editor does.) A last line with no break after it takes the break before it.
   */
  function withItsLine(gone: TextChange): TextChange {
    if (gone.insert !== "") return gone;
    const t = host.text();
    const isBlank = (c: string): boolean => c === " " || c === "\t";
    let { from, to } = gone;
    while (from > 0 && isBlank(t[from - 1])) from--;
    if (from > 0 && t[from - 1] !== "\n") return gone;
    // (a Python statement owns its line break: the range ends after it)
    if (t[to - 1] !== "\n") {
      while (to < t.length && isBlank(t[to])) to++;
      if (to < t.length && t[to] !== "\n" && t[to] !== "\r") return gone;
      if (t[to] === "\r") to++;
      if (t[to] === "\n") to++;
      else if (from > 0) from--;
    }
    return { ...gone, from, to };
  }

  /** the pieces at a bare place between the top-level blocks, each on a line of its own */
  function atPlace(at: number, pieces: Piece[]): Written {
    let text = "";
    const starts = pieces.map((p, i) => {
      if (i) text += "\n";
      text += p.text;
      return text.length - p.text.length;
    });
    return { change: edits.atChange(at, text), text, starts };
  }

  /** the one piece in the place of a block or a hole */
  function inPlaceOf(blank: BNode, piece: Piece): Written {
    const text = edits.reindent(
      piece.text,
      indentAt(blank.from),
      piece.literal
    );
    return { change: edits.replaceChange(blank, text), text, starts: [0] };
  }

  /**
   * The change that writes `text` into a gap of a list with commas, when no block after the gap stays and `gone` takes the comma before it
   * (`f(b, /* c *\/ d)`, `d` to the gap before the comment): the new block is the last one, and has its comma before it. Undefined: any other gap.
   */
  function asLast(
    slot: Slot,
    index: number,
    text: string,
    nodes: BNode[],
    gone: TextChange[]
  ): TextChange | undefined {
    const sep = separatorFor(table, host.text(), slot);
    const isBlock = (n: BNode): boolean => n.kind !== "comment";
    const after = slot.nodes.slice(index).filter(isBlock);
    if (!sep.includes(",") || !after.length) return undefined;
    if (after.some((n) => !nodes.includes(n))) return undefined;
    const at = slot.nodes[index].from;
    const kept = slot.nodes
      .slice(0, index)
      .filter((n) => isBlock(n) && !nodes.includes(n))
      .pop();
    if (!kept)
      return table.trailingComma || isLineComment(text)
        ? undefined
        : { from: at, to: at, insert: text + " " };
    const takesComma = gone.some((g) =>
      host
        .text()
        .slice(Math.max(g.from, kept.to), Math.min(g.to, at))
        .includes(",")
    );
    return takesComma
      ? { from: kept.to, to: kept.to, insert: sep + text }
      : undefined;
  }

  /**
   * The change that writes the pieces into a gap of a list. A comment that goes with a block is written with it: one above the block on its own
   * line, one after the block on its line. The last stays there unless it would swallow what follows, and then it goes on a line of its own
   * above the block (as `ownLineChange` does for a paste).
   */
  function intoGap(
    slot: Slot,
    index: number,
    pieces: Piece[],
    gone: TextChange[]
  ): Written {
    const t = host.text();
    const ref = slot.nodes[Math.min(index, slot.nodes.length - 1)];
    const indent = ref ? indentAt(ref.from) : "";
    const newLine = "\n" + indent;
    const sep = separatorFor(table, t, slot);
    const goesOn = sep.includes("\n"); // (each element of the list is on a line of its own)
    const nodes = pieces.map((p) => p.node);
    const toLineEnd = nodes.map((n) => isLineComment(textOf(n)));
    /** is piece `i` a comment after the piece before it, on its line? */
    const trails = nodes.map((c, i) => {
      const before = nodes[i - 1];
      return (
        !!before &&
        ownerOf(c) === before &&
        c.from >= before.to &&
        !t.slice(before.to, c.from).includes("\n") &&
        // (a Python statement owns its line break: a comment right after it is on the next line)
        !textOf(before).endsWith("\n")
      );
    });
    /** is piece `i` a line comment that goes with the piece after it? */
    const heads = nodes.map(
      (c, i) => toLineEnd[i] && !!nodes[i + 1] && ownerOf(c) === nodes[i + 1]
    );
    /** what comes between piece `i` and the one before it */
    const joinBefore = (i: number): string => {
      if (i === 0) return "";
      const join = trails[i] ? " " : heads[i - 1] && !goesOn ? newLine : sep;
      // (a comment that starts a line: after another block on its line it would go with that block)
      return heads[i] && !join.includes("\n")
        ? join.replace(/[ \t]+$/, "") + newLine
        : join;
    };
    /** the pieces as one text, with the comments in `above` on a line of their own above the block they came after */
    const write = (
      above: ReadonlySet<number>
    ): {
      text: string;
      starts: number[];
      ends: number[];
      startsLine: boolean;
    } => {
      // (a part is a piece, with the comment that goes above it; `at` is where a piece starts in its part)
      const parts: { text: string; join: string; startsLine: boolean }[] = [];
      const places: { part: number; at: number }[] = [];
      pieces.forEach((p, i) => {
        const text = p.isComment
          ? p.text
          : edits.reindent(p.text, indent, p.literal);
        if (above.has(i)) {
          const block = parts[parts.length - 1];
          const lead = text + newLine;
          block.text = lead + block.text;
          block.startsLine = true;
          for (const q of places)
            if (q.part === parts.length - 1) q.at += lead.length;
        } else {
          // (a comment block of its own keeps a blank line after it, or it would go with the block below)
          const alone =
            p.isComment && !nodes.includes(ownerOf(p.node) as BNode);
          parts.push({
            text: alone && goesOn ? text + "\n" : text,
            join: joinBefore(i),
            startsLine: heads[i],
          });
        }
        places.push({ part: parts.length - 1, at: 0 });
      });
      let text = "";
      const ends = parts.map((part, k) => {
        // (what the block before needs to stay apart from this one)
        if (k) text += terminatorOf(table, slot, parts[k - 1].text);
        text += part.join + part.text;
        return text.length;
      });
      return {
        text,
        starts: places.map(
          ({ part, at }) => ends[part] - parts[part].text.length + at
        ),
        ends: places.map(({ part }) => ends[part]),
        startsLine: parts[0].startsLine,
      };
    };
    const changeFor = (text: string): TextChange =>
      asLast(slot, index, text, nodes, gone) ??
      edits.changeFor(slot, index, text);
    let written = write(new Set());
    let change = changeFor(written.text);
    const start = change.insert.indexOf(written.text);
    const swallows = (i: number): boolean =>
      trails[i] &&
      toLineEnd[i] &&
      start >= 0 &&
      !!firstLine(
        change.insert.slice(start + written.ends[i]) + t.slice(change.to)
      ).trim();
    const above = new Set(pieces.map((_, i) => i).filter(swallows));
    if (above.size) {
      written = write(above);
      change = changeFor(written.text);
    }
    if (written.startsLine)
      change = edits.onOwnLine(change, written.text, indent);
    return { change, text: written.text, starts: written.starts };
  }

  /** `put` with what it needs to stay apart from the text on either side of it */
  function keptApart(
    put: TextChange,
    gone: TextChange[],
    target: MoveTarget
  ): TextChange {
    const t = host.text();
    let { insert } = put;
    if (!insert) return put;
    // (put at the start of a line, with text after it on that line: the last statement of a block owns its line break, and it came after the
    // new text; the new text then needs its own, or it is glued to what follows: `True` + `x = 2`. Seed 11502841)
    if (
      put.from === put.to &&
      put.from > 0 &&
      t[put.from - 1] === "\n" &&
      !insert.endsWith("\n") &&
      !/^[ \t]*(\n|$)/.test(t.slice(put.from))
    )
      insert += "\n";
    // (put right after a word, or right before one, with no space between: the two would read as one atom, `(def` + `40` = `(def40`, since the
    // position a comment abuts is where the block below it starts. Seed 14003230)
    if (gone.some((g) => g.from <= put.from && g.to >= put.from))
      return { ...put, insert };
    // (a list's own sign that needs no separator, a slice's `:`, is no part of a word)
    const sign = "slot" in target ? target.slot.tight : undefined;
    const inWord = (c: string | undefined): boolean =>
      c !== undefined && c !== sign && /[^\s()[\]{},;]/.test(c);
    if (inWord(t[put.from - 1]) && inWord(insert[0])) insert = " " + insert;
    if (
      inWord(t[put.to]) &&
      inWord(insert[insert.length - 1]) &&
      !gone.some((g) => g.from === put.to)
    )
      insert += " ";
    return { ...put, insert };
  }

  /**
   * The plan for moving `nodes` (blocks of the current state, each with a slot) to `target`; null when that is where they are. `closeLine`: a
   * block that was alone on its line takes the line with it. Throws when it cannot be done.
   */
  return function planMoveText(
    nodes: BNode[],
    target: MoveTarget,
    closeLine = false
  ): MovePlan | null {
    const asked = [...nodes].sort(byPlace);
    const dest =
      "blank" in target ? target.blank : "slot" in target && target.slot.owner;
    if (dest && asked.some((n) => isInside(dest, n)))
      throw new Error("a block cannot go inside itself");
    if (asked.length > 1 && "blank" in target)
      throw new Error("a hole takes one block");
    if (asked.length === 1 && isThere(asked[0], target)) return null;

    const moving = withComments(asked, target);
    if (areThere(moving, target)) return null;
    const pieces = moving.map(pieceOf);
    const taken = takeOut(moving);
    const gone = closeLine ? taken.map(withItsLine) : taken;
    /** the text written at `to`, with the change that does it and all the changes in order; null: it would be in text that goes */
    const writeAt = (
      to: MoveTarget
    ): { written: Written; put: TextChange; planned: TextChange[] } | null => {
      const written =
        "at" in to
          ? atPlace(to.at, pieces)
          : "blank" in to
            ? inPlaceOf(to.blank, pieces[0])
            : intoGap(to.slot, to.index, pieces, gone);
      const put = keptApart(written.change, gone, to);
      if (gone.some((g) => put.from > g.from && put.from < g.to)) return null;
      const planned = [...gone, put].sort(byPlace);
      return planned.some((c, i) => i > 0 && planned[i - 1].to > c.from)
        ? null
        : { written, put, planned };
    };
    // (the gap can be in the text that a block takes with it: `(f 1 2 3)`, 1 and 3 to the gap after 2, where 3 takes the space before it)
    const rest = amongKept(target, moving);
    const plan = writeAt(target) ?? (rest && writeAt(rest));
    if (!plan) throw new Error(REFUSED);
    const { written, put, planned } = plan;

    // (JavaScript without semicolons: a line that starts with `[`, `(` or a backtick would join the statement before it)
    const changes = table.adjustChanges?.(host.text(), planned) ?? planned;
    const nth = changes.findIndex(
      (c) =>
        c.from === put.from && c.to === put.to && placesIn(put.insert, c.insert)
    );
    // the new text starts there once all is changed: shifted by the changes before it (one at its very place, such as the `;` that CSS adds,
    // comes before it too)
    const start = changes
      .slice(0, Math.max(nth, 0))
      .reduce((at, c) => at + c.insert.length - (c.to - c.from), put.from);
    // (a language that wrote something else in its place: as if it had written this)
    const places = placesIn(put.insert, changes[nth]?.insert ?? put.insert)!;
    // (before the pieces are only signs and spaces: what `changeFor` and the others put there)
    const lead = put.insert.indexOf(written.text);
    const moved = moving.map((node, i) => ({
      node,
      at: start + places[lead + written.starts[i]],
    }));
    const last = moved.find((m) => m.node === asked[asked.length - 1])!;
    return { changes, moved, focus: last.at };
  };
}
