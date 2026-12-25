/** @jest-environment jsdom */
import { parser } from "@lezer/cpp";
import { cppParser, cppTable, cppChanges } from "../src";
import { lezerLanguage, localized } from "../../cm6-blocks/src/language/lezer";
import { createBlockEditor } from "../../cm6-blocks/src/editor/lezer-view";
import { checkBlockEditor } from "../../cm6-blocks/src/editor/check";
import type { BNode, TextChange } from "../../cm6-blocks/src/model/types";
import { drawn } from "../../cm6-blocks/spec/draw";
import { mulberry32 } from "../../cm6-blocks/spec/soak-gen";
import { soak } from "./soak";
import { cpp } from "./language";

const language = lezerLanguage(cppParser as never, localized(cppTable));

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
  ["#include <a> // c", "include(<a> | // c)"],
  ["#define N 10\n#pragma once\n", "define(N |  | 10 | )\n#pragma once"],
  ["#define SQ(x) ((x)*(x))\n", "define(SQ | x | ((x)*(x)) | )"],
  ["using namespace std;", "using(std)"],
  ["int x;", "variable(int | x | )"],
  ["static const int* p = &x;", "variable(int | * p | address-of(x))"],
  ["int a = 1, b;", "variables(int | declarator(a | 1) b)"],
  ["vector<int> v{1, 2};", "variable(vector<int> | v | braces(1 2))"],
  ['Dog d("x", 2);', 'variable(Dog | d | constructor-arguments("x" 2))'],
  [
    "int f(const string& s, int n = 2) { return n; }",
    "function(int | f | parameter(string | & s) parameter(int | n | 2) |  |  | block(return(n)))",
  ],
  [
    "A::A(int v) : x(v) {}",
    "function( | A::A | parameter(int | v) |  | member-initializer(x | constructor-arguments(v)) | block())",
  ],
  ["int* f();", "pointer-prototype(int | f |  |  | )"],
  ["x += 1;", "statement(assign(x | += | 1))"],
  ["*p = 5;", "statement(assign(p | 5))"],
  ["*p += *q;", "statement(assign(p | += | dereference(q)))"],
  [
    "class A { enum E { Q }; int y; };",
    "class(A |  |  | block(enum(E |  | enum-values(enum-value(Q | ))) field(int | y | )))",
  ],
  [
    "void f() { Dog d(x, y); }",
    "function(void | f |  |  |  | block(variable(Dog | d | constructor-arguments(x y))))",
  ],
  ["Dog d(Name);", "prototype(Dog | d | parameter(Name | ) |  | )"],
  ["++i;", "statement(update(++ | i))"],
  ["a->b.c(1);", "statement(call(member(arrow(a | b) | c) | 1))"],
  ['cout << "a" << x + 1;', 'statement(output(cout | "a" binary(x | + 1)))'],
  ["x << 2;", "statement(binary(x | << 2))"],
  ["for (;;) {}", "for( | block())"],
  ["if (a) b(); else {}", "if(a | statement(call(b | )) | block())"],
  ["do x--; while (x);", "do(statement(update(x | --)) | x)"],
  [
    "switch (c) { case 1: break; default: f(); }",
    "switch(c | block(case(1 | break;) case(statement(call(f | )))))",
  ],
  [
    "enum class C : int { A }; enum D : T { B };",
    "enum(C | int | enum-values(enum-value(A | )))\nenum(D | T | enum-values(enum-value(B | )))",
  ],
  [
    "enum class C { A, B = 2 };",
    "enum(C |  | enum-values(enum-value(A | ) enum-value(B | 2)))",
  ],
  [
    "template <class T> T f(T a);",
    "template(<class T> | prototype(T | f | parameter(T | a) |  | ))",
  ],
  ["// c\n/* d */", "// c\n/* d */"],
  ["union U { int a; };", "union U { int a; };"],
])("the blocks of %j", (code, want) => {
  expect(blocks(code)).toBe(want);
});

test("every node of the grammar that has parts is a block, looked through on purpose, or its text", () => {
  // (parts that their parent's slots take: a new one in the grammar would spread its parts loose into a list of statements)
  const through = [
    "Program",
    "ConditionClause",
    "ParameterList",
    "ArgumentList",
    "FieldInitializerList",
    "FunctionDeclarator",
    "AbstractFunctionDeclarator",
    "PointerDeclarator",
    "ReferenceDeclarator",
    "InitDeclarator",
    "DeclarationList",
  ];
  const seen = new Set<string>();
  const bad: string[] = [];
  const sources = [cpp.sample, cpp.constructs, ...soak.start];
  for (let seed = 1; seed <= 300; seed++)
    sources.push(soak.program(mulberry32(seed)));
  for (const code of sources)
    parser.parse(code).iterate({
      enter: (n) => {
        if (n.type.isError) bad.push(code);
        const key = cppTable.kindOf!(n.node, code) || n.name;
        if (
          n.node.firstChild &&
          !cppTable.nodes[key] &&
          !cppTable.opaque!.includes(n.name) &&
          !through.includes(n.name) &&
          !/^(Own|SoleInit|StreamPart)/.test(key) &&
          n.name !== "EscapeSequence"
        )
          seen.add(n.name);
        // (a leaf is its text: what is inside it makes no blocks)
        return !cppTable.nodes[key]?.leaf;
      },
    });
  // (and the soak's programs are programs)
  expect(bad.slice(0, 3)).toEqual([]);
  expect([...seen]).toEqual([]);
});

