/**
 * The Pyret reader: a tokenizer and a recursive-descent parser written from Pyret's own grammar
 * (brownplt/pyret-lang, `src/js/base/pyret-grammar.bnf` and `pyret-tokenizer.js`), which make a tree of `N` nodes.
 * Whitespace matters to Pyret in three places, as in its tokenizer: `f(x)` (a call) is not `f (x)` (two expressions),
 * `a - b` is subtraction and `a-b` is one name, and `f<A>` is an instantiation while `a < b` is a comparison.
 */

/** a node of the tree we build: kids lie inside it, in order, comments among them */
export interface N {
  type: string;
  from: number;
  to: number;
  kids: N[];
}

/** a parse error: where, and what is wrong */
export interface ReadError {
  from: number;
  to: number;
  message: string;
}

// ---- tokens ----

interface Tok {
  /** NAME, NUMBER, STRING, EOF, PARENSPACE, PARENNOSPACE, PARENAFTERBRACE, LANGLE, RANGLE, BAD, or the keyword or sign itself */
  t: string;
  from: number;
  to: number;
  /** whitespace (or a block comment) before it */
  ws: boolean;
  /** comments before it, not yet put into a node */
  comments: N[];
  /** the sentence for a token that is wrong in itself */
  bad?: string;
}

const KEYWORDS = [
  "and",
  "as",
  "ascending",
  "ask",
  "because",
  "by",
  "cases",
  "check",
  "data",
  "descending",
  "do",
  "does-not-raise",
  "else if",
  "else",
  "end",
  "examples",
  "extend",
  "extract",
  "false",
  "for",
  "from",
  "fun",
  "hiding",
  "if",
  "import",
  "include",
  "is",
  "is==",
  "is=~",
  "is<=>",
  "is-not",
  "is-not==",
  "is-not=~",
  "is-not<=>",
  "is-roughly",
  "is-not-roughly",
  "lam",
  "lazy",
  "let",
  "letrec",
  "load-table",
  "method",
  "module",
  "newtype",
  "of",
  "or",
  "order",
  "provide",
  "provide-types",
  "raises",
  "raises-other-than",
  "raises-satisfies",
  "raises-violates",
  "reactor",
  "rec",
  "ref",
  "sanitize",
  "satisfies",
  "select",
  "shadow",
  "sieve",
  "spy",
  "transform",
  "true",
  "type",
  "type-let",
  "use",
  "using",
  "var",
  "violates",
  "when",
].sort((a, b) => b.length - a.length);

/** a word with a colon right after it is one token (`else:`, `where:`) */
const COLON_WORD =
  /^(?:block|check|doc|else|examples|otherwise|provide|row|sharing|source|table|then|where|with):/;
const NAME = /[_a-zA-Z][_a-zA-Z0-9]*(?:-+[_a-zA-Z0-9]+)*/y;
const NUMBER = /~?[+-]?(?:\d+\/\d+|\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)/y;
const WS = /\s/;
/** the signs that are operators, longest first; they need a space on each side */
const OPS = [
  "<=>",
  "<=",
  ">=",
  "==",
  "=~",
  "<>",
  "^",
  "+",
  "-",
  "*",
  "/",
  "<",
  ">",
];
/** after these a `(` is the start of an expression, not a call */
const PAREN_EXPR = new Set([
  "and",
  "ask",
  "because",
  "does-not-raise",
  "examples",
  "is",
  "is==",
  "is=~",
  "is<=>",
  "is-not",
  "is-not==",
  "is-not=~",
  "is-not<=>",
  "is-roughly",
  "is-not-roughly",
  "or",
  "raises",
  "raises-other-than",
  "raises-satisfies",
  "raises-violates",
  "satisfies",
  "violates",
  "when",
  "block:",
  "check:",
  "doc:",
  "else:",
  "examples:",
  "otherwise:",
  "provide:",
  "sharing:",
  "then:",
  "where:",
  "with:",
  "[",
  ",",
  ":=",
  ":",
  "|",
  "=",
  "=>",
  "::",
  "PARENSPACE",
  "PARENNOSPACE",
  "PARENAFTERBRACE",
  ...OPS,
]);

// eslint-disable-next-line complexity -- flat: one case per kind of token
function tokenize(text: string): Tok[] {
  const toks: Tok[] = [];
  const end = text.length;
  let pos = 0;
  let ws = true;
  let comments: N[] = [];
  const push = (t: string, from: number, to: number, bad?: string): void => {
    toks.push({ t, from, to, ws, comments, ...(bad ? { bad } : {}) });
    comments = [];
    ws = false;
    pos = to;
  };
  for (;;) {
    // whitespace and comments
    while (pos < end) {
      if (WS.test(text[pos])) {
        ws = true;
        pos++;
      } else if (text[pos] === "#") {
        const from = pos;
        if (text[pos + 1] === "|") {
          let depth = 0;
          let closed = false;
          while (pos < end) {
            if (text.startsWith("#|", pos)) {
              depth++;
              pos += 2;
            } else if (text.startsWith("|#", pos)) {
              depth--;
              pos += 2;
              if (depth === 0) {
                closed = true;
                break;
              }
            } else pos++;
          }
          if (!closed) {
            push("BAD", from, end, "this comment is not closed with |#");
            break;
          }
          comments.push({ type: "BlockComment", from, to: pos, kids: [] });
          ws = true;
        } else {
          while (pos < end && text[pos] !== "\n" && text[pos] !== "\r") pos++;
          comments.push({ type: "LineComment", from, to: pos, kids: [] });
        }
      } else break;
    }
    if (pos >= end) {
      toks.push({ t: "EOF", from: end, to: end, ws, comments });
      return toks;
    }
    const from = pos;
    const c = text[pos];
    const rest = text.slice(pos, pos + 24);
    const prev = toks.length ? toks[toks.length - 1] : null;
    const spaceAfter = (n: number): boolean =>
      pos + n >= end || WS.test(text[pos + n]) || text[pos + n] === "#";

    // strings
    if (c === '"' || c === "'" || rest.startsWith("```")) {
      const q = rest.startsWith("```") ? "```" : c;
      let p = pos + q.length;
      let closed = false;
      while (p < end) {
        if (text[p] === "\\" && q !== "```") p += 2;
        else if (text.startsWith(q, p)) {
          p += q.length;
          closed = true;
          break;
        } else if (q !== "```" && (text[p] === "\n" || text[p] === "\r")) break;
        else p++;
      }
      if (!closed) {
        let stop = Math.min(p, end);
        if (q !== "```") stop = Math.min(stop, end);
        push(
          "BAD",
          from,
          Math.max(stop, from + 1),
          "this string is not closed"
        );
      } else push("STRING", from, p);
      continue;
    }
    // `else:`, `where:` ...
    const cw = COLON_WORD.exec(rest);
    if (cw) {
      push(cw[0], from, from + cw[0].length);
      continue;
    }
    // keywords
    let kw: string | null = null;
    for (const k of KEYWORDS) {
      if (text.startsWith(k, pos)) {
        const after = text[pos + k.length];
        if (after === undefined || !/[-_A-Za-z0-9]/.test(after)) {
          kw = k;
          break;
        }
      }
    }
    if (kw) {
      push(kw, from, from + kw.length);
      continue;
    }
    // numbers
    if (/[~+\-0-9]/.test(c)) {
      NUMBER.lastIndex = pos;
      const m = NUMBER.exec(text);
      if (m) {
        push("NUMBER", from, from + m[0].length);
        continue;
      }
    }
    if (/[_a-zA-Z]/.test(c)) {
      NAME.lastIndex = pos;
      const m = NAME.exec(text) as RegExpExecArray;
      push("NAME", from, from + m[0].length);
      continue;
    }
    if (rest.startsWith("...")) {
      push("...", from, from + 3);
      continue;
    }
    // operators: a space on each side, else it is wrong (or an angle bracket)
    let op: string | null = null;
    for (const o of OPS)
      if (text.startsWith(o, pos)) {
        op = o;
        break;
      }
    if (op && !(op === "-" && rest.startsWith("->"))) {
      const flanked = (prev === null || ws) && spaceAfter(op.length);
      if (flanked) {
        push(op, from, from + op.length);
        continue;
      }
      if (op === "*") {
        push("STAR", from, from + 1);
        continue;
      }
      if (op === "<") {
        push("LANGLE", from, from + 1);
        continue;
      }
      if (op === ">") {
        push("RANGLE", from, from + 1);
        continue;
      }
      push(
        "BAD",
        from,
        from + op.length,
        `the operator ${op} needs a space on each side`
      );
      continue;
    }
    if (rest.startsWith("->")) {
      push("->", from, from + 2);
      continue;
    }
    if (rest.startsWith("=>")) {
      push("=>", from, from + 2);
      continue;
    }
    if (rest.startsWith("::")) {
      push("::", from, from + 2);
      continue;
    }
    if (rest.startsWith(":=")) {
      push(":=", from, from + 2);
      continue;
    }
    if (c === "(") {
      const exprParen = ws || prev === null || PAREN_EXPR.has(prev.t);
      push(
        prev && prev.t === "{" && !ws
          ? "PARENAFTERBRACE"
          : exprParen
            ? "PARENSPACE"
            : "PARENNOSPACE",
        from,
        from + 1
      );
      continue;
    }
    if ("){}[],;!%|:=.\\".includes(c)) {
      push(c, from, from + 1);
      continue;
    }
    push("BAD", from, from + 1, `Pyret does not know the character ${c}`);
  }
}

