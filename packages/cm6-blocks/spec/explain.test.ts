// The sentences that say why an edit does not parse (language/explain.ts).
import {
  END_MESSAGE,
  explainBrackets,
  explainError,
  place,
  refusal,
} from "../src/language/explain";

describe("explainBrackets names the first thing that is unbalanced", () => {
  test.each([
    ["(a (b)", 'Missing ")" to close the "(" at line 1, column 1'],
    ["(a\n [b", 'Missing "]" to close the "[" at line 2, column 2'],
    ["a)", 'Unexpected ")" at line 1, column 2: no bracket is open'],
    [
      "(a]",
      'Unexpected "]" at line 1, column 3: ")" is needed to close the "(" at line 1, column 1',
    ],
    ['(f "ab', "Missing the closing quote of the string at line 1, column 4"],
    ["x #| y", 'Missing "|#" to close the comment at line 1, column 3'],
  ])("%j", (text, message) => {
    expect(explainBrackets(text)).toBe(message);
  });

  test.each([
    ["(a [b {c}])"],
    ["(a) ; )))"],
    ["(list #\\( #\\))"],
    ['(f ")\\"(")'],
    ["#| ((( |# (a)"],
  ])("brackets that are not code do not count: %j", (text) => {
    expect(explainBrackets(text)).toBeUndefined();
  });
});

test("place is a line and a column, both from 1", () => {
  expect(place("ab\ncd", 0)).toBe("line 1, column 1");
  expect(place("ab\ncd", 4)).toBe("line 2, column 2");
});

test("an error at the end of the text is said to be the end, another names the token", () => {
  const at = (from: number, to: number) =>
    ({ kind: "error", from, to, slots: [] }) as never;
  expect(explainError(undefined, "(a ", at(3, 3))).toBe(END_MESSAGE);
  expect(explainError(undefined, "a ?? b", at(2, 6))).toBe(
    'Unexpected "??" at line 1, column 3'
  );
});

describe("refusal", () => {
  const bad = (text: string) =>
    text.includes("?")
      ? [{ kind: "error", from: text.indexOf("?"), to: text.length, slots: [] }]
      : [];
  const change = { from: 0, to: 1, insert: "?" };

  test("is null when the edit adds no error", () => {
    const language = { parse: bad as never };
    expect(refusal(language, "?b", change)).toBeNull();
    expect(refusal(language, "ab", { ...change, insert: "c" })).toBeNull();
  });

  test("says what an edit breaks, also when the text before could not be read", () => {
    const language = {
      parse: ((text: string) => {
        if (text === "ab") throw new Error("unreadable");
        return bad(text);
      }) as never,
    };
    expect(refusal(language, "ab", change)).toBe(
      'Unexpected "?b" at line 1, column 1'
    );
  });

  test("is the end message when the parser cannot read the new text at all", () => {
    const language = {
      parse: (): never => {
        throw new Error("unreadable");
      },
    };
    expect(refusal(language, "ab", change)).toBe(END_MESSAGE);
  });
});
