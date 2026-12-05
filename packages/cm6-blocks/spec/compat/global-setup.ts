import "@testing-library/jest-dom";

export {};

window.focus = () => {};

// See https://github.com/jsdom/jsdom/issues/3002 for why this is necessary
document.createRange = () => {
  const range = new Range();

  range.getBoundingClientRect = jest.fn();

  range.getClientRects = () => {
    return {
      item: () => null,
      length: 0,
      [Symbol.iterator]: jest.fn(),
    };
  };

  return range;
};

class MockDataTransfer implements DataTransfer {
  dropEffect!: "none" | "copy" | "link" | "move";
  effectAllowed:
    | "none"
    | "copy"
    | "link"
    | "move"
    | "copyLink"
    | "copyMove"
    | "linkMove"
    | "all"
    | "uninitialized" = "uninitialized";
  files!: FileList;
  items!: DataTransferItemList;
  types: readonly string[] = [];
  clearData(_format?: string): void {
    throw new Error("Method not implemented.");
  }
  private data = "";
  getData(_format: string): string {
    return this.data;
  }
  setData(format: string, data: string): void {
    this.data = data;
  }
  setDragImage(_image: Element, _x: number, _y: number): void {
    throw new Error("Method not implemented.");
  }
}

window.DataTransfer = MockDataTransfer as typeof window.DataTransfer;

window.HTMLMediaElement.prototype.play = jest.fn();
window.HTMLMediaElement.prototype.pause = jest.fn();

// Tests that deliberately leave the editor in an unusual state call this: kept
// so the specs ported from the old editor need no change (the old editor's
// invariant check after every test is not run here).
export const skipInvariants = () => {};

// Fail any test that makes the editor log an error.
// Tests that expect errors can call `allowConsoleErrors()`, which also keeps
// the expected errors off the console. It returns the spy, so a test can
// check what was logged. Unexpected errors still print and still fail.
let consoleErrorsAllowed = false;
let errorSpy: jest.SpyInstance;
export const allowConsoleErrors = (): jest.SpyInstance => {
  consoleErrorsAllowed = true;
  return errorSpy.mockImplementation(() => {});
};

// The same for warnings: warnings never fail a test, but an expected one can
// be kept off the console (and inspected) with this.
let warnSpy: jest.SpyInstance;
export const allowConsoleWarnings = (): jest.SpyInstance =>
  warnSpy.mockImplementation(() => {});

// The WeScheme lexer reports every syntax error it recovers from with a bare
// console.log. Nothing can act on it, so drop that one message.
// eslint-disable-next-line no-console
const realLog = console.log;
let logSpy: jest.SpyInstance;

beforeEach(() => {
  consoleErrorsAllowed = false;
  errorSpy = jest.spyOn(console, "error");
  warnSpy = jest.spyOn(console, "warn");
  logSpy = jest
    .spyOn(console, "log")
    .mockImplementation((...args: unknown[]) => {
      if (args[0] !== "LEXING ERROR") realLog(...args);
    });
});
afterEach(() => {
  const calls = errorSpy.mock.calls.map((args) => args.map(String).join(" "));
  errorSpy.mockRestore();
  warnSpy.mockRestore();
  logSpy.mockRestore();
  if (!consoleErrorsAllowed) {
    expect(calls).toEqual([]);
  }
});