// ---- the parser ----

class PErr {
  constructor(
    public at: number,
    public message: string
  ) {}
}

/** tokens that start an expression and cannot go on the one before them: where a method's body starts when its colon is missing */
const BODY_START = new Set([
  "NAME",
  "NUMBER",
  "STRING",
  "true",
  "false",
  "if",
  "cases",
  "ask",
  "for",
  "when",
  "lam",
  "method",
  "block:",
]);
/** the tokens that open a form closed by `end` (for error recovery; a guess, never a parse) */
const OPENERS = new Set([
  "fun",
  "lam",
  "method",
  "if",
  "ask",
  "cases",
  "for",
  "when",
  "data",
  "let",
  "letrec",
  "type-let",
  "spy",
  "reactor",
  "block:",
  "check:",
  "examples:",
  "table:",
  "provide:",
]);
/** tokens that end a run of statements */
const STOP = new Set([
  "end",
  "where:",
  "else",
  "else if",
  "else:",
  "|",
  "}",
  ")",
  "]",
  ",",
  "EOF",
  "then:",
  "=>",
  "sharing:",
  "with:",
]);
const CHECK_OPS = new Set([
  "is",
  "is==",
  "is=~",
  "is<=>",
  "is-roughly",
  "is-not-roughly",
  "is-not",
  "is-not==",
  "is-not=~",
  "is-not<=>",
  "raises",
  "raises-other-than",
  "satisfies",
  "violates",
  "raises-satisfies",
  "raises-violates",
]);
const BINOPS = new Set([...OPS, "and", "or"]);

class Reader {
  toks: Tok[];
  i = 0;
  /** the end of the last token taken */
  last = 0;
  errors: ReadError[] = [];
  constructor(private text: string) {
    this.toks = tokenize(text);
  }

  get tok(): Tok {
    return this.toks[this.i];
  }
  peekT(k: number): string {
    return this.toks[Math.min(this.i + k, this.toks.length - 1)].t;
  }
  at(t: string): boolean {
    return this.toks[this.i].t === t;
  }
  /** the comments before the next token go into `into` */
  flush(into: N[]): void {
    const t = this.toks[this.i];
    if (t.comments.length) {
      into.push(...t.comments);
      t.comments = [];
    }
  }
  /** take a token; the comments before it go into `kids` */
  eat(kids: N[]): Tok {
    this.flush(kids);
    const t = this.toks[this.i];
    if (t.bad) throw new PErr(this.i, t.bad);
    if (t.t !== "EOF") this.i++;
    this.last = t.to;
    return t;
  }
  /**
   * throw `message`, unless a token that is wrong in itself is the cause: the next one, or (at the end of the program) the one before it,
   * which may have taken the rest of the text with it, as an unclosed comment or string does
   */
  fail(message: string): never {
    const t = this.tok;
    const bad = t.t === "EOF" ? this.toks[this.i - 1]?.bad : t.bad;
    throw new PErr(this.i, bad ?? message);
  }
  expect(kids: N[], t: string, what = t): Tok {
    if (this.tok.t === t) return this.eat(kids);
    return this.fail(
      `expected ${what}, found ${this.tok.t === "EOF" ? "the end of the program" : this.describeTok()}`
    );
  }
  describeTok(): string {
    const t = this.tok;
    return `'${this.text.slice(t.from, t.to)}'`;
  }
  node(type: string, from: number, kids: N[]): N {
    // a comment before the node's first token went into its kids (`eat` flushes the token's comments): the node begins where its first kid
    // does, so that no child lies outside its parent (soak seeds 351141, 366849, 310795, 326231: a comment before a variant or a table row)
    const first = kids.length ? kids[0].from : from;
    return { type, from: Math.min(from, first), to: this.last, kids };
  }
  /** a leaf made of the next token */
  leaf(into: N[], type: string, t: string): N {
    this.flush(into);
    const tok = this.expect([], t, t === "NAME" ? "a name" : t);
    return { type, from: tok.from, to: tok.to, kids: [] };
  }

  program(): N[] {
    const kids: N[] = [];
    while (!this.at("EOF")) this.safe(kids, true);
    this.flush(kids);
    return kids;
  }

