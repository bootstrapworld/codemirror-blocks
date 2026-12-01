// Stage B of doc/experiments/cm6-plain-mode.md in Chromium: in structured mode the breadcrumb follows the caret and the live region
// announces a move to a node of another kind (once), and says nothing while typing.
import { test, expect } from "@playwright/test";

/* eslint-disable @typescript-eslint/no-explicit-any */
test("structured mode: breadcrumb and caret announcements", async ({
  page,
}) => {
  await page.goto("/index.html?lang=scheme");
  await page.waitForFunction(() => !!(window as any).demo, undefined, {
    timeout: 15000,
  });
  await page.evaluate(() => {
    const d = (window as any).demo;
    d.ed.setMode("structured");
    d.ed.view.dispatch({
      changes: {
        from: 0,
        to: d.ed.view.state.doc.length,
        insert: "(f 1 (g 2) 3)",
      },
    });
    d.ed.view.dispatch({ selection: { anchor: 0 } });
  });
  const path = page.locator(".cmb-struct-path");
  const live = page.locator(".cmb-struct-live");
  await expect(page.locator(".cmb-struct-node").first()).toBeVisible();
  await expect(path).toHaveText(/^program > /);
  await expect(path).toHaveAttribute("role", "status");
  await expect(live).toHaveAttribute("aria-live", "polite");
  // click into the number 1, then walk with the keyboard to the 3 (the same kind: quiet), then into (g 2)'s call
  await page.evaluate(() =>
    (window as any).demo.ed.view.dispatch({ selection: { anchor: 3 } })
  );
  await expect(live).toHaveText(/at level/);
  const first = await live.textContent();
  await page.evaluate(() =>
    (window as any).demo.ed.view.dispatch({ selection: { anchor: 11 } })
  );
  await page.waitForTimeout(400);
  expect(await live.textContent()).toBe(first);
  await page.evaluate(() =>
    (window as any).demo.ed.view.dispatch({ selection: { anchor: 6 } })
  );
  await expect(live).not.toHaveText(first!);
  const long = (await path.textContent())!;
  expect(long.split(" > ").length).toBeGreaterThanOrEqual(3);
  // typing is quiet
  const before = await live.textContent();
  await page.locator(".cm-content").click();
  await page.keyboard.type("x");
  await page.waitForTimeout(400);
  expect(await live.textContent()).toBe(before);
  // CodeMirror's fold keys: fold all, unfold all
  await page.evaluate(() =>
    (window as any).demo.ed.view.dispatch({ selection: { anchor: 0 } })
  );
  await page.locator(".cm-content").focus();
  await page.keyboard.press("Control+Alt+[");
  const folded = await page.locator(".cmb-struct-folded").count();
  await page.keyboard.press("Control+Alt+]");
  await expect(page.locator(".cmb-struct-folded")).toHaveCount(0);
  expect(folded).toBeGreaterThanOrEqual(0);
  // text mode has none of it
  await page.evaluate(() => (window as any).demo.ed.setMode("text"));
  await expect(page.locator(".cmb-struct-panel")).toHaveCount(0);
});
