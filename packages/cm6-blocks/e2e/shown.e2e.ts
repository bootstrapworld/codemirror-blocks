/*
 * Every word and sign of a program is somewhere on the page: a block that hides a part of its text (`const` in `for (const x of xs)`, a name that
 * no slot takes) says something else than the program, and an edit beside it breaks what the user cannot see. Each block's own text (without its
 * child blocks) is compared with the text that it shows, both ways: nothing missing, nothing twice. Many signs are drawn by a language's
 * stylesheet, so only a real browser knows. The programs (shown/<lang>.txt, `%%` between them) have every construct of their language that the
 * parser reads. Brackets, commas, semicolons and quotes are not looked at.
 *
 * SHOWN=<file>: writes all that is found there, and what LEFT_OUT lets pass, instead of failing.
 */
import * as fs from "fs";
import * as path from "path";
import { test, expect } from "./fixtures";

/* eslint-disable @typescript-eslint/no-explicit-any */

/**
 * What a language does not draw on purpose, or draws beyond the text (`row token`): the shape of the block says the first (the colon before a
 * body, an element's closing tag, `end`), and the second is a part of the look (the `side lane` of a Go statement). Never a name, a value, or a
 * word or sign that makes the program mean something else.
 */
const LEFT_OUT: Record<string, RegExp | undefined> = {
  cpp: /^(CaseStatement|DefaultCase) :$/,
  css: /^(List)?Declaration :$/,
  go: /^(DeferStatement (runs|at|exit)|GoStatement (⇉|side|lane)|ErrorCheck →|MethodDecl receiver|Parameter :)$/,
  html: /^((Void)?Element [<>/-]|Element \w+)$/,
  // (`let c;` has a place for its value)
  javascript: /^(CaseLabel :|VariableDeclaration =)$/,
  // (`end` is drawn at the foot of the block that its body is in)
  lua: /^(DoBlock do|ThenBlock then|\w+ end)$/,
  // (`{(x): x}` is drawn as the `lam` that it is; the `%` is drawn by the block after it)
  pyret:
    /^((Ask|AskBranch|Cases|Check|Construct|Data|Doc|Else|ElseIf|Examples|For|Fun|If|IncludeFrom|Lambda|Letrec|LoadTable|Method|MethodField|MultiLet|Otherwise|ProvideBlock|Reactor|Sharing|TypeLet|UserBlock|When|Where|With) :|Cases(Branch|Else) =>|Lambda lam|(Test|Refine) %|\w+ end|AskBranch then)$/,
  // (the page around the code is blocks of its own: the tags between the two are where one ends)
  php: /^((Case|Default)Statement :|(Colon|Switch)Block :|Html ([<>?]|php)|root <\?php)$/,
  python: /^(Body|MatchStatement) :$/,
  sass: /^(Nested|(List)?(Set)?)Declaration :$/,
  // (a label is drawn after the word of its loop; `-> Result<T, E>` is two pins; `||` is two bars)
  rust: /^((For|Loop|While)Expression :|FunctionItem ->|ClosureExpression \|\|?|MatchArm →|TypeResult (a|Ok|Err))$/,
  scheme: /^(If(Form)? else|Lambda(Form|Greek)? λ|ParenList \?)$/,
  // (`end` is the foot of the block)
  wast: /^(Block|If|Try|TryTable) end$/,
  wescheme: /^(If(Form)? else|Lambda(Form|Greek)? λ|ParenList \?)$/,
  xml: /^((Empty)?Element [<>/:]|Element \w+|Attribute =)$/,
  // (`{a}` and `? a` have a place for a value)
  yaml: /^(Explicit)?Pair :$/,
};

const DIR = path.join(__dirname, "shown");
const languages = fs
  .readdirSync(DIR)
  .map((f) => f.replace(/\.txt$/, ""))
  .sort();

interface Found {
  /** WORD, SIGN: not shown; LEAF: a value that does not show its text; EXTRA: shown, and not in the text; TEXT: in no block at all */
  what: string;
  row: string;
  token: string;
  /** where the token is in the program */
  at: number;
}

