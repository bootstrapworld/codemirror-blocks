/** @jest-environment jsdom */
// A block with several comments (one above it, one after it on its line): all are shown, spoken and edited.
import { checkBlockEditor } from "../src/editor/check";
import type { EditorInternals } from "../src/editor/lezer-view";
import type { BNode } from "../src/model/types";
import { key, make, text } from "./helpers";

const SOURCES: [string, string, (a: string, b: string) => string][] = [
  ["scheme", ";", (a, b) => `${a}(f 1)${b}\n(g)\n`],
  ["javascript", "//", (a, b) => `${a}f(1);${b}\ng();\n`],
  ["python", "#", (a, b) => `${a}f(1)${b}\ng()\n`],
];
const settle = () => new Promise<void>((r) => setTimeout(r, 0));
const host = (ed: EditorInternals): BNode =>
  ed.roots().find((r) => r.kind !== "comment")!;
const popup = (ed: EditorInternals) =>
  ed.renderer.element(host(ed)).querySelector(":scope > .blocks-comment");
const label = (ed: EditorInternals) =>
  ed.renderer.element(host(ed)).getAttribute("aria-label");
const openBox = () =>
  document.querySelector<HTMLInputElement>("input.blocks-edit");
const commentKey = (el: Element) =>
  key(el, "}", { ctrlKey: true, shiftKey: true, code: "BracketRight" });
/** the block has the focus and the comment key is pressed: the box */
function open(ed: EditorInternals): HTMLInputElement {
  ed.focusNode(host(ed));
  commentKey(ed.renderer.element(host(ed)));
  return openBox()!;
}

describe.each(SOURCES)("%s", (lang, sign, write) => {
  const above = `${sign} one\n`;
  const after = ` ${sign} two`;
  const ok = (ed: EditorInternals) => expect(checkBlockEditor(ed)).toEqual([]);

  test("the popup and the label have both, and follow an edit of either", async () => {
    const ed = make(lang, write(above, after));
    const parts = () =>
      Array.from(popup(ed)!.children).map((p) => p.textContent);
    expect(ed.commentsOf(host(ed)).length).toBe(2);
    expect(parts()).toEqual(["one", "two"]);
    expect(label(ed)).toMatch(/, with 2 comments: one; two$/);
    ed.setComment(host(ed), "second", 1);
    await settle();
    expect(text(ed)).toBe(write(above, ` ${sign} second`));
    expect(parts()).toEqual(["one", "second"]);
    expect(label(ed)).toMatch(/, with 2 comments: one; second$/);
    ok(ed);
    // (one left: as a block with one comment is)
    ed.setComment(host(ed), "", 0);
    await settle();
    expect(popup(ed)!.childElementCount).toBe(0);
    expect(popup(ed)!.textContent).toBe("second");
    expect(label(ed)).toMatch(/, with comment: second$/);
    ok(ed);
  });

  test("the comment key opens the first, and again the next, round and round", () => {
    const ed = make(lang, write(above, after));
    let box = open(ed);
    expect(box.value).toBe("one");
    expect(box.getAttribute("aria-label")).toMatch(
      /^editing comment 1 of 2: one\. .* to go to the next comment$/
    );
    box.value = "first";
    commentKey(box);
    box = openBox()!;
    expect(box.value).toBe("two");
    expect(box.getAttribute("aria-label")).toMatch(/^editing comment 2 of 2/);
    expect(text(ed)).toBe(write(`${sign} first\n`, after));
    commentKey(box);
    box = openBox()!;
    expect(box.value).toBe("first");
    key(box, "Escape");
    expect(openBox()).toBeNull();
    expect(text(ed)).toBe(write(`${sign} first\n`, after));
    ok(ed);
  });

  test("an emptied box deletes the comment that is open, and no other", () => {
    const ed = make(lang, write(above, after));
    commentKey(open(ed));
    openBox()!.value = "";
    key(openBox()!, "Enter");
    expect(text(ed)).toBe(write(above, "").replace(/[ \t]+\n/, "\n"));
    ok(ed);

    // (with the comment key: on to the one that is left)
    const other = make(lang, write(above, after));
    const box = open(other);
    box.value = "";
    commentKey(box);
    expect(openBox()!.value).toBe("two");
    expect(openBox()!.getAttribute("aria-label")).toMatch(
      /^editing comment: two/
    );
    // (the only one: the key does nothing more)
    commentKey(openBox()!);
    expect(openBox()!.value).toBe("two");
    key(openBox()!, "Escape");
    expect(other.commentsOf(host(other)).length).toBe(1);
    ok(other);
  });
});

test("a comment that the block does not have is an error, not another comment", () => {
  const ed = make("scheme", "; one\n(f 1)\n");
  expect(() => ed.setComment(host(ed), "x", 1)).toThrow(/no comment 1/);
  expect(text(ed)).toBe("; one\n(f 1)\n");
});
