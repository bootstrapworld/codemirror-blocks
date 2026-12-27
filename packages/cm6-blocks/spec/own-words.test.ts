/** @jest-environment jsdom */
/*
 * The words and signs of a block's own text that are in none of its parts (`Slot.words`, `Slot.among`, `BNode.tail`): where they are drawn, which
 * ones are not, and that they stay where they belong when the blocks around them come and go. (That every one of them is shown, in every
 * language: e2e/shown.e2e.ts.)
 */
import { undo } from "@codemirror/commands";
import { checkBlockEditor } from "../src/editor/check";
import type { EditorInternals } from "../src/editor/lezer-view";
import { all, make, text } from "./helpers";

/** the text of the program's blocks as it is drawn, without the blank space */
const drawn = (ed: EditorInternals): string =>
  ed
    .roots()
    .map((r) => {
      const el = ed.renderer.element(r).cloneNode(true) as HTMLElement;
      el.querySelectorAll(".blocks-comment").forEach((c) => c.remove());
      return el.textContent!.replace(/\s+/g, "");
    })
    .join(" ");
const drawnOf = (lang: string, source: string): string => {
  const ed = make(lang, source);
  const out = drawn(ed);
  ed.destroy();
  return out;
};

test.each([
  // before a part; between the blocks of a list; at the end
  ["javascript", "for await (x of y) {}", "forawaitxofy"],
  ["python", "x = [a for a in b]", "x=aforainb"],
  ["cpp", "struct A { int f() const; };", "structAintfconst"],
  // signs are drawn where the table lists them
  ["go", "package a\nfunc f() { g(b...) }", "packagea funcfgb..."],
  // a sign that stands in place of another, or no sign
  ["javascript", "x = a?.b;", "x=a?.b"],
  ["javascript", "x = a.b;", "x=a.b"],
  ["sql", "SELECT a AS b FROM t;", "SELECTaASbFROMt"],
  ["sql", "SELECT a b FROM t;", "SELECTabFROMt"],
  // a statement that is a word and nothing else
  ["csharp", "class A { void F() { break; } }", "classAvoidFbreak"],
  ["javascript", "debugger;", "debugger"],
  // words that the table leaves out (`quiet`): the look of the block says them
  ["lua", "do f() end", "dof"],
  ["pyret", "ask: | a then: b | otherwise: c end", "ask|ab|otherwisec"],
  ["html", "<p>a</p>", "pa"],
  // `static` comes after the keyword here, and before it in a method
  ["csharp", "using static A.B;", "usingstaticA.B"],
  ["java", "import static a.b.C;", "importstatica.b.C"],
])("%s, %j: %s", (lang, source, want) => {
  expect(drawnOf(lang, source)).toBe(want);
});

test.each([
  ["python", "def f(a, *, b, c): pass", ["a", "b", "c"]],
  ["python", "def f(a, /, b, *, c): pass", ["a", "b", "c"]],
  ["python", "x = [a for b in c if d]", ["d"]],
  ["cpp", "namespace a::b::c { }", ["a", "b", "c"]],
])(
  "%s, %j: a block goes and comes back, and the words stay in place",
  (lang, source, names) => {
    for (const name of names) {
      const ed = make(lang, source);
      const at = all(ed).find((n) => n.value === name)!;
      ed.removeNode(at);
      expect(checkBlockEditor(ed)).toEqual([]);
      expect(drawn(ed)).toBe(drawnOf(lang, text(ed)));
      undo(ed.view);
      expect(text(ed)).toBe(source);
      expect(checkBlockEditor(ed)).toEqual([]);
      expect(drawn(ed)).toBe(drawnOf(lang, source));
      ed.destroy();
    }
  }
);

test("a block put into a list moves the words after it", () => {
  const ed = make("python", "def f(a, *, b): pass");
  const list = all(ed).find((n) => n.value === "a")!.slot!;
  ed.insertText(list, 0, "z");
  expect(text(ed)).toBe("def f(z, a, *, b): pass");
  expect(checkBlockEditor(ed)).toEqual([]);
  expect(drawn(ed)).toBe("deffza*bpass");
  const words = ed.renderer
    .element(ed.roots()[0])
    .querySelectorAll(".blocks-gap-word");
  expect([...words].map((w) => w.textContent)).toEqual(["*"]);
  ed.destroy();
});

test("a word that is typed into or out of the program is drawn or gone", () => {
  const ed = make("javascript", "for (x of y) {}");
  ed.view.dispatch({ changes: { from: 4, insert: "await " } });
  expect(text(ed)).toBe("for await (x of y) {}");
  expect(drawn(ed)).toBe("forawaitxofy");
  expect(checkBlockEditor(ed)).toEqual([]);
  ed.view.dispatch({ changes: { from: 4, to: 10 } });
  expect(drawn(ed)).toBe("forxofy");
  expect(checkBlockEditor(ed)).toEqual([]);
  ed.destroy();
});

test("an `end` that does not parse is drawn, though the one of a block's shape is not", () => {
  const ed = make("sql", "CREATE TABLE t (a INTEGER, end PRIMARY KEY (a));");
  expect(ed.errorCount()).toBeGreaterThan(0);
  expect(drawn(ed)).toMatch(/end/);
  ed.destroy();
});
