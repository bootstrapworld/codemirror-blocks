// from @lezer/go 1.0.2 (see go.grammar)
import { ExternalTokenizer, ContextTracker, type InputStream } from "@lezer/lr";
import {
  insertedSemi,
  space as spaceToken,
  IncDecOp,
  identifier,
  Rune,
  String,
  Number,
  _break,
  _continue,
  _return,
  fallthrough,
  closeParen as closeParenToken,
  closeBracket,
  closeBrace as closeBraceToken,
  boolWord,
  nilWord,
} from "./parser.terms";

const newline = 10,
  carriageReturn = 13,
  space = 32,
  tab = 9,
  slash = 47,
  star = 42,
  closeParen = 41,
  closeBrace = 125;

/** (changed: a block comment before the line break) where the comment at `scan` ends, or -1 when it goes over a line break or never ends */
function commentEnd(input: InputStream, scan: number): number {
  for (let at = scan + 2; ; at++) {
    const next = input.peek(at);
    if (next < 0 || next == newline) return -1;
    if (next == star && input.peek(at + 1) == slash) return at + 2;
  }
}

export const semicolon = new ExternalTokenizer(
  (input, stack) => {
    for (let scan = 0, next = input.next, commented = false; ;) {
      // (changed: a block comment is like a space, and one with a line break in it like a line break. The `;` goes before it)
      if (stack.context && next == slash && input.peek(scan + 1) == star) {
        const end = commentEnd(input, scan);
        if (end < 0) {
          input.acceptToken(insertedSemi);
          break;
        }
        next = input.peek((scan = end));
        commented = true;
        continue;
      }
      if (
        (stack.context &&
          (next < 0 ||
            next == newline ||
            next == carriageReturn ||
            (next == slash && input.peek(scan + 1) == slash))) ||
        // (a bracket after a comment: the `;` is asked for again there)
        (!commented && (next == closeParen || next == closeBrace))
      )
        input.acceptToken(insertedSemi);
      if (next != space && next != tab) break;
      next = input.peek(++scan);
    }
  },
  { contextual: true }
);

const trackedTokens = new Set([
  IncDecOp,
  identifier,
  Rune,
  String,
  Number,
  _break,
  _continue,
  _return,
  fallthrough,
  closeParenToken,
  closeBracket,
  closeBraceToken,
  // (changed: Go ends a statement after `true`, `false` and `nil` too)
  boolWord,
  nilWord,
]);

export const trackTokens = new ContextTracker<boolean>({
  start: false,
  shift: (context, term) =>
    term == spaceToken ? context : trackedTokens.has(term),
});
