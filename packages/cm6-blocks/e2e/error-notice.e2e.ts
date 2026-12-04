// Forty-fourth round: an error nobody caught, soon after the editor was used, shows the notice with its report form; the error is NOT swallowed (the page
// still sees it as an uncaught error), the form shows the report to copy, and nothing is sent over the network. The form's "Open a GitHub issue" button
// opens a new issue of the project in a tab, as the old editor's did (the person submits it there).
import { test, expect } from "@playwright/test";

for (const lang of ["scheme", "javascript", "python"]) {
  test(`uncaught error notice and report form: ${lang}`, async ({ page }) => {
    const pageErrors: string[] = [];
    page.on("pageerror", (e) => pageErrors.push(e.message));
    const requests: string[] = [];
    page.on("request", (r) => requests.push(r.url()));
    await page.goto(`/index.html?lang=${lang}`);
    await page.waitForSelector(".cm-content [role=treeitem]");
    // (something done to the editor: a key on a block)
    await page.locator(".cm-content [role=treeitem]").first().focus();
    await page.keyboard.press("ArrowDown");
    const before = requests.length;
    await page.evaluate(() => {
      setTimeout(() => {
        throw new Error("late failure");
      }, 0);
    });
    const notice = page.locator(".blocks-error-notice");
    await expect(notice).toBeVisible();
    await expect(notice).toContainText("Something went wrong: late failure");
    expect(pageErrors).toContain("late failure");
    await notice.getByRole("button", { name: "Report this problem" }).click();
    const text = await notice.locator("textarea").inputValue();
    expect(text).toContain("late failure");
    expect(text).toContain("cmb-report");
    await expect(notice.getByRole("button", { name: "Send" })).toHaveCount(0);
    // (the issue page opens in a tab, the report in its body; only the person's click sends anything, and only to GitHub's own page)
    await page
      .context()
      .route("https://github.com/**", (r) =>
        r.fulfill({ body: "<title>x</title>", contentType: "text/html" })
      );
    const [popup] = await Promise.all([
      page.waitForEvent("popup"),
      notice.getByRole("button", { name: "Open a GitHub issue" }).click(),
    ]);
    await popup.waitForURL(/github\.com/);
    const u = new URL(
      popup.url().startsWith("http") ? popup.url() : "https://github.com/"
    );
    expect(u.pathname).toBe("/bootstrapworld/codemirror-blocks/issues/new");
    const body = u.searchParams.get("body") ?? "";
    expect(body).toContain("late failure");
    expect(body).toContain("cmb-report");
    await popup.close();
    await notice.getByRole("button", { name: "Close" }).click();
    await expect(notice).toHaveCount(0);
    expect(requests.length).toBe(before);
    // (an error long after any use is none of the editor's business)
    await page.waitForTimeout(2200);
    await page.evaluate(() => {
      setTimeout(() => {
        throw new Error("someone else's");
      }, 0);
    });
    await page.waitForTimeout(200);
    await expect(notice).toHaveCount(0);
    expect(pageErrors).toContain("someone else's");
  });
}