/** (in the page) shows `program` and compares each block's own text with what it shows; null: the parser does not read it */
async function compare({
  program,
  anyCase,
}: {
  program: string;
  anyCase: boolean;
}): Promise<{ found: Found[]; blocks: number } | null> {
  const ed = (window as any).demo.ed;
  const view = ed.view;
  const frame = (): Promise<unknown> => new Promise(requestAnimationFrame);
  view.dispatch({
    changes: { from: 0, to: view.state.doc.length, insert: program },
  });
  await frame();
  await frame();
  const doc: string = view.state.doc.toString();
  const TOKEN =
    /[\p{L}_$][\p{L}\p{N}_$]*|\d[\w.]*|\.{2,3}|->|=>|::|:=|<-|\?\.|\?\?|&&|\|\||[-+*/%&|^<>=!]=|[^\s\w(){}[\],;"'`]/gu;
  const norm = (s: string): string => (anyCase ? s.toUpperCase() : s);
  const tokens = (s: string): string[] => norm(s).match(TOKEN) ?? [];

  /** what a stylesheet draws before and after `el` */
  const drawnByCss = (el: Element): string =>
    ["::before", "::after"]
      .map((which) => {
        const { display, content } = getComputedStyle(el, which);
        if (display === "none") return "";
        const attr = /^attr\(([\w-]+)\)$/.exec(content);
        if (attr) return el.getAttribute(attr[1]) ?? "";
        return [...content.matchAll(/"((?:[^"\\]|\\.)*)"/g)]
          .map((m) => m[1])
          .join("");
      })
      .join(" ");
  /** a sign that the stylesheet hangs on a block, for the list that it is in */
  const separatorOf = (block: Element): string =>
    drawnByCss(block).replace(/[\p{L}\p{N}_]+/gu, " ");
  /** the text that `el` shows, without the blocks inside it unless `whole` */
  const shownIn = (el: Element, whole: boolean): string => {
    const { display, visibility } = getComputedStyle(el);
    if (display === "none" || visibility === "hidden") return "";
    const parts = [drawnByCss(el)];
    for (const c of el.childNodes) {
      if (c instanceof Text) parts.push(c.data);
      else if (c instanceof Element && !c.classList.contains("blocks-comment"))
        parts.push(
          whole || c.getAttribute("role") !== "treeitem"
            ? shownIn(c, whole)
            : separatorOf(c)
        );
    }
    return parts.join(" ");
  };

  const found: Found[] = [];
  let blocks = 0;
  let damaged = false;
  const visit = (n: any): void => {
    if (n.kind === "error" || n.errored) damaged = true;
    if (/^(error|comment|blank)$/.test(n.kind)) return;
    blocks++;
    const row = n.rowKey ?? n.kind;
    const el = document.getElementById("block-node-" + n.id);
    if (!el) {
      found.push({ what: "TEXT", row, token: "(not drawn)", at: n.from });
      return;
    }
    const leaf = !n.slots.length;
    const have = tokens(shownIn(el, leaf));
    const match = (from: number, to: number): void => {
      for (const m of doc.slice(from, to).matchAll(TOKEN)) {
        const token = norm(m[0]);
        const i = have.indexOf(token);
        if (i >= 0) have.splice(i, 1);
        else
          found.push({
            what: leaf
              ? "LEAF"
              : /[\p{L}\p{N}_]/u.test(token)
                ? "WORD"
                : "SIGN",
            row,
            token,
            at: from + m.index,
          });
      }
    };
    let at = n.from;
    const kids = n.slots
      .flatMap((s: any) => s.nodes)
      .filter((k: any) => k.to > k.from)
      .sort((a: any, b: any) => a.from - b.from);
    for (const k of kids) {
      if (k.from > at) match(at, k.from);
      at = Math.max(at, k.to);
    }
    match(at, n.to);
    // (a separator may be there for nothing: it is one of the list, or of the block)
    const around = tokens(
      [
        separatorOf(el),
        ...kids.map((k: any) => {
          const e = document.getElementById("block-node-" + k.id);
          return e ? separatorOf(e) : "";
        }),
      ].join(" ")
    );
    for (const token of have)
      if (!around.includes(token))
        found.push({ what: "EXTRA", row, token, at: n.from });
    n.slots.forEach((s: any) => s.nodes.forEach(visit));
  };
  const roots = ed.roots();
  roots.forEach(visit);
  let at = 0;
  for (const r of [...roots, { from: doc.length, to: doc.length }]) {
    const loose = doc.slice(at, r.from).trim();
    if (tokens(loose).length)
      found.push({ what: "TEXT", row: "root", token: loose, at });
    at = Math.max(at, r.to);
  }
  return damaged ? null : { found, blocks };
}

for (const lang of languages) {
  test(`${lang}: every word and sign of a program is shown`, async ({
    page,
  }) => {
    await page.goto(`/index.html?lang=${lang}`);
    await page.waitForSelector(".cm-content [role=treeitem]");
    const programs = fs
      .readFileSync(path.join(DIR, `${lang}.txt`), "utf8")
      .replace(/\n$/, "")
      .split("\n%%\n");
    const all = new Map<string, string>();
    const unread: string[] = [];
    let blocks = 0;
    for (const program of programs) {
      const r = await page.evaluate(compare, {
        program,
        anyCase: /^(sql|html)$/.test(lang),
      });
      if (!r) unread.push(program);
      else blocks += r.blocks;
      for (const { what, row, token, at } of r?.found ?? []) {
        const key = `${what} ${row} ${token}`;
        const to = at + token.length;
        if (!all.has(key))
          all.set(
            key,
            `${program.slice(Math.max(0, at - 30), at)}«${program.slice(at, to)}»${program.slice(to, to + 25)}`.replace(
              /\s+/g,
              " "
            )
          );
      }
    }
    const lines = [...all]
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([key, where]) => [key, `${key}   ${where}`]);
    const wrong = lines
      .filter(([key]) => !LEFT_OUT[lang]?.test(key.replace(/^\w+ /, "")))
      .map(([, line]) => line);
    if (process.env.SHOWN) {
      fs.appendFileSync(
        process.env.SHOWN,
        [
          `== ${lang}: ${programs.length} programs, ${blocks} blocks, ${unread.length} not read`,
          ...unread.map((p) => `UNREAD ${p}`),
          ...lines.map(
            ([, line]) => (wrong.includes(line) ? "" : "ok ") + line
          ),
          "",
        ].join("\n")
      );
      return;
    }
    expect(unread).toEqual([]);
    expect(wrong).toEqual([]);
  });
}
