/* The tokens of PHP that Lezer's own tokenizer cannot say. Adapted from @lezer/php (see LICENSE). */
import { ExternalTokenizer, type InputStream } from "@lezer/lr";
import * as terms from "./parser.terms";

/** the words of the language (in any case, but for those below), and the term of each */
const words: Record<string, number> = Object.assign(
  Object.create(null) as Record<string, number>,
  {
    abstract: terms.abstract,
    and: terms.and,
    array: terms.array,
    as: terms.as,
    true: terms.Boolean,
    false: terms.Boolean,
    break: terms._break,
    case: terms._case,
    catch: terms._catch,
    clone: terms.clone,
    const: terms._const,
    continue: terms._continue,
    declare: terms.declare,
    default: terms._default,
    do: terms._do,
    echo: terms.echo,
    else: terms._else,
    elseif: terms.elseif,
    enddeclare: terms.enddeclare,
    endfor: terms.endfor,
    endforeach: terms.endforeach,
    endif: terms.endif,
    endswitch: terms.endswitch,
    endwhile: terms.endwhile,
    extends: terms._extends,
    final: terms.final,
    finally: terms._finally,
    fn: terms.fn,
    for: terms._for,
    foreach: terms.foreach,
    function: terms._function,
    global: terms.global,
    goto: terms.goto,
    if: terms._if,
    implements: terms._implements,
    include: terms.include,
    include_once: terms.include_once,
    instanceof: terms._instanceof,
    insteadof: terms.insteadof,
    interface: terms._interface,
    list: terms.list,
    match: terms.match,
    namespace: terms.namespace,
    new: terms._new,
    null: terms._null,
    or: terms.or,
    print: terms.print,
    readonly: terms.readonly,
    require: terms._require,
    require_once: terms.require_once,
    return: terms._return,
    switch: terms._switch,
    throw: terms._throw,
    trait: terms.trait,
    try: terms._try,
    unset: terms.unset,
    use: terms.use,
    var: terms._var,
    public: terms.Visibility,
    private: terms.Visibility,
    protected: terms.Visibility,
    while: terms._while,
    xor: terms.xor,
    yield: terms._yield,
  }
);
export const keywords = (name: string, _stack?: unknown): number =>
  words[name.toLowerCase()] ?? -1;

const code = (c: string): number => c.charCodeAt(0);
const [LF, CR, TAB, SPACE] = [10, 13, 9, 32];
const isSpace = (ch: number): boolean =>
  ch === TAB || ch === LF || ch === CR || ch === SPACE;
const isLetter = (ch: number): boolean =>
  (ch >= 97 && ch <= 122) || (ch >= 65 && ch <= 90);
const isDigit = (ch: number): boolean => ch >= 48 && ch <= 57;
const startsName = (ch: number): boolean =>
  ch === 95 || ch >= 0x80 || isLetter(ch);
const isHex = (ch: number): boolean =>
  isDigit(ch) || (ch >= 97 && ch <= 102) || (ch >= 65 && ch <= 70);
/** is `text` what comes `offset` characters on? */
const ahead = (input: InputStream, text: string, offset = 0): boolean => {
  for (let i = 0; i < text.length; i++)
    if (input.peek(offset + i) !== code(text[i])) return false;
  return true;
};

/**
 * Does a text start outside PHP, where `before` is what stands before its first `<?`? Not if it has a `?>`; and code with a `<?php` too many
 * in it is still code: it has a variable or a function, and does not start with a tag.
 */
export const isPage = (before: string): boolean =>
  !before.includes("?>") &&
  (/^\s*</.test(before) || !/\$[a-z_]|\bfunction\b/i.test(before));

function startsOutside(input: InputStream): boolean {
  let before = "";
  for (let at = 0; ; at++) {
    const next = input.peek(at);
    if (next < 0) return false;
    if (next === code("<") && opensPhp(input, at)) return isPage(before);
    if (next === code("?") && input.peek(at + 1) === code(">")) return false;
    before += String.fromCharCode(next);
  }
}

