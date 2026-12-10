/*
 * The soak runner's generator (scripts/soak.js): everything that decides WHAT a sequence does, with no import of the editor, so that the
 * jest worker (spec/soak.test.ts) and the Playwright worker (e2e/soak.e2e.ts) share it.
 *
 * A sequence is a language, a program (text) and a list of steps. A step is plain data: `{op, ...}` whose numbers are FRACTIONS in [0, 1)
 * ("block a of the program in document order" is `floor(a * count)` when the step runs), so any subset of a step list is still a
 * valid list of steps: that is what lets a failing sequence be shrunk and replayed from the record alone.
 *
 * PROGRAM SIZE (forty-sixth round): most sequences start from a small program (a few lines), but a fraction (`longDocs()`, 18% by default;
 * `CMB6_SOAK_LONG_DOCS=0` or `soak.js --long-docs 0` turns it off, `--long-docs 1` makes every program long) is a LONG document of 60 to 400
 * top-level forms, built from the generated programs, the hand-written ones and chunks of real files, with blank lines and comments between
 * them, so that CodeMirror draws only the lines near the viewport. A long document gets fewer steps (`stepsFor`: the invariants read the
 * whole document after each step) and, in Chromium, more `scroll` steps (plus `scrollKey` and `scrollToggle`: a scroll and then a key or the
 * mode toggle). A step's fractions `a` / `b` pick among the blocks that EXIST (jsdom: all of them; Chromium: those that are drawn).
 *
 * WIDER STEPS (same round): `pasteMulti` (several forms pasted at the top level), `brokenText` (text mode, broken syntax typed, back to
 * blocks), `undoRun` (2 to 5 undos or redos in a row), `collapseBurst` and `collapseAllThen` (collapse many, then edit), `multiSelect`
 * (select 2 to 5 blocks, then Delete / cut / copy and paste by key), `commentNear` (a comment next to another comment), and multi-form snippets
 * in the API's insertText, pasteText, replaceText and replaceDoc. All of them are in both engines except `scrollKey` and `scrollToggle`
 * (Chromium only: jsdom has no layout).
 *
 * EDITOR OPTIONS AND TOUCH (forty-seventh round): a sequence also has an `editor` (`EditorChoice`: line numbers, line wrapping, collapseAll at
 * the start, the "for measuring" switches `reconcile` / `anchors` / `fastErrors` / `skipRoots` off, a small `activityLimit`), chosen from
 * the seed by a generator of its own, so the steps of a seed are those of before. A record that has no `editor` is one made before: it runs
 * with the options of then (`defaultEditor`). There is no read-only option: the editor has none (it never reads `EditorState.readOnly`), so
 * a soak of one would report a feature that is not there. In Chromium a share of the sequences (`touchShare()`, 30%) are TOUCH sequences:
 * a second generator turns their clicks into taps and their block drags into long-press-and-drag with a finger, and adds long presses that
 * let go in place and quick swipes (which must scroll, never drag). jsdom has none of them: its events carry no coordinates a drop could be
 * found from (no layout), and the editor's touch logic is already in spec/touch.test.ts.
 *
 * THE BROWSER'S OWN DOINGS (forty-ninth round, Chromium only): `longDocs("chromium")` is 40% (jsdom stays 18%: `CMB6_SOAK_LONG_DOCS_CHROMIUM`
 * sets Chromium alone), and a third generator, `browserify` (60% of the Chromium sequences, `CMB6_SOAK_BROWSER_STEPS`; it replaces one
 * step in seven), adds `resize` (window width and height, narrow phone widths included, line wrapping switched on or off by making the
 * editor again), `zoom` (page zoom: fewer CSS px, more device px per CSS px, fractional levels), `ime` (a composition through the CDP
 * input method events, into an edit box or into the text, then committed or cancelled) and `clipboard` (copy or cut by key of the focused
 * block or of selected blocks, the real system clipboard read back, then a paste by key at a gap, onto a block or over a selected one).
 * The steps of a seed that are not replaced are what they were.
 */
import * as fs from "fs";
import * as path from "path";
import { DEFAULT_KEYS } from "../src/keys";
import { int, pick, type Rnd } from "./soak-random";
import { soak as scheme } from "../../cmb6-scheme/spec/soak";
import { soak as wescheme } from "../../cmb6-wescheme/spec/soak";
import { soak as javascript } from "../../cmb6-javascript/spec/soak";
import { soak as python } from "../../cmb6-python/spec/soak";
import { soak as pyret } from "../../cmb6-pyret/spec/soak";
import { soak as html } from "../../cmb6-html/spec/soak";
import { soak as json } from "../../cmb6-json/spec/soak";
import { soak as css } from "../../cmb6-css/spec/soak";
import { soak as rust } from "../../cmb6-rust/spec/soak";
export { pick, type Rnd };

export type Lang =
  | "scheme"
  | "wescheme"
  | "javascript"
  | "python"
  | "pyret"
  | "css"
  | "html"
  | "rust"
  | "json";
export const LANG_NAMES: Lang[] = [
  "scheme",
  "wescheme",
  "javascript",
  "python",
  "pyret",
  "css",
  "html",
  "rust",
  "json",
];
/** the languages a sequence's language is drawn from when none is asked for: the three there were before WeScheme, so that the seeds of earlier soaks keep their language (a Scheme draw becomes WeScheme for half the seeds, one seed in eight is Rust, one in six of the rest CSS, one in five of the rest Pyret, one in six of those left HTML and one in eight of the rest JSON, each by a draw of its own: see `makeSequence`) */
const DRAWN: Lang[] = ["scheme", "javascript", "python"];
export type Step = { op: string } & Record<string, unknown>;
export type Engine = "jsdom" | "chromium";

