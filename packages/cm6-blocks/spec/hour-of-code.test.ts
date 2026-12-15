/** @jest-environment jsdom */
import {
  ACTIVITIES,
  checkActivity,
  hourOfCodeTable,
  scanProgram,
} from "../demo/hour-of-code-activities";
import { checkBlockEditor } from "../src/editor/check";
import { make } from "./helpers";

const textOf = (ed: ReturnType<typeof make>): string =>
  ed.view.state.doc.toString();

describe("the hour-of-code activities", () => {
  test("there is a guided sequence", () => {
    expect(ACTIVITIES.length).toBeGreaterThanOrEqual(6);
    expect(new Set(ACTIVITIES.map((a) => a.title)).size).toBe(
      ACTIVITIES.length
    );
    for (const a of ACTIVITIES) {
      expect(a.prompt.length).toBeGreaterThan(0);
      expect(a.hint.length).toBeGreaterThan(0);
      expect(a.calls.length).toBeGreaterThan(0);
    }
  });

  test.each(ACTIVITIES)("$title starts from a program that parses", (a) => {
    expect(scanProgram(a.starter).errors).toBe(0);
    expect(checkActivity(a, a.starter).ok).toBe(false);
  });

  test.each(ACTIVITIES)("$title accepts a program that does the work", (a) => {
    const scan = scanProgram(a.solution);
    expect(scan.errors).toBe(0);
    expect(scan.blanks).toBe(0);
    expect(checkActivity(a, a.solution)).toEqual({ ok: true, problems: [] });
  });

  test("a check names what is still missing", () => {
    const [first] = ACTIVITIES;
    expect(checkActivity(first, first.starter).problems).toContain(
      "Fill in the gold blanks."
    );
    const noCall = checkActivity(first, "42\n");
    expect(noCall.ok).toBe(false);
    expect(noCall.problems).toContain("Use the circle block in your program.");
    const broken = checkActivity(first, "(circle 4\n");
    expect(broken.problems[0]).toMatch(/typo or a missing bracket/);
  });

  test("a call is found by the name in its head, nested or not", () => {
    const scan = scanProgram("(define x (circle 3))\n(square 3)\n");
    expect([...scan.calls].sort()).toEqual(["circle", "define", "square"]);
  });
});

describe("the limited language", () => {
  test("it offers only the blocks the activities use", () => {
    expect(Object.keys(hourOfCodeTable.templates!).sort()).toEqual([
      "boolean",
      "call",
      "if-else",
      "number",
      "string",
      "variable",
    ]);
  });

  test.each(ACTIVITIES)("$title draws without a problem", (a) => {
    for (const text of [a.starter, a.solution]) {
      const ed = make("scheme", text, { table: hourOfCodeTable });
      expect(checkBlockEditor(ed)).toEqual([]);
      expect(ed.roots().length).toBeGreaterThan(0);
    }
  });

  test("each template can be inserted into a program", () => {
    for (const name of Object.keys(hourOfCodeTable.templates!)) {
      const ed = make("scheme", "(circle 10)\n", { table: hourOfCodeTable });
      const hole = ed.insertTemplate(name);
      expect(hole).not.toBeNull();
      expect(checkBlockEditor(ed)).toEqual([]);
      expect(textOf(ed)).toContain("circle");
    }
  });
});
