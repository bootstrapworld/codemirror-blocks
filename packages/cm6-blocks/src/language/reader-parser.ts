/*
 * A Lezer `Parser` around a reader written by hand (Pyret, WeScheme): the reader makes plain nodes of the whole text, and this makes a Lezer
 * tree of them, so that everything built on a Lezer tree (the table, comments, errors, incremental state) works as for the other languages.
 */
import {
  NodeSet,
  NodeType,
  Parser,
  Tree,
  type Input,
  type PartialParse,
  type TreeFragment,
} from "@lezer/common";

/** a node as such a reader makes it: `type` is one of the parser's names, "⚠" a parse error */
export interface ReadNode {
  type: string;
  from: number;
  to: number;
  kids: ReadNode[];
}

/** the nodes as a post-order buffer of (type, from, to, size), the form `Tree.build` reads */
function toBuffer(nodes: ReadNode[], ids: Map<string, number>): number[] {
  const out: number[] = [];
  const put = (n: ReadNode): void => {
    const start = out.length;
    // (children first, then the node: its size counts its children's slots and its own four)
    for (const k of n.kids) put(k);
    const id = ids.get(n.type);
    if (id === undefined) throw new Error(`reader: unknown node ${n.type}`);
    out.push(id, n.from, n.to, 0);
    out[out.length - 1] = out.length - start;
  };
  for (const n of nodes) put(n);
  return out;
}

class ReaderParse implements PartialParse {
  parsedPos = 0;
  stoppedAt: number | null = null;
  constructor(
    private input: Input,
    private build: (text: string) => Tree
  ) {}
  advance(): Tree {
    const length = this.input.length;
    const tree = this.build(this.input.read(0, length));
    this.parsedPos = length;
    return tree;
  }
  stopAt(pos: number): void {
    this.stoppedAt = pos;
  }
}

/** every parse reads the whole text (the fragments of an earlier tree are not used), which is what the adapter's `freshParseBelow` does for a small document anyway */
class ReaderParser extends Parser {
  constructor(private build: (text: string) => Tree) {
    super();
  }
  createParse(
    input: Input,
    _fragments: readonly TreeFragment[],
    _ranges: readonly { from: number; to: number }[]
  ): PartialParse {
    return new ReaderParse(input, this.build);
  }
}

/** the parser of a language that `read` reads; `names`: every node type it makes, the first is the top */
export function readerParser(
  names: readonly string[],
  read: (text: string) => ReadNode[]
): Parser {
  const ids = new Map<string, number>(names.map((n, i) => [n, i]));
  const nodeSet = new NodeSet(
    names.map((name, id) =>
      NodeType.define({ id, name, top: id === 0, error: name === "⚠" })
    )
  );
  return new ReaderParser((text) =>
    Tree.build({
      buffer: toBuffer(read(text), ids),
      nodeSet,
      topID: 0,
      length: text.length,
    })
  );
}