/** how the editor is created for a sequence (the options of `createBlockEditor` that change what it does, and the page's `lineNumbers()` / `lineWrapping` extensions) */
export interface EditorChoice {
  lineNumbers: boolean;
  lineWrapping: boolean;
  /** start with every block collapsed */
  collapseAll: boolean;
  /** the four switches that exist "for measuring": off, the editor does the same thing the slow way (the invariants are the same) */
  reconcile: boolean;
  anchors: boolean;
  fastErrors: boolean;
  skipRoots: boolean;
  /** how many entries the activity log keeps; null: the default (200) */
  activityLimit: number | null;
  /** 0: the editor parses every edit incrementally (so its guards are soaked on small documents); absent: the default (small documents are parsed fresh) */
  freshParseBelow?: 0;
}
/** the options a sequence had before the choice existed: the demo page has line numbers, the jsdom runner had none */
export const defaultEditor = (engine: Engine): EditorChoice => ({
  lineNumbers: engine === "chromium",
  lineWrapping: false,
  collapseAll: false,
  reconcile: true,
  anchors: true,
  fastErrors: true,
  skipRoots: true,
  activityLimit: null,
  freshParseBelow: undefined,
});
/** the fraction of sequences with options other than the default (0.5; `CMB6_SOAK_OPTIONS`, 0 turns it off) */
export function optionShare(): number {
  const v = Number(process.env.CMB6_SOAK_OPTIONS);
  return process.env.CMB6_SOAK_OPTIONS === undefined ||
    process.env.CMB6_SOAK_OPTIONS === "" ||
    !Number.isFinite(v)
    ? 0.5
    : Math.max(0, Math.min(1, v));
}
/** the editor options of `seed`: from a generator of their own, so the program and the steps of a seed do not depend on them */
export function chooseEditor(engine: Engine, seed: number): EditorChoice {
  const rnd = mulberry32(seed * 104729 + (engine === "jsdom" ? 3 : 4));
  const e = defaultEditor(engine);
  if (!(rnd() < optionShare())) return e;
  let changed = false;
  const maybe = (p: number, cur: boolean): boolean => {
    if (!(rnd() < p)) return cur;
    changed = true;
    return !cur;
  };
  e.lineNumbers = maybe(0.3, e.lineNumbers);
  e.lineWrapping = maybe(0.3, e.lineWrapping);
  e.collapseAll = maybe(0.2, e.collapseAll);
  e.reconcile = maybe(0.12, e.reconcile);
  e.anchors = maybe(0.12, e.anchors);
  e.fastErrors = maybe(0.12, e.fastErrors);
  e.skipRoots = maybe(0.12, e.skipRoots);
  if (rnd() < 0.15) {
    e.activityLimit = pick(rnd, [2, 5, 20]);
    changed = true;
  }
  // (a sequence with options is mostly incremental: the guards against Lezer's divergences keep being soaked on small documents)
  if (rnd() < 0.8) {
    e.freshParseBelow = 0;
    changed = true;
  }
  // (a sequence chosen for other options has at least one)
  if (!changed) e.lineWrapping = true;
  return e;
}

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/** the index `f` (a fraction) stands for among `n` things; -1 when there are none */
export const at = (f: unknown, n: number): number =>
  n <= 0 ? -1 : Math.min(n - 1, Math.floor(Number(f) * n));

// ---- small pieces of source, per language ----

export const SNIPPETS: Record<Lang, string[]> = {
  scheme: scheme.snippets,
  wescheme: wescheme.snippets,
  javascript: javascript.snippets,
  python: python.snippets,
  pyret: pyret.snippets,
  css: css.snippets,
  html: html.snippets,
  rust: rust.snippets,
  json: json.snippets,
};
/** words for text edits: some make a program that does not parse (the editor must live with that) */
export const WORDS: Record<Lang, string[]> = {
  scheme: scheme.words,
  wescheme: wescheme.words,
  javascript: javascript.words,
  python: python.words,
  pyret: pyret.words,
  css: css.words,
  html: html.words,
  rust: rust.words,
  json: json.words,
};
/** text for an edit box: the first four parse as a block in every language, the others are refused */
export const BOX_TEXTS: string[] = [
  "42",
  "x",
  "y2",
  "foo",
  "(",
  "1 2",
  '"',
  ")",
  "",
  "  ",
  "(((",
  "a b c",
];
/** several forms, one to a line (a multi-line paste or snippet) */
export function multiSnippet(rnd: Rnd, lang: Lang): string {
  return Array.from({ length: int(rnd, 2, 4) }, () =>
    pick(rnd, SNIPPETS[lang])
  ).join("\n");
}
/** a snippet: mostly one form, sometimes 2 to 4 joined by newlines */
const snip = (rnd: Rnd, lang: Lang): string =>
  rnd() < 0.3 ? multiSnippet(rnd, lang) : pick(rnd, SNIPPETS[lang]);
/** text that does not parse (an unclosed bracket or string, a stray token): typed in text mode, then the editor is asked to go back to blocks */
export const BROKEN: Record<Lang, string[]> = {
  scheme: scheme.broken,
  wescheme: wescheme.broken,
  javascript: javascript.broken,
  python: python.broken,
  pyret: pyret.broken,
  css: css.broken,
  html: html.broken,
  rust: rust.broken,
  json: json.broken,
};
export const COMMENT_WORDS = ["note", "a b c", "", "TODO: fix", "x; y"];
export const SEARCH_WORDS = ["x", "f", "1", "define", "zzz", "("];

const START: Record<Lang, string[]> = {
  scheme: scheme.start,
  wescheme: wescheme.start,
  javascript: javascript.start,
  python: python.start,
  pyret: pyret.start,
  css: css.start,
  html: html.start,
  rust: rust.start,
  json: json.start,
};

// ---- random programs, per language: valid, with some nesting, comments and blank lines ----

const gen = {
  scheme: scheme.program,
  wescheme: wescheme.program,
  javascript: javascript.program,
  python: python.program,
  pyret: pyret.program,
  css: css.program,
  html: html.program,
  rust: rust.program,
  json: json.program,
};

// ---- chunks of real files (the corpora of scripts/corpus-lib.ts), cached in a file so that parallel workers do not each scan the repository ----

/**
 * Does the text parse without a Lezer error? A chunk cut from a real file at a line that starts at column 0 can start inside a docstring or a
 * template string: one such chunk turns the rest of a long document into one huge error (thousands of error nodes), and a document like that
 * is no program (the editor shows text for it): it is not a fair start for the invariants (round 47 triage). Without the parsers, nothing is
 * filtered.
 */
