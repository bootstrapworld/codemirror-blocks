/** @jest-environment jsdom */
/* The mode of the editor is a field of the view's state (src/mode-state.ts), changed by the `setMode` effect. */
import { make } from "./helpers";
import { modeField, setMode } from "../src/editor/mode-state";

const SRC = "(a 1)\n(b 2)\n";

describe("the mode field", () => {
  test("is readable from the state, and follows setMode", () => {
    const ed = make("scheme", SRC);
    expect(ed.view.state.field(modeField)).toEqual({
      mode: "blocks",
      entryDoc: null,
    });
    ed.setMode("text");
    const s = ed.view.state.field(modeField);
    expect(s.mode).toBe("text");
    expect(s.entryDoc?.eq(ed.view.state.doc)).toBe(true);
    expect(ed.mode === "blocks").toBe(false);
    ed.setMode("blocks");
    expect(ed.view.state.field(modeField)).toEqual({
      mode: "blocks",
      entryDoc: null,
    });
  });

  test("a transaction with the effect changes it, and so does the field alone", () => {
    const ed = make("scheme", SRC);
    const s2 = ed.view.state.update({ effects: setMode.of("text") }).state;
    expect(s2.field(modeField).mode).toBe("text");
    expect(ed.view.state.field(modeField).mode).toBe("blocks");
    // the same mode again is the same value
    const v = ed.view.state.field(modeField);
    expect(
      ed.view.state
        .update({ effects: setMode.of("blocks") })
        .state.field(modeField)
    ).toBe(v);
  });

  test("two editors in the same mode have equal values; the entry text is the text at entry", () => {
    const a = make("scheme", SRC);
    const b = make("scheme", "(z 9)\n");
    expect(a.view.state.field(modeField)).toEqual(
      b.view.state.field(modeField)
    );
    a.setMode("text");
    b.setMode("text");
    a.view.dispatch({ changes: { from: 0, insert: "x" } });
    expect(a.view.state.field(modeField).entryDoc?.toString()).toBe(SRC);
    expect(b.view.state.field(modeField).entryDoc?.toString()).toBe("(z 9)\n");
  });
});
