// CodeMirror's measure loop chooses a viewport and then draws it. When it runs out of rounds ("Viewport failed to stabilize") it has chosen
// one and draws nothing: the page kept the blocks of the viewport before, off the screen, and stayed empty until the next scroll or edit
// (soak seed 7800484; `drawViewport` in src/draw/heights.ts). The loop is made to give up here by a far scroll in each of its rounds, so
// the test does not hang on the heights of one program.
import { test, expect } from "./fixtures";

/* eslint-disable @typescript-eslint/no-explicit-any */
for (const lang of ["scheme", "javascript", "python"])
  test(`a measure loop that gives up right after it chose a new viewport leaves no empty page (${lang})`, async ({
    page,
  }) => {
    const giveUps: string[] = [];
    page.on("console", (m) => {
      if (/Viewport failed to stabilize/.test(m.text())) giveUps.push(m.text());
    });
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(String(e)));
    await page.setViewportSize({ width: 900, height: 700 });
    await page.goto(`/index.html?lang=${lang}`);
    await page.waitForFunction(() => !!(window as any).demo?.ed);
    await page.evaluate(() => {
      const d = (window as any).demo;
      const t: string = d.ed.view.state.doc.toString();
      d.show(t.repeat(Math.max(1, Math.ceil(600 / t.split("\n").length))));
    });
    await page.waitForTimeout(500);
    const seen = await page.evaluate(async () => {
      const view = (window as any).demo.ed.view;
      const frames = async (n: number) => {
        for (let i = 0; i < n; i++)
          await new Promise<void>((r) => requestAnimationFrame(() => r()));
      };
      const s = view.scrollDOM as HTMLElement;
      const onScreen = (): number => {
        const box = s.getBoundingClientRect();
        return [
          ...view.contentDOM.querySelectorAll(":scope > .cm-line"),
        ].filter((l) => {
          const r = l.getBoundingClientRect();
          return r.bottom > box.top && r.top < box.bottom;
        }).length;
      };
      const vs = view.viewState;
      const measure = vs.measure;
      let round = 0;
      vs.measure = function (...args: unknown[]) {
        // (each round finds the page scrolled to where nothing is drawn, so it chooses another viewport; the seventh is the last)
        if (round < 7) s.scrollTop = (s.scrollHeight * ++round) / 9;
        return measure.apply(this, args);
      };
      const before = view.viewport.from;
      view.requestMeasure();
      await frames(1);
      const atOnce = onScreen();
      delete vs.measure;
      await frames(20);
      return {
        moved: view.viewport.from !== before,
        atOnce,
        later: onScreen(),
        redraws: (window as any).demo.ed.heightStats().redraws,
        problems: (window as any).demo.check() as string[],
      };
    });
    expect(giveUps.length).toBeGreaterThan(0);
    expect(seen.moved).toBe(true);
    // (in the frame of the give-up already: nobody sees an empty page)
    expect(seen.atOnce).toBeGreaterThan(0);
    expect(seen.later).toBeGreaterThan(0);
    expect(seen.redraws).toBeGreaterThan(0);
    expect(seen.problems).toEqual([]);
    expect(errors).toEqual([]);
  });

// A viewport that one block fills has no text that is not replaced, and CodeMirror takes a viewport for changed only when that text is another:
// a jump from the inside of one long block to the inside of another chose the new viewport and drew nothing, without a word (soak seed 31001713).
test("a jump from the inside of a long block to the inside of another draws it, and its line number", async ({
  page,
}) => {
  await page.setViewportSize({ width: 900, height: 700 });
  await page.goto("/index.html?lang=javascript");
  await page.waitForFunction(() => !!(window as any).demo?.ed);
  const jumps = await page.evaluate(async () => {
    const w = window as any;
    const f = (k: number) =>
      `function f${k}() {\n${`  g(${k});\n`.repeat(120)}}\n`;
    w.demo.show([0, 1, 2, 3].map(f).join(""));
    const { ed } = w.demo; // (`show` makes a new editor, and a new `demo`)
    const { view } = ed;
    const frames = async (n: number) => {
      for (let i = 0; i < n; i++)
        await new Promise<void>((r) => requestAnimationFrame(() => r()));
    };
    const s = view.scrollDOM as HTMLElement;
    const middle = (k: number) => {
      const b = view.lineBlockAt(ed.roots()[k].from);
      return b.top + b.height / 2;
    };
    await frames(5);
    const out: unknown[] = [];
    for (const k of [1, 3, 0, 2]) {
      s.scrollTop = middle(k);
      await frames(1);
      const box = s.getBoundingClientRect();
      const shown = [...view.contentDOM.querySelectorAll(".cm-line")]
        .filter((l: any) => {
          const r = l.getBoundingClientRect();
          return r.top < box.top + 100 && r.bottom > box.bottom - 100;
        })
        .map((l: any) => /f\d/.exec(l.textContent)?.[0]);
      await frames(5);
      const n = String(view.state.doc.lineAt(ed.roots()[k].from).number);
      out.push({
        filled: view.visibleRanges.length === 0,
        shown,
        number: [
          ...view.dom.querySelectorAll(".cm-lineNumbers .cm-gutterElement"),
        ].some((g: any) => g.textContent === n && g.offsetHeight > 1000),
        problems: w.demo.check(),
      });
    }
    return out;
  });
  expect(jumps).toEqual(
    [1, 3, 0, 2].map((k) => ({
      filled: true,
      shown: [`f${k}`],
      number: true,
      problems: [],
    }))
  );
});