const PARSERS: Record<Lang, string> = {
  scheme: "cm6-lezer-scheme-common-lang",
  wescheme: "@bootstrapworld/cmb6-wescheme",
  javascript: "@lezer/javascript",
  python: "@lezer/python",
  pyret: "@bootstrapworld/cmb6-pyret",
  css: "@lezer/css",
  html: "@lezer/html",
  rust: "@lezer/rust",
  json: "@lezer/json",
};
function parsesClean(lang: Lang, text: string): boolean {
  try {
    const mod = require(PARSERS[lang]) as {
      parser?: unknown;
      weschemeParser?: unknown;
      pyretParser?: unknown;
    };
    const { parser } = {
      parser: mod.weschemeParser ?? mod.pyretParser ?? mod.parser,
    } as {
      parser: { parse(s: string): import("@lezer/common").Tree };
    };
    let bad = false;
    parser.parse(text).iterate({
      enter: (n) => {
        if (n.type.isError) bad = true;
        return !bad;
      },
    });
    return !bad;
  } catch (_) {
    return true;
  }
}

let chunkCache: Record<string, string[]> | null = null;
const cleanCache: Partial<Record<Lang, string[]>> = {};
function corpusChunks(lang: Lang): string[] {
  // (WeScheme reads the Scheme corpora; the chunks its reader does not take cleanly are filtered out below)
  const all = rawChunks(lang === "wescheme" ? "scheme" : lang);
  return (cleanCache[lang] ??= all.filter((c) => parsesClean(lang, c)));
}
let issueCache: Record<string, string[]> | null = null;
/** programs from the bug reports of the repository (`npm run soak -- --ingest-issues` writes issue-programs.json beside corpus-chunks.json); none if the file is absent */
function issuePrograms(lang: Lang): string[] {
  issueCache ??= (() => {
    const dir = process.env.CMB6_SOAK_CORPUS
      ? path.dirname(process.env.CMB6_SOAK_CORPUS)
      : path.join(__dirname, "..", "soak-results");
    try {
      return JSON.parse(
        fs.readFileSync(path.join(dir, "issue-programs.json"), "utf8")
      );
    } catch (_) {
      return {};
    }
  })();
  return issueCache?.[lang] ?? [];
}
function rawChunks(lang: Lang): string[] {
  if (!chunkCache) {
    const file =
      process.env.CMB6_SOAK_CORPUS ||
      path.join(__dirname, "..", "soak-results", "corpus-chunks.json");
    try {
      chunkCache = JSON.parse(fs.readFileSync(file, "utf8"));
    } catch (_) {
      chunkCache = {};
      try {
        const lib =
          require("../scripts/corpus-lib") as typeof import("../scripts/corpus-lib");
        const rnd = mulberry32(5);
        for (const c of lib.corpora()) {
          const out = (chunkCache[c.language] ??= []);
          for (const f of c.files) {
            if (out.length > 600 || f.text.length < 20) continue;
            if (rnd() > 0.3 && c.files.length > 40) continue;
            const lines = f.text.split("\n");
            const starts = lines
              .map((l, i) =>
                /^[^\s)\]}*/#;]/.test(l) ||
                (c.language === "scheme" && l.startsWith("("))
                  ? i
                  : -1
              )
              .filter((i) => i >= 0);
            if (!starts.length) continue;
            const s = starts[Math.floor(rnd() * starts.length)];
            const e = starts.find((i) => i >= s + 4) ?? lines.length;
            const chunk = lines.slice(s, Math.min(e, s + 40)).join("\n") + "\n";
            if (chunk.length < 4000) out.push(chunk);
          }
        }
        fs.mkdirSync(path.dirname(file), { recursive: true });
        const tmp = `${file}.${process.pid}.tmp`;
        fs.writeFileSync(tmp, JSON.stringify(chunkCache));
        fs.renameSync(tmp, file);
      } catch (_2) {
        /* no corpora here: the other sources do */
      }
    }
  }
  return chunkCache?.[lang] ?? [];
}

/**
 * The fraction of sequences that start from a LONG document: 0.18 for jsdom, 0.4 for Chromium (forty-ninth round: nearly all the real
 * bugs of the soaks came from Chromium, from layout, scrolling and virtualization, which a long document exercises). `CMB6_SOAK_LONG_DOCS`
 * (set by `soak.js --long-docs`) sets it for both engines, `CMB6_SOAK_LONG_DOCS_CHROMIUM` for Chromium alone; 0 turns it off.
 */
export function longDocs(engine: Engine = "jsdom"): number {
  const read = (name: string): number | null => {
    const raw = process.env[name];
    const v = Number(raw);
    return raw === undefined || raw === "" || !Number.isFinite(v)
      ? null
      : Math.max(0, Math.min(1, v));
  };
  return (
    (engine === "chromium" ? read("CMB6_SOAK_LONG_DOCS_CHROMIUM") : null) ??
    read("CMB6_SOAK_LONG_DOCS") ??
    (engine === "chromium" ? 0.4 : 0.18)
  );
}
const LONG_MIN = 60;
const LONG_MAX = 400;
const COMMENT_LINE: Record<Lang, string> = {
  scheme: scheme.comment,
  wescheme: wescheme.comment,
  javascript: javascript.comment,
  python: python.comment,
  pyret: pyret.comment,
  css: css.comment,
  html: html.comment,
  rust: rust.comment,
  json: json.comment,
};
const COMMENT_END: Partial<Record<Lang, string>> = {
  css: ` ${css.commentEnd}`,
  html: ` ${html.commentEnd}`,
};
export const WRAP: Partial<Record<Lang, (forms: string[]) => string>> = {
  json: json.wrap,
};
/** the number of top-level forms (lines that start at column 0 with something that is not a closer or a comment) */
export function topLevelForms(code: string): number {
  let n = 0;
  for (const l of code.split("\n"))
    if (/^[^\s)\]}]/.test(l) && !/^(;|\/\/|#(?![;|!])|<!--|<\/)/.test(l)) n++;
  return n;
}
/**
 * A long document of 60 to 400 top-level forms: generated programs, hand-written ones and chunks of real files, one after the other, with
 * blank lines and comments between them. Every piece starts at column 0 and ends with a newline, so the pieces stay separate forms.
 */