test("programs parse, draw and read as blocks without errors", () => {
  for (const code of [cpp.sample, cpp.constructs, ...soak.start]) {
    let errors = 0;
    parser.parse(code).iterate({
      enter: (n) => {
        if (n.type.isError) errors++;
      },
    });
    expect([code, errors]).toEqual([code, 0]);
    drawn({ parser: cppParser as never, table: cppTable }, code);
  }
});

test("every template makes a block of its kind", () => {
  for (const [name, t] of Object.entries(cppTable.templates!)) {
    const code = t.text.replace(/\$\{(\w+)\|?([^}]*)\}/g, (_m, hole, text) =>
      text ? text : "__"
    );
    // (a value, alone, is what a variable holds)
    const top = language.parse(t.stmt ? code : `int v = ${code};`)[0];
    const node = t.stmt ? top : top.slots[2].nodes[0];
    expect([name, node.kind]).toEqual([name, t.kind]);
  }
});

/** the text after `cppChanges` of replacing `[from, to)` (marked by `|` and `^`) with `insert` */
const changed = (code: string, insert: string): string => {
  const from = code.indexOf("|");
  const to = code.includes("^") ? code.indexOf("^") - 1 : from;
  const text = code.replace("|", "").replace("^", "");
  const changes: TextChange[] = cppChanges(text, [{ from, to, insert }]);
  return [...changes]
    .reverse()
    .reduce((t, c) => t.slice(0, c.from) + c.insert + t.slice(c.to), text);
};

test.each([
  ["int y;\n|", "struct P {}", "int y;\nstruct P {};"],
  ["cout << |a^ << b;", "", "cout << b;"],
  ["cout << a << |b^;", "", "cout << a;"],
  ["cin >> |a^ >> b;", "", "cin >> b;"],
  ["int x; |", "#include <a>", "int x; \n#include <a>"],
  ["|int x;", "#define N 1", "#define N 1\nint x;"],
  ["void f() {\n    |\n}", "x = 1", "void f() {\n    x = 1;\n}"],
  ["int a = |;", "f(2)", "int a = f(2);"],
])("changes: %j with %j", (code, insert, want) => {
  expect(changed(code, insert)).toBe(want);
});

test("a class moved after another statement takes its `;`", () => {
  const parent = document.createElement("div");
  document.body.appendChild(parent);
  const code = "void f() {\n    struct A {};\n    int x;\n}\n";
  const ed = createBlockEditor(parent, code, {
    parser: cppParser as never,
    table: cppTable,
  });
  const body = () => ed.roots()[0].slots[5].nodes[0].slots[0];
  ed.moveNode(body().nodes[0], { slot: body(), index: 2 });
  expect(checkBlockEditor(ed)).toEqual([]);
  expect(ed.view.state.doc.toString()).toBe(
    "void f() {\n    int x;\n    struct A {};\n}\n"
  );
  ed.destroy();
});

test("a directive on the last line needs no line break to go back to blocks", () => {
  const parent = document.createElement("div");
  document.body.appendChild(parent);
  const ed = createBlockEditor(parent, "#include <a>", {
    parser: cppParser as never,
    table: cppTable,
  });
  ed.setMode("text");
  expect(ed.setMode("blocks")).toBeNull();
  ed.destroy();
});

test("a directive's block ends before its line break", () => {
  const [a, b] = language.parse("#include <a>\n#pragma once\n");
  expect([a.from, a.to, b.from, b.to]).toEqual([0, 12, 13, 25]);
});

test("the `;` after a definition is part of its block", () => {
  const code = "class A {};\nstruct B {} ;\ntemplate <class T> struct C {};\n";
  expect(language.parse(code).map((n) => code.slice(n.from, n.to))).toEqual([
    "class A {};",
    "struct B {} ;",
    "template <class T> struct C {};",
  ]);
});

test("a `;` taken by the block before it is no block of its own", () => {
  const code = "template <class T> void f() {};\nint x;\n";
  expect(language.parse(code).map((n) => code.slice(n.from, n.to))).toEqual([
    "template <class T> void f() {};",
    "int x;",
  ]);
});

test("a type that is a declaration of its own has its `;`, and takes it along in a move", () => {
  const code =
    "struct A;\nenum E : int;\nvoid f() {\n  class B;\n  int x = 1;\n}\n";
  const [a, e, f] = language.parse(code);
  const text = (n: { from: number; to: number }) => code.slice(n.from, n.to);
  expect([a, e].map(text)).toEqual(["struct A;", "enum E : int;"]);
  const body = f.slots.find((s) => s.name === "body")!;
  const inner = body.nodes.flatMap((n) =>
    n.slots.length ? n.slots.flatMap((s) => s.nodes) : [n]
  );
  expect(inner.concat(body.nodes).map(text)).toContain("class B;");
  // (part of another declaration: the `;` is that one's)
  const [using] = language.parse("using X = int;\n");
  expect([using.from, using.to]).toEqual([0, 14]);

  const parent = document.createElement("div");
  document.body.appendChild(parent);
  const ed = createBlockEditor(parent, "struct A;\nint x = 1;\nint y;\n", {
    parser: cppParser as never,
    table: cppTable,
  });
  const roots = ed.roots();
  ed.moveNodes([roots[0]], { slot: ed.slotOfNode(roots[0])!, index: 2 });
  expect(ed.view.state.doc.toString()).toBe(
    "\nint x = 1;\nstruct A;\nint y;\n"
  );
  ed.destroy();
});
