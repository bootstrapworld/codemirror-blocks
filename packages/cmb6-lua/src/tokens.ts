// What the grammar's own tokens cannot say. Lua's long brackets end only at a `]` with as many `=` as the one that opened them
// (`[==[ ... ]==]`, `--[[ ... ]]`), and a body has to hold the comments at its start and end (lua.grammar).
import { ExternalTokenizer, type InputStream } from "@lezer/lr";
import {
  BlockComment,
  LongString,
  OpenComment,
  TailComment,
  bodyStart,
} from "./parser.terms";

const DASH = 45,
  OPEN = 91,
  CLOSE = 93,
  EQUALS = 61,
  NEWLINE = 10;

/** the number of `=` of the long bracket that starts at `at`, or -1 */
function level(input: InputStream, at: number): number {
  if (input.peek(at) !== OPEN) return -1;
  let n = 0;
  while (input.peek(at + 1 + n) === EQUALS) n++;
  return input.peek(at + 1 + n) === OPEN ? n : -1;
}

/** the offset after the long bracket of level `n` that closes what is read from `at`, or -1: never closed */
function closing(input: InputStream, at: number, n: number): number {
  for (let i = at; input.peek(i) >= 0; i++) {
    if (input.peek(i) !== CLOSE) continue;
    let k = 0;
    while (input.peek(i + 1 + k) === EQUALS) k++;
    if (k === n && input.peek(i + 1 + k) === CLOSE) return i + n + 2;
  }
  return -1;
}

/** the offset after the comment that starts at `at`, or -1 where none does (or one that is never closed) */
function commentEnd(input: InputStream, at: number): number {
  if (input.peek(at) !== DASH || input.peek(at + 1) !== DASH) return -1;
  const n = level(input, at + 2);
  if (n >= 0) return closing(input, at + n + 4, n);
  let i = at + 2;
  while (input.peek(i) >= 0 && input.peek(i) !== NEWLINE) i++;
  return i;
}

const isBlank = (c: number): boolean =>
  c >= 0 && /\s/.test(String.fromCharCode(c));

/** the offset of the first thing at or after `at` that is not blank or a comment */
function skipped(input: InputStream, at: number): number {
  for (let i = at; ;) {
    while (isBlank(input.peek(i))) i++;
    const end = commentEnd(input, i);
    if (end < 0) return i;
    i = end;
  }
}

/** is the word at `at` one that closes a `then`, `else` or `repeat` body? */
function closes(input: InputStream, at: number): boolean {
  let word = "";
  for (let i = 0; i < 7; i++) {
    const c = String.fromCharCode(Math.max(0, input.peek(at + i)));
    if (!/\w/.test(c)) break;
    word += c;
  }
  return /^(end|else|elseif|until)$/.test(word);
}

export const long = new ExternalTokenizer(
  (input, stack) => {
    // (a body starts at its first comment or statement, unless what comes goes on with the line of the parameters)
    if (input.next >= 0 && !isBlank(input.next) && stack.canShift(bodyStart)) {
      const at = skipped(input, 0);
      const next = String.fromCharCode(Math.max(0, input.peek(at)));
      const arrow = next === "-" && input.peek(at + 1) === 62; // `->`
      if (!":|&?<.(".includes(next) && !arrow) {
        input.acceptToken(bodyStart);
        return;
      }
    }
    const comment = input.next === DASH && input.peek(1) === DASH;
    const start = comment ? 2 : 0;
    const n = level(input, start);
    const end = comment
      ? commentEnd(input, 0)
      : n < 0
        ? -1
        : closing(input, n + 2, n);
    if (end < 0) {
      // (never closed: an error, and not a line comment with code after it)
      if (comment && n >= 0) {
        while (input.next >= 0) input.advance();
        input.acceptToken(OpenComment);
      }
      return;
    }
    const tail =
      comment &&
      stack.canShift(TailComment) &&
      closes(input, skipped(input, end));
    if (!tail && comment && n < 0) return; // (a line comment: the grammar's own)
    for (let i = 0; i < end; i++) input.advance();
    input.acceptToken(tail ? TailComment : comment ? BlockComment : LongString);
  },
  { contextual: true }
);
