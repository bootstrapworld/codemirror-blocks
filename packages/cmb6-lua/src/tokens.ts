// Lua's long brackets, which end only at a `]` with as many `=` as the one that opened them: `[==[ ... ]==]`, `--[[ ... ]]`.
import { ExternalTokenizer, type InputStream } from "@lezer/lr";
import { BlockComment, LongString, OpenComment } from "./parser.terms";

const DASH = 45,
  OPEN = 91,
  CLOSE = 93,
  EQUALS = 61;

/** the number of `=` of the long bracket that starts at `at`, or -1 */
function level(input: InputStream, at: number): number {
  if (input.peek(at) !== OPEN) return -1;
  let n = 0;
  while (input.peek(at + 1 + n) === EQUALS) n++;
  return input.peek(at + 1 + n) === OPEN ? n : -1;
}

export const long = new ExternalTokenizer((input) => {
  const comment = input.next === DASH && input.peek(1) === DASH;
  const start = comment ? 2 : 0;
  const n = level(input, start);
  if (n < 0) return;
  for (let i = 0; i < start + n + 2; i++) input.advance();
  while (input.next >= 0) {
    if (input.next === CLOSE) {
      let k = 0;
      while (input.peek(1 + k) === EQUALS) k++;
      if (k === n && input.peek(1 + k) === CLOSE) {
        for (let i = 0; i < n + 2; i++) input.advance();
        input.acceptToken(comment ? BlockComment : LongString);
        return;
      }
    }
    input.advance();
  }
  // (never closed: an error, and not a line comment with code after it)
  if (comment) input.acceptToken(OpenComment);
});
