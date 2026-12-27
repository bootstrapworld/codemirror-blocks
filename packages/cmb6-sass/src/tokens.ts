/* The tokens of SCSS that Lezer's own tokenizer cannot say. Adapted from @lezer/sass (see LICENSE). */
import { ExternalTokenizer, type InputStream } from "@lezer/lr";
import {
  callee,
  identifier,
  VariableName,
  queryIdentifier,
  QueryCallee,
  descendantOp,
  Unit,
  LineComment,
  Comment,
  InterpolationStart,
  InterpolationEnd,
  InterpolationContinue,
  noSemi,
  PlusOp,
  SignOp,
} from "./parser.terms";

const space = [
  9, 10, 11, 12, 13, 32, 133, 160, 5760, 8192, 8193, 8194, 8195, 8196, 8197,
  8198, 8199, 8200, 8201, 8202, 8232, 8233, 8239, 8287, 12288,
];
const [
  NEWLINE,
  SPACE,
  HASH,
  PERCENT,
  AMP,
  PAREN,
  STAR,
  PLUS,
  DASH,
  DOT,
  SLASH,
] = [..."\n #%&(*+-./"].map((c) => c.charCodeAt(0));
const [COLON, BRACKET, BACKSLASH, UNDERSCORE, BRACE, CLOSE] = [
  ...":[\\_{}",
].map((c) => c.charCodeAt(0));

const isAlpha = (ch: number): boolean =>
  (ch >= 65 && ch <= 90) || (ch >= 97 && ch <= 122) || ch >= 161;
const isDigit = (ch: number): boolean => ch >= 48 && ch <= 57;
const isHex = (ch: number): boolean =>
  isDigit(ch) || (ch >= 97 && ch <= 102) || (ch >= 65 && ch <= 70);
const inName = (ch: number): boolean =>
  isAlpha(ch) || isDigit(ch) || ch === DASH || ch === UNDERSCORE;
/** does `#{` start `offset` characters on? */
const opens = (input: InputStream, offset = 0): boolean =>
  input.peek(offset) === HASH && input.peek(offset + 1) === BRACE;

/** `//` to the end of its line, and `/*` to its end (or that of the text: `damaged` in the table says that this is an error) */
export const comments = new ExternalTokenizer((input) => {
  if (input.next !== SLASH) return;
  const kind = input.peek(1);
  if (kind === SLASH) {
    while (input.next !== NEWLINE && input.next >= 0) input.advance();
    input.acceptToken(LineComment);
  } else if (kind === STAR) {
    input.advance(2);
    while (input.next >= 0 && !(input.next === STAR && input.peek(1) === SLASH))
      input.advance();
    if (input.next >= 0) input.advance(2);
    input.acceptToken(Comment);
  }
});

/** the end of a statement that has no `;`: the last one of its block, or of the text */
export const noSemicolon = new ExternalTokenizer(
  (input, stack) => {
    if ((input.next === CLOSE || input.next < 0) && stack.canShift(noSemi))
      input.acceptToken(noSemi);
  },
  { contextual: true }
);

/**
 * `+` and `-` between two values, or before one: `a - b`, `a-1` and `$a +$b` are read as Sass does, by the blank space around the sign. A
 * number's own sign (`0 -1px`) is part of the number.
 */
export const signs = new ExternalTokenizer(
  (input, stack) => {
    if (input.next !== PLUS && input.next !== DASH) return;
    const before = input.peek(-1);
    const after = input.peek(1);
    const spaced = space.includes(before) || before < 0;
    const apart = space.includes(after);
    if (stack.canShift(PlusOp) && (apart || !spaced))
      input.acceptToken(PlusOp, 1);
    else if (stack.canShift(SignOp) && !apart) {
      if (isDigit(after) || (after === DOT && isDigit(input.peek(2)))) return;
      if (input.next === DASH && (inName(after) || opens(input, 1))) return;
      input.acceptToken(SignOp, 1);
    }
  },
  { contextual: true }
);

/** reads to the end of a name; false: there is none here. `dashes`: how many it starts with */
function readName(input: InputStream): { found: boolean; dashes: number } {
  let found = false;
  let dashes = 0;
  for (let i = 0; ; i++) {
    const { next } = input;
    if (next === BACKSLASH && input.peek(1) !== NEWLINE) {
      input.advance();
      if (isHex(input.next)) {
        while (isHex(input.next)) input.advance();
        if (input.next === SPACE) input.advance();
      } else if (input.next >= 0) input.advance();
      found = true;
    } else if (
      isAlpha(next) ||
      next === DASH ||
      next === UNDERSCORE ||
      (found && isDigit(next))
    ) {
      if (next !== DASH || i > 0) found = true;
      if (dashes === i && next === DASH) dashes++;
      input.advance();
    } else return { found, dashes };
  }
}

/** `#{`, with what is before it of the word that it is in (`a-#{$b}`) */
export const interpolationStart = new ExternalTokenizer((input) => {
  readName(input);
  if (opens(input)) input.acceptToken(InterpolationStart, 2);
});

const names = (id: number, variable: number, called: number) =>
  new ExternalTokenizer(
    (input, stack) => {
      const { found, dashes } = readName(input);
      if (!found) return;
      if (dashes >= 2 && stack.canShift(VariableName))
        input.acceptToken(variable);
      else input.acceptToken(input.next === PAREN ? called : id);
    },
    { contextual: true }
  );
export const identifiers = names(identifier, VariableName, callee);
export const queryIdentifiers = names(
  queryIdentifier,
  queryIdentifier,
  QueryCallee
);

/** the `}` of `#{ }`, with the rest of the word that it is in (`a-#{$b}-c`, `#{$n}%`) */
export const interpolationEnd = new ExternalTokenizer((input) => {
  if (input.next !== CLOSE) return;
  input.advance();
  while (inName(input.next)) input.advance();
  if (opens(input)) input.acceptToken(InterpolationContinue, 2);
  else {
    if (input.next === PERCENT && !inName(input.peek(1))) input.advance();
    input.acceptToken(InterpolationEnd);
  }
});

export const descendant = new ExternalTokenizer((input) => {
  if (!space.includes(input.peek(-1))) return;
  const { next } = input;
  if (
    isAlpha(next) ||
    [UNDERSCORE, HASH, DOT, BRACKET, DASH, AMP, STAR, PERCENT].includes(next) ||
    (next === COLON && (isAlpha(input.peek(1)) || input.peek(1) === COLON))
  )
    input.acceptToken(descendantOp);
});

export const unitToken = new ExternalTokenizer((input) => {
  if (space.includes(input.peek(-1))) return;
  if (input.next === PERCENT) {
    input.acceptToken(Unit, 1);
  } else if (isAlpha(input.next)) {
    do input.advance();
    while (isAlpha(input.next) || isDigit(input.next));
    input.acceptToken(Unit);
  }
});
