/** @jest-environment jsdom */
// A bug report of the CM6 editor (src/error-report.ts) is a GitHub issue, scripts/field-reports.js reads it into the soak's failures, and this
// replays it:
//
//   CMB_FIELD_REPLAY=soak-results/field/issue-123.json npx jest cm6-field-replay
//
// (field-reports.js prints that command). Without the variable, the test checks the whole round trip on a sample.
import * as fs from "fs";
import { make } from "./helpers";
import { replay } from "../src/feedback/activity";
import {
  issueUrl,
  MAX_URL_LENGTH,
  REPORT_FENCE,
} from "../src/feedback/error-report";
import type { ErrorReport } from "../src/feedback/error-report";
const { parseIssueBody, toEntry } = require("../../../scripts/field-reports");

const file = process.env.CMB_FIELD_REPLAY;

const reportOf = (ed: ReturnType<typeof make>): ErrorReport => {
  const r = ed.errorReport(new Error("boom (12:4)"));
  if (!r) throw new Error("no report");
  return r;
};

(file ? describe : describe.skip)("a field report", () => {
  test("replays to the text the report holds", () => {
    const report = JSON.parse(fs.readFileSync(file as string, "utf8"));
    const ed = replay(report.activity, undefined, (t) =>
      make(report.language, t)
    );
    expect(ed.view.state.doc.toString()).toBe(report.code);
  });
});

describe("a report as a GitHub issue, and back", () => {
  const edited = (): ReturnType<typeof make> => {
    const ed = make("scheme", "(f x)\n(g y)\n");
    ed.removeNode(ed.roots()[0]);
    ed.view.dispatch({ changes: { from: 0, insert: "(h z)\n" } });
    return ed;
  };

  test("the URL opens a new issue of the project, labelled, with the report in the body", () => {
    const { url, trimmed } = issueUrl(reportOf(edited()));
    const u = new URL(url);
    expect(u.origin + u.pathname).toBe(
      "https://github.com/bootstrapworld/codemirror-blocks/issues/new"
    );
    expect(u.searchParams.get("labels")).toBe(
      "bug, User Submitted, bug-report"
    );
    expect(u.searchParams.get("body")).toContain("```json " + REPORT_FENCE);
    expect(trimmed).toBe(false);
  });

  test("field-reports.js reads the issue into a replayable failure", () => {
    const ed = edited();
    const body = new URL(issueUrl(reportOf(ed)).url).searchParams.get("body");
    const p = parseIssueBody(body);
    expect(p.skip).toBeUndefined();
    const entry = toEntry(
      {
        number: 7,
        title: "[BUG]",
        html_url: "u",
        created_at: "2026-12-04T00:00:00Z",
      },
      p.report
    );
    expect(entry).toMatchObject({
      kind: "field",
      editor: "cm6",
      issue: 7,
      problem: "boom (12:4)",
    });
    expect(entry.replay).toContain("cm6-field-replay");
    const back = replay(p.report.activity, undefined, (t) =>
      make(p.report.language, t)
    );
    expect(back.view.state.doc.toString()).toBe(ed.view.state.doc.toString());
  });

  test("a log too long for a link loses its oldest entries and still replays", () => {
    const ed = make("scheme", "(f x)\n");
    for (let i = 0; i < 80; i++)
      ed.view.dispatch({
        changes: { from: 0, insert: `(i${i})\n` },
      });
    const report = reportOf(ed);
    const { url, trimmed } = issueUrl(report);
    expect(trimmed).toBe(true);
    expect(url.length).toBeLessThanOrEqual(MAX_URL_LENGTH);
    const p = parseIssueBody(new URL(url).searchParams.get("body"));
    expect(p.report.activity.dropped).toBeGreaterThan(0);
    const back = replay(p.report.activity, undefined, (t) =>
      make(p.report.language, t)
    );
    expect(back.view.state.doc.toString()).toBe(report.code);
  });

  test("a long error is cut before any action is dropped: the start of its stack stays", () => {
    const report = reportOf(edited());
    const stack =
      "Error: boom\n" + "    at f (/a/long/path/x.js:1:2)\n".repeat(400);
    const { url, trimmed } = issueUrl({
      ...report,
      error: { message: "boom " + "(x) ".repeat(3000), stack },
    });
    expect(trimmed).toBe(true);
    expect(url.length).toBeLessThanOrEqual(MAX_URL_LENGTH);
    const p = parseIssueBody(new URL(url).searchParams.get("body"));
    expect(p.report.activity).toEqual(report.activity);
    expect(p.report.error.message).toMatch(/^boom \(x\)/);
    expect(stack.startsWith(p.report.error.stack)).toBe(true);
    expect(p.report.error.stack).toContain("x.js:1:2");
  });

  test.each([
    ["plain", "(f x)\n"],
    // (one of these is 9 characters of a URL)
    ["not ASCII", '(f "é漢")\n'],
  ])("a long program (%s) is cut, and still replays", (_, line) => {
    const ed = make("scheme", line.repeat(2000));
    ed.view.dispatch({ changes: { from: 0, insert: "(g y)\n" } });
    const report = reportOf(ed);
    const { url, trimmed } = issueUrl(report);
    expect(trimmed).toBe(true);
    expect(url.length).toBeLessThanOrEqual(MAX_URL_LENGTH);
    // (it is not cut more than it has to be)
    expect(url.length).toBeGreaterThan(MAX_URL_LENGTH * 0.7);
    const p = parseIssueBody(new URL(url).searchParams.get("body"));
    expect(p.report.code.startsWith("(g y)\n")).toBe(true);
    expect(report.code.startsWith(p.report.code)).toBe(true);
    expect(p.report.cut).toBe(true);
    const back = replay(p.report.activity, undefined, (t) =>
      make(p.report.language, t)
    );
    expect(back.view.state.doc.toString()).toBe(p.report.code);
  });
});
