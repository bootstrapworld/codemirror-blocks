// The soak's rule for an accepted move (spec/keys-atoms.ts): strict for ordinary text, loose for text that glues or parts when it is moved.
import { asiHazard, sameAtoms } from "./keys-atoms";

describe("sameAtoms", () => {
  test("the same words in another order, the same lines and blocks", () => {
    expect(sameAtoms("a\nb\n", "b\na\n", 2, 2, false)).toBe(true);
  });
  test("a word that is gone or new is not accepted", () => {
    expect(sameAtoms("a\nb\n", "a\nc\n", 2, 2, false)).toBe(false);
  });
  test("a joined line or another block count is not accepted unless the text is loose", () => {
    expect(sameAtoms("a\nb\n", "a b\n", 2, 2, false)).toBe(false);
    expect(sameAtoms("a\nb\n", "b a\n", 2, 1, false)).toBe(false);
    expect(sameAtoms("a\nb\n", "b a\n", 2, 1, false, true)).toBe(true);
  });
  test("loose still holds the words", () => {
    expect(sameAtoms("a\nb\n", "b c\n", 2, 1, false, true)).toBe(false);
  });
  test("a comment marker is its own word (`x//c` and `x //c`)", () => {
    expect(sameAtoms("x//c\ny", "y\nx //c", 2, 2, false)).toBe(true);
  });
  test("so are the marks of a block comment (seeds 50089995, 50095345)", () => {
    expect(
      sameAtoms("um Sha/* abc\n", "um /* abc\nSha\n", 1, 1, false, true)
    ).toBe(true);
    expect(sameAtoms("x }*/a \n", "a \nx }*/\n", 1, 1, false, true)).toBe(true);
    expect(sameAtoms("um Sha/* abc\n", "um /* abc\n", 1, 1, false, true)).toBe(
      false
    );
  });
  test("a closing tag that is not finished is its own word (seed 50133894)", () => {
    expect(sameAtoms("a ></b\n", "a </b\n>\n", 1, 1, false, true)).toBe(true);
    expect(sameAtoms("a ></b\n", "a </b\n", 1, 1, false, true)).toBe(false);
  });
  test("the start of a closing tag with no name is its own word (seed 50012045)", () => {
    const before = "</ul>\n< li ></\np";
    expect(sameAtoms(before, "</ul>\n< </\nli >\np", 1, 1, false, true)).toBe(
      true
    );
    expect(sameAtoms(before, "</ul>\n< \nli >\np", 1, 1, false, true)).toBe(
      false
    );
  });
});

test("statements of one block that shared a line may go one to a line", () => {
  const before = "fn f() {\n    x;    1.5}\n";
  const after = "fn f() {\n    1.5;\n    x;}\n";
  expect(sameAtoms(before, after, 1, 1, false)).toBe(false);
  expect(sameAtoms(before, after, 1, 1, false, false, true)).toBe(true);
  // (the number of top-level blocks is still held to the move)
  expect(sameAtoms(before, after, 1, 2, false, false, true)).toBe(false);
});

describe("asiHazard", () => {
  test.each([
    ["javascript", "a\n[1]\n", true],
    ["javascript", "a\n/re/.test(b)\n", true],
    ["javascript", "a\nb\n", false],
    ["scheme", "(a)\n#define\n", true],
    ["scheme", "(define\n' x y)", true],
    ["scheme", "(a ... ..)", true],
    ["scheme", "(a)\n(b)\n", false],
    ["wescheme", "(; c\ndefine x)", true],
    ["python", "Tr#c\n()", true],
    ["python", "x = 'abc\ny = 2\n", true],
    ["python", "x = 1\ny = 2\n", false],
  ])("%s %j", (language, text, want) => {
    expect(asiHazard(language, text, text)).toBe(want);
  });
});
