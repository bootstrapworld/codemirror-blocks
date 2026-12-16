// Where Lua puts what goes into a body that is empty (src/empty.ts).
import { lezerLanguage } from "@bootstrapworld/cm6-blocks";
import { luaParser, luaTable } from "../src";

const lua = lezerLanguage(luaParser as never, luaTable);

test.each([
  // (a tab where nothing is indented yet, as Roblox Studio does; two spaces where the program uses spaces)
  ["function f()\nend", "function f()\n\tg()\nend"],
  ["if x then\n  y()\nend\nfunction f()\nend", "function f()\n  g()\nend"],
])("%j: a statement into the function's empty body", (text, want) => {
  const f = lua.parse(text).at(-1)!;
  const change = luaTable.emptyChange!(
    f.slots.find((s) => s.name === "body")!,
    text,
    "g()"
  )!;
  const out =
    text.slice(0, change.from) + change.insert + text.slice(change.to);
  expect(out.endsWith(want)).toBe(true);
});
