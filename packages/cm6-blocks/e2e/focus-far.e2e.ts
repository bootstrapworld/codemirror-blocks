import { expect, test } from "@playwright/test";

// CodeMirror draws only what is near the screen: `focusNode` on a block far from it brings it there.
test("focusNode reaches a block that is not drawn yet", async ({ page }) => {
  await page.goto("/");
  await page.waitForFunction(() => "demo" in window);
  const text =
    Array.from({ length: 200 }, (_, i) => `(h ${i})`).join("\n") + "\n(g y)\n";
  await page.evaluate((t) => (window as any).demo.show(t), text); // eslint-disable-line @typescript-eslint/no-explicit-any
  const far = page.getByRole("treeitem", { name: /a g expression/ });
  await expect(far).toHaveCount(0);
  await page.evaluate(() => {
    const ed = (window as any).demo.ed; // eslint-disable-line @typescript-eslint/no-explicit-any
    ed.focusNode(ed.roots()[200].id);
  });
  await expect(far).toBeFocused();
  await expect(far).toBeInViewport();
});
