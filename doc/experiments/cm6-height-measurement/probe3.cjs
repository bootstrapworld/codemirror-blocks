/* eslint-disable no-console */
// Probe 3: what a "refresh" re-measure (our repair, and CodeMirror's own on a zoom) does to heights outside the viewport; estimate on/off.
// Also: measure rounds per collapse-all, and a doc-change edit far away.
const { chromium, webkit } = require("playwright");
const engine = process.argv[2] === "webkit" ? webkit : chromium;
const port = process.env.PORT || "8181";
(async () => {
  const browser = await engine.launch();
  for (const lang of ["scheme", "python"]) {
    for (const [est, seed] of [
      [false, false],
      [true, false],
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
      const warns = [];
      page.on("console", (m) => {
        if (/Measure loop|Viewport failed/.test(m.text())) warns.push(m.text());
      });
      await page.goto(`http://127.0.0.1:${port}/index.html?lang=${lang}`);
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
        const vs = view.viewState;
        let rounds = 0,
          maxRounds = 0;
        const origVM = vs.measure.bind(vs);
        vs.measure = function () {
          rounds++;
          return origVM();
        };
        const origM = view.measure.bind(view);
        view.measure = function (f) {
          rounds = 0;
          const x = origM(f);
          maxRounds = Math.max(maxRounds, rounds);
          return x;
        };
        // scroll through so that every root is measured once
        for (
          let y = 0;
          y <= view.scrollDOM.scrollHeight;
          y += view.scrollDOM.clientHeight * 0.9
        ) {
          view.scrollDOM.scrollTop = y;
          await frame();
          await frame();
        }
        await settle();
        const out = {};
        out.allMeasuredH = Math.round(view.contentHeight);
        view.scrollDOM.scrollTop = view.scrollDOM.scrollHeight / 2;
        await settle();
        const topBefore = view.lineBlockAtHeight(view.scrollDOM.scrollTop).from;
        out.midScrollTop = Math.round(view.scrollDOM.scrollTop);
        // a refresh, as runGutterCheck's repair makes
        maxRounds = 0;
        vs.mustMeasureContent = "refresh";
        view.requestMeasure();
        await frame();
        await frame();
        out.afterRefreshH = Math.round(view.contentHeight);
        out.afterRefreshScrollTop = Math.round(view.scrollDOM.scrollTop);
        out.topLineKept =
          view.lineBlockAtHeight(view.scrollDOM.scrollTop).from === topBefore;
        out.refreshMaxRounds = maxRounds;
        await settle();
        // collapse all in the middle
        maxRounds = 0;
        ed.collapseAll(true);
        await settle();
        out.collapseMaxRounds = maxRounds;
        out.collapsedH = Math.round(view.contentHeight);
        // real collapsed height: scroll through again
        for (
          let y = 0;
          y <= view.scrollDOM.scrollHeight;
          y += view.scrollDOM.clientHeight * 0.9
        ) {
          view.scrollDOM.scrollTop = y;
          await frame();
          await frame();
        }
        await settle();
        out.collapsedAllMeasuredH = Math.round(view.contentHeight);
        maxRounds = 0;
        ed.collapseAll(false);
        await settle();
        out.expandMaxRounds = maxRounds;
        out.expandedH = Math.round(view.contentHeight);
        return out;
      });
      console.log(
        JSON.stringify({
          engine: process.argv[2] || "chromium",
          lang,
          est,
          seed,
          ...r,
          warns: warns.length,
        })
      );
      await ctx.close();
    }
  }
  await browser.close();
})();
