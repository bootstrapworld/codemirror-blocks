// The stylesheet of every language that has been used stays on the page, so a rule that is not held to its own language (`.blocks-lang-x`)
// changes how another one looks. Each language is drawn alone on a new page, then again on one page that has loaded all of them: the computed
// style of every element, and of its `::before` and `::after`, must be the same.
import { test, expect, Page } from "@playwright/test";

/* eslint-disable @typescript-eslint/no-explicit-any */

// (tall, so that the whole of each sample is drawn: CodeMirror draws the lines in view)
test.use({ viewport: { width: 1100, height: 4000 } });

const PROPS = [
  "display position float visibility opacity z-index overflow white-space vertical-align",
  "width height top right bottom left transform",
  "margin-top margin-right margin-bottom margin-left",
  "padding-top padding-right padding-bottom padding-left",
  "border-top-width border-right-width border-bottom-width border-left-width",
  "border-top-style border-right-style border-bottom-style border-left-style",
  "border-top-color border-right-color border-bottom-color border-left-color",
  "border-top-left-radius border-top-right-radius border-bottom-left-radius border-bottom-right-radius",
  "border-image-source outline-style outline-width outline-color",
  "background-color background-image background-position background-size clip-path mask-image filter box-shadow",
  "color content font-family font-size font-weight font-style line-height letter-spacing text-transform text-shadow text-decoration-line",
  "flex-direction flex-wrap align-items column-gap row-gap list-style-type",
]
  .join(" ")
  .split(" ");

/** one line per element (and pseudo element) of the editor and its bars: what it is, then each property that is checked */
const snapshot = (page: Page) =>
  page.evaluate((props) => {
    const name = (el: Element): string =>
      el.tagName.toLowerCase() +
      Array.from(el.classList, (c) => "." + c).join("");
    const out: { what: string; styles: string[] }[] = [];
    const app = document.getElementById("app")!;
    for (const el of [app, ...Array.from(app.querySelectorAll("*"))]) {
      // (the cursor and the selection are drawn where the focus is, and blink)
      if (el.closest(".cm-cursorLayer, .cm-selectionLayer")) continue;
      for (const pseudo of ["", "::before", "::after"]) {
        const cs = getComputedStyle(el, pseudo || null);
        if (pseudo && ["none", "normal"].includes(cs.content)) continue;
        out.push({
          what: name(el) + pseudo,
          styles: props.map((p) => cs.getPropertyValue(p)),
        });
      }
    }
    return out;
  }, PROPS);

/** show the sample with every construct of the language the page is in, and let it settle */
async function showConstructs(page: Page): Promise<void> {
  await page.click("#constructs");
  // (attached, not visible: a sample may begin with a comment, which is hidden until its badge is pressed)
  await page.waitForSelector(".cm-content .blocks-node", { state: "attached" });
  await settle(page);
}

async function settle(page: Page): Promise<void> {
  // (no hover and no focus: they are not the language's look)
  await page.mouse.move(0, 0);
  await page.evaluate(() => (document.activeElement as HTMLElement)?.blur());
  await page.waitForTimeout(300);
}

const setLanguage = (page: Page, id: string) =>
  page.evaluate((l) => (window as any).demo.setLanguage(l), id);

test("a language looks the same after every other language has been loaded", async ({
  page,
}) => {
  test.setTimeout(600_000);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/index.html");
  const ids = await page.$$eval("#lang option", (os) =>
    os.map((o) => (o as HTMLOptionElement).value)
  );
  expect(ids.length).toBeGreaterThan(10);

  const alone: Record<string, Awaited<ReturnType<typeof snapshot>>> = {};
  for (const id of ids) {
    await page.goto(`/index.html?lang=${id}&constructs=1`);
    await showConstructs(page);
    alone[id] = await snapshot(page);
    // (an empty or nearly empty drawing would compare as equal)
    expect(alone[id].length, id).toBeGreaterThan(100);
  }

  await page.goto("/index.html");
  for (const id of ids) {
    await setLanguage(page, id);
    await showConstructs(page);
  }

  const leaks: string[] = [];
  for (const id of ids) {
    await setLanguage(page, id);
    await showConstructs(page);
    const now = await snapshot(page);
    const was = alone[id];
    const found = new Set<string>();
    if (now.length !== was.length)
      found.add(`${was.length} elements alone, ${now.length} after`);
    else
      was.forEach((a, i) =>
        a.styles.forEach((v, p) => {
          if (now[i].styles[p] !== v)
            found.add(
              `${a.what} { ${PROPS[p]}: ${v} } became ${now[i].styles[p]}`
            );
        })
      );
    leaks.push(...[...found].slice(0, 8).map((f) => `${id}: ${f}`));
  }
  expect(leaks).toEqual([]);
});
