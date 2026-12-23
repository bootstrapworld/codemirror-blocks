/** @jest-environment jsdom */
/* A hole can stand for a part that is not in the text (the value of `let x;`). Deleting it or cutting it changes nothing. */
import { make, all, text } from "./helpers";

test.each([
  ["javascript", "let x;"],
  ["javascript", "let x, y;"],
  ["javascript", "return;"],
  ["python", "def f():\n    return\n"],
])("%s: %j", (lang, source) => {
  const missing = (ed: ReturnType<typeof make>) =>
    all(ed).filter((n) => n.kind === "blank" && n.from === n.to);
  const count = missing(make(lang, source)).length;
  for (let i = 0; i < count; i++) {
    const ed = make(lang, source);
    ed.removeNodes([missing(ed)[i]]);
    expect(text(ed)).toBe(source);
  }
});

test("beside a block that goes too", () => {
  const ed = make("javascript", "let x, y;");
  const [first, second] = all(ed).filter((n) => n.kind === "blank");
  const y = all(ed).find((n) => text(ed).slice(n.from, n.to) === "y")!;
  ed.removeNodes([first, y, second]);
  expect(text(ed)).toBe("let x;");
});
