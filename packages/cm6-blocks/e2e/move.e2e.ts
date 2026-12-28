// Fourth round, step 4 in real Chromium: copy, cut and paste with the keyboard, and a real mouse drag, in each language.
import { test, expect } from "./fixtures";

/* eslint-disable @typescript-eslint/no-explicit-any */
const SMALL: Record<string, string> = {
  scheme: "(f 1 (g 2) 3)\n(h 4)\n",
  javascript: "f(1, g(2), 3);\nh(4);\n",
  python: "f(1, g(2), 3)\nh(4)\n",
};

for (const lang of Object.keys(SMALL)) {
  test.describe(`moving blocks: ${lang}`, () => {
    test.beforeEach(async ({ page, context }) => {
      await context
        .grantPermissions(["clipboard-read", "clipboard-write"])
        .catch(() => undefined);
      await page.goto(`/index.html?lang=${lang}`);
      await page.waitForSelector(".cm-content [role=treeitem]");
      await page.evaluate((t) => {
        const d = (window as any).demo;
        d.ed.view.dispatch({
          changes: { from: 0, to: d.ed.view.state.doc.length, insert: t },
        });
      }, SMALL[lang]);
    });
    const text = (page: any) =>
      page.evaluate(() => (window as any).demo.ed.view.state.doc.toString());
    const focusedText = (page: any) =>
      page.evaluate(() => {
        const a = document.activeElement as HTMLElement | null;
        const n = (window as any).demo.ed.renderer.nodeOf(a);
        return n
          ? (window as any).demo.ed.view.state.doc.sliceString(n.from, n.to)
          : null;
      });

    test("ControlOrMeta+c, +x, +v", async ({ page }) => {
      await page
        .locator(".cm-content .blocks-literal", { hasText: /^3$/ })
        .first()
        .click({ modifiers: ["Shift"] });
      await page.keyboard.press("ControlOrMeta+c");
      expect(await text(page)).toBe(SMALL[lang]); // copy changes nothing
      expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
        "3"
      );
      // cut with nothing selected does nothing (thirteenth round: it beeps and says so)
      await page.keyboard.press("ControlOrMeta+x");
      expect(await text(page)).toBe(SMALL[lang]);
      // select it (Space), cut it, then paste after the 1
      await page.keyboard.press("Space");
      await page.keyboard.press("ControlOrMeta+x");
      expect(await text(page)).not.toMatch(/3/);
      await page
        .locator(".cm-content .blocks-literal", { hasText: /^1$/ })
        .first()
        .click({ modifiers: ["Shift"] });
      await page.keyboard.press("ControlOrMeta+v");
      expect(await text(page)).toMatch(/1[, ]+3/);
      expect(await focusedText(page)).toBe("3");
      // one undo takes the paste back, the next the cut
      await page.keyboard.press("ControlOrMeta+z");
      expect(await text(page)).not.toMatch(/3/);
      await page.keyboard.press("ControlOrMeta+z");
      expect(await text(page)).toBe(SMALL[lang]);
    });

    test("paste over a selected block replaces it (thirteenth round), one undo step brings it back", async ({
      page,
    }) => {
      const lit = (t: string) =>
        page
          .locator(".cm-content .blocks-literal", {
            hasText: new RegExp(`^${t}$`),
          })
          .first();
      await lit("3").click({ modifiers: ["Shift"] });
      await page.keyboard.press("ControlOrMeta+c");
      await lit("1").click({ modifiers: ["Shift"] });
      await page.keyboard.press("Space");
      await page.keyboard.press("ControlOrMeta+v");
      expect(await text(page)).toBe(SMALL[lang].replace("1", "3"));
      expect(await focusedText(page)).toBe("3");
      expect(
        await page.evaluate(
          () => (window as any).demo.ed.selectedBlocks().length
        )
      ).toBe(0);
      await page.keyboard.press("ControlOrMeta+z");
      expect(await text(page)).toBe(SMALL[lang]);
    });

    test("a real mouse drag moves a block onto a gap", async ({ page }) => {
      const three = page
        .locator(".cm-content .blocks-literal", { hasText: /^3$/ })
        .first();
      const box = (await three.boundingBox())!;
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.mouse.down();
      await page.mouse.move(
        box.x + box.width / 2 + 12,
        box.y + box.height / 2 + 3,
        { steps: 3 }
      );
      await page.waitForSelector(".blocks-dragging"); // (the gaps widen when the drag starts: measure after that)
      const gap = page
        .locator(
          `.cm-content .blocks-args[data-slot="args"] > .blocks-gap[data-index="0"]`
        )
        .first();
      const g = (await gap.boundingBox())!;
      await page.mouse.move(g.x + g.width / 2, g.y + g.height / 2, {
        steps: 8,
      });
      expect(await page.locator(".blocks-drop-target").count()).toBe(1);
      await page.mouse.up();
      expect((await text(page)).split("\n")[0]).toMatch(/3[, ]+1/);
      expect(await page.locator(".blocks-dragging").count()).toBe(0);
      expect(await focusedText(page)).toBe("3");
      expect(
        await page.evaluate(() => (window as any).demo.ed.lastError)
      ).toBeNull();
      await page.keyboard.press("ControlOrMeta+z");
      expect(await text(page)).toBe(SMALL[lang]);
    });
  });
}

