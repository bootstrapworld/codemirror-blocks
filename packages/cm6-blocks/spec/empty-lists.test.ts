/** @jest-environment jsdom */
/*
 * A block put into an EMPTY list of a block goes into that list, or the edit is refused and nothing is written: never somewhere else. (It went
 * before the last bracket of the block: `function f() { g(); }` with a new parameter was `function f() { g(); x}`.)
 */
import { undo } from "@codemirror/commands";
import { checkBlockEditor } from "../src/editor/check";
import { walk } from "../src/model/doc";
import type { BNode } from "../src/model/types";
import { all, key, make, text } from "./helpers";
import { LANGUAGES } from "./languages";

type Editor = ReturnType<typeof make>;

/** small programs with lists that are empty: on one line, so that what follows the list ends with a bracket too */
const SMALL: Record<string, string[]> = {
  yaml: ["a: []", "a: {}", "- []\n- b: {}", "[[], {}]"],
  javascript: [
    "function f() { g(); }",
    "const f = () => g();",
    "class A { m() { return h(); } }",
    "class A {}",
    "if (a) { b(); }",
    "x = function () { g([]); }",
    "class A extends B {}",
    "f()()",
  ],
  python: [
    "def f(): g()",
    "def f():\n    g()\n",
    "class A: g()",
    "class A(): g()",
    "def f(b=g()): pass",
    "if x: f()",
    "x = [f(), {}, ()]",
    "x = lambda: g()",
    "@d()\ndef f(): pass",
  ],
  rust: ["fn f() { g(); }", "struct P {}", "fn f() { let x = g(); }"],
  java: ["class A { void m() { g(); } }", "class A {}"],
  csharp: ["class A { void M() { G(); } }", "class A {}"],
  go: ["package p\nfunc f() { g() }\n", "package p\nfunc (a A) f() { g() }\n"],
  cpp: [
    "int f() { return g(); }",
    "struct A { A() noexcept {} };",
    "int main() { f(g()); }",
  ],
  lua: [
    "function f() g() end",
    "if a then f() end",
    "local t = {}",
    "x = if a then f() else g()",
  ],
  sql: ["SELECT f(b), now() FROM t;"],
  css: ["h1 {}", "@media (a) {}", "@font-face {}", "h1 { color: var(--a) }"],
  sass: [
    "@include m;",
    "@include m { b { } }",
    "@mixin m { a: f() }",
    "@function f() { @return g(); }",
    "@if $a { }",
    "@at-root { }",
    "@mixin m { @content; }",
  ],
  scheme: ["(f)", "(define (f) (g))", "(let () (g))"],
  pyret: ["fun f(): g() end", "[list: ]", "lam(): g() end"],
};
/** what is put in, by the list, where a name (`zq`) alone would be read as something else */
const FITS: Record<string, Record<string, string>> = {
  rust: { params: "zq: i32" },
  // (a name after a selector is a selector in it)
  sass: { flag: "!optional" },
  java: { params: "int zq" },
  csharp: { params: "int zq" },
  cpp: { params: "int zq", inits: "zq(1)", type: "short" },
  go: { params: "zq int" },
};

/** the way to a block: which root, then the slot and the place in it at each level */
type Path = [string, number][];
const at = (ed: Editor, path: Path): BNode | undefined => {
  let nodes: readonly BNode[] = ed.roots();
  let node: BNode | undefined;
  for (const [slot, index] of path) {
    if (node) nodes = node.slots.find((s) => s.name === slot)?.nodes ?? [];
    node = nodes[index];
    if (!node) return undefined;
  }
  return node;
};
const emptyLists = (ed: Editor): { path: Path; name: string }[] => {
  const out: { path: Path; name: string }[] = [];
  const go = (n: BNode, path: Path): void => {
    for (const s of n.slots) {
      if (s.kind === "list" && !s.pieces && !s.nodes.length)
        out.push({ path, name: s.name });
      s.nodes.forEach((c, i) => go(c, [...path, [s.name, i]]));
    }
  };
  ed.roots().forEach((r, i) => go(r, [["roots", i]]));
  return out;
};
const hasErrors = (ed: Editor): boolean => {
  let bad = false;
  ed.roots().forEach((r) => walk(r, (n) => void (bad ||= n.kind === "error")));
  return bad;
};

