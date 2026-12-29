/** @jest-environment jsdom */
// The pieces of the error report on their own (the notice in an editor is tested in ported/error-notice.test.ts).
import {
  createErrorNotice,
  errorOf,
  parseReportText,
  reportText,
  watchUncaught,
  type ErrorReport,
  type NoticeHost,
} from "../src/feedback/error-report";

const report: ErrorReport = {
  format: 1,
  language: "scheme",
  mode: "blocks",
  userAgent: "test",
  code: "(a)",
  activity: { format: 1, base: "(a)", dropped: 0, entries: [] } as never,
  error: { message: "boom" },
  source: "action",
};

test("errorOf keeps an Error's stack, and says anything else as text", () => {
  const e = new Error("bad");
  expect(errorOf(e)).toEqual({ message: "bad", stack: e.stack });
  expect(errorOf(42)).toEqual({ message: "42" });
});

test("parseReportText reads back reportText, and gives null for what holds none", () => {
  expect(parseReportText(reportText(report))).toEqual(report);
  expect(parseReportText("no block here")).toBeNull();
  expect(parseReportText("```json cmb-report\n{oops\n```")).toBeNull();
});

describe("watchUncaught", () => {
  const found = jest.fn();
  let recent = true;
  let stop: () => void;
  beforeEach(() => {
    recent = true;
    stop = watchUncaught(window, () => recent, found);
  });
  afterEach(() => stop());
  const error = (e: unknown) => {
    const event = new ErrorEvent("error", { message: "msg", cancelable: true });
    Object.defineProperty(event, "error", { value: e });
    // (jsdom reports an uncaught error event to the console unless something takes it)
    event.preventDefault();
    window.dispatchEvent(event);
  };
  const rejection = (reason: unknown) =>
    window.dispatchEvent(
      Object.assign(new Event("unhandledrejection"), { reason })
    );

  test("finds errors and rejections, the same object only once", () => {
    const e = new Error("x");
    error(e);
    rejection(e);
    rejection("plain");
    error(null);
    expect(found.mock.calls).toEqual([
      [e, "uncaught"],
      ["plain", "unhandledrejection"],
      ["msg", "uncaught"],
    ]);
  });

  test("leaves alone what comes when the editor was not used, and after stopping", () => {
    recent = false;
    error(new Error("a"));
    rejection("b");
    recent = true;
    stop();
    // (with no listener at all, jest takes the error event for a failure of this test)
    const swallow = (e: Event) => e.preventDefault();
    window.addEventListener("error", swallow);
    error(new Error("c"));
    rejection("d");
    window.removeEventListener("error", swallow);
    expect(found).not.toHaveBeenCalled();
  });
});

describe("the notice's form", () => {
  const writeText = jest.fn();
  let said: string[];
  let parent: HTMLElement;
  beforeEach(() => {
    said = [];
    parent = document.body.appendChild(document.createElement("div"));
    writeText.mockReset().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });
  });
  afterEach(() => {
    parent.remove();
    Reflect.deleteProperty(navigator, "clipboard");
    jest.restoreAllMocks();
  });
  const open = (extra: Partial<NoticeHost> = {}) => {
    const notice = createErrorNotice({
      parent,
      report: () => report,
      say: (t) => said.push(t),
      ...extra,
    });
    notice.show("a string error");
    button("Report this problem")!.click();
    return notice;
  };
  const button = (label: string) =>
    [...parent.querySelectorAll("button")].find((b) => b.textContent === label);
  const status = () => parent.querySelector('[role="status"]')!.textContent;
  const tick = () => new Promise((r) => setTimeout(r, 0));

  test("Copy puts the report on the clipboard, and says whether it did", async () => {
    open();
    // (said once, by the alert, which holds the sentence and not the form)
    expect(parent.querySelector('[role="alert"]')!.textContent).toBe(
      "Something went wrong: a string error"
    );
    expect(said).toEqual([]);
    button("Copy")!.click();
    await tick();
    expect(writeText).toHaveBeenCalledWith(reportText(report));
    expect(status()).toBe("Copied");
    writeText.mockRejectedValue(new Error("no"));
    button("Copy")!.click();
    await tick();
    expect(status()).toBe("Select the text and copy it");
  });

  test("Copy without a clipboard asks the person to copy", () => {
    Reflect.deleteProperty(navigator, "clipboard");
    open();
    button("Copy")!.click();
    expect(status()).toBe("Select the text and copy it");
  });

  test("Send gives the page the report and closes; a page that throws leaves it open", () => {
    const onReport = jest.fn().mockImplementationOnce(() => {
      throw new Error("offline");
    });
    open({ onReport });
    button("Send")!.click();
    expect(status()).toBe("The report was not sent: offline");
    button("Send")!.click();
    expect(onReport).toHaveBeenLastCalledWith(report);
    expect(said).toContain("Report sent");
    expect(parent.querySelector(".blocks-error-notice")).toBeNull();
  });

  test("the issue button opens the repository's issue form", () => {
    const opened = jest.spyOn(window, "open").mockReturnValue(null);
    open({ reportRepo: "me/mine" });
    button("Open a GitHub issue")!.click();
    expect(String(opened.mock.calls[0][0])).toMatch(
      /^https:\/\/github\.com\/me\/mine\/issues\/new\?/
    );
    expect(status()).toBe(
      "The issue page is open: read it and submit it there"
    );
    expect(writeText).not.toHaveBeenCalled();
  });

  test("a report too long for the link goes to the clipboard in full", () => {
    jest.spyOn(window, "open").mockReturnValue(null);
    const long: ErrorReport = {
      ...report,
      activity: {
        ...report.activity,
        entries: Array.from({ length: 400 }, () => ({ type: "x".repeat(40) })),
      } as never,
    };
    open({ report: () => long });
    button("Open a GitHub issue")!.click();
    expect(writeText).toHaveBeenCalledWith(reportText(long));
    expect(status()).toMatch(/full report is on your clipboard/);
  });

  test("with reportRepo false there is no issue button, and remove takes the notice away", () => {
    const notice = open({ reportRepo: false });
    expect(button("Open a GitHub issue")).toBeUndefined();
    button("Close")!.click();
    expect(parent.children).toHaveLength(0);
    notice.show(new Error("again"));
    notice.remove();
    expect(parent.children).toHaveLength(0);
  });
});
