/*
 * The grammar has JSX and TypeScript in it, both switched off (Lezer's "dialects"). But where the parser mends a text that does not parse, it puts in
 * a token that would let it go on, and it does not ask whether that token is switched off. Before a stray `>` it put in the start of a JSX tag, and
 * read all the rest of the program as the text of that element, which is in no block: `>>> 3;` drew nothing, nor did what came after it. This parser
 * does not put in what is switched off. (With a dialect switched on by `configure`, it does.)
 */
import { parser as lezerParser } from "@lezer/javascript";

/** what is used of an `LRParser` that its own types leave out */
interface Recovery {
  /** the tokens that the parser can go on with in a state, each with the state after it, in one list */
  nextStates(state: number): number[];
  dialect: { flags: readonly boolean[]; allows(term: number): boolean };
  dialects: Record<string, number>;
}

/** the start of a JSX tag: read by a tokenizer that looks at the dialect itself, so the grammar does not count it as switched off */
const TAG = lezerParser.nodeSet.types.find((t) => t.name === "JSXStartTag")?.id;

function nextStates(this: Recovery, state: number): number[] {
  const all = (lezerParser as unknown as Recovery).nextStates(state);
  const { flags, allows } = this.dialect;
  const jsx = flags[Object.keys(this.dialects).indexOf("jsx")];
  const out: number[] = [];
  for (let i = 0; i < all.length; i += 2)
    if (allows.call(this.dialect, all[i]) && (jsx || all[i] !== TAG))
      out.push(all[i], all[i + 1]);
  return out;
}

export const parser: typeof lezerParser = Object.assign(
  Object.create(Object.getPrototypeOf(lezerParser) as object),
  lezerParser,
  { nextStates }
);