export function longProgram(lang: Lang, rnd: Rnd): string {
  const want = int(rnd, LONG_MIN, LONG_MAX);
  const chunks = corpusChunks(lang);
  const out: string[] = [];
  let forms = 0;
  let chars = 0;
  while (forms < want && chars < 120_000) {
    const r = rnd();
    let piece: string;
    if (r < 0.6) piece = gen[lang](rnd);
    else if (r < 0.8 && chunks.length) piece = pick(rnd, chunks);
    else piece = pick(rnd, START[lang]);
    if (piece.trim() === "") continue;
    if (!piece.endsWith("\n")) piece += "\n";
    out.push(piece);
    forms += topLevelForms(piece);
    chars += piece.length;
    if (rnd() < 0.2) out.push("\n");
    if (rnd() < 0.1) {
      const words = pick(rnd, ["note", "TODO", "a b c"]);
      if (COMMENT_LINE[lang])
        out.push(`${COMMENT_LINE[lang]} ${words}${COMMENT_END[lang] ?? ""}\n`);
    }
  }
  const wrap = WRAP[lang];
  return wrap ? wrap(out.filter((p) => p.trim() !== "")) : out.join("");
}

/** a program for `lang`: mostly a small one (a hand-written one, a generated one or a piece of a real file), sometimes a long document */
export function randomProgram(
  lang: Lang,
  rnd: Rnd,
  engine: Engine = "jsdom"
): string {
  // (a program from a bug report, when some were ingested: no draw is made without them, so the seeds of a soak without any do not change)
  const ip = issuePrograms(lang);
  if (ip.length && rnd() < 0.1) return pick(rnd, ip);
  if (rnd() < longDocs(engine)) return longProgram(lang, rnd);
  const r = rnd();
  if (r < 0.25) return pick(rnd, START[lang]);
  if (r < 0.75) return gen[lang](rnd);
  const chunks = corpusChunks(lang);
  return chunks.length ? pick(rnd, chunks) : gen[lang](rnd);
}

// ---- steps ----

type Table = [number, (rnd: Rnd, lang: Lang) => Step][];
const f = (rnd: Rnd): number => rnd();
const KEYS: string[] = [
  "ArrowDown",
  "ArrowDown",
  "ArrowUp",
  "ArrowUp",
  "ArrowLeft",
  "ArrowRight",
  "Home",
  "End",
  "Enter",
  "Space",
  "Space",
  "Escape",
  "Delete",
  "Backspace",
  "Shift+ArrowLeft",
  "Shift+ArrowRight",
  "Shift+Alt+ArrowLeft",
  "Shift+Alt+ArrowRight",
  "Control+[",
  "Control+]",
  "Shift+<",
  "Shift+|",
  "Mod+z",
  "Mod+Shift+z",
  "Mod+y",
  "Mod+Enter",
];

