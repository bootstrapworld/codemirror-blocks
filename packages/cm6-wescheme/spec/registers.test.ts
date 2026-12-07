import {
  lezerLanguage,
  localized,
  withLocales,
} from "@bootstrapworld/cm6-blocks";
import {
  weschemeClassroom,
  weschemeParser,
  weschemePlt,
  weschemeTable,
} from "../src";

const table = withLocales(weschemeTable, {
  "en-x-plt": weschemePlt,
  "en-x-class": weschemeClassroom,
});
const say = (code: string, text: string): string => {
  const lang = lezerLanguage(weschemeParser as never, localized(table, code));
  return lang.describe(lang.parse(text)[0]);
};

describe("WeScheme in two registers of English", () => {
  test.each([
    [
      "(f 1 2)",
      "application of f to 2 operands",
      "use the function f on 2 inputs",
    ],
    [
      "(define (f x y) x)",
      "f: recursive binding of a procedure over 2 formal parameters: x and y",
      "f: a function that takes 2 inputs: x and y",
    ],
    [
      "(if a b c)",
      "conditional with predicate a, consequent b, alternative c",
      "if a is true, the answer is b, otherwise it is c",
    ],
    ["x", "x, an identifier", "x, a name"],
  ])("%s", (text, plt, classroom) => {
    expect(say("en-x-plt", text)).toBe(plt);
    expect(say("en-x-class", text)).toBe(classroom);
  });

  test.each([
    ["en-x-plt", weschemePlt],
    ["en-x-class", weschemeClassroom],
  ])("%s says every block of the table", (_code, locale) => {
    // (the header of a function definition is not drawn as a block)
    const missing = Object.keys(weschemeTable.nodes).filter(
      (k) => k !== "DefineHeader" && !locale.nodes?.[k]
    );
    expect(missing).toEqual([]);
  });
});
