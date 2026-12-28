// The morph with outline boxes (morph.ts, `outlines`): a box around each structure grows from its extent in the text to its block, and back.
// A switch ends in a consistent state with nothing left over; with OUTLINE_FRAMES=<dir> it also writes frames from the middle of the animation.
import { test, expect, type Page } from "./fixtures";

/* eslint-disable @typescript-eslint/no-explicit-any */
const SAMPLE = `(define (fact n)
  (if (= n 0)
      1
      (* n (fact (- n 1)))))
(fact 5)
(define (area r) (* 3 r r))
(map (lambda (x) (+ x 1)) (list 1 2 3))
`;

const setup = async (page: Page) => {
  await page.goto("/index.html?lang=scheme");
  await page.waitForSelector(".cm-content [role=treeitem]");
  await page.evaluate((t) => {
    const d = (window as any).demo;
    // (all the outlines, however slow the computer is that runs the tests)
    d.outlinePace.timed = false;
    d.ed.view.dispatch({
      changes: { from: 0, to: d.ed.view.state.doc.length, insert: t },
    });
  }, SAMPLE);
};
const mode = (page: Page) => page.evaluate(() => (window as any).demo.ed.mode);
const calm = (page: Page) =>
  page.waitForFunction(
    () =>
      !document.querySelector(".cmb-morph-layer") &&
      !document.querySelector("[data-morphing]")
  );

test.describe("morph with outlines", () => {
  test("a switch each way ends consistent, with no overlay left", async ({
    page,
  }) => {
    await setup(page);
    const text0 = await page.evaluate(() =>
      (window as any).demo.ed.view.state.doc.toString()
    );
    for (const want of ["text", "blocks", "text", "blocks"]) {
      await page.click(".blocks-toggle-btn");
      // (boxes exist while it runs)
      await page.waitForSelector(".cmb-morph-outline", { timeout: 2000 });
      await calm(page);
      expect(await mode(page)).toBe(want);
      expect(await page.locator(".cmb-morph-outline").count()).toBe(0);
      expect(await page.locator(".cmb-morph").count()).toBe(0);
      expect(
        await page.evaluate(() =>
          (window as any).demo.ed.view.state.doc.toString()
        )
      ).toBe(text0);
    }
    const s = await page.evaluate(() => (window as any).demo.outlineStats);
    expect(s.drawn).toBeGreaterThan(5);
  });

  test("on a slow computer only the top-level blocks have outlines", async ({
    page,
  }) => {
    await setup(page);
    // (every frame takes 40 ms, until it is found out)
    await page.evaluate(() => {
      const { outlinePace } = (window as any).demo;
      outlinePace.timed = true;
      const seen: number[] = ((window as any).seen = []);
      const busy = () => {
        const n = document.querySelectorAll(".cmb-morph-outline").length;
        if (n && n !== seen[seen.length - 1]) seen.push(n);
        const end = performance.now() + (outlinePace.slow ? 0 : 40);
        while (performance.now() < end);
        requestAnimationFrame(busy);
      };
      requestAnimationFrame(busy);
    });
    const seen = () => page.evaluate(() => (window as any).seen.splice(0));
    await page.click(".blocks-toggle-btn");
    await page.waitForSelector(".cmb-morph-outline");
    await calm(page);
    // (the outlines inside the four top-level blocks go in the middle of the switch)
    const first = await seen();
    expect(first[0]).toBeGreaterThan(5);
    expect(first[first.length - 1]).toBe(4);
    expect(await mode(page)).toBe("text");
    // (and are not there from the start of the next one)
    await page.click(".blocks-toggle-btn");
    await page.waitForSelector(".cmb-morph-outline");
    await calm(page);
    expect(await seen()).toEqual([4]);
    expect(await mode(page)).toBe("blocks");
  });

  test("a switch back in the middle of a switch leaves nothing over", async ({
    page,
  }) => {
    await setup(page);
    await page.click(".blocks-toggle-btn");
    await page.waitForSelector(".cmb-morph-outline");
    await page.waitForTimeout(150);
    await page.click(".blocks-toggle-btn");
    await calm(page);
    await page.waitForTimeout(600);
    await calm(page);
    expect(await page.locator(".cmb-morph-outline").count()).toBe(0);
    expect(["text", "blocks"]).toContain(await mode(page));
  });

  test("frames from the middle (OUTLINE_FRAMES=dir)", async ({ page }) => {
    const dir = process.env.OUTLINE_FRAMES;
    test.skip(!dir, "set OUTLINE_FRAMES to write frames");
    await setup(page);
    for (const dirn of ["to-text", "to-blocks"]) {
      // (the demo starts in blocks: the first switch is to text)
      await page.click(".blocks-toggle-btn");
      await page.waitForSelector(".cmb-morph-outline");
      // (wait for the animations to be made, then hold them at a fraction)
      await page.waitForFunction(() => document.getAnimations().length > 3);
      for (const f of [0, 0.35, 0.6, 1]) {
        await page.evaluate((f) => {
          for (const a of document.getAnimations()) {
            a.pause();
            a.currentTime = f * 900;
          }
        }, f);
        await page.waitForTimeout(60);
        await page.screenshot({
          path: `${dir}/${dirn}-${Math.round(f * 100)}.png`,
          clip: { x: 0, y: 0, width: 1100, height: 520 },
        });
      }
      await page.evaluate(() => {
        for (const a of document.getAnimations()) a.finish();
      });
      await calm(page);
    }
  });

  test("cost on a 500-line document", async ({ page }) => {
    await setup(page);
    await page.evaluate((t) => {
      const d = (window as any).demo;
      d.ed.view.dispatch({
        changes: {
          from: 0,
          to: d.ed.view.state.doc.length,
          insert: t.repeat(60),
        },
      });
    }, SAMPLE);
    expect(
      await page.evaluate(() => (window as any).demo.ed.view.state.doc.lines)
    ).toBeGreaterThan(400);
    await page.click(".blocks-toggle-btn");
    await page.waitForSelector(".cmb-morph-outline");
    await calm(page);
    const a = await page.evaluate(() => ({
      ...(window as any).demo.outlineStats,
    }));
    await page.click(".blocks-toggle-btn");
    await page.waitForSelector(".cmb-morph-outline");
    await calm(page);
    const b = await page.evaluate(() => ({
      ...(window as any).demo.outlineStats,
    }));
    console.log(
      "outline cost to blocks:",
      JSON.stringify(a),
      "to text:",
      JSON.stringify(b)
    );
    expect(a.drawn).toBeLessThanOrEqual(300);
  });
});