/** operations both engines run (jsdom through the editor's API and key events, Chromium through the real input) */
const COMMON: Table = [
  [10, (r) => ({ op: "focus", a: f(r) })],
  [14, (r) => ({ op: "key", key: pick(r, KEYS), a: f(r) })],
  [
    5,
    (r) => ({
      op: "editBox",
      a: f(r),
      text: pick(r, BOX_TEXTS),
      accept: r() < 0.7,
    }),
  ],
  [
    3,
    (r) => ({
      op: "typeIntoBlock",
      a: f(r),
      text: pick(r, ["7", "x", "(", "ab"]),
      accept: r() < 0.6,
    }),
  ],
  [
    3,
    (r) => ({
      op: "comment",
      a: f(r),
      text: pick(r, COMMENT_WORDS),
      accept: r() < 0.8,
    }),
  ],
  [4, (r) => ({ op: "collapse", a: f(r), on: r() < 0.6 })],
  [1, (r) => ({ op: "collapseAll", on: r() < 0.6 })],
  [4, (r) => ({ op: "toggleMode", a: f(r) })],
  [4, () => ({ op: "undo" })],
  [2, () => ({ op: "redo" })],
  [3, (r) => ({ op: "search", text: pick(r, SEARCH_WORDS), next: r() < 0.5 })],
  [
    6,
    (r, l) => ({
      op: "textEdit",
      a: f(r),
      len: Math.floor(r() * 4),
      w: r() < 0.3 ? "" : pick(r, WORDS[l]),
    }),
  ],
  [3, (r) => ({ op: "select", a: f(r) })],
  [2, () => ({ op: "clearSelection" })],
  [
    4,
    (r) => ({
      op: "topLevelType",
      a: f(r),
      text: pick(r, ["x", "(f 1)", "42", "(", "foo bar"]),
      accept: r() < 0.6,
      how: r() < 0.7 ? "type" : "paste",
    }),
  ],
];
/** what structured mode's typing step types or pastes: balanced and unbalanced fragments (stage D of doc/experiments/cm6-plain-mode.md) */
export const TYPED: Record<Lang, string[]> = {
  scheme: scheme.typed,
  wescheme: wescheme.typed,
  javascript: javascript.typed,
  python: python.typed,
  pyret: pyret.typed,
  css: css.typed,
  html: html.typed,
  rust: rust.typed,
  json: json.typed,
};
/** wider operations (forty-sixth round) that both engines run */
const WIDE: Table = [
  // several forms pasted at the top level (a multi-line paste)
  [
    3,
    (r, l) => ({
      op: "pasteMulti",
      a: f(r),
      text: multiSnippet(r, l),
      accept: r() < 0.6,
    }),
  ],
  // broken syntax typed in text mode, then back to blocks (refused while it does not parse: the error-recovery path)
  [
    4,
    (r, l) => ({
      op: "brokenText",
      a: f(r),
      w: pick(r, BROKEN[l]),
      nl: r() < 0.5,
      back: r() < 0.7,
    }),
  ],
  // structured mode (stage D): typed or pasted fragments, a deletion of a range, an empty-pair delete; a complete gesture must not leave more errors
  [
    4,
    (r, l) => ({
      op: "structuredType",
      a: f(r),
      len: r() < 0.6 ? 0 : int(r, 1, 8),
      how: pick(r, ["type", "type", "paste", "cut", "delete", "backspace"]),
      w: pick(r, TYPED[l]),
    }),
  ],
  // structured mode (stage E): a structural edit of whole sibling nodes (delete, cut, copy and paste, move, wrap); a program that parsed still
  // parses, and the steps the edit made undo to the exact text
  [
    4,
    (r) => ({
      op: "structuredEdit",
      a: f(r),
      b: f(r),
      n: 1 + int(r, 0, 2),
      what: pick(r, [
        "delete",
        "delete",
        "cut",
        "cutPaste",
        "copyPaste",
        "pasteOver",
        "moveUp",
        "moveDown",
        "wrap",
      ]),
    }),
  ],
  [3, (r) => ({ op: "undoRun", n: 2 + int(r, 0, 3), redo: r() < 0.35 })],
  [
    2,
    (r) => ({
      op: "collapseBurst",
      a: f(r),
      n: 3 + int(r, 0, 5),
      on: r() < 0.7,
    }),
  ],
  [
    2,
    (r) => ({
      op: "collapseAllThen",
      on: r() < 0.8,
      a: f(r),
      text: pick(r, BOX_TEXTS),
      accept: r() < 0.7,
    }),
  ],
  [
    4,
    (r) => ({
      op: "multiSelect",
      a: f(r),
      n: 2 + int(r, 0, 3),
      then: pick(r, ["delete", "cut", "cutPaste", "copyPaste", "cutPaste"]),
      b: f(r),
    }),
  ],
  [
    3,
    (r) => ({
      op: "commentNear",
      a: f(r),
      dir: r() < 0.5 ? -1 : 1,
      text: pick(r, COMMENT_WORDS),
      accept: r() < 0.8,
    }),
  ],
];
/** the editor's API (a program or a tool calls these; a person does not press them) */
const API: Table = [
  [
    6,
    (r, l) => ({
      op: "insertText",
      a: f(r),
      b: f(r),
      text: snip(r, l),
    }),
  ],
  [5, (r) => ({ op: "removeNode", a: f(r), b: f(r) })],
  [2, () => ({ op: "removeSelection" })],
  [3, (r) => ({ op: "moveNode", a: f(r), b: f(r) })],
  [2, (r) => ({ op: "moveSelection", a: f(r) })],
  [
    3,
    (r, l) => ({
      op: "pasteText",
      a: f(r),
      text: snip(r, l),
      before: r() < 0.3,
    }),
  ],
  [2, (r, l) => ({ op: "replaceText", a: f(r), text: snip(r, l) })],
  [
    1,
    (r, l) => ({
      op: "replaceWithTexts",
      a: f(r),
      texts: [pick(r, SNIPPETS[l]), pick(r, SNIPPETS[l])].slice(
        0,
        1 + int(r, 0, 1)
      ),
    }),
  ],
  [2, (r) => ({ op: "insertTemplate", t: f(r), a: f(r) })],
  [2, (r) => ({ op: "insertTemplateAt", t: f(r), a: f(r), b: f(r) })],
  [2, (r) => ({ op: "setComment", a: f(r), text: pick(r, COMMENT_WORDS) })],
  [
    2,
    (r, l) => ({
      op: "replaceDoc",
      text:
        r() < 0.15
          ? multiSnippet(r, l) + "\n"
          : r() < 0.5
            ? pick(r, START[l])
            : gen[l](r),
    }),
  ],
];
/** the real mouse (Chromium only) */
const MOUSE: Table = [
  [8, (r) => ({ op: "click", a: f(r), shift: r() < 0.2 })],
  [
    6,
    (r) => ({
      op: "dragBlock",
      a: f(r),
      b: f(r),
      where: pick(r, ["gap", "gap", "block", "whitespace", "end", "trash"]),
    }),
  ],
  [
    5,
    (r) => ({
      op: "dragTemplate",
      t: f(r),
      b: f(r),
      where: pick(r, ["gap", "block", "whitespace", "end"]),
    }),
  ],
  [3, (r) => ({ op: "dragSelection", a: f(r), b: f(r), n: 2 + int(r, 0, 2) })],
  [2, (r) => ({ op: "clickTemplate", t: f(r) })],
  [2, (r) => ({ op: "scroll", a: f(r) })],
];

/** the keys pressed right after a scroll (the focused block may now be outside the drawn part of the document) */
const SCROLL_KEYS = [
  "ArrowDown",
  "ArrowUp",
  "ArrowLeft",
  "ArrowRight",
  "Enter",
  "Space",
  "Shift+ArrowRight",
  "Home",
  "End",
];

/** a long document gets fewer steps: the invariants read the whole document after each step (60 forms or fewer: all of them) */
export function stepsFor(code: string, nSteps: number): number {
  const forms = topLevelForms(code);
  return forms <= 60
    ? nSteps
    : Math.min(nSteps, Math.max(12, Math.round((nSteps * 60) / forms) + 10));
}

/**
 * one random step. `engine` decides which tables are used; `motion` shifts them (the `--motion` runs favour the toggle); `long`: the document
 * is long (Chromium: more scrolling, and a key or the toggle right after it)
 */
export function genStep(
  rnd: Rnd,
  lang: Lang,
  engine: Engine,
  motion = false,
  long = false
): Step {
  // (Chromium runs the few API calls that a page's own code would make: an insert, a removal, a replaced document)
  const all: Table =
    engine === "jsdom"
      ? [...COMMON, ...WIDE, ...API]
      : [...COMMON, ...WIDE, ...MOUSE, API[0], API[1], API[API.length - 1]];
  if (motion) all.push([40, (r) => ({ op: "toggleMode", a: f(r) })]);
  if (long && engine === "chromium") {
    all.push([14, (r) => ({ op: "scroll", a: f(r) })]);
    all.push([
      5,
      (r) => ({ op: "scrollKey", a: f(r), key: pick(r, SCROLL_KEYS) }),
    ]);
    all.push([3, (r) => ({ op: "scrollToggle", a: f(r) })]);
  }
  let total = 0;
  for (const [w] of all) total += w;
  let x = rnd() * total;
  for (const [w, g] of all) {
    x -= w;
    if (x < 0) return g(rnd, lang);
  }
  return all[0][1](rnd, lang);
}

// ---- touch (Chromium) ----