  /** the token of the last method shorthand read without its colon (-1: none), for the recovery in `safe` */
  noColonAt = -1;
  /** a statement, or an error node for what could not be read */
  safe(into: N[], top: boolean): void {
    this.flush(into);
    const startI = this.i;
    const n = into.length;
    try {
      into.push(this.stmt(into));
    } catch (e) {
      if (!(e instanceof PErr)) throw e;
      into.length = n;
      const stopAtErr = !top && STOP.has(this.toks[e.at].t);
      while (
        this.i < this.toks.length - 1 &&
        (this.i < e.at || (this.i === e.at && !stopAtErr))
      )
        this.i++;
      if (this.i === startI && !this.at("EOF")) this.i++;
      // the forms this statement opened are closed by their own `end`s: skip to them,
      // so the rest of the form is not read as statements of its own
      let depth = 0;
      for (let k = startI; k < this.i; k++) depth += this.depthAt(k);
      while (depth > 0 && !this.at("EOF")) {
        depth += this.depthAt(this.i);
        this.i++;
      }
      // a method that lost its colon inside braces: its `end` is not the end of the object, the `}` after it is (one error, the rest reads)
      if (this.noColonAt >= startI && this.noColonAt < this.i) {
        let braces = 0;
        for (let k = startI; k < this.i; k++) {
          if (this.toks[k].t === "{") braces++;
          else if (this.toks[k].t === "}") braces--;
        }
        while (braces > 0 && !this.at("EOF") && !this.at("end")) {
          if (this.at("{")) braces++;
          else if (this.at("}")) braces--;
          this.i++;
        }
      }
      const from = this.toks[startI].from;
      const to = Math.max(
        from,
        this.i > startI ? this.toks[this.i - 1].to : from
      );
      this.last = to;
      this.errors.push({ from, to, message: e.message });
      into.push({ type: "⚠", from, to, kids: [] });
    }
  }

  /** is the token at `k` the name of a method shorthand `m(self): ... end` (the parenthesis closes before a colon or an arrow) */
  isShorthand(k: number): boolean {
    if (this.toks[k].t !== "NAME" || this.toks[k + 1]?.t !== "PARENNOSPACE")
      return false;
    let j = k + 2;
    for (let d = 1; d > 0 && this.toks[j].t !== "EOF"; j++) {
      if (this.toks[j].t.startsWith("PAREN")) d++;
      else if (this.toks[j].t === ")") d--;
    }
    return this.toks[j]?.t === ":" || this.toks[j]?.t === "->";
  }

  /**
   * is the token at `k` a method shorthand that has lost its colon: `m(self) 1 end` in an object. A name, its parenthesis, and after the
   * matching one a token that starts an expression and cannot go on one (two expressions side by side are no tuple or call), where the
   * colon or the arrow would be
   */
  isShorthandNoColon(k: number): boolean {
    if (this.toks[k].t !== "NAME" || this.toks[k + 1]?.t !== "PARENNOSPACE")
      return false;
    let j = k + 2;
    for (let d = 1; d > 0 && this.toks[j].t !== "EOF"; j++) {
      if (this.toks[j].t.startsWith("PAREN")) d++;
      else if (this.toks[j].t === ")") d--;
    }
    return BODY_START.has(this.toks[j]?.t);
  }

  /**
   * +1 for the token at `k` if it opens a form closed by `end`, -1 for `end`. A method shorthand
   * (`m(self): ... end` after `sharing:`, `with:`, a comma or `{`) has no keyword: it is a name,
   * its parenthesis, and a colon or arrow after the matching one
   */
  depthAt(k: number): number {
    const t = this.toks[k].t;
    if (t === "end") return -1;
    if (OPENERS.has(t)) return 1;
    if (this.isShorthand(k) || this.isShorthandNoColon(k)) {
      const prev = this.toks[k - 1]?.t;
      if (
        prev === "sharing:" ||
        prev === "with:" ||
        prev === "," ||
        prev === "{"
      )
        return 1;
    }
    // right after `sharing:` or `with:` a name and a parenthesis are a method, with its colon or without
    if (
      t === "NAME" &&
      this.toks[k + 1]?.t === "PARENNOSPACE" &&
      (this.toks[k - 1]?.t === "sharing:" || this.toks[k - 1]?.t === "with:")
    )
      return 1;
    return 0;
  }

  /** a run of statements as a node of `type` (its comments inside) */
  block(type: string, kids: N[]): N {
    const body: N[] = [];
    this.flush(body);
    const from = this.last;
    while (!STOP.has(this.tok.t)) this.safe(body, false);
    this.flush(body);
    const n: N = {
      type,
      from: body.length ? body[0].from : from,
      to: body.length ? body[body.length - 1].to : from,
      kids: body,
    };
    // (comments are no tokens: a body of comments only must still be inside the node that holds it; soak seed 326231)
    this.last = Math.max(this.last, n.to);
    kids.push(n);
    return n;
  }

  // eslint-disable-next-line complexity -- flat: one case per kind of statement
  stmt(into: N[]): N {
    this.flush(into);
    const t = this.tok.t;
    const from = this.tok.from;
    switch (t) {
      case "fun":
        return this.fun(from);
      case "data":
        return this.data(from);
      case "type": {
        const kids: N[] = [];
        this.eat(kids);
        kids.push(this.leaf(kids, "Name", "NAME"));
        this.tyParams(kids);
        this.expect(kids, "=");
        kids.push(this.ann(kids));
        return this.node("TypeDef", from, kids);
      }
      case "newtype": {
        const kids: N[] = [];
        this.eat(kids);
        kids.push(this.leaf(kids, "Name", "NAME"));
        this.expect(kids, "as");
        kids.push(this.leaf(kids, "Name", "NAME"));
        return this.node("NewType", from, kids);
      }
      case "shadow": {
        const kids: N[] = [];
        kids.push(this.binding(kids));
        this.expect(kids, "=");
        kids.push(this.binop(kids));
        return this.node("Let", from, kids);
      }
      case "var":
      case "rec": {
        const kids: N[] = [];
        this.eat(kids);
        kids.push(this.binding(kids));
        this.expect(kids, "=");
        kids.push(this.binop(kids));
        return this.node(t === "var" ? "Var" : "Rec", from, kids);
      }
      case "when": {
        const kids: N[] = [];
        this.eat(kids);
        kids.push(this.binop(kids));
        this.colon(kids);
        this.block("Block", kids);
        this.expect(kids, "end");
        return this.node("When", from, kids);
      }
      case "check":
      case "examples":
      case "check:":
      case "examples:": {
        const kids: N[] = [];
        this.eat(kids);
        if (t === "check" || t === "examples") {
          kids.push(this.leaf(kids, "String", "STRING"));
          this.expect(kids, ":");
        }
        this.block("Block", kids);
        this.expect(kids, "end");
        return this.node(
          t.startsWith("check") ? "Check" : "Examples",
          from,
          kids
        );
      }
      case "use": {
        const kids: N[] = [];
        this.eat(kids);
        kids.push(this.leaf(kids, "Name", "NAME"));
        kids.push(this.importSource(kids));
        return this.node("Use", from, kids);
      }
      case "include": {
        const kids: N[] = [];
        this.eat(kids);
        if (this.at("from")) {
          this.eat(kids);
          kids.push(this.moduleRef(kids));
          this.expect(kids, ":");
          this.specs(kids);
          return this.node("IncludeFrom", from, kids);
        }
        kids.push(this.importSource(kids));
        return this.node("Include", from, kids);
      }
      case "import": {
        const kids: N[] = [];
        this.eat(kids);
        // `import a, b from source` or `import source as name`
        if (this.at("NAME") && this.peekT(1) !== "PARENNOSPACE") {
          let j = this.i + 1;
          while (this.toks[j]?.t === ",") j += 2;
          if (this.toks[j]?.t === "from") {
            kids.push(this.leaf(kids, "Name", "NAME"));
            while (this.at(",")) {
              this.eat(kids);
              kids.push(this.leaf(kids, "Name", "NAME"));
            }
            this.expect(kids, "from");
            kids.push(this.importSource(kids));
            return this.node("ImportFrom", from, kids);
          }
        }
        kids.push(this.importSource(kids));
        this.expect(kids, "as");
        kids.push(this.leaf(kids, "Name", "NAME"));
        return this.node("Import", from, kids);
      }
      case "provide:": {
        const kids: N[] = [];
        this.eat(kids);
        this.specs(kids);
        return this.node("ProvideBlock", from, kids);
      }
      case "provide": {
        const kids: N[] = [];
        this.eat(kids);
        if (this.at("from")) {
          this.eat(kids);
          kids.push(this.moduleRef(kids));
          this.expect(kids, ":");
          this.specs(kids);
          return this.node("ProvideBlock", from, kids);
        }
        if (this.at("*") || this.at("STAR")) {
          kids.push(this.leaf(kids, "Star", this.tok.t));
          return this.node("Provide", from, kids);
        }
        kids.push(this.stmt(kids));
        this.expect(kids, "end");
        return this.node("Provide", from, kids);
      }
      case "provide-types": {
        const kids: N[] = [];
        this.eat(kids);
        if (this.at("*") || this.at("STAR"))
          kids.push(this.leaf(kids, "Star", this.tok.t));
        else kids.push(this.ann(kids));
        return this.node("ProvideTypes", from, kids);
      }
      case "spy": {
        const kids: N[] = [];
        this.eat(kids);
        if (!this.at(":")) {
          this.flush(kids);
          const f = this.tok.from;
          const k: N[] = [];
          k.push(this.binop(k));
          kids.push(this.node("SpyMessage", f, k));
        }
        this.expect(kids, ":");
        while (!this.at("end")) {
          if (this.at("NAME") && this.peekT(1) === ":") {
            this.flush(kids);
            const f = this.tok.from;
            const k: N[] = [];
            k.push(this.leaf(k, "Prop", "NAME"));
            this.eat(k);
            k.push(this.binop(k));
            kids.push(this.node("SpyField", f, k));
          } else kids.push(this.binop(kids));
          if (this.at(",")) this.eat(kids);
          else break;
        }
        this.expect(kids, "end");
        return this.node("Spy", from, kids);
      }
      case "{": {
        // `{a; b} = ...`: a tuple binding (its parts may be `shadow a`, which is no expression)
        let depth = 0;
        let j = this.i;
        for (; this.toks[j].t !== "EOF"; j++) {
          if (this.toks[j].t === "{") depth++;
          else if (this.toks[j].t === "}" && --depth === 0) break;
        }
        const next = this.toks[Math.min(j + 1, this.toks.length - 1)].t;
        if (next === "=" || next === "as") {
          const kids: N[] = [];
          kids.push(this.binding(kids));
          this.expect(kids, "=");
          kids.push(this.binop(kids));
          return this.node("Let", from, kids);
        }
        return this.exprStmt(into);
      }
      default:
        return this.exprStmt(into);
    }
  }

