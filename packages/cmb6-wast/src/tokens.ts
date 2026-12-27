// The words and signs that a regular expression cannot tell apart
import { ExternalTokenizer, type InputStream } from "@lezer/lr";
import * as terms from "./parser.terms";

const special: Record<string, number> = {
  block: terms.block,
  loop: terms.loop,
  if: terms._if,
  else: terms._else,
  end: terms.end,
  try: terms._try,
  try_table: terms.try_table,
  catch: terms._catch,
  catch_all: terms.catch_all,
  delegate: terms.delegate,
};
const TYPE =
  /^([if](32|64)|v128|i8|i16|i8x16|i16x8|[if](32x4|64x2)|(null)?(any|eq|i31|struct|array|func|extern|exn|string)ref|nullref)$/;
/** the instructions with no `.` in their name */
const PLAIN =
  /^(unreachable|nop|drop|select|return|throw|throw_ref|rethrow|br|br_\w+|(return_)?call(_indirect|_ref)?)$/;

/** what a word is: an instruction, a type, a word that starts or ends a part of a program, or (-1) any other */
export function words(word: string, _stack?: unknown): number {
  if (Object.prototype.hasOwnProperty.call(special, word)) return special[word];
  if (TYPE.test(word)) return terms.Type;
  if (PLAIN.test(word) || /^[a-z]\w*\.\w/.test(word)) return terms.Op;
  return -1;
}

/** the words after a `(` that say more of the instruction before it, and are no instruction themselves */
const ABOUT =
  /^(result|param|type|ref|catch|catch_ref|catch_all|catch_all_ref)$/;
const isWord = (c: number): boolean =>
  (c >= 97 && c <= 122) || (c >= 48 && c <= 57) || c === 95 || c === 46;
const isSpace = (c: number): boolean =>
  c === 32 || c === 9 || c === 10 || c === 13;

const [OPEN, CLOSE, SEMI] = [40, 41, 59];

export const signs = new ExternalTokenizer((input: InputStream) => {
  if (input.next !== OPEN) return;
  if (input.peek(1) === SEMI) {
    // (one block comment can be in another; one that nothing closes goes on to the end)
    let depth = 0;
    do {
      const next = input.peek(1);
      if (input.next === OPEN && next === SEMI) depth++;
      else if (input.next === SEMI && next === CLOSE) depth--;
      else {
        input.advance();
        continue;
      }
      input.advance(2);
    } while (depth && input.next >= 0);
    input.acceptToken(terms.BlockComment);
    return;
  }
  let at = 1;
  while (isSpace(input.peek(at))) at++;
  let word = "";
  for (; isWord(input.peek(at)); at++)
    word += String.fromCharCode(input.peek(at));
  input.acceptToken(ABOUT.test(word) ? terms.typeOpen : terms.open, 1);
});
