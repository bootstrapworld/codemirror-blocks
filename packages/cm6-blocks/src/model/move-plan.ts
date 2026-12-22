/*
 * What moving blocks changes in the text: `createMovePlanner`. It decides what goes with the blocks (their comments), what is left where they
 * were, and how they are written at the new place (indentation, separators, line breaks). Nothing here changes the document: the editor
 * dispatches the plan, and then finds the moved blocks again by it.
 */
import { removeChanges, separatorFor, terminatorOf } from "../language/lezer";
import type { BlockTable } from "../language/lezer";
import type { createChanges } from "./changes";
import type { BNode, Slot, TextChange } from "./types";

/** where blocks go: a gap of a list, the place of another block (a hole), or a bare place between the top-level blocks */
export type MoveTarget =
  { slot: Slot; index: number } | { blank: BNode } | { at: number };

/** where the text of a moved block starts once the changes are made, and how long it was when it was taken out */
export interface Landing {
  at: number;
  length: number;
}
export interface MovePlan {
  changes: TextChange[];
  /** all that moves (the blocks asked for, and the comments that go with them), in the order of the text */
  moved: ({ node: BNode } & Landing)[];
  /** the last of the blocks asked for: it gets the focus, as in the old editor */
  focus: Landing;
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

const byPlace = (
  a: { from: number; to: number },
  b: { from: number; to: number }
): number => a.from - b.from || a.to - b.to;
const firstLine = (text: string): string => text.split("\n")[0];
const REFUSED = "cannot move a block there";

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
    if ("blank" in target) return target.blank === n;
    if ("at" in target || target.slot !== slotOf(n)) return false;
    const i = target.slot.nodes.indexOf(n);
    return target.index === i || target.index === i + 1;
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
        .filter((n) => !inList(n))
        .map((n) => ({ from: n.from, to: n.to, insert: blankOf(slotOf(n)) })),
      ...emptied.changes,
      ...removeChanges(
        listed.filter((n) => !emptied.blanked.has(n)),
        host.text()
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

  /**
   * The change that writes the pieces into a gap of a list. A comment that goes with a block is written with it: one above the block on its own
   * line, one after the block on its line. The last stays there unless it would swallow what follows, and then it goes on a line of its own
   * above the block (as `ownLineChange` does for a paste).
   */
  function intoGap(slot: Slot, index: number, pieces: Piece[]): TextChange {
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
    ): { text: string; ends: number[]; startsLine: boolean } => {
      const parts: { text: string; join: string; startsLine: boolean }[] = [];
      const partOf = pieces.map((p, i) => {
        const text = p.isComment
          ? p.text
          : edits.reindent(p.text, indent, p.literal);
        if (above.has(i)) {
          const block = parts[parts.length - 1];
          block.text = text + newLine + block.text;
          block.startsLine = true;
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
        return parts.length - 1;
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
        ends: partOf.map((k) => ends[k]),
        startsLine: parts[0].startsLine,
      };
    };
    let written = write(new Set());
    let change = edits.changeFor(slot, index, written.text);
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
      change = edits.changeFor(slot, index, written.text);
    }
    return written.startsLine
      ? edits.onOwnLine(change, written.text, indent)
      : change;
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
    const pieces = moving.map(pieceOf);
    const taken = takeOut(moving);
    const gone = closeLine ? taken.map(withItsLine) : taken;
    const written =
      "at" in target
        ? edits.atChange(target.at, pieces.map((p) => p.text).join("\n"))
        : "blank" in target
          ? edits.replaceChange(
              target.blank,
              edits.reindent(
                pieces[0].text,
                indentAt(target.blank.from),
                pieces[0].literal
              )
            )
          : intoGap(target.slot, target.index, pieces);
    const put = keptApart(written, gone, target);
    if (gone.some((g) => put.from > g.from && put.from < g.to))
      throw new Error(REFUSED);
    const planned = [...gone, put].sort(byPlace);
    if (planned.some((c, i) => i > 0 && planned[i - 1].to > c.from))
      throw new Error(REFUSED);

    // (JavaScript without semicolons: a line that starts with `[`, `(` or a backtick would join the statement before it)
    const changes = table.adjustChanges?.(host.text(), planned) ?? planned;
    const final =
      changes.find(
        (c) =>
          c.from === put.from &&
          c.to === put.to &&
          c.insert.startsWith(put.insert)
      ) ?? put;
    // where the inserted text starts once all is changed: shifted by what was changed before it (a change at its very place, such as the `;`
    // that CSS adds, comes before it too)
    let start = final.from;
    changes.forEach((c, i) => {
      const before =
        c.from < final.from ||
        (c.from === final.from && i < changes.indexOf(final));
      if (c !== final && before) start += c.insert.length - (c.to - c.from);
    });
    const find = (p: Piece, after: number): number =>
      final.insert.indexOf(firstLine(p.text), after);
    let after = 0;
    const moved = pieces.map((p) => {
      const at = find(p, after);
      after = at + 1;
      return { node: p.node, at: start + at, length: p.text.length };
    });
    const last = moving.indexOf(asked[asked.length - 1]);
    const afterPrevious =
      last > 0 ? final.insert.indexOf(pieces[last - 1].text) + 1 : 0;
    return {
      changes,
      moved,
      focus: {
        at: start + find(pieces[last], afterPrevious),
        length: pieces[last].text.length,
      },
    };
  };
}
