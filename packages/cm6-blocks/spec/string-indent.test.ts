/** @jest-environment jsdom */
/*
 * The lines inside a string that runs over several lines are the string's text: moving, copying and pasting the block must not indent or
 * dedent them (a template string `b\nc` became `b\n  c` when its block moved, which is another string). Soak seeds 68858, 267164, 510560
 * found it in a program that did not parse, where the soak's oracle only compared words, so the oracle let it through.
 */
import { runScopeHandlers } from "@codemirror/view";
import { make } from "./helpers";
import { find } from "./string-indent-helpers";

const altKey = (view: any, k: string): void => {
  view.contentDOM.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: k,
      code: k,
      altKey: true,
      bubbles: true,
      cancelable: true,
    })
  );
};

// per language: a program with a multi-line string that is the second of two items in a list that is indented, the string, and the
// program after moving the string up
const CASES: {
  lang: string;
  prog: string;
  str: string;
  up: string;
  into: string;
}[] = [
  {
    lang: "javascript",
    prog: 'const m = [\n  "a",\n  `b\nc`,\n];\n',
    str: "`b\nc`",
    up: 'const m = [\n  `b\nc`,\n  "a",\n];\n',
    into: "function f() {\n  g();\n  \n}\n",
  },
  {
    lang: "javascript",
    prog: "function f() {\n  g();\n  h(`b\nc`);\n}\n",
    str: "h(`b\nc`);",
    up: "function f() {\n  h(`b\nc`);\n  g();\n}\n",
    into: "",
  },
  {
    lang: "python",
    prog: 'def f():\n    x = 1\n    y = """b\nc"""\n',
    str: 'y = """b\nc"""',
    up: 'def f():\n    y = """b\nc"""\n    x = 1\n',
    into: "",
  },
  {
    lang: "scheme",
    prog: '(define (f)\n  (g)\n  (h "b\nc"))\n',
    str: '(h "b\nc")',
    up: '(define (f)\n  (h "b\nc")\n  (g))\n',
    into: "",
  },
];

/** the program changed (the block moved), and every line of the string after its first is still at the start of its line */
const expectKept = (after: string, before: string, str: string): void => {
  expect(after).not.toBe(before);
  for (const line of str.split("\n").slice(1))
    expect(after.includes("\n" + line)).toBe(true);
};

describe("a string that runs over lines keeps its text", () => {
  test.each(CASES)("moving its block: $lang", ({ lang, prog, str }) => {
    const ed: any = make(lang, prog);
    ed.setMode("structured");
    const r = find(ed, str);
    ed.view.dispatch({ selection: { anchor: r.from, head: r.to } });
    altKey(ed.view, "PageUp");
    expectKept(ed.view.state.doc.toString(), prog, str);
  });

  test.each(CASES)(
    "moving its block in block mode: $lang",
    ({ lang, prog, str }) => {
      const ed: any = make(lang, prog);
      const n = ed.roots().length ? find(ed, str) : null;
      expect(n).not.toBe(null);
      const node = (function pick(): any {
        let found: any = null;
        const visit = (x: any): void => {
          if (x.from === n!.from && x.to === n!.to && !found) found = x;
          for (const s of x.slots) for (const c of s.nodes) visit(c);
        };
        for (const r of ed.roots()) visit(r);
        return found;
      })();
      const sibling = node.slot.nodes[node.slot.nodes.indexOf(node) - 1];
      ed.moveNodes([node], {
        slot: node.slot,
        index: node.slot.nodes.indexOf(sibling),
      });
      expectKept(ed.view.state.doc.toString(), prog, str);
    }
  );

  test.each(CASES)(
    "copying then pasting it beside itself: $lang",
    ({ lang, prog, str }) => {
      const ed: any = make(lang, prog);
      const r = find(ed, str);
      let node: any = null;
      const visit = (x: any): void => {
        if (x.from === r.from && x.to === r.to && !node) node = x;
        for (const s of x.slots) for (const c of s.nodes) visit(c);
      };
      for (const root of ed.roots()) visit(root);
      const copied = ed.copyText(node);
      // (the lines after the first are the string's own text)
      expect(copied.split("\n").slice(1)).toEqual(str.split("\n").slice(1));
      ed.pasteText(node, copied, false);
      const after = ed.view.state.doc.toString();
      // (each continuation line of the string, as it was written, appears twice)
      for (const line of str.split("\n").slice(1))
        expect(after.split("\n" + line).length - 1).toBe(2);
    }
  );
});
void runScopeHandlers;

test("the edit box's text is indented again except inside a string", () => {
  const ed: any = make("javascript", "f(\n  `b\nc`\n);\n");
  expect(ed.reindentText("g(\n1,\n`x\ny`\n)", "  ")).toBe(
    "g(\n  1,\n  `x\ny`\n  )"
  );
});
