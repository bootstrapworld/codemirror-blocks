// The counters of the height check (`ed.heightStats()`, read by the soak runner): in a real page the check reads the heights after an edit, the
// re-measure of a collapse is counted, and a page whose heights are right makes no repair.
import { test, expect } from "./fixtures";

/* eslint-disable @typescript-eslint/no-explicit-any */
test("the height check's counters count in a real page", async ({ page }) => {
  await page.goto("/index.html?lang=scheme");
  await page.waitForFunction(() => !!(window as any).demo);
  await page.evaluate(() => {
    const d = (window as any).demo;
    d.show("(f 1\n   (g 2\n      3)\n   4)\n(h 5)\n(k 6)\n");
  });
  await page.waitForTimeout(300);
  const a = await page.evaluate(() => (window as any).demo.ed.heightStats());
  for (const k of [
    "checks",
    "staleCalls",
    "staleTrue",
    "staleMs",
    "remeasures",
    "repairs",
    "falsePositives",
    "stillStale",
    "capped",
  ])
    expect(typeof a[k]).toBe("number");
  // an edit: one check, which reads the heights; a page that is laid out right needs no repair
  await page.evaluate(() => {
    const v = (window as any).demo.ed.view;
    v.dispatch({ changes: { from: 0, insert: "(z 1)\n" } });
  });
  await expect
    .poll(() =>
      page.evaluate(() => (window as any).demo.ed.heightStats().staleCalls)
    )
    .toBeGreaterThan(a.staleCalls);
  const b = await page.evaluate(() => (window as any).demo.ed.heightStats());
  expect(b.checks).toBeGreaterThan(a.checks);
  expect(b.staleMs).toBeGreaterThanOrEqual(a.staleMs);
  expect(b.repairs).toBe(a.repairs);
  expect(b.staleTrue).toBe(a.staleTrue);
  // a collapse re-measures (counted) without being a repair
  await page.evaluate(() => {
    const ed = (window as any).demo.ed;
    ed.collapseRoot(ed.roots()[1], true);
  });
  const c = await page.evaluate(() => (window as any).demo.ed.heightStats());
  expect(c.remeasures).toBeGreaterThan(b.remeasures);
  expect(c.repairs).toBe(b.repairs);
});

// A page whose layout never settles (soak seed 7000562: a line that is another height every other frame, 412 repairs in one sequence) is
// repaired a few times, not for as long as it lasts: the repairs are paid from a bucket that fills at one a second.
test("a layout that flips every frame is not repaired every time", async ({
  page,
}) => {
  await page.goto("/index.html?lang=scheme");
  await page.waitForFunction(() => !!(window as any).demo);
  await page.evaluate(() => {
    (window as any).demo.show("(f 1 2)\n(g 3)\n(h 4)\n");
  });
  await page.waitForTimeout(300);
  const before = await page.evaluate(() =>
    (window as any).demo.ed.heightStats()
  );
  await page.evaluate(() => {
    const st = document.createElement("style");
    st.textContent =
      ".cm-content > .cm-line > .flip { display: block; height: 60px; }";
    document.head.appendChild(st);
    // (a change every 3rd frame: the check looks two frames after the measure, so a change every 2nd would be seen the same each time)
    let n = 0;
    const tick = () => {
      if (n++ % 3 === 0)
        document
          .querySelectorAll(".cm-content > .cm-line > *")
          .forEach((l) => l.classList.toggle("flip"));
      requestAnimationFrame(tick);
    };
    tick();
  });
  await page.waitForTimeout(8000);
  const after = await page.evaluate(() =>
    (window as any).demo.ed.heightStats()
  );
  // (the check reads the lines in a measure round of CodeMirror's, after its own read of them: a flip it measured is not found stale, so
  // what is asked is that checks were made and that however they came out, repairs stay few)
  expect(after.checks).toBeGreaterThan(before.checks);
  expect(after.repairs - before.repairs).toBeLessThan(20);
});