test.describe("a drop on an empty list", () => {
  const open = async (page: any, lang: string, program: string) => {
    await page.goto(`/index.html?lang=${lang}`);
    await page.waitForSelector(".cm-content [role=treeitem]");
    await page.evaluate((t: string) => {
      const { view } = (window as any).demo.ed;
      view.dispatch({
        changes: { from: 0, to: view.state.doc.length, insert: t },
      });
    }, program);
  };
  /** drag the literal `what` onto the first gap of the list `slot`, with the mouse held; how many places are marked? */
  const dragTo = async (
    page: any,
    what: string,
    slot: string
  ): Promise<number> => {
    const centre = async (l: any): Promise<[number, number]> => {
      const b = (await l.boundingBox())!;
      return [b.x + b.width / 2, b.y + b.height / 2];
    };
    const [x, y] = await centre(
      page.locator(".cm-content .blocks-literal", { hasText: what }).first()
    );
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 12, y + 3, { steps: 3 });
    await page.waitForSelector(".blocks-dragging");
    const gap = page.locator(`.cm-content .blocks-gap[data-slot="${slot}"]`);
    await page.mouse.move(...(await centre(gap.first())), { steps: 8 });
    return page.locator(".blocks-drop-target").count();
  };
  const text = (page: any): Promise<string> =>
    page.evaluate(() => (window as any).demo.ed.view.state.doc.toString());

  test("goes into that list, not into the function's body", async ({
    page,
  }) => {
    await open(page, "javascript", "function f() { g(); }\nzebra;\n");
    expect(await dragTo(page, "zebra", "params")).toBe(1);
    await page.mouse.up();
    expect(await text(page)).toMatch(/^function f\(zebra\) \{ g\(\); \}/);
    await page.keyboard.press("ControlOrMeta+z");
    expect(await text(page)).toBe("function f() { g(); }\nzebra;\n");
  });

  test("goes into the list whose gap is nearest, where the gap of another lies over it", async ({
    page,
  }) => {
    // (the gap of the return type covers most of that of the parameters during a drag)
    await open(page, "pyret", "fun f(): g() end\nzebra\n");
    expect(await dragTo(page, "zebra", "params")).toBe(1);
    await page.mouse.up();
    expect(await text(page)).toMatch(/^fun f\(zebra\): g\(\) end/);
  });

  test("writes the brackets the list needs", async ({ page }) => {
    await open(page, "python", "class A: g()\nzebra\n");
    expect(await dragTo(page, "zebra", "bases")).toBe(1);
    await page.mouse.up();
    expect(await text(page)).toMatch(/^class A\(zebra\): g\(\)/);
  });

  test("changes nothing where the list has no place for a block", async ({
    page,
  }) => {
    // (an `else` has no condition)
    const program = "if a: g()\nelse: h()\nzebra\n";
    await open(page, "python", program);
    expect(await dragTo(page, "zebra", "head")).toBe(0);
    await page.mouse.up();
    expect(await text(page)).toBe(program);
  });
});

