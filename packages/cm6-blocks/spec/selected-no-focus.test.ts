/** @jest-environment jsdom */
/*
 * Block mode: the selection keys work from the selected blocks when no block has the focus (soak seed 15010940: a scroll took the focused
 * block out of the page and the keys then did nothing, silently).
 */
import { make } from "./helpers";
import { walk } from "../src/model/doc";

const key = (init: KeyboardEventInit): KeyboardEvent =>
  new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init });

test("extend, grow and select-siblings act on the selected blocks with no block focused", () => {
  const ed = make("scheme", "(f 1 2 3)");
  const lits: ReturnType<typeof ed.roots>[number][] = [];
  ed.roots().forEach((r) =>
    walk(r, (n) => n.kind === "literal" && lits.push(n))
  );
  const one = lits.find((n) => ed.view.state.sliceDoc(n.from, n.to) === "1")!;
  ed.focusNode(one);
  ed.renderer
    .element(one)
    .dispatchEvent(key({ key: " ", code: "Space", altKey: true }));
  expect(ed.selectedBlocks().length).toBe(1);
  // (the focus leaves the block: the key goes to the text)
  ed.view.contentDOM.dispatchEvent(
    key({
      key: "PageDown",
      code: "PageDown",
      keyCode: 34,
      ctrlKey: true,
      shiftKey: true,
      altKey: true,
    })
  );
  const picked = (): string[] =>
    ed.selectedBlocks().map((n) => ed.view.state.sliceDoc(n.from, n.to));
  expect(picked()).toEqual(["1", "2"]);
  ed.view.contentDOM.dispatchEvent(
    key({ key: "s", code: "KeyS", altKey: true })
  );
  expect(picked()).toEqual(["f", "1", "2", "3"]);
});

test("move up and down act on the selected blocks with no block focused (seed 17800921)", () => {
  const ed = make("scheme", "(a)\n(b)\n(c)\n");
  const first = ed.roots()[0];
  ed.focusNode(first);
  ed.renderer
    .element(first)
    .dispatchEvent(key({ key: " ", code: "Space", altKey: true }));
  expect(ed.selectedBlocks().length).toBe(1);
  // (the focus leaves the block: the key goes to the text, as a scroll or a redo would leave it)
  (document.activeElement as HTMLElement | null)?.blur();
  ed.view.contentDOM.dispatchEvent(
    key({ key: "PageDown", code: "PageDown", keyCode: 34, altKey: true })
  );
  expect(ed.view.state.doc.toString().startsWith("(b)")).toBe(true);
});
