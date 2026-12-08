// A switch of mode remembers the top line on the screen, to keep it there; the program may be replaced by a much shorter one while the
// switch is still running (Pyret soak seed 28269: "Invalid position 2628 in document of length 33")
import { test, expect } from "@playwright/test";

/* eslint-disable @typescript-eslint/no-explicit-any */
test("a long program replaced by a short one in the middle of a switch of mode throws nothing", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  await page.goto("/");
  await page.waitForSelector(".blocks-toggle-btn");
  await page.evaluate(() => {
    const v = (window as any).demo.ed.view;
    (window as any).demo.ed.setMode("text");
    const insert = "(define x 1)\n".repeat(300);
    v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert } });
    v.dispatch({ selection: { anchor: 2000 }, scrollIntoView: true });
  });
  await page.waitForTimeout(200);
  await page.evaluate(
    () =>
      new Promise<void>((done) => {
        const v = (window as any).demo.ed.view;
        // (the position is remembered as the switch begins: the replacement comes at once after that)
        const watch = new MutationObserver(() => {
          if (!document.querySelector("[data-morphing]")) return;
          watch.disconnect();
          // (no frame until the switch has looked again: CodeMirror has then not measured the new text, which is when it checks a position)
          const frame = window.requestAnimationFrame;
          window.requestAnimationFrame = () => 0;
          setTimeout(() => (window.requestAnimationFrame = frame), 100);
          v.dispatch({
            changes: {
              from: 0,
              to: v.state.doc.length,
              insert: "(define y 2)\n".repeat(60),
            },
          });
          done();
        });
        watch.observe(document.body, { subtree: true, attributes: true });
        (document.querySelector(".blocks-toggle-btn") as HTMLElement).click();
      })
  );
  await page.waitForTimeout(1500);
  expect(errors).toEqual([]);
});