  /** an expression, or what an expression starts: a let, an assignment, a contract, a test */
  exprStmt(into: N[]): N {
    const from = this.tok.from;
    const e = this.binop(into);
    const t = this.tok.t;
    if (t === "=" || t === "::" || t === ":=") {
      const kids: N[] = [];
      if (t === ":=") {
        if (e.type !== "Name") this.fail("only a name can be assigned to");
        kids.push(e);
        this.eat(kids);
        kids.push(this.binop(kids));
        return this.node("Assign", from, kids);
      }
      if (e.type === "Name") {
        if (t === "::") {
          this.eat(kids);
          const b: N[] = [e];
          // (`x :: Number = 5` is a binding, `f :: Number -> Number` a contract)
          const ty: N[] = [];
          this.tyParams(ty);
          const anns = this.annOrArrow(b);
          if (this.at("=") && !ty.length && anns.type !== "AnnArrow") {
            b.push(anns);
            const bind = this.node("Binding", from, b);
            kids.push(bind);
            this.eat(kids);
            kids.push(this.binop(kids));
            return this.node("Let", from, kids);
          }
          return this.node("Contract", from, [e, ...ty, anns]);
        }
        const bind: N = { type: "Binding", from: e.from, to: e.to, kids: [e] };
        kids.push(bind);
        this.eat(kids);
        kids.push(this.binop(kids));
        return this.node("Let", from, kids);
      }
      if (e.type === "Tuple" && t === "=") {
        const bind = this.toBinding(e);
        kids.push(bind);
        this.eat(kids);
        kids.push(this.binop(kids));
        return this.node("Let", from, kids);
      }
      this.fail(
        `${t === "=" ? "the left of = must be a name" : "unexpected " + t}`
      );
    }
    if (CHECK_OPS.has(t)) {
      const kids: N[] = [e];
      const op = this.eat(kids);
      kids.push({ type: "CheckOp", from: op.from, to: op.to, kids: [] });
      if (this.at("%")) {
        const r: N[] = [];
        this.eat(r);
        if (this.tok.t !== "PARENSPACE" && this.tok.t !== "PARENNOSPACE")
          this.fail("expected ( after %");
        this.eat(r);
        r.push(this.binop(r));
        this.expect(r, ")");
        kids.push(this.node("Refine", r[0].from, r));
      }
      kids.push(this.binop(kids));
      if (this.at("because")) {
        const r: N[] = [];
        const f = this.tok.from;
        this.eat(r);
        r.push(this.binop(r));
        kids.push(this.node("Because", f, r));
      }
      return this.node("Test", from, kids);
    }
    if (t === "does-not-raise") {
      const kids: N[] = [e];
      const op = this.eat(kids);
      kids.push({ type: "CheckOp", from: op.from, to: op.to, kids: [] });
      return this.node("Test", from, kids);
    }
    return e;
  }

  /** the tuple `{a; b}` read as the binding `{a; b} = ...` */
  toBinding(e: N): N {
    return {
      type: "TupleBinding",
      from: e.from,
      to: e.to,
      kids: e.kids.map((k) =>
        k.type === "Name"
          ? { type: "Binding", from: k.from, to: k.to, kids: [k] }
          : k.type === "Tuple"
            ? this.toBinding(k)
            : k
      ),
    };
  }

  /** `:` or `block:` */
  colon(kids: N[]): void {
    if (this.at(":") || this.at("block:")) this.eat(kids);
    else
      this.fail(
        `expected a : here, found ${this.tok.t === "EOF" ? "the end of the program" : this.describeTok()}`
      );
  }

  /** a module's name, with its dots (`a.b`) */
  moduleRef(into: N[]): N {
    this.flush(into);
    const from = this.tok.from;
    const kids: N[] = [];
    this.expect(kids, "NAME", "a name");
    while (this.at(".")) {
      this.eat(kids);
      this.expect(kids, "NAME", "a name");
    }
    return this.node("Module", from, kids);
  }

