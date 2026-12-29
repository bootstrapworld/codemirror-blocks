/** @jest-environment jsdom */
// A comment after a block on its line stays that block's when others are put after the block, and its line break stays when it is deleted.
import { createBlockEditor } from "../src/editor/lezer-view";
import { checkBlockEditor } from "../src/editor/check";
import { walk } from "../src/model/doc";
import type { BNode } from "../src/model/types";
import { LANGS } from "./steps";

type Case = {
  language: string;
  /** a program with two blocks, `b` and `d`, a comment after each on its line */
  code: string;
  b: string;
  d: string;
  moved: string;
  pasted: string;
  cleared: string;
};
const cases: Case[] = [
  {
    language: "java",
    code: "{\n  b(1); /* f */\n  d(1); // g\n}",
    b: "b(1);",
    d: "d(1);",
    moved: "{\n  d(1); // g\n  b(1); /* f */\n}",
    pasted: "{\n  b(1); /* f */\n  z(1);\n  d(1); // g\n}",
    cleared: "{\n  b(1);\n  d(1); // g\n}",
  },
  {
    language: "python",
    code: "if x:\n    b(1) # f\n    d(1) # g\n",
    b: "b(1)",
    d: "d(1)",
    moved: "if x:\n    d(1) # g\n    b(1) # f\n",
    pasted: "if x:\n    b(1) # f\n    z(1);\n    d(1) # g\n",
    cleared: "if x:\n    b(1)\n    d(1) # g\n",
  },
  {
    language: "css",
    code: "a {\n  b: c; /* f */\n  d: e; /* g */\n}",
    b: "b: c",
    d: "d: e",
    moved: "a {\n  d: e; /* g */\n  b: c; /* f */\n}",
    pasted: "a {\n  b: c; /* f */\n  z: 1;\n  d: e; /* g */\n}",
    cleared: "a {\n  b: c;\n  d: e; /* g */\n}",
  },
  // (lists with commas: a comma never comes after the sign of a line comment)
  {
    language: "javascript",
    code: "x(b, // f\n  d // g\n)",
    b: "b",
    d: "d",
    moved: "x(d, // g\n  b // f\n)",
    pasted: "x(b, // f\n  z,\n  d // g\n)",
    cleared: "x(b,\n  d // g\n)",
  },
  {
    language: "javascript",
    code: "x(b /* f */, d /* g */)",
    b: "b",
    d: "d",
    moved: "x(d /* g */, b /* f */)",
    pasted: "x(b /* f */, z, d /* g */)",
    cleared: "x(b, d /* g */)",
  },
];
const SNIPPET: Record<string, string> = { css: "z: 1" };

describe.each(cases)("$language: $code", (c) => {
  const after = (act: (ed: ReturnType<typeof open>, b: BNode) => void) => {
    const ed = open();
    let b: BNode | undefined;
    for (const r of ed.roots())
      walk(r, (n) => {
        if (
          n.slot?.kind === "list" &&
          c.code.slice(n.from, n.to).trim() === c.b
        )
          b ??= n;
      });
    act(ed, b!);
    const text = ed.view.state.doc.toString();
    expect(checkBlockEditor(ed)).toEqual([]);
    ed.destroy();
    return text;
  };
  const open = () =>
    createBlockEditor(
      document.body.appendChild(document.createElement("div")),
      c.code,
      LANGS[c.language].opts
    );
  test("a block moved to the end comes after the comment there", () => {
    const text = after((ed, b) =>
      ed.moveNodes([b], { slot: b.slot!, index: b.slot!.nodes.length })
    );
    expect(text).toBe(c.moved);
  });
  test("a block pasted after another comes after its comment", () => {
    const text = after((ed, b) =>
      ed.pasteText(
        b,
        SNIPPET[c.language] ?? (c.b.includes("(") ? "z(1);" : "z")
      )
    );
    expect(text).toBe(c.pasted);
  });
  test("a comment that is deleted leaves the line break after it", () => {
    expect(after((ed, b) => ed.setComment(b, ""))).toBe(c.cleared);
  });
});