// A repair that leaves the page stale is counted (`stillStale`) and judged 1 s later by a read: the page is no longer stale then (a lag, such
// as a window resize at a high devicePixelRatio: `contentDOMWidth` is old for a moment) or it still is. A lag cannot be made in a test, so
// CodeMirror's height for a line is made to disagree with the page by `lineBlockAt` adding 20 px while `lie` is set.
for (const [name, lieMs, healed] of [
  ["healed", 600, true],
  ["never", 0, false],
] as const) {
  test(`a repair that left the page stale is judged 1 s later: ${name}`, async ({
    page,
  }) => {
    await page.goto("/index.html?lang=scheme");
    await page.waitForFunction(() => !!(window as any).demo);
    await page.evaluate(() => {
      (window as any).demo.show("(f 1 2)\n(g 3)\n(h 4)\n");
    });
    await page.waitForTimeout(300);
    const stats = () =>
      page.evaluate(() => (window as any).demo.ed.heightStats());
    const before = await stats();
    await page.evaluate((lieMs) => {
      const w = window as any;
      const v = w.demo.ed.view;
      const real = v.lineBlockAt.bind(v);
      w.lie = true;
      v.lineBlockAt = (pos: number) => {
        const b = real(pos);
        return w.lie
          ? Object.create(b, { height: { value: b.height + 20 } })
          : b;
      };
      if (lieMs) setTimeout(() => (w.lie = false), lieMs);
      v.dispatch({ changes: { from: 0, insert: " " } });
    }, lieMs);
    await expect
      .poll(async () => (await stats()).stillStale, { timeout: 5000 })
      .toBeGreaterThan(before.stillStale);
    await page.waitForTimeout(2500);
    const end = await stats();
    if (healed) {
      expect(end.stillStaleHealed).toBeGreaterThan(0);
      expect(end.stillStaleNever).toBe(0);
    } else {
      expect(end.stillStaleNever).toBeGreaterThan(0);
      expect(end.stillStaleHealed).toBe(0);
    }
    // every case is judged once. (While the lie lasts new cases keep coming, each judged up to 1 s after it is counted, so one is nearly
    // always waiting: the sums are compared when the lie is over and no more come)
    await page.evaluate(() => ((window as any).lie = false));
    await expect
      .poll(async () => {
        const s = await stats();
        return s.stillStale - s.stillStaleHealed - s.stillStaleNever;
      })
      .toBe(0);
  });
}

// An editor that is not in view is not measured by CodeMirror (by design), so its lines always disagree with the heights it holds: the check
// skips it (`outOfView`) instead of repairing what no repair can change. The soak found most of its stale readings there (an editor 0 px high
// below a narrow zoomed window: doc/experiments/cm6-height-measurement.md). Brought back into view, the same disagreement is repaired.
test("the height check skips an editor that is out of view", async ({
  page,
}) => {
  await page.goto("/index.html?lang=scheme");
  await page.waitForFunction(() => !!(window as any).demo);
  await page.evaluate(() => {
    (window as any).demo.show("(f 1 2)\n(g 3)\n(h 4)\n");
  });
  await page.waitForTimeout(300);
  const stats = () =>
    page.evaluate(() => (window as any).demo.ed.heightStats());
  // (a spacer above the page pushes the editor below the window)
  await page.evaluate(() => {
    const s = document.createElement("div");
    s.id = "spacer";
    s.style.height = "5000px";
    document.body.prepend(s);
    window.scrollTo(0, 0);
  });
  await expect
    .poll(() => page.evaluate(() => (window as any).demo.ed.view.inView))
    .toBe(false);
  const before = await stats();
  await page.evaluate(() => {
    const w = window as any;
    const v = w.demo.ed.view;
    const real = v.lineBlockAt.bind(v);
    v.lineBlockAt = (pos: number) => {
      const b = real(pos);
      return Object.create(b, { height: { value: b.height + 20 } });
    };
    v.dispatch({ changes: { from: 0, insert: " " } });
  });
  await expect
    .poll(async () => (await stats()).outOfView)
    .toBeGreaterThan(before.outOfView);
  await page.waitForTimeout(500);
  const out = await stats();
  expect(out.repairs).toBe(before.repairs);
  expect(out.stillStale).toBe(before.stillStale);
  // back in view: the same disagreement is found and repaired
  await page.evaluate(() => {
    document.getElementById("spacer")!.remove();
    window.scrollTo(0, 0);
    const v = (window as any).demo.ed.view;
    v.dispatch({ changes: { from: 0, insert: " " } });
  });
  await expect
    .poll(async () => (await stats()).repairs, { timeout: 5000 })
    .toBeGreaterThan(out.repairs);
});