  /**
   * the names that `provide:`, `provide from M:` and `include from M:` list, up to their `end`: each is `*` or a name (with dots), after
   * `type`, `data` or `module` or not, then `as NAME` or `hiding (names)`
   */
  specs(into: N[]): void {
    while (!this.at("end")) {
      this.flush(into);
      const from = this.tok.from;
      const kids: N[] = [];
      const word = this.text.slice(this.tok.from, this.tok.to);
      const next = this.peekT(1);
      if (
        /^(type|data|module)$/.test(word) &&
        (next === "NAME" || next === "*" || next === "STAR")
      )
        kids.push(this.leaf(kids, "SpecKind", this.tok.t));
      this.flush(kids);
      const start = this.tok.from;
      const name: N[] = [];
      for (;;) {
        if (this.at("*") || this.at("STAR")) {
          this.eat(name);
          break;
        }
        this.expect(name, "NAME", "a name");
        if (!this.at(".")) break;
        this.eat(name);
      }
      kids.push(this.node("SpecName", start, name));
      if (this.at("as")) {
        this.eat(kids);
        kids.push(this.leaf(kids, "Name", "NAME"));
      }
      if (this.text.slice(this.tok.from, this.tok.to) === "hiding") {
        this.eat(kids);
        kids.push(this.hiding(kids));
      }
      into.push(this.node("Spec", from, kids));
      if (this.at(",")) this.eat(into);
      else break;
    }
    this.expect(into, "end");
  }

  /** the `(a, b)` after `hiding` */
  hiding(into: N[]): N {
    this.flush(into);
    const from = this.tok.from;
    const kids: N[] = [];
    if (this.text[from] !== "(") this.fail("expected ( after hiding");
    this.eat(kids);
    while (this.at("NAME")) {
      kids.push(this.leaf(kids, "Name", "NAME"));
      if (this.at(",")) this.eat(kids);
      else break;
    }
    this.expect(kids, ")");
    return this.node("Hiding", from, kids);
  }

  importSource(into: N[]): N {
    this.flush(into);
    const from = this.tok.from;
    const kids: N[] = [];
    kids.push(this.leaf(kids, "Name", "NAME"));
    if (this.at("PARENNOSPACE")) {
      kids[0] = { ...kids[0], type: "Module" };
      this.eat(kids);
      kids.push(this.leaf(kids, "String", "STRING"));
      while (this.at(",")) {
        this.eat(kids);
        kids.push(this.leaf(kids, "String", "STRING"));
      }
      this.expect(kids, ")");
      return this.node("ImportSpecial", from, kids);
    }
    // (a bare module name is a `Module`, so that a block does not mistake it for the name that follows `as`)
    return kids[0].from === from
      ? { ...kids[0], type: "Module" }
      : this.node("ImportSpecial", from, kids);
  }

  // ---- definitions ----

  tyParams(kids: N[]): void {
    if (!(this.at("LANGLE") || this.at("<"))) return;
    const k: N[] = [];
    const from = this.tok.from;
    this.eat(k);
    k.push(this.leaf(k, "Name", "NAME"));
    while (this.at(",")) {
      this.eat(k);
      k.push(this.leaf(k, "Name", "NAME"));
    }
    if (this.at("RANGLE") || this.at(">")) this.eat(k);
    else this.fail("expected > to close the type parameters");
    kids.push(this.node("TyParams", from, k));
  }

  /** `[shadow] name [:: ann]` or a tuple binding */
  binding(into: N[]): N {
    this.flush(into);
    const from = this.tok.from;
    if (this.at("{")) {
      const kids: N[] = [];
      this.eat(kids);
      kids.push(this.binding(kids));
      while (this.at(";")) {
        this.eat(kids);
        if (this.at("}")) break;
        kids.push(this.binding(kids));
      }
      this.expect(kids, "}");
      if (this.at("as")) {
        this.eat(kids);
        kids.push(this.binding(kids));
      }
      return this.node("TupleBinding", from, kids);
    }
    const kids: N[] = [];
    if (this.at("shadow") || this.at("ref"))
      kids.push(
        this.leaf(kids, this.at("shadow") ? "Shadow" : "Ref", this.tok.t)
      );
    kids.push(this.leaf(kids, "Name", "NAME"));
    if (this.at("::")) {
      this.eat(kids);
      kids.push(this.ann(kids));
    }
    return this.node("Binding", from, kids);
  }

  /** `(binding, ...)` */
  params(kids: N[]): void {
    if (this.at("PARENSPACE"))
      this.fail("a function's parameters must follow its name with no space");
    if (!(this.at("PARENNOSPACE") || this.at("PARENAFTERBRACE")))
      this.fail(
        `expected ( for the parameters, found ${this.tok.t === "EOF" ? "the end of the program" : this.describeTok()}`
      );
    const from = this.tok.from;
    const k: N[] = [];
    this.eat(k);
    if (!this.at(")")) {
      k.push(this.binding(k));
      while (this.at(",")) {
        this.eat(k);
        k.push(this.binding(k));
      }
    }
    this.expect(k, ")");
    kids.push(this.node("ParamList", from, k));
  }

  /** the rest of a function after its name: `<T>(x) -> ann: doc body where: tests end` (`close` ends it: `end`, or `}` for the `{(x): ...}` form) */
  funRest(kids: N[], close: string): void {
    this.tyParams(kids);
    this.params(kids);
    if (this.at("->")) {
      const f = this.tok.from;
      const k: N[] = [];
      this.eat(k);
      k.push(this.ann(k));
      kids.push(this.node("ReturnAnn", f, k));
    }
    this.colon(kids);
    if (this.at("doc:")) {
      const f = this.tok.from;
      const k: N[] = [];
      this.eat(k);
      k.push(this.leaf(k, "String", "STRING"));
      kids.push(this.node("Doc", f, k));
    }
    this.block("Block", kids);
    if (this.at("where:")) {
      const k: N[] = [];
      const f = this.tok.from;
      this.eat(k);
      this.block("Block", k);
      kids.push(this.node("Where", f, k));
    }
    this.expect(kids, close);
  }

  fun(from: number): N {
    const kids: N[] = [];
    this.eat(kids);
    kids.push(this.leaf(kids, "Name", "NAME"));
    this.funRest(kids, "end");
    return this.node("Fun", from, kids);
  }

  /** `lam`, `method` and `{(x): ...}` (a lambda) */
  lambda(type: string): N {
    const from = this.tok.from;
    const kids: N[] = [];
    if (this.at("{")) {
      this.eat(kids);
      this.funRest(kids, "}");
    } else {
      this.eat(kids);
      this.funRest(kids, "end");
    }
    return this.node(type, from, kids);
  }

