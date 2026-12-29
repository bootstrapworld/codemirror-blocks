/** @jest-environment jsdom */
import { cssParser, cssTable, semicolonChanges } from "../src";
import { lezerLanguage, localized } from "../../cm6-blocks/src/language/lezer";
import { createBlockEditor } from "../../cm6-blocks/src/editor/lezer-view";
import type { BNode, TextChange } from "../../cm6-blocks/src/model/types";

const language = lezerLanguage(cssParser as never, localized(cssTable));

/** a block as `kind(parts)`, a value as its text */
const shape = (n: BNode): string =>
  n.slots.length
    ? `${n.kind}(${n.slots
        .map((s) => s.nodes.map(shape).join(" "))
        .join(" | ")})`
    : n.value!;
const blocks = (code: string): string =>
  language.parse(code).map(shape).join("\n");

test.each([
  ["a { color: red }", "rule(a | declaration(color | red))"],
  [
    "h1, nav > a:hover { margin: 0 auto !important; }",
    "rule(h1 nav > a:hover | declaration(margin | 0 auto !important))",
  ],
  [
    "a { transition: opacity 1s, color 2s }",
    "rule(a | comma-declaration(transition | group(opacity 1s) group(color 2s)))",
  ],
  [
    "a { font-family: Arial, sans-serif }",
    "rule(a | comma-declaration(font-family | Arial sans-serif))",
  ],
  [
    "a { color: rgb(0, 0, 0) }",
    "rule(a | declaration(color | comma-call(rgb | 0 0 0)))",
  ],
  [
    "a { b: linear-gradient(to right, red 10%, blue) }",
    "rule(a | declaration(b | comma-call(linear-gradient | group(to right) group(red 10%) blue)))",
  ],
  [
    "a { w: calc((1px + 2px) * 3) }",
    "rule(a | declaration(w | call(calc | binary(paren(binary(1px + 2px)) * 3))))",
  ],
  [
    "@media screen and (min-width: 600px) { a { b: c } }",
    "at-rule(screen and (min-width: 600px) | rule(a | declaration(b | c)))",
  ],
  [
    "@keyframes k { from { a: 0 } 0%, 50% { a: 1 } to {} }",
    "at-rule(k | frame(from | declaration(a | 0)) frame(0% 50% | declaration(a | 1)) frame(to | ))",
  ],
  ['@import url("x.css") screen;', 'at-rule(url("x.css") | screen)'],
  ["@font-face { a: b }", "at-rule(@font-face |  | declaration(a | b))"],
  ["/* c */\na {}", "/* c */\nrule(a | )"],
])("the blocks of %j", (code, want) => {
  expect(blocks(code)).toBe(want);
});

test("every template makes a block of its kind", () => {
  for (const [name, t] of Object.entries(cssTable.templates!)) {
    const code = t.text.replace(/\$\{(\w+)\|?([^}]*)\}/g, "$2");
    const inRule = t.kind === "rule" || t.kind === "at-rule";
    const first = language.parse(inRule ? code : `a { b: ${code} }`)[0];
    const node =
      name === "declaration"
        ? language.parse(`a { ${code} }`)[0].slots[1].nodes[0]
        : inRule
          ? first
          : first.slots[1].nodes[0].slots[1].nodes[0];
    expect([name, node.kind]).toEqual([name, t.kind]);
  }
});

/** `code` with `|` where text goes in: the text after `adjustChanges` */
const fixed = (code: string, insert: string, remove = ""): string => {
  const from = code.indexOf("|");
  const text = code.replace("|", "");
  const changes: TextChange[] = semicolonChanges(text, [
    { from, to: from + remove.length, insert },
  ]);
  return [...changes]
    .reverse()
    .reduce((t, c) => t.slice(0, c.from) + c.insert + t.slice(c.to), text);
};

test.each([
  // a declaration put after another, before another, and before a nested rule
  ["a {\n  b: c|\n}", "\n  d: e", "", "a {\n  b: c;\n  d: e\n}"],
  ["a {\n  |b: c;\n}", "d: e\n  ", "", "a {\n  d: e;\n  b: c;\n}"],
  ["a {\n  |p {}\n}", "d: e\n  ", "", "a {\n  d: e;\n  p {}\n}"],
  // the first declaration cut, the last one cut, a rule put before a `;`
  ["a {\n  |b: c;\n  d: e;\n}", "", "b: c", "a {\n  d: e;\n}"],
  ["a {\n  b: c|;\n  d: e;\n}", "", ";\n  d: e", "a {\n  b: c;\n}"],
  ["a {\n  |b: c;\n}", "p {}\n  ", "", "a {\n  p {}\n  b: c;\n}"],
  ["a {\n  b: c;\n  |\n}", "p {};", "", "a {\n  b: c;\n  p {}\n}"],
  // the `;` left by a block that went from the middle, and one too many after what was put in
  [
    "a {\n  b: c;\n  |d: e;\n  f: g;\n}",
    "",
    "d: e",
    "a {\n  b: c;\n  f: g;\n}",
  ],
  ["a {\n  |;\n}", '@import "x.css";', "", 'a {\n  @import "x.css";\n}'],
  // nothing to do in a value, a selector list or a string
  ["a { b: |c }", "d ", "", "a { b: d c }"],
  ["a:hover, |b {}", "p, ", "", "a:hover, p, b {}"],
  ['a { b: "{|" }', "x: y", "", 'a { b: "{x: y" }'],
  ["a { b: url(|) }", "data:x;y", "", "a { b: url(data:x;y) }"],
])("semicolons: %j with %j", (code, insert, remove, want) => {
  expect(fixed(code, insert, remove)).toBe(want);
});

