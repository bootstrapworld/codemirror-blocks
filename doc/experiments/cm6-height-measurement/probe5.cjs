/* eslint-disable no-console */
// Probe 5: a resize to a narrow window at a high devicePixelRatio with wrapping on: does the oracle's line length follow the width,
// and how long are the lines' heights stale? CodeMirror 6.43.15 vs 6.44.3 (two builds of the same demo).
const { chromium, webkit } = require("playwright");
const engine = process.argv[2] === "webkit" ? webkit : chromium;
(async () => {
  const browser = await engine.launch();
  const rows = [];
  for (const dpr of [1, 2.5, 3.5]) {
    for (const ver of ["643", "6443"]) {
      for (const lang of ["scheme", "python"]) {
        for (const w of [275, 220]) {
          const ctx = await browser.newContext({
            viewport: { width: 1100, height: 700 },
            deviceScaleFactor: dpr,
          });
          const page = await ctx.newPage();
          const warns = [];
          page.on("console", (m) => {
            if (/Measure loop|Viewport failed/.test(m.text()))
              warns.push(m.text());
          });
          const errs = [];
          page.on("pageerror", (e) => errs.push(String(e).slice(0, 120)));
          await page.goto(
            `http://127.0.0.1:8181/_v${ver}/index.html?lang=${lang}`
          );
          await page.waitForFunction(() => window.demo && window.demo.ed);
          await page.evaluate(() => {
            const t = window.demo.ed.view.state.doc.toString();
            window.demo.show(t + "\n" + t + "\n" + t, true, true, {
              lineWrapping: true,
            });
          });
          await page.waitForTimeout(500);
          await page.setViewportSize({ width: w, height: 700 });
          const r = await page.evaluate(async () => {
            const ed = window.demo.ed,
              view = ed.view;
            const frame = () =>
              new Promise((res) => requestAnimationFrame(() => res()));
            const stale = () => {
              let n = 0;
              for (const el of view.contentDOM.querySelectorAll(
                ":scope > .cm-line"
              )) {
                let p;
                try {
                  p = view.posAtDOM(el, 0);
                } catch (_) {
                  continue;
                }
                const b = view.lineBlockAt(p);
                if (
                  b.height &&
                  Math.abs(el.getBoundingClientRect().height - b.height) > 1
                )
                  n++;
              }
              return n;
            };
            const series = [];
            const t0 = performance.now();
            for (let i = 0; i < 60; i++) {
              await frame();
              series.push(stale());
            }
            const o = view.viewState.heightOracle;
            const cw = view.contentDOM.getBoundingClientRect().width;
            return {
              staleFrames: series.filter((x) => x > 0).length,
              lastStaleFrame: series
                .map((x, i) => (x ? i + 1 : 0))
                .reduce((a, b) => Math.max(a, b), 0),
              maxStaleLines: Math.max(...series),
              ms: Math.round(performance.now() - t0),
              oracleLineLength: Math.round(o.lineLength),
              expectedLineLength: Math.round(Math.max(5, cw / o.charWidth)),
              stats: (({
                checks,
                repairs,
                stillStale,
                stillStaleHealed,
                stillStaleNever,
                capped,
                gutterSyncs,
              }) => ({
                checks,
                repairs,
                stillStale,
                stillStaleHealed,
                stillStaleNever,
                capped,
                gutterSyncs,
              }))(ed.heightStats()),
            };
          });
          const row = { dpr, ver, lang, w, ...r, warns: warns.length, errs };
          rows.push(row);
          console.log(JSON.stringify(row));
          await ctx.close();
        }
      }
    }
  }
  await browser.close();
})();