  fields(kids: N[], close: string): void {
    // (a trailing comma, and what follows the fields: `|`, `sharing:`, `end`)
    while (
      !this.at(close) &&
      (this.at("NAME") || this.at("ref") || this.at("method"))
    ) {
      kids.push(this.field(kids, close !== "}"));
      if (this.at(",")) this.eat(kids);
      else break;
    }
  }
  /** `inData`: the fields of a variant or of `sharing:`, where a name and a parenthesis can only be a method (an object's `f(1)` may be a call) */
  field(into: N[], inData = false): N {
    this.flush(into);
    const from = this.tok.from;
    const kids: N[] = [];
    if (this.at("method")) {
      this.eat(kids);
      kids.push(this.leaf(kids, "Prop", "NAME"));
      this.funRest(kids, "end");
      return this.node("MethodField", from, kids);
    }
    if (this.at("ref")) {
      this.eat(kids);
      kids.push(this.leaf(kids, "Prop", "NAME"));
      if (this.at("::")) {
        this.eat(kids);
        kids.push(this.ann(kids));
      }
      this.expect(kids, ":");
      kids.push(this.binop(kids));
      return this.node("RefField", from, kids);
    }
    if (this.isShorthand(this.i) || this.isShorthandNoColon(this.i))
      this.noColonAt = this.i;
    const short =
      this.isShorthand(this.i) ||
      this.isShorthandNoColon(this.i) ||
      (inData && this.toks[this.i + 1]?.t === "PARENNOSPACE");
    kids.push(this.leaf(kids, "Prop", "NAME"));
    // the shorthand `m(self): ... end`, a method without the keyword
    if (short) {
      this.funRest(kids, "end");
      return this.node("MethodField", from, kids);
    }
    this.expect(kids, ":");
    kids.push(this.binop(kids));
    return this.node("Field", from, kids);
  }

  data(from: number): N {
    const kids: N[] = [];
    this.eat(kids);
    kids.push(this.leaf(kids, "Name", "NAME"));
    this.tyParams(kids);
    this.expect(kids, ":");
    let first = true;
    while (this.at("|") || (first && this.at("NAME"))) {
      const vf = this.tok.from;
      const v: N[] = [];
      if (this.at("|")) this.eat(v);
      first = false;
      v.push(this.leaf(v, "Name", "NAME"));
      if (this.at("PARENNOSPACE")) this.params(v);
      if (this.at("with:")) {
        const wf = this.tok.from;
        const w: N[] = [];
        this.eat(w);
        this.fields(w, "|");
        v.push(this.node("With", wf, w));
      }
      kids.push(this.node("Variant", vf, v));
    }
    if (this.at("sharing:")) {
      const sf = this.tok.from;
      const s: N[] = [];
      this.eat(s);
      this.fields(s, "end");
      kids.push(this.node("Sharing", sf, s));
    }
    if (this.at("where:")) {
      const k: N[] = [];
      const f = this.tok.from;
      this.eat(k);
      this.block("Block", k);
      kids.push(this.node("Where", f, k));
    }
    this.expect(kids, "end");
    return this.node("Data", from, kids);
  }

  // ---- annotations ----

  /** an annotation, or an arrow without parentheses (`A, B -> C`) */
  annOrArrow(into: N[]): N {
    this.flush(into);
    const from = this.tok.from;
    if (this.at("->")) {
      const kids: N[] = [];
      this.eat(kids);
      kids.push(this.ann(kids));
      return this.node("AnnArrow", from, kids);
    }
    const first = this.ann(into);
    if (this.at(",") || this.at("->")) {
      const kids: N[] = [first];
      while (this.at(",")) {
        this.eat(kids);
        kids.push(this.ann(kids));
      }
      this.expect(kids, "->");
      kids.push(this.ann(kids));
      return this.node("AnnArrow", from, kids);
    }
    return first;
  }

  ann(into: N[]): N {
    this.flush(into);
    const from = this.tok.from;
    let a: N;
    const t = this.tok.t;
    if (t === "PARENSPACE" || t === "PARENNOSPACE" || t === "PARENAFTERBRACE") {
      const kids: N[] = [];
      this.eat(kids);
      if (!this.at("->")) {
        kids.push(this.ann(kids));
        while (this.at(",")) {
          this.eat(kids);
          kids.push(this.ann(kids));
        }
      }
      this.expect(kids, "->");
      kids.push(this.ann(kids));
      this.expect(kids, ")");
      a = this.node("AnnArrow", from, kids);
    } else if (t === "{") {
      const kids: N[] = [];
      this.eat(kids);
      const record =
        this.at("}") || (this.at("NAME") && this.peekT(1) === "::");
      if (record) {
        while (!this.at("}")) {
          const f = this.tok.from;
          const k: N[] = [];
          k.push(this.leaf(k, "Prop", "NAME"));
          this.expect(k, "::");
          k.push(this.ann(k));
          kids.push(this.node("AnnField", f, k));
          if (this.at(",")) this.eat(kids);
          else break;
        }
        this.expect(kids, "}");
        a = this.node("AnnRecord", from, kids);
      } else {
        kids.push(this.ann(kids));
        while (this.at(";")) {
          this.eat(kids);
          if (this.at("}")) break;
          kids.push(this.ann(kids));
        }
        this.expect(kids, "}");
        a = this.node("AnnTuple", from, kids);
      }
    } else if (t === "NAME") {
      const kids: N[] = [];
      this.eat(kids);
      if (this.at(".")) {
        this.eat(kids);
        this.expect(kids, "NAME", "a name");
        a = this.node("AnnDot", from, kids);
      } else a = { type: "AnnName", from, to: this.last, kids: [] };
    } else
      this.fail(
        `expected an annotation, found ${t === "EOF" ? "the end of the program" : this.describeTok()}`
      );
    for (;;) {
      if (this.at("LANGLE") && !this.tok.ws) {
        const kids: N[] = [a];
        this.eat(kids);
        kids.push(this.ann(kids));
        while (this.at(",")) {
          this.eat(kids);
          kids.push(this.ann(kids));
        }
        if (this.at("RANGLE") || this.at(">")) this.eat(kids);
        else this.fail("expected > to close the type arguments");
        a = this.node("AnnApp", from, kids);
      } else if (this.at("%")) {
        const kids: N[] = [a];
        this.eat(kids);
        if (this.tok.t !== "PARENSPACE" && this.tok.t !== "PARENNOSPACE")
          this.fail("expected ( after %");
        this.eat(kids);
        kids.push(this.leaf(kids, "Name", "NAME"));
        this.expect(kids, ")");
        a = this.node("AnnPred", from, kids);
      } else return a;
    }
  }

  // ---- expressions ----

  /** `expr (op expr)*` */
  binop(into: N[]): N {
    this.flush(into);
    const left = this.expr(into);
    if (!BINOPS.has(this.tok.t)) return left;
    const kids: N[] = [left];
    while (BINOPS.has(this.tok.t)) {
      const op = this.eat(kids);
      kids.push({ type: "Op", from: op.from, to: op.to, kids: [] });
      kids.push(this.expr(kids));
    }
    return this.node("Binary", left.from, kids);
  }

