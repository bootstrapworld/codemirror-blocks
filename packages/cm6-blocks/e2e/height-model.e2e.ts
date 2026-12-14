// The heights CodeMirror holds for the roots it has not drawn (`heights` in lezer-view.ts; doc/experiments/cm6-height-measurement.md). A
// root is one line to CodeMirror, estimated as one line of text: 5 to 6 times too low. A collapse of everything after the whole program had
// been scrolled through (every root measured once, expanded) then changed the heights of thousands of lines CodeMirror does not draw,
// its measure loop found them a viewport at a time, and it gave up ("Viewport failed to stabilize", dropping the update of its last
// round) on the first collapse-all in every Scheme run. Each root now says its height (`estimatedHeight`) and a collapse writes them in.
import { test, expect } from "@playwright/test";

/* eslint-disable @typescript-eslint/no-explicit-any */
for (const lang of ["scheme", "javascript", "python"]) {
  test(`collapse-all and expand-all in a long ${lang} program that was scrolled through: CodeMirror's measure loop does not give up, the numbers sit beside their blocks`, async ({
    page,
  }) => {
    const giveUps: string[] = [];
    page.on("console", (m) => {
      if (/Measure loop restarted|Viewport failed to stabilize/.test(m.text()))
        giveUps.push(m.text());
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
    const r = await page.evaluate(async () => {
      const ed = (window as any).demo.ed;
      const view = ed.view;
      const frame = () =>
        new Promise<void>((res) => requestAnimationFrame(() => res()));
      const settle = async (n: number) => {
        for (let i = 0; i < n; i++) await frame();
      };
      // (the lines whose number is more than 2 px from the top of its line)
      const misaligned = (): number => {
        let bad = 0;
        for (const e of view.dom.querySelectorAll(
          ".cm-lineNumbers .cm-gutterElement"
        )) {
          const n = Number(e.textContent);
          if (!(n >= 1 && n <= view.state.doc.lines) || !e.offsetHeight)
            continue;
          const at = view.domAtPos(view.state.doc.line(n).from);
          const node = at.node.nodeType === 3 ? at.node.parentElement : at.node;
          const line = node?.closest?.(".cm-line");
          if (!line) continue;
          const d = Math.abs(
            e.getBoundingClientRect().top - line.getBoundingClientRect().top
          );
          if (d > 2) bad++;
        }
        return bad;
      };
      // every root measured once, expanded (a reader who has gone through the whole program)
      const sd = view.scrollDOM;
      for (let y = 0; y <= sd.scrollHeight; y += sd.clientHeight * 0.9) {
        sd.scrollTop = y;
        await frame();
        await frame();
      }
      await settle(15);
      const out: number[] = [];
      for (const frac of [0.5, 0.98]) {
        sd.scrollTop = sd.scrollHeight * frac;
        await settle(15);
        for (const on of [true, false]) {
          ed.collapseAll(on);
          await frame();
          await frame();
          out.push(misaligned());
          await settle(20);
          out.push(misaligned());
        }
      }
      return out;
    });
    expect(errors).toEqual([]);
    expect(giveUps).toEqual([]);
    expect(r).toEqual(r.map(() => 0));
  });
}