/** the text outside PHP, up to the next `<?` and without the blank space around it */
export const html = new ExternalTokenizer((input, stack) => {
  if (stack.canShift(terms.phpStart) && !startsOutside(input)) {
    input.acceptToken(terms.phpStart);
    return;
  }
  if (!stack.canShift(terms.htmlEnd) && !stack.canShift(terms.HtmlText)) return;
  if (input.next < 0) {
    if (stack.canShift(terms.htmlEnd)) input.acceptToken(terms.htmlEnd);
    return;
  }
  if (isSpace(input.next)) {
    while (isSpace(input.next)) input.advance();
    input.acceptToken(terms.htmlSpace);
    return;
  }
  let said = 0; // (up to the last character that is no blank space)
  let at = 0;
  while (input.next >= 0 && !opensPhp(input)) {
    at++;
    if (!isSpace(input.next)) said = at;
    input.advance();
  }
  if (said) input.acceptToken(terms.HtmlText, said - at);
});
/** `<?php`, `<?=` or `<?` (not `<?xml`) */
const opensPhp = (input: InputStream, at = 0): boolean =>
  ahead(input, "<?", at) &&
  !/[xX]/.test(String.fromCharCode(input.peek(at + 2)));

const castTypes =
  /^(int|integer|bool|boolean|float|double|real|string|binary|array|object|unset)$/i;

/** the type of `(int) $x`, with its parentheses, and a heredoc or nowdoc */
export const expression = new ExternalTokenizer((input) => {
  if (input.next === code("(")) {
    let at = 1;
    while (isSpace(input.peek(at))) at++;
    let name = "";
    for (; isLetter(input.peek(at)); at++)
      name += String.fromCharCode(input.peek(at));
    while (isSpace(input.peek(at))) at++;
    if (input.peek(at) === code(")") && castTypes.test(name))
      input.acceptToken(terms.CastType, at + 1);
  } else if (ahead(input, "<<<")) heredoc(input);
});

function heredoc(input: InputStream): void {
  input.advance(3);
  while (input.next === SPACE || input.next === TAB) input.advance();
  const quote =
    input.next === code("'") || input.next === code('"') ? input.next : 0;
  if (quote) input.advance();
  if (!startsName(input.next)) return;
  let tag = "";
  for (; startsName(input.next) || isDigit(input.next); input.advance())
    tag += String.fromCharCode(input.next);
  if (quote) {
    if (input.next !== quote) return;
    input.advance();
  }
  if (input.next !== LF && input.next !== CR) return;
  while (input.next >= 0) {
    const starts = input.next === LF || input.next === CR;
    input.advance();
    if (!starts) continue;
    while (input.next === SPACE || input.next === TAB) input.advance();
    const after = input.peek(tag.length);
    if (!ahead(input, tag) || startsName(after) || isDigit(after)) continue;
    input.acceptToken(terms.HeredocString, tag.length);
    return;
  }
  // (one with no end is all that follows: `damaged` in the table says that it is an error)
  input.acceptToken(terms.HeredocString);
}

export const semicolon = new ExternalTokenizer((input, stack) => {
  if (ahead(input, "?>") && stack.canShift(terms.automaticSemicolon))
    input.acceptToken(terms.automaticSemicolon);
});

/** how long the escape sequence here is; 0: it is none */
function escapeLength(input: InputStream): number {
  const after = String.fromCharCode(input.peek(1));
  if ('nrtvef\\$"{'.includes(after)) return 2;
  if (after >= "0" && after <= "7") {
    let size = 2;
    while (size < 4 && input.peek(size) >= 48 && input.peek(size) <= 55) size++;
    return size;
  }
  if (after === "x" && isHex(input.peek(2)))
    return isHex(input.peek(3)) ? 4 : 3;
  if (after === "u" && input.peek(2) === code("{"))
    for (let size = 3; ; size++) {
      if (input.peek(size) === code("}")) return size + 1;
      if (!isHex(input.peek(size))) return 0;
    }
  return 0;
}

export const interpolated = new ExternalTokenizer((input, stack) => {
  let content = false;
  for (; ; content = true) {
    const { next } = input;
    if (
      next < 0 ||
      next === code('"') ||
      (next === code("$") &&
        (startsName(input.peek(1)) || input.peek(1) === code("{"))) ||
      ahead(input, "{$")
    )
      break;
    if (next === code("\\")) {
      const size = escapeLength(input);
      if (size) {
        if (content) break;
        input.acceptToken(terms.EscapeSequence, size);
        return;
      }
    } else if (
      !content &&
      (next === code("[") ||
        (ahead(input, "->") && startsName(input.peek(2))) ||
        (ahead(input, "?->") && startsName(input.peek(3)))) &&
      stack.canShift(terms.afterInterpolation)
    )
      break;
    input.advance();
  }
  if (content) input.acceptToken(terms.interpolatedStringContent);
});