  /** an expression with its calls, dots and the like; `noCall` stops before `(` (the `for` iterator) */
  expr(into: N[], noCall = false): N {
    this.flush(into);
    let e = this.primary();
    for (;;) {
      const t = this.tok.t;
      const kids: N[] = [e];
      if (t === "PARENNOSPACE" && !noCall) {
        const af = this.tok.from;
        const a: N[] = [];
        this.eat(a);
        if (!this.at(")")) {
          a.push(this.binop(a));
          while (this.at(",")) {
            this.eat(a);
            a.push(this.binop(a));
          }
        }
        this.expect(a, ")");
        kids.push(this.node("ArgList", af, a));
        e = this.node("App", e.from, kids);
      } else if (t === ".") {
        this.eat(kids);
        if (this.at("{")) {
          if (this.peekT(1) === "NUMBER" && this.peekT(2) === "}") {
            this.eat(kids);
            kids.push(this.leaf(kids, "Number", "NUMBER"));
            this.eat(kids);
            e = this.node("TupleGet", e.from, kids);
          } else {
            this.eat(kids);
            this.fields(kids, "}");
            this.expect(kids, "}");
            e = this.node("Extend", e.from, kids);
          }
        } else {
          kids.push(this.leaf(kids, "Prop", "NAME"));
          e = this.node("Dot", e.from, kids);
        }
      } else if (t === "!") {
        this.eat(kids);
        if (this.at("{")) {
          this.eat(kids);
          this.fields(kids, "}");
          this.expect(kids, "}");
          e = this.node("Update", e.from, kids);
        } else {
          kids.push(this.leaf(kids, "Prop", "NAME"));
          e = this.node("GetBang", e.from, kids);
        }
      } else if (t === "[" && !this.tok.ws) {
        this.eat(kids);
        kids.push(this.binop(kids));
        this.expect(kids, "]");
        e = this.node("Bracket", e.from, kids);
      } else if (t === "LANGLE" && !this.tok.ws) {
        this.eat(kids);
        kids.push(this.ann(kids));
        while (this.at(",")) {
          this.eat(kids);
          kids.push(this.ann(kids));
        }
        if (this.at("RANGLE") || this.at(">")) this.eat(kids);
        else this.fail("expected > to close the type arguments");
        e = this.node("Inst", e.from, kids);
      } else return e;
    }
  }

  // eslint-disable-next-line complexity -- flat: one case per kind of expression
  primary(): N {
    const tok = this.tok;
    const from = tok.from;
    const kids: N[] = [];
    switch (tok.t) {
      case "PARENSPACE":
      case "PARENAFTERBRACE":
        this.eat(kids);
        kids.push(this.binop(kids));
        this.expect(kids, ")");
        return this.node("Paren", from, kids);
      case "NAME":
        this.eat(kids);
        return { type: "Name", from, to: tok.to, kids: [] };
      case "NUMBER":
        this.eat(kids);
        return { type: "Number", from, to: tok.to, kids: [] };
      case "STRING":
        this.eat(kids);
        return { type: "String", from, to: tok.to, kids: [] };
      case "true":
      case "false":
        this.eat(kids);
        return { type: "Boolean", from, to: tok.to, kids: [] };
      case "...":
        this.eat(kids);
        return { type: "Blank", from, to: tok.to, kids: [] };
      case "lam":
        return this.lambda("Lambda");
      case "method":
        return this.lambda("Method");
      case "{":
        return this.brace();
      case "[": {
        this.eat(kids);
        if (this.at("lazy")) this.eat(kids);
        kids.push(this.binop(kids));
        this.expect(kids, ":");
        while (!this.at("]")) {
          kids.push(this.binop(kids));
          if (this.at(",")) this.eat(kids);
          else break;
        }
        this.expect(kids, "]");
        return this.node("Construct", from, kids);
      }
      case "if":
        return this.ifExpr();
      case "ask":
        return this.askExpr();
      case "cases":
        return this.casesExpr();
      case "for":
        return this.forExpr();
      case "block:": {
        this.eat(kids);
        this.block("Block", kids);
        this.expect(kids, "end");
        return this.node("UserBlock", from, kids);
      }
      case "let":
      case "letrec":
        return this.multiLet(tok.t);
      case "type-let":
        return this.typeLet();
      case "table:":
        return this.table();
      case "reactor":
        this.eat(kids);
        this.expect(kids, ":");
        this.fields(kids, "end");
        this.expect(kids, "end");
        return this.node("Reactor", from, kids);
      case "load-table":
        return this.loadTable();
      case "select":
      case "sieve":
      case "order":
      case "extract":
      case "transform":
      case "extend":
        return this.tableOp(tok.t);
      default:
        return this.fail(
          tok.t === "EOF"
            ? "the program ends where an expression was expected"
            : `Pyret did not expect ${this.describeTok()} here`
        );
    }
  }

  /** `{ }`: an object, a tuple, or a lambda `{(x): ...}` */
  brace(): N {
    const from = this.tok.from;
    const next = this.toks[this.i + 1];
    if (next.t === "PARENAFTERBRACE" || next.t === "LANGLE")
      return this.lambda("Lambda");
    const kids: N[] = [];
    this.eat(kids);
    if (this.at("}")) {
      this.eat(kids);
      return this.node("Object", from, kids);
    }
    if (
      this.at("ref") ||
      this.at("method") ||
      this.isShorthand(this.i) ||
      this.isShorthandNoColon(this.i) ||
      (this.at("NAME") && this.peekT(1) === ":")
    ) {
      this.fields(kids, "}");
      this.expect(kids, "}");
      return this.node("Object", from, kids);
    }
    kids.push(this.binop(kids));
    while (this.at(";")) {
      this.eat(kids);
      if (this.at("}")) break;
      kids.push(this.binop(kids));
    }
    this.expect(kids, "}");
    return this.node("Tuple", from, kids);
  }

  ifExpr(): N {
    const from = this.tok.from;
    const kids: N[] = [];
    this.eat(kids);
    kids.push(this.binop(kids));
    this.colon(kids);
    this.block("Block", kids);
    while (this.at("else if")) {
      const f = this.tok.from;
      const k: N[] = [];
      this.eat(k);
      k.push(this.binop(k));
      this.colon(k);
      this.block("Block", k);
      kids.push(this.node("ElseIf", f, k));
    }
    if (this.at("else:")) {
      const f = this.tok.from;
      const k: N[] = [];
      this.eat(k);
      this.block("Block", k);
      kids.push(this.node("Else", f, k));
    }
    this.expect(kids, "end");
    return this.node("If", from, kids);
  }

  askExpr(): N {
    const from = this.tok.from;
    const kids: N[] = [];
    this.eat(kids);
    this.colon(kids);
    while (this.at("|")) {
      const f = this.tok.from;
      const k: N[] = [];
      this.eat(k);
      if (this.at("otherwise:")) {
        this.eat(k);
        this.block("Block", k);
        kids.push(this.node("Otherwise", f, k));
        break;
      }
      k.push(this.binop(k));
      this.expect(k, "then:");
      this.block("Block", k);
      kids.push(this.node("AskBranch", f, k));
    }
    this.expect(kids, "end");
    return this.node("Ask", from, kids);
  }

  casesExpr(): N {
    const from = this.tok.from;
    const kids: N[] = [];
    this.eat(kids);
    if (!(this.at("PARENSPACE") || this.at("PARENNOSPACE")))
      this.fail("expected ( and the type after cases");
    this.eat(kids);
    kids.push(this.ann(kids));
    this.expect(kids, ")");
    kids.push(this.binop(kids));
    this.colon(kids);
    while (this.at("|")) {
      const f = this.tok.from;
      const k: N[] = [];
      this.eat(k);
      if (this.at("else")) {
        this.eat(k);
        this.expect(k, "=>");
        this.block("Block", k);
        kids.push(this.node("CasesElse", f, k));
        break;
      }
      k.push(this.leaf(k, "Name", "NAME"));
      if (this.at("PARENNOSPACE")) this.params(k);
      this.expect(k, "=>");
      this.block("Block", k);
      kids.push(this.node("CasesBranch", f, k));
    }
    this.expect(kids, "end");
    return this.node("Cases", from, kids);
  }

