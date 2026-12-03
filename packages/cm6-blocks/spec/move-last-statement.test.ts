/** @jest-environment jsdom */
/*
 * Moving a statement down past the last one of its block (Python): the last statement owns its line break, so the moved text needs its own
 * or it is glued to what follows (`True` + `x = 2`). Soak seed 11502841.
 */
import { make } from "./helpers";

const key = (ed: ReturnType<typeof make>, k: string, code: string): void => {
  ed.view.contentDOM.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: k,
      code,
      altKey: true,
      bubbles: true,
      cancelable: true,
    })
  );
};

test("a statement moved past the last one of its block keeps its line break", () => {
  const t =
    "a = 1\nwhile p:\n    while q:\n        None\n        True\n    while r:\n        h = 1\nx = 2\n";
  const ed = make("python", t);
  ed.setMode("structured");
  ed.view.dispatch({ selection: { anchor: t.indexOf("while q") + 1 } });
  key(ed, " ", "Space");
  key(ed, "PageDown", "PageDown");
  expect(ed.view.state.doc.toString()).toBe(
    "a = 1\nwhile p:\n    while r:\n        h = 1\n    while q:\n        None\n        True\nx = 2\n"
  );
});