/** the steps that are a finger's (they need a context with a touch screen) */
export const TOUCH_OPS = ["tap", "longPress", "touchDrag", "swipe"];
/** the fraction of Chromium sequences that are touch sequences (0.3; `CMB6_SOAK_TOUCH`, 0 turns it off) */
export function touchShare(): number {
  const v = Number(process.env.CMB6_SOAK_TOUCH);
  return process.env.CMB6_SOAK_TOUCH === undefined ||
    process.env.CMB6_SOAK_TOUCH === "" ||
    !Number.isFinite(v)
    ? 0.3
    : Math.max(0, Math.min(1, v));
}
/**
 * Turn some steps of a Chromium sequence into a finger's, in place, with a generator of its own (the other sequences, and the other steps
 * of this one, are what they were): a click becomes a tap (a second tap on a focused leaf opens its box), a drag of a block a long press
 * and a drag, and one step in nine a long press that lets go in place or a quick swipe.
 */
export function touchify(steps: Step[], seed: number): void {
  const rnd = mulberry32(seed * 15485863 + 11);
  if (!(rnd() < touchShare())) return;
  steps.forEach((s, i) => {
    if (s.op === "click" && rnd() < 0.8)
      steps[i] = { op: "tap", a: s.a, twice: rnd() < 0.35 };
    else if (s.op === "dragBlock" && rnd() < 0.85)
      steps[i] = { op: "touchDrag", a: s.a, b: s.b, where: s.where };
    else if (rnd() < 0.11)
      steps[i] =
        rnd() < 0.5
          ? { op: "longPress", a: f(rnd) }
          : { op: "swipe", a: f(rnd), dir: pick(rnd, ["up", "down"]) };
  });
}

// ---- the browser's own doings (Chromium): the window, the zoom, an IME, the real clipboard ----

/** the steps that only the browser can do (a window of another size, a zoom, a composition, the system clipboard) */
export const BROWSER_OPS = ["resize", "zoom", "ime", "clipboard"];
/** window sizes (CSS px at zoom 1): the first half are phones (a narrow window wraps lines and folds the toolbar) */
export const RESIZE_WIDTHS = [
  280, 320, 360, 375, 414, 480, 600, 768, 1024, 1100, 1400, 1920,
];
export const RESIZE_HEIGHTS = [480, 568, 667, 800, 1000, 1200];
/** page zoom levels (1 is none): most are fractional, which is where heights round differently */
export const ZOOM_LEVELS = [
  0.5, 0.67, 0.8, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4,
];
/** what an IME sends: the composition as it grows (what is shown underlined), then the text that is committed */
export const IME_SAMPLES: { parts: string[]; final: string }[] = [
  { parts: ["n", "ni"], final: "你" },
  { parts: ["k", "ka", "かn"], final: "かな" },
  { parts: ["ㅎ", "하", "한"], final: "한" },
  { parts: ["e", "é"], final: "é" },
  { parts: ["(", "(a"], final: "(a)" },
  { parts: ["x"], final: "x y" },
  { parts: ["1", "12"], final: "12" },
];
/** the fraction of Chromium sequences that have the browser's steps (0.6; `CMB6_SOAK_BROWSER_STEPS`, 0 turns it off) */
export function browserShare(): number {
  const v = Number(process.env.CMB6_SOAK_BROWSER_STEPS);
  return process.env.CMB6_SOAK_BROWSER_STEPS === undefined ||
    process.env.CMB6_SOAK_BROWSER_STEPS === "" ||
    !Number.isFinite(v)
    ? 0.6
    : Math.max(0, Math.min(1, v));
}
/**
 * One step of the browser's own. `resize`: the window's width and height (the fractions `w`, `h` index RESIZE_WIDTHS and RESIZE_HEIGHTS), and
 * `wrap` "on" or "off" to make the editor again from the same text with line wrapping so (the page's own choice: the editor is created with
 * its extensions) or "keep". `zoom`: the zoom level (`z` indexes ZOOM_LEVELS). `ime`: a composition (`parts`, then `final` committed, or
 * cancelled) into an open edit box (`target` "box") or into the text of the text mode, then the box accepted or not, and `back`: to blocks
 * again. `clipboard`: the real copy or cut of the focused block (`n` 1) or of `n` selected blocks, then the paste by key at a gap (`to`
 * "gap"), onto a block ("block") or over a selected one ("over").
 */
export function browserStep(rnd: Rnd): Step {
  const r = rnd() * 13;
  if (r < 4)
    return {
      op: "resize",
      w: f(rnd),
      h: f(rnd),
      wrap: pick(rnd, ["keep", "keep", "on", "off"]),
    };
  if (r < 6) return { op: "zoom", z: f(rnd) };
  if (r < 9) {
    const sample = pick(rnd, IME_SAMPLES);
    return {
      op: "ime",
      a: f(rnd),
      target: pick(rnd, ["box", "box", "text"]),
      parts: sample.parts,
      final: sample.final,
      cancel: rnd() < 0.3,
      accept: rnd() < 0.7,
      back: rnd() < 0.5,
    };
  }
  return {
    op: "clipboard",
    a: f(rnd),
    b: f(rnd),
    n: pick(rnd, [1, 1, 2, 3]),
    how: pick(rnd, ["copy", "cut", "copy"]),
    to: pick(rnd, ["gap", "block", "over"]),
    accept: rnd() < 0.7,
  };
}
/**
 * Replace some steps of a Chromium sequence with the browser's own, in place, with a generator of its own (the other sequences, and the
 * other steps of this one, are what they were).
 */
export function browserify(steps: Step[], seed: number): void {
  const rnd = mulberry32(seed * 49979687 + 17);
  if (!(rnd() < browserShare())) return;
  steps.forEach((s, i) => {
    if (rnd() < 0.14) steps[i] = browserStep(rnd);
  });
}

// ---- the keyboard commands (the shared motion, selection, fold and move keys) ----