test("a drag that leaves a parse error is made: the block is drawn there, and can be dragged back", async ({
  page,
}) => {
  const PROGRAM = "INSERT INTO t VALUES (1, 2);";
  await page.goto("/index.html?lang=sql");
  await page.waitForSelector(".cm-content [role=treeitem]");
  await page.evaluate((t) => {
    const { view } = (window as any).demo.ed;
    view.dispatch({
      changes: { from: 0, to: view.state.doc.length, insert: t },
    });
  }, PROGRAM);
  const state = () =>
    page.evaluate(() => {
      const { ed, keysProbe } = (window as any).demo;
      return {
        text: ed.view.state.doc.toString(),
        errors: ed.errorCount(ed.view.state) > 0,
        loose: keysProbe(false).loose,
        lastError: ed.lastError,
      };
    });
  const block = page.locator(".cm-content .blocks-node", { hasText: /^2$/ });
  /** drag the block `2` to the last gap of the list `slot` */
  const drag = async (slot: string): Promise<void> => {
    await expect(block).toHaveCount(1);
    const centre = async (l: any): Promise<[number, number]> => {
      const b = (await l.boundingBox())!;
      return [b.x + b.width / 2, b.y + b.height / 2];
    };
    const [x, y] = await centre(block);
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 12, y + 3, { steps: 3 });
    await page.waitForSelector(".blocks-dragging");
    const gaps = page.locator(`.cm-content .blocks-gap[data-slot="${slot}"]`);
    await page.mouse.move(...(await centre(gaps.last())), { steps: 8 });
    await expect(page.locator(".blocks-drop-target")).toHaveCount(1);
    await page.mouse.up();
  };
  await drag("source");
  expect(await state()).toEqual({
    text: "INSERT INTO t VALUES (1) 2;",
    errors: true,
    loose: 0,
    lastError: null,
  });
  // (what the parser cannot place there is drawn as such, and is a block all the same)
  await expect(block).toHaveClass(/blocks-error/);
  await drag("values");
  expect(await state()).toEqual({
    text: PROGRAM,
    errors: false,
    loose: 0,
    lastError: null,
  });
  await expect(block).not.toHaveClass(/blocks-error/);
  // (each drag is one step to undo)
  await page.keyboard.press("ControlOrMeta+z");
  expect((await state()).errors).toBe(true);
  await page.keyboard.press("ControlOrMeta+z");
  expect((await state()).text).toBe(PROGRAM);
});

test("with a parse error somewhere, a template is dropped from the toolbar, and a block is cut and pasted back", async ({
  page,
}) => {
  const PROGRAM = "(f 1 2 3)\n)";
  await page.goto("/index.html?lang=scheme");
  await page.waitForSelector(".cm-content [role=treeitem]");
  await page.evaluate((t) => {
    const { view } = (window as any).demo.ed;
    view.dispatch({
      changes: { from: 0, to: view.state.doc.length, insert: t },
    });
  }, PROGRAM);
  const text = () =>
    page.evaluate(() => (window as any).demo.ed.view.state.doc.toString());
  const centre = async (l: any): Promise<[number, number]> => {
    const b = (await l.boundingBox())!;
    return [b.x + b.width / 2, b.y + b.height / 2];
  };
  const button = page.locator('#templates button[data-template="number"]');
  const [x, y] = await centre(button);
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 12, y + 8, { steps: 3 });
  await page.waitForSelector(".blocks-dragging");
  const gaps = page.locator('.cm-content .blocks-gap[data-slot="args"]');
  await page.mouse.move(...(await centre(gaps.last())), { steps: 8 });
  await expect(page.locator(".blocks-drop-target")).toHaveCount(1);
  await page.mouse.up();
  await page.keyboard.press("Escape"); // (the number's box)
  expect(await text()).toBe("(f 1 2 3 0)\n)");
  await page.keyboard.press("ControlOrMeta+z");
  expect(await text()).toBe(PROGRAM);

  const literal = (t: RegExp) =>
    page.locator(".cm-content .blocks-literal", { hasText: t }).first();
  await literal(/^3$/).click({ modifiers: ["Shift"] });
  await page.keyboard.press("Space");
  await page.keyboard.press("ControlOrMeta+x");
  expect(await text()).toBe("(f 1 2)\n)");
  await literal(/^2$/).click({ modifiers: ["Shift"] });
  await page.keyboard.press("ControlOrMeta+v");
  expect(await text()).toBe(PROGRAM);
});

// (Firefox sends the clipboard's events to where the page's selection is, not to what has the focus)
test("copy and paste are about the focused block, wherever the page's selection is", async ({
  page,
  context,
}) => {
  await context
    .grantPermissions(["clipboard-read", "clipboard-write"])
    .catch(() => undefined);
  await page.goto("/index.html?lang=scheme");
  await page.waitForSelector(".cm-content [role=treeitem]");
  await page.evaluate(() => {
    const { view } = (window as any).demo.ed;
    view.dispatch({
      changes: { from: 0, to: view.state.doc.length, insert: "(f 1 2 3)" },
    });
  });
  const literal = (t: RegExp) =>
    page.locator(".cm-content .blocks-literal", { hasText: t }).first();
  /** focus the block, with the page's selection in the block `1` */
  const focus = async (t: RegExp): Promise<void> => {
    await literal(t).click({ modifiers: ["Shift"] });
    await literal(/^1$/).evaluate((el) =>
      getSelection()!.collapse(el.firstChild, 0)
    );
    await expect(literal(t)).toBeFocused();
  };
  await focus(/^3$/);
  await page.keyboard.press("ControlOrMeta+c");
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("3");
  await focus(/^2$/);
  await page.keyboard.press("ControlOrMeta+v");
  expect(
    await page.evaluate(() => (window as any).demo.ed.view.state.doc.toString())
  ).toBe("(f 1 2 3 3)");
});