test("a `//` is text, and a comment is written as a block comment", () => {
  const parent = document.createElement("div");
  document.body.appendChild(parent);
  const ed = createBlockEditor(parent, "a {\n  color: red;\n}\n", {
    parser: cssParser as never,
    table: cssTable,
  });
  const decl = () => ed.roots()[0].slots[1].nodes[0];
  ed.setComment(decl(), "see */ here");
  expect(ed.view.state.doc.toString()).toBe(
    "a {\n  /* see  here */\n  color: red;\n}\n"
  );
  ed.destroy();
});

test("deleting a rule's only selector leaves a blank", () => {
  const parent = document.createElement("div");
  document.body.appendChild(parent);
  const ed = createBlockEditor(parent, "a {\n  b: c;\n}\n", {
    parser: cssParser as never,
    table: cssTable,
  });
  ed.removeNode(ed.roots()[0].slots[0].nodes[0]);
  expect(ed.view.state.doc.toString()).toBe("___ {\n  b: c;\n}\n");
  ed.destroy();
});

test("a value put into a comma list gets a comma", () => {
  const parent = document.createElement("div");
  document.body.appendChild(parent);
  const ed = createBlockEditor(
    parent,
    "a {\n  font-family: Arial, serif;\n}\n",
    {
      parser: cssParser as never,
      table: cssTable,
    }
  );
  ed.insertText(ed.roots()[0].slots[1].nodes[0].slots[1], 1, "Georgia");
  expect(ed.view.state.doc.toString()).toBe(
    "a {\n  font-family: Arial, Georgia, serif;\n}\n"
  );
  ed.destroy();
});

test("a comment with no end is a parse error, as in the other languages", () => {
  const parent = document.createElement("div");
  document.body.appendChild(parent);
  const ed = createBlockEditor(parent, "a { b: c }\n/* d */\n", {
    parser: cssParser as never,
    table: cssTable,
  });
  expect(ed.modeProblem()).toBeNull();
  ed.setMode("text");
  // (the `*/` goes: the comment is then all that follows; `/*/` does not end one either)
  for (const [text, line] of [
    ["a { b: c }\n/* d \ne { f: g }\n", 2],
    ["/*/", 1],
  ] as const) {
    ed.view.dispatch({
      changes: { from: 0, to: ed.view.state.doc.length, insert: text },
    });
    expect(ed.setMode("blocks")).toBe(
      `The comment on line ${line} has no end: it needs a */`
    );
  }
  ed.view.dispatch({
    changes: { from: 0, to: ed.view.state.doc.length, insert: "/* d */" },
  });
  expect(ed.setMode("blocks")).toBeNull();
  ed.destroy();
});

test.each([
  // (after the `;` or before it, it is the declaration's)
  ["a {\n  b: c;\n  d: e; /* f */\n}", "a {\n  d: e; /* f */\n  b: c;\n}"],
  // (one on a line of its own is not, and takes the place of the `;`)
  [
    "a {\n  b: c;\n  d: e\n  /* f */;\n}",
    "a {\n  d: e;\n  b: c;\n  /* f */\n}",
  ],
  ["a {\n  b: c;\n  d: e /* f */;\n}", "a {\n  d: e; /* f */\n  b: c;\n}"],
])(
  "a comment beside a declaration goes with it when it moves: %j",
  (code, want) => {
    const host = document.body.appendChild(document.createElement("div"));
    const ed = createBlockEditor(host, code, {
      parser: cssParser as never,
      table: cssTable,
    });
    const body = ed.roots()[0].slots.find((s) => s.name === "body")!;
    ed.moveNodes([body.nodes[1]], { slot: body, index: 0 });
    const text = ed.view.state.doc.toString();
    host.remove();
    expect(text).toBe(want);
  }
);

test.each([
  ["a {\n  b: c; /* f */\n  d: e;\n}", "a {\n  d: e;\n  b: c; /* f */\n}"],
  // (each keeps its own)
  [
    "a {\n  b: c; /* f */\n  d: e; /* g */\n}",
    "a {\n  d: e; /* g */\n  b: c; /* f */\n}",
  ],
  // (one on the line below goes with the declaration after it)
  [
    "a {\n  b: c;\n  /* f */\n  d: e;\n}",
    "a {\n  /* f */\n  d: e;\n  b: c;\n}",
  ],
])("the second declaration moved above the first: %j", (code, want) => {
  const host = document.body.appendChild(document.createElement("div"));
  const ed = createBlockEditor(host, code, {
    parser: cssParser as never,
    table: cssTable,
  });
  const body = ed.roots()[0].slots.find((s) => s.name === "body")!;
  const second = body.nodes.filter((n) => n.kind !== "comment")[1];
  ed.moveNodes([second], { slot: body, index: 0 });
  const text = ed.view.state.doc.toString();
  host.remove();
  expect(text).toBe(want);
});
