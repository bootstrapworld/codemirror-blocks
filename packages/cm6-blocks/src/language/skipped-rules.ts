/*
 * A long program with many comments has no parse errors because of them. Lezer (`@lezer/lr` 1.4.13, and 1.4.14 too) closes what it is reading by
 * force, with an error, when more than 300 large nodes in a row start at the same place: a tree that deep (`1 + 1 + 1 ...`) would overflow the
 * stack of whoever walks it. But a skipped piece that the grammar writes as a rule (a comment on a line of its own in Python, a directive in
 * C++, a block comment in JavaScript, CSS, Rust and Go) is counted as if it started where the list around it does, although it nests nothing, so
 * the 300th comment of a program broke the statement after it. Lezer does not count a rule whose node type is anonymous. These rules have no
 * node type at all, so they are given an anonymous one here.
 */
import { NodeSet, NodeType, type Parser } from "@lezer/common";

/** what is used of an `LRParser`; its own types leave out the tables */
interface Tables {
  /** six numbers for each state */
  states: Uint32Array;
  nodeSet: NodeSet;
  allActions(state: number, action: (action: number) => void): unknown;
}

/** the bits of an action: it reduces, and to a skipped rule (the parser stays in the state it was in) */
const REDUCE = 1 << 16;
const STAY = 1 << 18;
const RULE = 0xffff;
const STATE_SIZE = 6;

/** the skipped rules that have no node type */
function skippedRules(p: Tables): Set<number> {
  const out = new Set<number>();
  for (let state = 0; state < p.states.length / STATE_SIZE; state++)
    p.allActions(state, (action) => {
      const rule = action & RULE;
      if (action & REDUCE && action & STAY && rule >= p.nodeSet.types.length)
        out.add(rule);
    });
  return out;
}

const done = new WeakMap<Parser, Parser>();

/** `parser`, or one like it that does not count skipped rules as nesting (the same one each time, so that its trees can be reused) */
export function withoutSkippedRules(parser: Parser): Parser {
  const known = done.get(parser);
  if (known) return known;
  const p = parser as Parser & Partial<Tables>;
  let out = parser;
  // (a reader of our own has no tables)
  if (p.states && p.allActions && p.nodeSet) {
    const lr = p as Parser & Tables;
    const skipped = skippedRules(lr);
    if (skipped.size) {
      const types = lr.nodeSet.types.slice();
      // (a type's id is its place in the list, so the rules between need one too: they have a name, and are counted as before)
      for (let id = types.length; id <= Math.max(...skipped); id++)
        types.push(
          NodeType.define(skipped.has(id) ? { id } : { id, name: "(rule)" })
        );
      // (not `configure`, whose copy takes half as long again to parse; `configure` does not work on this one, and the editor never calls it)
      out = Object.create(lr, { nodeSet: { value: new NodeSet(types) } });
    }
  }
  done.set(parser, out);
  done.set(out, out);
  return out;
}
