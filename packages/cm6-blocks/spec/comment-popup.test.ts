/** @jest-environment jsdom */
// The popup of an attached comment: a hidden-from-readers span in the block, with the comment's words; it goes with the comment.
import { make } from "./helpers";

// The editor does some of its work a microtask or a frame after an edit (heights read again, the gutter checked): let it finish inside the
// test that made it, rather than in whichever test is running when it comes due (on a loaded machine, that is a later one).
const settle = () => new Promise<void>((r) => setTimeout(r, 0));

describe.each([
  ["scheme", ";", "(f 1)\n"],
  ["javascript", "//", "f(1);\n"],
  ["python", "#", "f(1)\n"],
])("comment popup: %s", (l, mark, call) => {
  test("it has the words, follows an edit of the comment, and goes when the comment does", async () => {
    const ed = make(l, `${mark} first\n${call}`);
    const f = () => ed.roots().find((r) => r.kind !== "comment")!;
    const pop = () =>
      ed.renderer.element(f()).querySelector(":scope > .blocks-comment");
    await settle();
    expect(pop()?.textContent).toBe("first");
    expect(pop()?.getAttribute("aria-hidden")).toBe("true");
    const c = ed.commentOf(f())!;
    ed.view.dispatch({
      changes: { from: c.from, to: c.to, insert: `${mark} second` },
    });
    await settle();
    expect(pop()?.textContent).toBe("second");
    const c2 = ed.commentOf(f())!;
    ed.view.dispatch({ changes: { from: c2.from, to: c2.to + 1, insert: "" } });
    await settle();
    expect(pop()).toBeNull();
  });
});