/** the commands a `keys` press can be: the ids are the shared table's (`DEFAULT_KEYS`) where it has one; the fold keys are CodeMirror's */
export const KEY_COMMANDS = [
  "next",
  "previous",
  "into",
  "out",
  "first",
  "last",
  "select",
  "grow",
  "shrink",
  "extendNext",
  "extendPrevious",
  "siblings",
  "foldAt",
  "unfoldAt",
  "foldAll",
  "unfoldAll",
  "moveUp",
  "moveDown",
] as const;
export type KeyCommand = (typeof KEY_COMMANDS)[number];
/** the ids of the shared table for the commands that are in it */
const SHARED_ID: Partial<Record<KeyCommand, string>> = {
  next: "next",
  previous: "previous",
  into: "expandOrChild",
  out: "collapseOrParent",
  first: "first",
  last: "last",
  select: "toggleSelection",
  grow: "grow",
  shrink: "shrink",
  extendNext: "extendNext",
  extendPrevious: "extendPrevious",
  siblings: "selectSiblings",
  moveUp: "moveUp",
  moveDown: "moveDown",
};
/** keys that mean no command (and have no effect of their own: a test of the matcher's "no") */
export const NOISE_KEYS = ["Escape", "F13", "Shift", "Dead", "Alt", "Meta"];
/** the commands that change the text (all others never do) */
export const EDITING_KEYS: readonly string[] = ["moveUp", "moveDown"];
/** the commands that make a selection of whole nodes */
export const SELECTING_KEYS: readonly string[] = [
  "select",
  "grow",
  "shrink",
  "extendNext",
  "extendPrevious",
  "siblings",
  "first",
  "last",
];
/** the commands that fold (block mode's fold needs the layout of a page in Chromium; jsdom runs them too) */
export const FOLD_KEYS: readonly string[] = [
  "foldAt",
  "unfoldAt",
  "foldAll",
  "unfoldAll",
];
/**
 * FINDING (soak, round of the keys): in block mode these commands do nothing, silently, at the edge of the tree (`first` on the first block,
 * `last` on the last, `previous` on the first, `next` on the last, `into` on a leaf, `out` on a top-level block, `select` on a block
 * with nothing to select), where structured mode (and block mode's grow, shrink, extend, siblings and move) say why. The soak does not hold
 * block mode to an announcement for them until that is decided; `CMB6_SOAK_STRICT_KEYS=1` does.
 */
export const SILENT_IN_BLOCKS: readonly string[] = [
  "first",
  "last",
  "next",
  "previous",
  "into",
  "out",
  "select",
];
export const STRICT_KEYS = process.env.CMB6_SOAK_STRICT_KEYS === "1";
/** a key press of a `keys` step: `c` the command (or "noise" with its key `k`), `o` the Option-rewritten key values of a Mac keyboard (else plain ones), `p` block mode: the Mac's chord of the command (else the other platform's) */
export interface KeyPress {
  c: KeyCommand | "noise";
  o: boolean;
  p: boolean;
  k?: string;
}
const KEY_CODE: Record<string, number> = {
  ArrowLeft: 37,
  ArrowUp: 38,
  ArrowRight: 39,
  ArrowDown: 40,
  PageUp: 33,
  PageDown: 34,
  End: 35,
  Home: 36,
  Space: 32,
  "=": 187,
  "-": 189,
  "[": 219,
  "]": 221,
};
/** what Option makes of a character key on a Mac keyboard (the physical key stays in `code`) */
const OPTION_KEY: Record<string, string> = {
  "=": "≠",
  "-": "–",
  s: "ß",
  Space: " ",
  "[": "“",
  "]": "‘",
};
/**
 * The chord (in `chordMatches` syntax) a press stands for. `structured`: the mode's own platform chord (`platformMac`); block mode takes
 * both platforms', `p` picks one. The fold keys are not in the shared table: block mode takes Cmd-Alt-[ / ] at the caret on every platform
 * (Ctrl-Shift-] there is "edit the comment"); structured mode uses CodeMirror's keymap: Cmd-Alt on a Mac, Ctrl-Shift elsewhere.
 */
export function chordOf(
  press: KeyPress,
  structured: boolean,
  platformMac: boolean
): string | null {
  const c = press.c as KeyCommand;
  const useMac = structured ? platformMac : press.p;
  if (c === "foldAll") return "Ctrl-Alt-[";
  if (c === "unfoldAll") return "Ctrl-Alt-]";
  if (c === "foldAt" || c === "unfoldAt") {
    const b = c === "foldAt" ? "[" : "]";
    return !structured || platformMac ? `Cmd-Alt-${b}` : `Ctrl-Shift-${b}`;
  }
  const id = SHARED_ID[c];
  const k = DEFAULT_KEYS.find((x) => x.command === id);
  return k ? (useMac ? k.mac : k.other) : null;
}
/** the keydown a chord is, with a Mac's Option values for the character keys (`option`) or plain ones */
export function chordInit(
  chord: string,
  option: boolean
): {
  key: string;
  code: string;
  keyCode: number;
  ctrlKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
  metaKey: boolean;
} {
  const parts = chord.split(/-(?=.)/);
  const name = parts.pop() as string;
  const init = {
    key: name,
    code: name,
    keyCode: KEY_CODE[name] ?? name.toUpperCase().charCodeAt(0),
    ctrlKey: parts.includes("Ctrl"),
    shiftKey: parts.includes("Shift"),
    altKey: parts.includes("Alt"),
    metaKey: parts.includes("Cmd"),
  };
  if (name === "Space") init.key = " ";
  if (name === "=") init.code = "Equal";
  if (name === "-") init.code = "Minus";
  if (name === "[") init.code = "BracketLeft";
  if (name === "]") init.code = "BracketRight";
  if (/^[a-z]$/.test(name)) init.code = "Key" + name.toUpperCase();
  if (init.shiftKey && (name === "[" || name === "]"))
    init.key = name === "[" ? "{" : "}";
  else if (option && init.altKey && OPTION_KEY[name])
    init.key = OPTION_KEY[name];
  return init;
}
/** Playwright's name for the chord (a real key press) */
export function playwrightChord(chord: string): string {
  const parts = chord.split(/-(?=.)/);
  const name = parts.pop() as string;
  const names: Record<string, string> = { Ctrl: "Control", Cmd: "Meta" };
  const mods = ["Shift", "Ctrl", "Alt", "Cmd"]
    .filter((m) => parts.includes(m))
    .map((m) => names[m] ?? m);
  const keys: Record<string, string> = {
    "=": "Equal",
    "-": "Minus",
    "[": "BracketLeft",
    "]": "BracketRight",
  };
  return [...mods, keys[name] ?? name].join("+");
}
/** the key presses of a `keys` step (1 to 6): commands, with a few keys that are no command between them; half of the presses have a Mac's values */
export function genKeyPresses(rnd: Rnd): KeyPress[] {
  const n = 1 + Math.floor(rnd() * 6);
  const out: KeyPress[] = [];
  for (let i = 0; i < n; i++) {
    if (rnd() < 0.15)
      out.push({
        c: "noise",
        o: rnd() < 0.5,
        p: false,
        k: pick(rnd, NOISE_KEYS),
      });
    else
      out.push({
        c: pick(rnd, KEY_COMMANDS),
        o: rnd() < 0.5,
        p: rnd() < 0.5,
      });
  }
  return out;
}
/** the step: `a` where it starts (a block, or a place in the text), `mode` the mode it is made in ("blocks" or "structured"; the mode of before is restored) */
export function keysStep(rnd: Rnd): Step {
  return {
    op: "keys",
    a: f(rnd),
    mode: pick(rnd, ["blocks", "structured"]),
    presses: genKeyPresses(rnd),
  };
}
/** the fraction of steps that are key steps (0.1; `CMB6_SOAK_KEY_STEPS`, 0 turns it off) */
export function keyShare(): number {
  const v = Number(process.env.CMB6_SOAK_KEY_STEPS);
  return process.env.CMB6_SOAK_KEY_STEPS === undefined ||
    process.env.CMB6_SOAK_KEY_STEPS === "" ||
    !Number.isFinite(v)
    ? 0.1
    : Math.max(0, Math.min(1, v));
}
/** Replace some steps with key steps, in place, with a generator of its own (the other steps are what they were) */
export function keyify(steps: Step[], seed: number): void {
  const rnd = mulberry32(seed * 15485863 + 29);
  const share = keyShare();
  steps.forEach((s, i) => {
    if (rnd() < share) steps[i] = keysStep(rnd);
  });
}

