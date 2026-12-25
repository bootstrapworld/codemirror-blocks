/** @jest-environment jsdom */
import { luaParser, luaTable } from "../src";
import { lezerLanguage, localized } from "../../cm6-blocks/src/language/lezer";
import { createBlockEditor } from "../../cm6-blocks/src/editor/lezer-view";
import type { BNode } from "../../cm6-blocks/src/model/types";
import { mulberry32 } from "../../cm6-blocks/spec/soak-gen";
import { soak } from "./soak";
import { lua } from "./language";

const language = lezerLanguage(luaParser as never, localized(luaTable));

/** a block as `kind(parts)`, a value as its text */
const shape = (n: BNode): string =>
  n.slots.length
    ? `${n.kind}(${n.slots
        .map((s) => s.nodes.map(shape).join(" "))
        .join(" | ")})`
    : n.value!;
const blocks = (code: string): string =>
  language.parse(code).map(shape).join(" ; ");

const errorsIn = (code: string): string[] => {
  const bad: string[] = [];
  luaParser.parse(code).iterate({
    enter: (n) => {
      if (n.type.isError) bad.push(code.slice(n.from, n.from + 30));
    },
  });
  return bad;
};

test.each([
  ["local x: number = 1", "declare(typed(x | number) | 1)"],
  ["x, y.z = 1", "assign(x member(y | z) | 1)"],
  ["x += 1", "assign(x | += | 1)"],
  [
    "local function f(a, b: string, ...): number\n  return a\nend",
    "function(f |  | a typed(b | string) ... | number | block(return(a)))",
  ],
  ["function a.b:c() end", "function(a.b:c |  |  |  | block())"],
  ["f(function() end)", "call(f | closure( |  |  | block()))"],
  [
    "if a then b() elseif c then d() else e() end",
    "if(a | block(call(b | )) | elseif(c | block(call(d | ))) | block(call(e | )))",
  ],
  ["while x do end", "while(x | block())"],
  ["repeat f() until x", "repeat(block(call(f | )) | x)"],
  ["for i = 1, 3, 2 do end", "for(i | 1 | 3 | 2 | block())"],
  ["for k, v in pairs(t) do end", "for(k v | block() | call(pairs | t))"],
  ["export type P<T> = { x: T }", "type-definition(P | <T> | { x: T })"],
  // (with a statement after it, `type` is not a name of its own before `P = string`)
  [
    "type P = string\nlocal x = 1",
    "type-definition(P |  | string) ; declare(x | 1)",
  ],
  [
    "export type P = string\nf()",
    "type-definition(P |  | string) ; call(f | )",
  ],
  [
    "x = if a then b elseif c then d else e",
    "assign(x | if-value(a | b | elseif(c | d) | e))",
  ],
  [
    "x = {a = 1, [2] = 3, 4}",
    "assign(x | table(field-value(a | 1) field-value(2 | 3) 4))",
  ],
  [
    'x = a:b("s") .. (c :: D) .. -e .. f"s" .. g{}',
    'assign(x | binary(call(a | b | "s") | .. binary(paren(cast(c | D)) | .. binary(unary(- | e) | .. binary(call(f | "s") | .. call(g | table()))))))',
  ],
  ["x = a + f(b)", "assign(x | binary(a | + call(f | b)))"],
  ["x = p.x - q.x", "assign(x | binary(member(p | x) | - member(q | x)))"],
  ["x = 2 ^ -a.b", "assign(x | binary(2 | ^ unary(- | member(a | b))))"],
  [
    "t[ [[k]] ] = [==[ a ]] b ]==]",
    "assign(index(t | [[k]]) | [==[ a ]] b ]==])",
  ],
  ["x = --[=[ c ]=] 1 -- d", "assign(x | --[=[ c ]=] 1) ; -- d"],
  [
    "local type = type(x) continue = 1",
    "declare(type | call(type | x)) ; assign(continue | 1)",
  ],
  ["continue", "continue"],
  ["while x do continue end", "while(x | block(continue))"],
  [
    "if a then continue elseif b then continue else continue end",
    "if(a | block(continue) | elseif(b | block(continue)) | block(continue))",
  ],
  ["continue(x) continue = 1", "call(continue | x) ; assign(continue | 1)"],
])("the blocks of %j", (code, want) => {
  expect(errorsIn(code)).toEqual([]);
  expect(blocks(code)).toBe(want);
});

