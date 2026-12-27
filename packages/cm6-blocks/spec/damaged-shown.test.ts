/** @jest-environment jsdom */
/*
 * No word of a program that does not parse is hidden either: the programs of e2e/shown with a character or two put in or taken out, each word looked
 * for on the page. (What a parser does with a text that it cannot read is its own affair: JavaScript's took the rest of the program for the text of a
 * JSX element, and C#'s takes the rest of a line after a `#` for a directive.) That every sign is shown too, where a program parses: e2e/shown.e2e.ts.
 */
import * as fs from "fs";
import * as path from "path";
import { make } from "./helpers";
import type { EditorInternals } from "../src/editor/lezer-view";
import { LANGUAGES } from "./languages";
import { mulberry32 } from "./soak-gen";

const RUNS = 120;
const JUNK = [..."(){}[]\"'=,;<>:.%/#@?!", ">>", "end"];

/** (a number and the word that it is glued to are two: `1end`) */
const words = (s: string): string[] =>
  s.toUpperCase().match(/\p{N}+|[\p{L}_$]+/gu) ?? [];
/** the words on the page: each piece of its text alone, as two blocks beside each other have no space between them there */
function onPage(ed: EditorInternals): string[] {
  const out: string[] = [];
  const go = (n: Node): void => {
    if (n.nodeType === Node.TEXT_NODE) out.push(...words(n.nodeValue ?? ""));
    else n.childNodes.forEach(go);
  };
  go(ed.view.contentDOM);
  return out;
}
/** the words of `text` that are not on the page as many times */
function hidden(text: string, ed: EditorInternals): string[] {
  const page = onPage(ed);
  const count = new Map<string, number>();
  for (const w of page) count.set(w, (count.get(w) ?? 0) + 1);
  return words(text).filter((w) => {
    const n = count.get(w) ?? 0;
    count.set(w, n - 1);
    // (an error can cut a word in two)
    return n <= 0 && !page.join("").includes(w);
  });
}

test.each(LANGUAGES.map((l) => l.id))("%s", (id) => {
  const random = mulberry32(4242);
  const pick = <T>(from: readonly T[]): T =>
    from[Math.floor(random() * from.length)];
  const programs = fs
    .readFileSync(path.join(__dirname, `../e2e/shown/${id}.txt`), "utf8")
    .replace(/\n$/, "")
    .split("\n%%\n");
  const ed = make(id, "", { detectStale: false, freezeTrees: false });
  const show = (text: string): string[] => {
    const { doc } = ed.view.state;
    ed.view.dispatch({ changes: { from: 0, to: doc.length, insert: text } });
    return hidden(text, ed);
  };
  // (what a stylesheet draws, or the shape says: the `end` of Lua and Pyret, the name in a closing tag)
  const known = new Set(programs.flatMap(show));
  for (let run = 0; run < RUNS; run++) {
    let text = `${pick(programs)}\n${pick(programs)}`;
    for (let k = random() < 0.5 ? 1 : 2; k; k--) {
      const at = Math.floor(random() * text.length);
      const gone = random() < 0.4 ? 1 + Math.floor(random() * 3) : 0;
      text =
        text.slice(0, at) + (gone ? "" : pick(JUNK)) + text.slice(at + gone);
    }
    const lost = show(text).filter((w) => !known.has(w));
    expect([text, lost]).toEqual([text, []]);
  }
});
