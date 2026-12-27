/** @jest-environment jsdom */
/*
 * Many blocks of one long list come or go in one edit: the work is counted, not timed. Each of them had the whole list numbered again, and each
 * change had its statement parsed again: to delete 1,600 statements took 12 s, with a comment between them 29 s.
 */
import { undo } from "@codemirror/commands";
import { checkBlockEditor } from "../src/editor/check";
import type { BNode } from "../src/model/types";
import { all, make, text } from "./helpers";
import { LANGUAGES } from "./languages";

const N = 300;
const lines = (f: (i: number) => string): string =>
  Array.from({ length: N }, (_, i) => f(i)).join("");

const COMMENTED = `def f():\n${lines((i) => `    a${i}\n\n    # c${i} ${"-".repeat(30)}\n\n`)}    z\n`;

test.each([
  ["python", "statements", `def f():\n${lines((i) => `    a${i}\n`)}`],
  // (long enough to be parsed incrementally)
  ["python", "statements with comments between them", COMMENTED],
  ["javascript", "arguments", `f(${lines((i) => `a${i}, `)}z);`],
])("%s: %s", (lang, _what, program) => {
  const { parser } = LANGUAGES.find((l) => l.id === lang)!;
  const parse = jest.spyOn(parser as { parse(t: string): unknown }, "parse");
  try {
    for (const spared of [0, 1]) {
      const ed = make(lang, program);
      const named = (n: BNode): boolean =>
        /^a\d+$/.test(program.slice(n.from, n.to).trim());
      const list = all(ed).find(
        (n) => named(n) && n.slot!.nodes.length >= N
      )!.slot!;
      const blocks = list.nodes.filter((n) => n.kind !== "comment");
      const gone = blocks.slice(spared, blocks.length - spared);
      /** how often the text was parsed, in whole texts, and the attributes written, for each block */
      const work = (edit: () => void): { parses: number; writes: number } => {
        parse.mockClear();
        ed.renderer.takeStats();
        const write = jest.spyOn(Element.prototype, "setAttribute");
        edit();
        const writes = write.mock.calls.length / N;
        write.mockRestore();
        const read = parse.mock.calls.reduce((s, [t]) => s + t.length, 0);
        return { parses: read / program.length, writes };
      };
      const removal = work(() => ed.removeNodes(gone));
      expect(text(ed)).not.toContain("a150");
      expect(checkBlockEditor(ed)).toEqual([]);
      const undone = work(() => undo(ed.view));
      expect(text(ed)).toBe(program);
      expect(checkBlockEditor(ed)).toEqual([]);
      for (const { parses, writes } of [removal, undone]) {
        expect(parses).toBeLessThan(12);
        expect(writes).toBeLessThan(60);
      }
      ed.destroy();
    }
  } finally {
    parse.mockRestore();
  }
});