  forExpr(): N {
    const from = this.tok.from;
    const kids: N[] = [];
    this.eat(kids);
    kids.push(this.expr(kids, true));
    if (this.tok.t !== "PARENNOSPACE" && this.tok.t !== "PARENSPACE")
      this.fail("expected ( after the function of the for");
    this.eat(kids);
    while (!this.at(")")) {
      const f = this.tok.from;
      const k: N[] = [];
      k.push(this.binding(k));
      this.expect(k, "from");
      k.push(this.binop(k));
      kids.push(this.node("ForBind", f, k));
      if (this.at(",")) this.eat(kids);
      else break;
    }
    this.expect(kids, ")");
    if (this.at("->")) {
      const f = this.tok.from;
      const k: N[] = [];
      this.eat(k);
      k.push(this.ann(k));
      kids.push(this.node("ReturnAnn", f, k));
    }
    this.colon(kids);
    this.block("Block", kids);
    this.expect(kids, "end");
    return this.node("For", from, kids);
  }

  multiLet(word: string): N {
    const from = this.tok.from;
    const kids: N[] = [];
    this.eat(kids);
    for (;;) {
      const f = this.tok.from;
      const k: N[] = [];
      const isVar = this.at("var");
      if (isVar) this.eat(k);
      k.push(this.binding(k));
      this.expect(k, "=");
      k.push(this.binop(k));
      kids.push(this.node(isVar ? "Var" : "Let", f, k));
      if (this.at(",")) this.eat(kids);
      else break;
    }
    this.colon(kids);
    this.block("Block", kids);
    this.expect(kids, "end");
    return this.node(word === "let" ? "MultiLet" : "Letrec", from, kids);
  }

  typeLet(): N {
    const from = this.tok.from;
    const kids: N[] = [];
    this.eat(kids);
    for (;;) {
      this.flush(kids);
      const f = this.tok.from;
      const k: N[] = [];
      if (this.at("newtype")) {
        this.eat(k);
        k.push(this.leaf(k, "Name", "NAME"));
        this.expect(k, "as");
        k.push(this.leaf(k, "Name", "NAME"));
        kids.push(this.node("NewType", f, k));
      } else {
        k.push(this.leaf(k, "Name", "NAME"));
        this.tyParams(k);
        this.expect(k, "=");
        k.push(this.ann(k));
        kids.push(this.node("TypeBind", f, k));
      }
      if (this.at(",")) this.eat(kids);
      else break;
    }
    this.colon(kids);
    this.block("Block", kids);
    this.expect(kids, "end");
    return this.node("TypeLet", from, kids);
  }

  /** `NAME [:: ann]`, comma-separated, up to `row:`, `end` or another stop */
  tableHeaders(kids: N[], stops: Set<string>): void {
    while (this.at("NAME")) {
      const f = this.tok.from;
      const k: N[] = [];
      k.push(this.leaf(k, "Name", "NAME"));
      if (this.at("::")) {
        this.eat(k);
        k.push(this.ann(k));
      }
      kids.push(this.node("TableHeader", f, k));
      if (this.at(",")) this.eat(kids);
      else break;
    }
    void stops;
  }

  table(): N {
    const from = this.tok.from;
    const kids: N[] = [];
    this.eat(kids);
    this.tableHeaders(kids, new Set());
    while (this.at("row:")) {
      const f = this.tok.from;
      const k: N[] = [];
      this.eat(k);
      while (!this.at("row:") && !this.at("end")) {
        k.push(this.binop(k));
        if (this.at(",")) this.eat(k);
        else break;
      }
      kids.push(this.node("TableRow", f, k));
    }
    this.expect(kids, "end");
    return this.node("Table", from, kids);
  }

  loadTable(): N {
    const from = this.tok.from;
    const kids: N[] = [];
    this.eat(kids);
    this.expect(kids, ":");
    this.tableHeaders(kids, new Set());
    while (this.at("source:") || this.at("sanitize")) {
      this.flush(kids);
      const f = this.tok.from;
      const k: N[] = [];
      const source = this.at("source:");
      this.eat(k);
      if (source) k.push(this.expr(k));
      else {
        k.push(this.leaf(k, "ColumnName", "NAME"));
        this.expect(k, "using");
        k.push(this.expr(k));
      }
      kids.push(this.node(source ? "LoadSource" : "Sanitize", f, k));
    }
    this.expect(kids, "end");
    return this.node("LoadTable", from, kids);
  }

  tableOp(word: string): N {
    const from = this.tok.from;
    const kids: N[] = [];
    this.eat(kids);
    const using = (): void => {
      if (this.at("using")) {
        this.eat(kids);
        kids.push(this.binding(kids));
        while (this.at(",")) {
          this.eat(kids);
          kids.push(this.binding(kids));
        }
      }
    };
    const names = (): void => {
      kids.push(this.leaf(kids, "ColumnName", "NAME"));
      while (this.at(",")) {
        this.eat(kids);
        kids.push(this.leaf(kids, "ColumnName", "NAME"));
      }
    };
    switch (word) {
      case "select":
        names();
        this.expect(kids, "from");
        kids.push(this.expr(kids));
        break;
      case "extract":
        names();
        this.expect(kids, "from");
        kids.push(this.expr(kids));
        break;
      case "sieve":
        kids.push(this.expr(kids));
        using();
        this.expect(kids, ":");
        kids.push(this.binop(kids));
        break;
      case "order":
        kids.push(this.expr(kids));
        this.expect(kids, ":");
        for (;;) {
          const f = this.tok.from;
          const k: N[] = [];
          k.push(this.leaf(k, "ColumnName", "NAME"));
          if (this.at("ascending") || this.at("descending"))
            k.push(this.leaf(k, "Direction", this.tok.t));
          else this.fail("expected ascending or descending");
          kids.push(this.node("ColumnOrder", f, k));
          if (this.at(",")) this.eat(kids);
          else break;
        }
        break;
      case "transform":
        kids.push(this.expr(kids));
        using();
        this.expect(kids, ":");
        this.fields(kids, "end");
        break;
      default: {
        // extend
        kids.push(this.expr(kids));
        using();
        this.expect(kids, ":");
        while (!this.at("end")) {
          const f = this.tok.from;
          const k: N[] = [];
          k.push(this.leaf(k, "Prop", "NAME"));
          if (this.at("::")) {
            this.eat(k);
            k.push(this.ann(k));
          }
          this.expect(k, ":");
          k.push(this.binop(k));
          if (this.at("of")) {
            this.eat(k);
            k.push(this.leaf(k, "ColumnName", "NAME"));
          }
          kids.push(this.node("ExtendField", f, k));
          if (this.at(",")) this.eat(kids);
          else break;
        }
      }
    }
    this.expect(kids, "end");
    return this.node(
      "Table" + word[0].toUpperCase() + word.slice(1),
      from,
      kids
    );
  }
}

/** the tree of `text` (top-level nodes), and the errors found */
export function read(text: string, errors: ReadError[] = []): N[] {
  const r = new Reader(text);
  const nodes = r.program();
  errors.push(...r.errors);
  return nodes;
}