/** a Roblox script of the kind a student writes */
const ROBLOX = `local Players = game:GetService("Players")
local remote = game:GetService('ReplicatedStorage'):WaitForChild("Remote") :: RemoteEvent
local scores: { [string]: number } = {}

local function onPlayerAdded(player: Player): ()
\tlocal leaderstats = Instance.new("Folder")
\tleaderstats.Parent = player
\tplayer.CharacterAdded:Connect(function(character)
\t\tlocal humanoid = character:WaitForChild("Humanoid")
\t\thumanoid.Died:Connect(function()
\t\t\tscores[player.Name] -= 1
\t\t\tprint(\`{player.Name} has {scores[player.Name]} points\`)
\t\tend)
\tend)
end

Players.PlayerAdded:Connect(onPlayerAdded)
for _, player in pairs(Players:GetPlayers()) do
\tonPlayerAdded(player)
end
while true do
\ttask.wait(1)
\tif #scores == 0 then continue end
\tscript.Parent.Position += Vector3.new(0, -2^2, 0)
end
type Point = { x: number, y: number? }
export type Fn<T> = (a: T, ...number) -> (T | nil, string)
return Players
`;

test("a Roblox script reads", () => {
  expect(errorsIn(ROBLOX)).toEqual([]);
  expect(blocks(ROBLOX)).not.toMatch(/⚠/);
});

/** the kinds of every block of `code` */
const kinds = (code: string): string[] => {
  const of = (n: BNode): string[] => [
    n.kind,
    ...n.slots.flatMap((s) => s.nodes.flatMap(of)),
  ];
  return language.parse(code).flatMap(of);
};

test.each([
  "x",
  "a.b",
  "a[1]",
  "(a)",
  "f() = 1",
  "(a) = 1",
  "--[[ x",
  "return 1 x = 2",
])("%j is not Lua", (code) => {
  expect(kinds(code)).toContain("error");
});

test("every template makes a block of its kind", () => {
  for (const [name, t] of Object.entries(luaTable.templates!)) {
    const code = t.text.replace(/\$\{(\w+)\|?([^}]*)\}/g, (_m, hole, text) =>
      text ? text : "__"
    );
    const top = language.parse(t.stmt ? code : `v = ${code}`)[0];
    const node = t.stmt ? top : top.slots[1].nodes[0];
    expect([name, node.kind]).toEqual([name, t.kind]);
  }
});

function edit(code: string) {
  const parent = document.createElement("div");
  document.body.appendChild(parent);
  return createBlockEditor(parent, code, {
    parser: luaParser as never,
    table: luaTable,
  });
}

const find = (n: BNode, kind: string): BNode | undefined =>
  n.kind === kind
    ? n
    : n.slots
        .flatMap((s) => s.nodes)
        .map((c) => find(c, kind))
        .find(Boolean);

test.each([
  // [program, the block's kind, the empty slot, what is put there, the result]
  ["if a then\nend\n", "block", "body", "f()", "if a then\n\tf()\nend\n"],
  ["if a then end\n", "block", "body", "f()", "if a then f() end\n"],
  ["while a do\nend\n", "block", "body", "f()", "while a do\n\tf()\nend\n"],
  ["repeat\nuntil a\n", "block", "body", "f()", "repeat\n\tf()\nuntil a\n"],
  [
    "local function g()\n\tif a then\n\t\tf()\n\tend\nend\nfunction h()\nend\n",
    "function",
    "params",
    "x",
    "local function g(x)\n\tif a then\n\t\tf()\n\tend\nend\nfunction h()\nend\n",
  ],
  ["f(function() end)\n", "closure", "params", "x", "f(function(x) end)\n"],
  [
    "function g() end\n",
    "function",
    "ret",
    "number",
    "function g(): number end\n",
  ],
  ["local x\n", "declare", "value", "1", "local x = 1\n"],
  ["return\n", "return", "values", "1", "return 1\n"],
  ["for i = 1, 3 do\nend\n", "for", "step", "2", "for i = 1, 3, 2 do\nend\n"],
  [
    "if a then\n  f()\nend\n",
    "if",
    "else",
    "else g()",
    "if a then\n  f()\nelse g()\nend\n",
  ],
  ["f()\n", "call", "args", "1", "f(1)\n"],
  ["t = {}\n", "table", "fields", "1", "t = {1}\n"],
])("into the empty list of %j", (code, kind, slot, snippet, want) => {
  const ed = edit(code);
  let node: BNode | undefined;
  for (const root of ed.roots()) {
    node = find(root, kind);
    if (node) break;
  }
  ed.insertText(
    node!.slots.find((s) => s.name === slot)!,
    0,
    snippet
  );
  expect(ed.view.state.doc.toString()).toBe(want);
  expect(errorsIn(want)).toEqual([]);
  expect(kinds(want)).not.toContain("error");
  ed.destroy();
});

