/*
 * What a table says is between the blocks of a list is what a new block is written with. A list with commas that the table does not know of
 * gets `f(a b)` from an insert.
 */
import { checkBlockEditor } from "../src/editor/check";
import { lezerLanguage } from "../src/language/lezer";
import { separatorFor } from "../src/language/writing";
import { walk } from "../src/model/doc";
import { all, make, text } from "./helpers";
import { LANGUAGES } from "./languages";
import { mulberry32 } from "./steps";

test.each(LANGUAGES.map((l) => l.id))("%s: every list with commas", (id) => {
  const { parser, table, soak, sample, constructs } = LANGUAGES.find(
    (l) => l.id === id
  )!;
  const language = lezerLanguage(parser as never, table);
  const programs = [sample, constructs, ...soak.start];
  for (let seed = 1; seed <= 40; seed++)
    programs.push(soak.program(mulberry32(seed)));
  const wrong = new Set<string>();
  for (const t of programs)
    for (const r of language.parse(t))
      walk(r, (n) => {
        for (const s of n.slots)
          for (let i = 0; s.kind === "list" && i + 1 < s.nodes.length; i++) {
            const between = t.slice(s.nodes[i].to, s.nodes[i + 1].from).trim();
            if (between === "," && !separatorFor(table, t, s).includes(","))
              wrong.add(`${n.rowKey}.${s.name}`);
          }
      });
  expect([...wrong]).toEqual([]);
});

test.each([
  [
    "javascript",
    "function f(a, b) {}",
    "params",
    "z",
    "function f(a, z, b) {}",
  ],
  ["javascript", "g = (a, b) => 1;", "params", "z", "g = (a, z, b) => 1;"],
  [
    "pyret",
    "data D: | r(w, h) end\n",
    "members",
    "z",
    "data D: | r(w, z, h) end\n",
  ],
  [
    "csharp",
    "class A { int x = y switch { 1 => 2, _ => 3 }; }",
    "body",
    "4 => 5",
    "class A { int x = y switch { 1 => 2, 4 => 5, _ => 3 }; }",
  ],
  [
    "csharp",
    "class A {\n  int x = y switch {\n    1 => 2,\n    _ => 3\n  };\n}",
    "body",
    "4 => 5",
    "class A {\n  int x = y switch {\n    1 => 2,\n    4 => 5,\n    _ => 3\n  };\n}",
  ],
])("%s: %j, %s: %s goes between the two", (lang, source, name, z, want) => {
  const ed = make(lang, source);
  const slot = all(ed)
    .flatMap((n) => n.slots)
    .filter((s) => s.name === name && s.nodes.length === 2)
    .pop()!;
  ed.insertText(slot, 1, z);
  expect(text(ed)).toBe(want);
});

test("pyret: blocks go over the `list` of `[list: 1]`, a slot with the name of what every object has", () => {
  const paste = (texts: string[]) => {
    const ed = make("pyret", "[list: 1, 2]");
    const word = all(ed).find((n) => ed.copyText(n) === "list")!;
    ed.replaceWithTexts(word, texts);
    expect(checkBlockEditor(ed)).toEqual([]);
    return text(ed);
  };
  expect(paste(["set"])).toBe("[set: 1, 2]");
  expect(() => paste(["x + 1"])).not.toThrow(TypeError);
});
