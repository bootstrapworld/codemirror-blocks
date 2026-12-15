/** @jest-environment jsdom */
import { csharpParser, csharpTable } from "../src";
import { lezerLanguage, localized } from "../../cm6-blocks/src/language/lezer";
import { createBlockEditor } from "../../cm6-blocks/src/editor/lezer-view";
import type { BNode } from "../../cm6-blocks/src/model/types";
import { mulberry32 } from "../../cm6-blocks/spec/soak-gen";
import { soak } from "./soak";
import { csharp } from "./language";

const language = lezerLanguage(csharpParser as never, localized(csharpTable));

/** a block as `kind(parts)`, a value as its text */
const shape = (n: BNode): string =>
  n.slots.length
    ? `${n.kind}(${n.slots
        .map((s) => s.nodes.map(shape).join(" "))
        .join(" | ")})`
    : (n.value ?? n.kind);
const blocks = (code: string): string =>
  language.parse(code).map(shape).join("\n");

/** the text of every parse error */
const errors = (code: string): string[] => {
  const out: string[] = [];
  csharpParser.parse(code).iterate({
    enter: (n) => {
      if (n.type.isError) out.push(`${n.from}: ${code.slice(n.from, n.to)}`);
    },
  });
  return out;
};

test.each([
  ["using V = A.B;", "import(V | A.B)"],
  ["namespace N;", "namespace(N | )"],
  [
    "public class A<T> : B, I where T : class {}",
    "type-definition(public | A | <T> | clause(B I) | where T : class | classbody())",
  ],
  [
    "[SerializeField] private int x = 1, y;",
    "declare([SerializeField] private | int | variable(x | 1) variable(y | ))",
  ],
  [
    "List<List<int>> g = new();",
    "declare( | List<List<int>> | variable(g | new( |  | )))",
  ],
  ["if (a) b = 1; else { }", "if(a | statement(assign(b | = | 1)) | block())"],
  ["a[i, j] += 2;", "statement(assign(index(a | i j) | += | 2))"],
  ["x = -y++;", "statement(assign(x | = | unary(- | update(y | ++))))"],
  [
    "x = (int)a ? b : c;",
    "statement(assign(x | = | conditional(cast(int | a) | b | c)))",
  ],
  ["a.b.c(d);", "statement(call(member(a | b) | c |  | d))"],
  [
    "GetComponent<Rigidbody>().AddForce(v);",
    "statement(call(call( | GetComponent | <Rigidbody> | ) | AddForce |  | v))",
  ],
  ["x = a >> 2;", "statement(assign(x | = | binary(a | >> 2)))"],
  ["x = a?.b ?? c;", "statement(assign(x | = | binary(member(a | b) | ?? c)))"],
  [
    "switch (x) { case 1: break; case Enemy e when e.up: break; default: break; }",
    "switch(x | switchbody(case(1 | ) jump case(pattern(Enemy | e) | member(e | up)) jump default: jump))",
  ],
  [
    "var s = x switch { 1 => a, _ => b };",
    "declare( | var | variable(s | switch-value(x | arms(rule(1 |  | a) rule(_ |  | b)))))",
  ],
  ["do x--; while (x > 0);", "do(statement(update(x | --)) | binary(x | > 0))"],
  [
    "foreach (var i in v) F(i);",
    "for(var | i | v | statement(call( | F |  | i)))",
  ],
  [
    "class C { public int N { get; private set; } = 1; }",
    "type-definition( | C |  |  |  | classbody(property(public | int | N | accessors(accessor( | get | ) accessor(private | set | )) |  | 1)))",
  ],
  [
    "class C { int F() => 1; }",
    "type-definition( | C |  |  |  | classbody(method( | int | F |  |  |  | arrow(1))))",
  ],
  [
    "class C { C(int a) : this() {} }",
    "type-definition( | C |  |  |  | classbody(method( | C | parameter( |  | int | a | ) | call() | block())))",
  ],
  [
    "enum E : byte { A, B = 2 }",
    "type-definition( | E | clause(byte) | enumbody(constant( | A | ) constant( | B | 2)))",
  ],
  [
    "F(out var r, ref x, name: 2);",
    "statement(call( | F |  | argument(var | r) argument( | x) argument(name | 2)))",
  ],
  [
    "try {} catch (E e) when (x) {} catch {} finally {}",
    "try(block() | catch(E | e | x | block()) catch( |  |  | block()) finally(block()))",
  ],
  [
    "button.Add(() => Go());",
    "statement(call(button | Add |  | lambda( | call( | Go |  | ))))",
  ],
  [
    "#region A\n// c\n/* d */\n#endregion",
    "#region A\n// c\n/* d */\n#endregion",
  ],
])("the blocks of %j", (code, want) => {
  expect(errors(code)).toEqual([]);
  expect(blocks(code)).toBe(want);
});

test("every template parses and makes a block of its kind", () => {
  for (const [name, t] of Object.entries(csharpTable.templates!)) {
    const code = t.text.replace(/\$\{(\w+)\|?([^}]*)\}/g, (_m, _hole, text) =>
      text ? text : "__"
    );
    // (a value, alone, is what a declaration holds; a method and a property are a class's members)
    const member = t.kind === "method" || t.kind === "property";
    const source = member
      ? `class C {\n${code}\n}`
      : t.stmt
        ? code
        : `int v = ${code};`;
    expect([name, errors(source)]).toEqual([name, []]);
    const top = language.parse(source)[0];
    const node = member
      ? find(top, t.kind)!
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
    parser: csharpParser as never,
    table: csharpTable,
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
    "class C { void F() {} }",
    "method",
    "params",
    "int a",
    "class C { void F(int a) {} }",
  ],
  [
    "class C { [A(1)] void F() {} }",
    "method",
    "params",
    "int a",
    "class C { [A(1)] void F(int a) {} }",
  ],
  ["g.H();", "call", "args", "1", "g.H(1);"],
  ["new A { X = 1 };", "new", "args", "1", "new A(1) { X = 1 };"],
  [
    "class C { void F() {} }",
    "method",
    "modifiers",
    "public",
    "class C { public void F() {} }",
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

test("a directive stays where it is when the block below it is moved", () => {
  const { ed, text } = edit("a();\n#region R\nb();\n");
  const b = ed.roots()[ed.roots().length - 1];
  ed.removeNode(b);
  expect(text()).toContain("#region R");
  expect(text()).not.toContain("b();");
  ed.destroy();
});

test("the soak's and the demo's programs parse", () => {
  const bad: string[] = [];
  const check = (code: string) => {
    if (errors(code).length) bad.push(code);
  };
  for (let seed = 1; seed <= 600; seed++) check(soak.program(mulberry32(seed)));
  [
    ...soak.start,
    csharp.sample,
    csharp.constructs,
    ...csharp.steps.start,
  ].forEach(check);
  expect(bad.slice(0, 3)).toEqual([]);
});
