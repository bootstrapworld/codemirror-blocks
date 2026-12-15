/** @jest-environment jsdom */
import { javaParser, javaTable } from "../src";
import { lezerLanguage, localized } from "../../cm6-blocks/src/language/lezer";
import { createBlockEditor } from "../../cm6-blocks/src/editor/lezer-view";
import type { BNode } from "../../cm6-blocks/src/model/types";
import { mulberry32 } from "../../cm6-blocks/spec/soak-gen";
import { soak } from "./soak";
import { java } from "./language";

const language = lezerLanguage(javaParser as never, localized(javaTable));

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
  ["import java.util.*;", "import(java.util | *)"],
  [
    "public class A<T> extends B implements C, D {}",
    "type-definition(public | A | <T> | clause(B) | clause(C D) | classbody())",
  ],
  [
    "private int x = 1, y[];",
    "declare(private | int | variable(x |  | 1) variable(y | dimension() | ))",
  ],
  [
    "ArrayList<ArrayList<String>> g = new ArrayList<>();",
    "declare( | ArrayList<ArrayList<String>> | variable(g |  | new(ArrayList<> |  | )))",
  ],
  ["if (a) b = 1; else { }", "if(a | statement(assign(b | = | 1)) | block())"],
  ["a[i] += 2;", "statement(assign(index(a | i) | += | 2))"],
  ["x = -y++;", "statement(assign(x | = | unary(- | update(y | ++))))"],
  [
    "x = (int) a ? b : c;",
    "statement(assign(x | = | conditional(cast(int | a) | b | c)))",
  ],
  ["a.b.c(d);", "statement(call(member(a | b) |  | c | d))"],
  [
    "switch (x) { case 1, 2: f(); default: }",
    "switch(x | switchbody(case(1 2) statement(call( |  | f | )) default:))",
  ],
  [
    "switch (x) { case 1 -> f(); default -> {} }",
    "switch(x | switchbody(rule(case(1) | statement(call( |  | f | ))) rule(default | block())))",
  ],
  ["do x--; while (x > 0);", "do(statement(update(x | --)) | binary(x | > 0))"],
  [
    "class C { int f(int... a) throws E { return a[0]; } }",
    "type-definition( | C |  |  |  | classbody(method( |  | int | f | parameter( | int | variable(a |  | )) |  | clause(E) | block(return(index(a | 0))))))",
  ],
  [
    "enum E { A, B(1); }",
    "type-definition( | E |  | enumbody(constant( | A |  | ) constant( | B | 1 | ) | classbody()))",
  ],
  [
    "Runnable r = () -> {};",
    "declare( | Runnable | variable(r |  | lambda( | block())))",
  ],
  ["record R(int a) {}", "record R(int a) {}"],
  ["// c\n/* d */", "// c\n/* d */"],
])("the blocks of %j", (code, want) => {
  expect(blocks(code)).toBe(want);
});

test("every template parses and makes a block of its kind", () => {
  for (const [name, t] of Object.entries(javaTable.templates!)) {
    const code = t.text.replace(/\$\{(\w+)\|?([^}]*)\}/g, (_m, _hole, text) =>
      text ? text : "__"
    );
    // (a value, alone, is what a declaration holds)
    // (a method is a class's member)
    const source =
      t.kind === "method"
        ? `class C {\n${code}\n}`
        : t.stmt
          ? code
          : `int v = ${code};`;
    javaParser.parse(source).iterate({
      enter: (n) => {
        if (n.type.isError) throw new Error(`${name}: ${source}`);
      },
    });
    const top = language.parse(source)[0];
    const node =
      t.kind === "method"
        ? find(top, "method")!
        : t.stmt
          ? top
          : slot(slot(top, "vars").nodes[0], "value").nodes[0];
    expect([name, node.kind]).toEqual([name, t.kind]);
  }
});

const edit = (code: string) => {
  const parent = document.createElement("div");
  document.body.appendChild(parent);
  const ed = createBlockEditor(parent, code, {
    parser: javaParser as never,
    table: javaTable,
  });
  return { ed, text: () => ed.view.state.doc.toString() };
};
const find = (n: BNode, kind: string): BNode | undefined =>
  n.kind === kind
    ? n
    : n.slots
        .flatMap((s) => s.nodes)
        .reduce<BNode | undefined>(
          (found, c) => found ?? find(c, kind),
          undefined
        );
const slot = (n: BNode, name: string) => n.slots.find((s) => s.name === name)!;

test.each([
  [
    "class C { void f() {} }",
    "method",
    "params",
    "int a",
    "class C { void f(int a) {} }",
  ],
  [
    "class C { @A(1) void f() {} }",
    "method",
    "params",
    "int a",
    "class C { @A(1) void f(int a) {} }",
  ],
  ["g.h();", "call", "args", "1", "g.h(1);"],
  ["new A() {};", "new", "args", "1", "new A(1) {};"],
  [
    "class C { void f() {} }",
    "method",
    "modifiers",
    "public",
    "class C { public void f() {} }",
  ],
  ["return;", "return", "value", "x", "return x;"],
  ["int x;", "variable", "value", "5", "int x = 5;"],
  ["if (a) {}", "if", "else", "{}", "if (a) {} else {}"],
])("into an empty list of %j: %s %s", (code, kind, name, snippet, want) => {
  const { ed, text } = edit(code);
  ed.insertText(slot(find(ed.roots()[0], kind)!, name), 0, snippet);
  expect(text()).toBe(want);
  ed.destroy();
});

test("a case label moves with its colon", () => {
  const { ed, text } = edit(
    "switch (x) {\n    case 1:\n        f();\n    case 2:\n        g();\n}\n"
  );
  const body = () => slot(find(ed.roots()[0], "switchbody")!, "body");
  ed.moveNode(body().nodes[2], { slot: body(), index: 0 });
  expect(text()).toBe(
    "switch (x) {\n    case 2:\n    case 1:\n        f();\n    g();\n}\n"
  );
  ed.destroy();
});

test("a removed superclass takes its `extends` with it", () => {
  const { ed, text } = edit("class A extends B {}");
  ed.removeNode(find(ed.roots()[0], "clause")!);
  expect(text()).toBe("class A {}");
  ed.destroy();
});

test("the soak's and the demo's programs parse", () => {
  const bad: string[] = [];
  const errors = (code: string) =>
    javaParser.parse(code).iterate({
      enter: (n) => {
        if (n.type.isError && bad[bad.length - 1] !== code) bad.push(code);
      },
    });
  for (let seed = 1; seed <= 600; seed++)
    errors(soak.program(mulberry32(seed)));
  [...soak.start, java.sample, java.constructs, ...java.steps.start].forEach(
    errors
  );
  expect(bad.slice(0, 3)).toEqual([]);
});