test("a tab-indented program gets tabs", () => {
  const ed = edit("if a then\n\tif b then\n\tend\nend\n");
  const inner = ed.roots()[0].slots[1].nodes[0].slots[0].nodes[0];
  ed.insertText(inner.slots[1].nodes[0].slots[0], 0, "f()");
  expect(ed.view.state.doc.toString()).toBe(
    "if a then\n\tif b then\n\t\tf()\n\tend\nend\n"
  );
  ed.destroy();
});

test.each([
  ["y = a-b\n", "-c", "y = a- -c\n"],
  ["y = t[b]\n", "[[k]]", "y = t[ [[k]] ]\n"],
])("signs that would join are kept apart: %j", (code, value, want) => {
  const ed = edit(code);
  const op = ed.roots()[0].slots[1].nodes[0];
  const last = op.slots[op.slots.length - 1].nodes;
  ed.replaceText(last[last.length - 1], value);
  expect(ed.view.state.doc.toString()).toBe(want);
  ed.destroy();
});

test("the soak's programs parse", () => {
  const bad: string[] = [];
  for (let seed = 1; seed <= 400; seed++) {
    const code = soak.program(mulberry32(seed));
    if (errorsIn(code).length || /error|⚠/.test(blocks(code))) bad.push(code);
  }
  expect(bad.slice(0, 3)).toEqual([]);
  for (const code of soak.start) expect(errorsIn(code)).toEqual([]);
});

// (soak seed 13560: `f(1)` and `"s"` on the next line are one call; taking `"s"` out took the call with it)
test.each([
  // [program, what is done to the argument, the result]
  ['print"s"\n', null, "print()\n"],
  ['f(1)\n"s"\n', null, "f(1)()\n"],
  ["f{1}\n", null, "f()\n"],
  ['print"s"\n', "1", "print(1)\n"],
  ['print"s"\n', "'t'", "print't'\n"],
  ['print "s"\n', "x .. y", "print (x .. y)\n"],
])("a call with no parentheses: %j", (code, value, want) => {
  const ed = edit(code);
  const args = ed.roots()[0].slots[1].nodes;
  if (value === null) ed.removeNode(args[0]);
  else ed.replaceText(args[0], value);
  expect(ed.view.state.doc.toString()).toBe(want);
  expect(kinds(want)).not.toContain("error");
  ed.destroy();
});

test("an argument added beside a string with no parentheses", () => {
  const ed = edit('print"s"\n');
  ed.insertText(ed.roots()[0].slots[1], 1, "2");
  expect(ed.view.state.doc.toString()).toBe('print("s", 2)\n');
  ed.destroy();
});

// (soak seeds 19837 and 23576: a comment at the start or end of a body was outside it, and could be read as one of the parameters)
test.each([
  "function f(a)\n  -- c\nend",
  "function f(a) --[[ c ]] end",
  "function f(a): number -- c\n  return a\nend",
  "if a then\n  -- c\nend",
  "if a then\n  f()\n  -- c\nelse\n  -- d\nend",
  "repeat\n  -- c\nuntil a",
  "while a do\n  -- c\nend",
])("a body holds the comments in it: %j", (code) => {
  expect(errorsIn(code)).toEqual([]);
  const bad: string[] = [];
  const walk = (n: BNode, slot: string) => {
    if (n.kind === "comment" && slot !== "body") bad.push(slot);
    n.slots.forEach((s) => s.nodes.forEach((c) => walk(c, s.name)));
  };
  language.parse(code).forEach((r) => walk(r, "root"));
  expect(bad).toEqual([]);
});

// (the parser marks no error for a name standing alone, which the table calls damage: `errorsIn` above would not see it)
test("the demo's constructs sample and a loop's continue have nothing damaged", () => {
  for (const code of [
    lua.constructs,
    "while x do if y then continue end end",
  ]) {
    const bad: string[] = [];
    luaParser.parse(code).iterate({
      enter: (n) => {
        if (n.type.isError || luaTable.damaged!(n, code))
          bad.push(code.slice(n.from, n.from + 30));
      },
    });
    expect(bad).toEqual([]);
  }
});
