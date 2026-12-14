/* eslint-disable no-console */
// Probe 4: what each measure round reports during a collapse-all (flags, viewport, pending requests, content height)
const { chromium, webkit } = require("playwright");
const engine = process.argv[2] === "webkit" ? webkit : chromium;
const port = process.env.PORT || "8181";
(async () => {
  const browser = await engine.launch();
  for (const [est, seed] of [
    [false, false],
    [true, true],
  ]) {
    const ctx = await browser.newContext({
      viewport: { width: 900, height: 700 },
    });
    await ctx.addInitScript(
      ([e, sd]) =>
        localStorage.setItem(
          "cmbSpike",
          [e && "est", sd && "seed"].filter(Boolean).join(",")
        ),
      [est, seed]
    );
    const page = await ctx.newPage();
    await page.goto(`http://127.0.0.1:${port}/index.html?lang=scheme`);
    await page.waitForFunction(() => window.demo && window.demo.ed);
    await page.evaluate(() => window.demo.loadBig());
    await page.waitForTimeout(600);
    const r = await page.evaluate(async () => {
      const ed = window.demo.ed,
        view = ed.view;
      const frame = () =>
        new Promise((res) => requestAnimationFrame(() => res()));
      const settle = async (n = 15) => {
        for (let i = 0; i < n; i++) await frame();
      };
      for (
        let y = 0;
        y <= view.scrollDOM.scrollHeight;
        y += view.scrollDOM.clientHeight * 0.9
      ) {
        view.scrollDOM.scrollTop = y;
        await frame();
        await frame();
      }
      view.scrollDOM.scrollTop = view.scrollDOM.scrollHeight / 2;
      await settle();
      const vs = view.viewState;
      let log = null;
      const origVM = vs.measure.bind(vs);
      vs.measure = function () {
        const reqs = view.measureRequests.length;
        const f = origVM();
        if (log)
          log.push({
            f,
            reqs,
            vp: [view.viewport.from, view.viewport.to],
            h: Math.round(view.contentHeight),
            st: Math.round(view.scrollDOM.scrollTop),
          });
        return f;
      };
      const origM = view.measure.bind(view);
      const calls = [];
      view.measure = function (fl) {
        log = [];
        const x = origM(fl);
        calls.push(log);
        log = null;
        return x;
      };
      ed.collapseAll(true);
      await settle();
      return calls.filter((c) => c.length > 1);
    });
    console.log(JSON.stringify({ est, seed }));
    for (const c of r) console.log("  call:", JSON.stringify(c));
    await ctx.close();
  }
  await browser.close();
})();
