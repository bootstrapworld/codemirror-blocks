/* eslint-disable no-console */
// Probe 6: no virtualisation (CodeMirror's private `viewState.printing`, which draws every line) on a medium and a big document:
// time to draw everything, nodes, and the cost of an edit and of collapse-all afterwards, vs virtualised.
const { chromium, webkit } = require("playwright");
const engine = process.argv[2] === "webkit" ? webkit : chromium;
(async () => {
  const browser = await engine.launch();
  for (const lang of ["scheme", "python"]) {
    for (const size of [400, 3000]) {
      for (const printing of [false, true]) {
        const ctx = await browser.newContext({
          viewport: { width: 900, height: 700 },
        });
        const page = await ctx.newPage();
        const warns = [];
        page.on("console", (m) => {
          if (/Measure loop|Viewport failed/.test(m.text()))
            warns.push(m.text());
        });
        await page.goto(`http://127.0.0.1:8181/_v643/index.html?lang=${lang}`);
        await page.waitForFunction(() => window.demo && window.demo.ed);
        const r = await page.evaluate(
          async ([size, printing]) => {
            const frame = () =>
              new Promise((res) => requestAnimationFrame(() => res()));
            const settle = async (n = 10) => {
              for (let i = 0; i < n; i++) await frame();
            };
            const s = window.demo.ed.view.state.doc.toString();
            const per = s.split("\n").length;
            window.demo.show(s.repeat(Math.ceil(size / per)));
            await settle();
            const ed = window.demo.ed,
              view = ed.view;
            const out = {
              lines: view.state.doc.lines,
              roots: ed.roots().length,
            };
            let t = performance.now();
            if (printing) {
              view.viewState.printing = true;
              view.requestMeasure();
            }
            await frame();
            await frame();
            out.drawAllMs = Math.round(performance.now() - t);
            await settle();
            out.drawnRoots = view.contentDOM.querySelectorAll(
              ":scope > .cm-line > .blocks-node"
            ).length;
            out.domNodes = view.contentDOM.querySelectorAll("*").length;
            out.contentHeight = Math.round(view.contentHeight);
            // an edit in the middle: remove a root's text and undo it
            const mid = ed.roots()[Math.floor(ed.roots().length / 2)];
            const times = [];
            for (let i = 0; i < 3; i++) {
              t = performance.now();
              view.dispatch({
                changes: { from: mid.from, to: mid.from, insert: " " },
              });
              await frame();
              await frame();
              times.push(performance.now() - t);
              window.demo.undo();
              await settle(3);
            }
            out.editTwoFramesMs = Math.round(times.sort((a, b) => a - b)[1]);
            t = performance.now();
            ed.collapseAll(true);
            await frame();
            await frame();
            out.collapseTwoFramesMs = Math.round(performance.now() - t);
            await settle();
            out.stats = (({ checks, repairs, gutterSyncs, capped }) => ({
              checks,
              repairs,
              gutterSyncs,
              capped,
            }))(ed.heightStats());
            return out;
          },
          [size, printing]
        );
        console.log(
          JSON.stringify({ lang, size, printing, ...r, warns: warns.length })
        );
        await ctx.close();
      }
    }
  }
  await browser.close();
})();