export interface Sequence {
  engine: Engine;
  seed: number;
  language: Lang;
  code: string;
  steps: Step[];
  /** Chromium: "full" motion (the morph on) or "reduced" */
  motion?: "full" | "reduced";
  /** the options the editor is created with; absent in a record from before the round: `defaultEditor(engine)` */
  editor?: EditorChoice;
}

/** the whole sequence of `seed`: its language, program, motion setting and steps. The same seed always gives the same sequence. */
export function makeSequence(
  engine: Engine,
  seed: number,
  nSteps: number,
  opts: { language?: Lang; motion?: boolean } = {}
): Sequence {
  const rnd = mulberry32(seed * 7919 + (engine === "jsdom" ? 1 : 2));
  const drawn = pick(rnd, DRAWN);
  // (WeScheme: half of the Scheme draws, by a draw that does not use `rnd`, so that no other seed changes. Pyret: one seed in five, by a draw of its
  // own as well, so that `rnd` runs as before and a seed that is not drawn for Pyret keeps the language and the sequence it had)
  // (Rust: one seed in eight, by a draw of its own in front of all the others)
  // (CSS: one seed in six, by a draw of its own in front of the others, so that every other seed is what it was)
  const language =
    opts.language ??
    (mulberry32(seed * 89 + 59)() < 0.125
      ? "rust"
      : mulberry32(seed * 97 + 41)() < 0.16
        ? "css"
        : mulberry32(seed * 53 + 7)() < 0.2
          ? "pyret"
          : mulberry32(seed * 61 + 29)() < 1 / 6
            ? "html"
            : mulberry32(seed * 71 + 13)() < 1 / 8
              ? "json"
              : drawn === "scheme" && mulberry32(seed * 31 + 17)() < 0.5
                ? "wescheme"
                : drawn);
  const code = randomProgram(language, rnd, engine);
  const motion = rnd() < (opts.motion ? 0.8 : 0.35) ? "full" : "reduced";
  const long = topLevelForms(code) > 60;
  const steps = Array.from({ length: stepsFor(code, nSteps) }, () =>
    genStep(rnd, language, engine, !!opts.motion, long)
  );
  const editor = chooseEditor(engine, seed);
  if (engine === "chromium") {
    touchify(steps, seed);
    browserify(steps, seed);
  }
  keyify(steps, seed);
  return { engine, seed, language, code, steps, motion, editor };
}

/**
 * Remove steps while the failure stays (`stillFails` runs a candidate and says whether it fails the same way). Halves, then single steps;
 * at most `maxRuns` runs. The steps after the failing one are dropped first by the caller.
 */
export async function shrink(
  steps: Step[],
  stillFails: (candidate: Step[]) => Promise<boolean>,
  maxRuns: number
): Promise<Step[]> {
  let cur = steps;
  let runs = 0;
  let chunk = Math.ceil(cur.length / 2);
  while (chunk >= 1 && runs < maxRuns) {
    let removed = false;
    for (let i = 0; i < cur.length && runs < maxRuns;) {
      const cand = [...cur.slice(0, i), ...cur.slice(i + chunk)];
      if (cand.length === cur.length || !cand.length) {
        i += chunk;
        continue;
      }
      runs++;
      if (await stillFails(cand)) {
        cur = cand;
        removed = true;
      } else i += chunk;
    }
    if (!removed || chunk === 1) chunk = Math.floor(chunk / 2);
  }
  // then the key presses inside the key steps (a key step stays a step: its presses are dropped one at a time)
  for (let i = 0; i < cur.length && runs < maxRuns; i++) {
    if (cur[i].op !== "keys" || !Array.isArray(cur[i].presses)) continue;
    for (
      let j = (cur[i].presses as KeyPress[]).length - 1;
      j >= 0 && runs < maxRuns;
      j--
    ) {
      const now = cur[i].presses as KeyPress[];
      if (now.length < 2 || j >= now.length) continue;
      const cand = cur.map((s, k) =>
        k === i ? { ...s, presses: now.filter((_, m) => m !== j) } : s
      );
      runs++;
      if (await stillFails(cand)) cur = cand;
    }
  }
  return cur;
}

/** what a worker reports for one violated invariant */
export interface Violation {
  invariant: string;
  message: string;
  /** index of the step after which it was found (-1: before any, `steps.length`: at the end) */
  step: number;
  op: string;
}
