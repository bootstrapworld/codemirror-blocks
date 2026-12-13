/* eslint-disable no-console */
// Probe 1: how wrong is CodeMirror's estimate for an undrawn root, and how often does the measure loop give up?
const { chromium, webkit } = require("playwright");
const engine = process.argv[2] === "webkit" ? webkit : chromium;
const port = process.env.PORT || "8181";
(async () => {
  const browser = await engine.launch();
  for (const lang of ["scheme", "javascript", "python"]) {
    for (const wrap of [false, true]) {
      const page = await browser.newPage({
        viewport: { width: 1100, height: 800 },
      });
      const warns = [];
      page.on("console", (m) => {
        if (/Measure loop|Viewport failed/.test(m.text())) warns.push(m.text());
      });
      const errs = [];
      page.on("pageerror", (e) => errs.push(String(e).slice(0, 120)));
      await page.goto(`http://127.0.0.1:${port}/index.html?lang=${lang}`);
      await page.waitForFunction(() => window.demo && window.demo.ed);
      await page.evaluate((wrap) => {
        const d = window.demo;
        d.loadBig();
        d.show(window.demo.ed.view.state.doc.toString(), true, true, {
          lineWrapping: wrap,
        });
      }, wrap);
      await page.waitForTimeout(800);
      const r = await page.evaluate(async () => {
        const ed = window.demo.ed,
          view = ed.view;
        const frame = () =>
          new Promise((res) => requestAnimationFrame(() => setTimeout(res, 0)));
        const lh = view.defaultLineHeight;
        const roots = ed.roots();
        // what CodeMirror holds for each root before anything is scrolled (estimates outside the viewport)
        const before = roots.map((r) => view.lineBlockAt(r.from).height);
        const heightBefore = view.contentHeight;
        // scroll through the whole document so every root is drawn and measured
        const seen = new Map();
        const t0 = performance.now();
        let steps = 0;
        for (
          let y = 0;
          y <= view.scrollDOM.scrollHeight;
          y += view.scrollDOM.clientHeight * 0.8
        ) {
          view.scrollDOM.scrollTop = y;
          await frame();
          await frame();
          steps++;
          for (const el of view.contentDOM.querySelectorAll(
            ":scope > .cm-line"
          )) {
            let pos;
            try {
              pos = view.posAtDOM(el, 0);
            } catch (_) {
              continue;
            }
            seen.set(
              view.state.doc.lineAt(pos).from,
              el.getBoundingClientRect().height
            );
          }
          if (steps > 2000) break;
        }
        const scrollMs = performance.now() - t0;
        const ratios = [];
        let estSum = 0,
          realSum = 0,
          n = 0;
        roots.forEach((r, i) => {
          const from = view.state.doc.lineAt(r.from).from;
          const real = seen.get(from);
          if (real == null) return;
          n++;
          estSum += before[i];
          realSum += real;
          const srcLines =
            view.state.doc.lineAt(r.to).number -
            view.state.doc.lineAt(r.from).number +
            1;
          ratios.push(real / (srcLines * lh));
        });
        ratios.sort((a, b) => a - b);
        const q = (p) => ratios[Math.floor(p * (ratios.length - 1))];
        return {
          lines: view.state.doc.lines,
          roots: roots.length,
          measuredRoots: n,
          lh,
          wrapping: view.lineWrapping,
          estimateMeanPx: +(estSum / n).toFixed(1),
          realMeanPx: +(realSum / n).toFixed(1),
          contentHeightBefore: Math.round(heightBefore),
          contentHeightAfter: Math.round(view.contentHeight),
          realOverSourceLines: {
            p10: q(0.1)?.toFixed(2),
            p50: q(0.5)?.toFixed(2),
            p90: q(0.9)?.toFixed(2),
          },
          scrollSteps: steps,
          scrollMs: Math.round(scrollMs),
          stats: ed.heightStats(),
        };
      });
      // collapse everything at the bottom, then expand
      const c = await page.evaluate(async () => {
        const ed = window.demo.ed;
        const frame = () =>
          new Promise((res) => requestAnimationFrame(() => setTimeout(res, 0)));
        ed.collapseAll(true);
        for (let i = 0; i < 10; i++) await frame();
        ed.collapseAll(false);
        for (let i = 0; i < 10; i++) await frame();
        return ed.heightStats();
      });
      console.log(
        JSON.stringify({
          lang,
          wrap,
          ...r,
          afterCollapse: c,
          warns: warns.length,
          warnKinds: [...new Set(warns)],
          errs,
        })
      );
      await page.close();
    }
  }
  await browser.close();
})();