/** what is wrong with where `snippet` went, put into the empty list `name` of the block at `path`; null: it is there, or it was refused */
function misplaced(
  ed: Editor,
  path: Path,
  name: string,
  snippet: string
): string | null {
  const before = ed.view.state.doc.toString();
  const owner = at(ed, path)!;
  const { from, to, slots } = owner;
  const list = `${owner.kind}.${name} of ${before.slice(from, to)}`;
  const index = slots.findIndex((s) => s.name === name);
  // (between the parts of the block that are before the list and those that are after it)
  const start = Math.max(
    from,
    ...slots.slice(0, index).flatMap((s) => s.nodes.map((n) => n.to))
  );
  const end = Math.min(
    to,
    ...slots.slice(index + 1).flatMap((s) => s.nodes.map((n) => n.from))
  );
  const alone = slots.every((s) => s.nodes.every((n) => n.kind === "blank"));
  const whole = !hasErrors(ed);
  const offered = ed.hasPlace(slots[index]);
  try {
    ed.insertText(slots[index], 0, snippet);
  } catch {
    if (offered) return `${list}: offered, but refused`;
    return ed.view.state.doc.toString() === before
      ? null
      : `${list}: refused, but the text changed`;
  }
  const after = ed.view.state.doc.toString();
  const longer = after.length - before.length;
  let place = 0;
  while (before[place] === after[place] && place < before.length) place++;
  // (what was written can begin with what follows it, a space: then it can as well have been written before that)
  if (place > end && after.slice(end + longer) === before.slice(end))
    place = end;
  const pos = after.indexOf(snippet);
  let wrong: string | null = null;
  if (!offered) wrong = "written, but not offered";
  else if (place < start || place > end) wrong = "among other parts";
  // (what has nothing in it can become a block of another kind: `{}` a set, `()` a call; and a name is no modifier)
  else if (whole && !alone && name !== "modifiers" && !hasErrors(ed)) {
    const nodes = at(ed, path)?.slots.find((s) => s.name === name)?.nodes ?? [];
    if (!nodes.some((n) => n.from < pos + snippet.length && n.to > pos))
      wrong = "in another list";
  }
  undo(ed.view);
  return wrong && `${list}: ${wrong}: ${after.slice(from, to + longer)}`;
}

describe("a block put into an empty list is in that list, or refused", () => {
  test.each(LANGUAGES.map((l) => [l.id, l] as const))("%s", (id, language) => {
    const wrong = new Set<string>();
    for (const program of [
      ...(SMALL[id] ?? []),
      language.sample,
      language.constructs,
    ]) {
      const ed = make(id, program);
      for (const { path, name } of emptyLists(ed)) {
        const snippet = FITS[id]?.[name] ?? "zq";
        const what = misplaced(ed, path, name, snippet);
        if (what) wrong.add(what);
      }
      expect(checkBlockEditor(ed)).toEqual([]);
    }
    expect([...wrong]).toEqual([]);
  });
});

describe("the gap of an empty list", () => {
  const gapOf = (ed: Editor, slot: string): HTMLElement =>
    ed.view.dom.querySelector(`.blocks-gap[data-slot="${slot}"]`)!;
  const box = (ed: Editor): HTMLInputElement | null =>
    ed.view.dom.querySelector("input.blocks-edit");
  /** drag the block whose text is `src` onto `gap`; was the gap marked as the place of the drop? */
  function dragOnto(ed: Editor, src: string, gap: HTMLElement): boolean {
    const block = ed.renderer.element(
      all(ed).find((n) => text(ed).slice(n.from, n.to) === src)!
    );
    const real = document.elementFromPoint;
    document.elementFromPoint = () => gap;
    const fire = (el: Element, type: string, clientX: number): void =>
      void el.dispatchEvent(
        new MouseEvent(type, { bubbles: true, cancelable: true, clientX })
      );
    fire(block, "pointerdown", 10);
    fire(document.body, "pointermove", 100);
    const marked = gap.classList.contains("blocks-drop-target");
    fire(document.body, "pointerup", 100);
    document.elementFromPoint = real;
    return marked;
  }

  test("a block dropped on empty parameters is a parameter", () => {
    const ed = make("javascript", "function f() { g(); }\nzq;");
    expect(dragOnto(ed, "zq", gapOf(ed, "params"))).toBe(true);
    expect(text(ed)).toMatch(/^function f\(zq\) \{ g\(\); \}/);
    expect(ed.lastError).toBeNull();
    expect(checkBlockEditor(ed)).toEqual([]);
  });
  test("a click on empty parameters opens a box that writes a parameter", () => {
    const ed = make("python", "def f(): g()");
    gapOf(ed, "params").click();
    box(ed)!.value = "zq";
    key(box(ed)!, "Enter");
    expect(text(ed)).toBe("def f(zq): g()");
    expect(checkBlockEditor(ed)).toEqual([]);
  });
  test("a class with no bases takes one in new brackets: a drop, a click", () => {
    const ed = make("python", "class A: g()\nzq");
    expect(dragOnto(ed, "zq", gapOf(ed, "bases"))).toBe(true);
    expect(text(ed)).toMatch(/^class A\(zq\): g\(\)/);
    const other = make("python", "class A: g()");
    gapOf(other, "bases").click();
    box(other)!.value = "B";
    key(box(other)!, "Enter");
    expect(text(other)).toBe("class A(B): g()");
    expect(checkBlockEditor(other)).toEqual([]);
  });
  test("a list with no brackets for its first block takes none: a drop and a click beep", () => {
    const program = "if A: g()\nelse: h()\nzq";
    const heard: string[] = [];
    const ed = make("python", program, {
      playSound: (_: string, event: string) => heard.push(event),
    });
    gapOf(ed, "head").click();
    expect(box(ed)).toBeNull();
    // (last: the click that follows a drag is swallowed)
    expect(dragOnto(ed, "zq", gapOf(ed, "head"))).toBe(false);
    expect(heard).toEqual(["paste-refused", "drop-nowhere"]);
    expect(text(ed)).toBe(program);
  });
});
