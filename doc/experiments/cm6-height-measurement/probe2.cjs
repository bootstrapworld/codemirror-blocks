/* eslint-disable no-console */
// Probe 2: estimatedHeight on vs off. Measure rounds, give-ups, first-frame misalignment and drift, after scroll jumps and collapses.
const { chromium, webkit } = require("playwright");
const engine = process.argv[2] === "webkit" ? webkit : chromium;
const port = process.env.PORT || "8181";
const langs = (process.argv[3] || "scheme,javascript,python").split(",");
const wrapArg = process.argv[4] === "wrap";
(async () => {
  const browser = await engine.launch();
  for (const lang of langs) {
    for (const est of [true, false]) {
      const ctx = await browser.newContext({
        viewport: { width: 900, height: 700 },
      });
      await ctx.addInitScript(
        (on) => localStorage.setItem("cmbSpike", on ? "est" : ""),
        est
      );
      const page = await ctx.newPage();
      const warns = [];
      page.on("console", (m) => {
        if (/Measure loop|Viewport failed/.test(m.text())) warns.push(m.text());
      });
      const errs = [];
      page.on("pageerror", (e) => errs.push(String(e).slice(0, 140)));
      await page.goto(`http://127.0.0.1:${port}/index.html?lang=${lang}`);
      await page.waitForFunction(() => window.demo && window.demo.ed);
      await page.evaluate((wrap) => {
        const d = window.demo;
        d.loadBig();
        d.show(window.demo.ed.view.state.doc.toString(), true, true, {
          lineWrapping: wrap,
        });
      }, wrapArg);
      await page.waitForTimeout(600);
      const r = await page.evaluate(async () => {
        const ed = window.demo.ed,
          view = ed.view;
        const frame = () =>
          new Promise((res) => requestAnimationFrame(() => res()));
        const settle = async (n = 12) => {
          for (let i = 0; i < n; i++) await frame();
        };
        // count measure rounds per EditorView.measure call
        const vs = view.viewState;
        let rounds = 0;
        const origVM = vs.measure.bind(vs);
        vs.measure = function () {
          rounds++;
          return origVM();
        };
        const roundHist = {};
        const origM = view.measure.bind(view);
        view.measure = function (f) {
          rounds = 0;
          const x = origM(f);
          roundHist[rounds] = (roundHist[rounds] || 0) + 1;
          return x;
        };
        // misalignment of the gutter: numbers whose element top differs from their line's top by more than 2 px
        const misaligned = () => {
          let bad = 0,
            worst = 0;
          for (const e of view.dom.querySelectorAll(
            ".cm-lineNumbers .cm-gutterElement"
          )) {
            const n = Number(e.textContent);
            if (!(n >= 1 && n <= view.state.doc.lines) || !e.offsetHeight)
              continue;
            const dom = view.domAtPos(view.state.doc.line(n).from);
            const node =
              dom.node.nodeType === 3 ? dom.node.parentElement : dom.node;
            const line = node && node.closest && node.closest(".cm-line");
            if (!line) continue;
            const d = Math.abs(
              e.getBoundingClientRect().top - line.getBoundingClientRect().top
            );
            if (d > 2) {
              bad++;
              worst = Math.max(worst, d);
            }
          }
          return { bad, worst: Math.round(worst) };
        };
        const undrawn = () => {
          const vp = view.viewport;
          let any = false;
          for (const el of view.contentDOM.querySelectorAll(
            ":scope > .cm-line"
          )) {
            let p;
            try {
              p = view.posAtDOM(el, 0);
            } catch (_) {
              continue;
            }
            any = true;
            if (p >= vp.from && p <= vp.to) return false;
          }
          return any;
        };
        const topLine = () =>
          view.state.doc.lineAt(
            view.lineBlockAtHeight(view.scrollDOM.scrollTop).from
          ).number;
        const out = {
          jumps: 0,
          firstFrameBad: 0,
          firstFrameWorst: 0,
          secondFrameBad: 0,
          settledBad: 0,
          undrawnFrame1: 0,
          undrawnSettled: 0,
          topLineDrift: 0,
          scrollTopDriftPx: 0,
          contentH0: Math.round(view.contentHeight),
        };
        const st0 = { ...ed.heightStats() };
        let seed = 12345;
        const rnd = () => {
          seed = (seed * 1103515245 + 12345) & 0x7fffffff;
          return seed / 0x7fffffff;
        };
        const t0 = performance.now();
        for (let i = 0; i < 40; i++) {
          const y = Math.floor(rnd() * view.scrollDOM.scrollHeight);
          view.scrollDOM.scrollTop = y;
          await frame();
          await frame();
          const m1 = misaligned();
          const u1 = undrawn();
          const tl1 = topLine();
          const sy1 = view.scrollDOM.scrollTop;
          await frame();
          const m2 = misaligned();
          await settle();
          const m3 = misaligned();
          const u3 = undrawn();
          out.jumps++;
          if (m1.bad) out.firstFrameBad++;
          out.firstFrameWorst = Math.max(out.firstFrameWorst, m1.worst);
          if (m2.bad) out.secondFrameBad++;
          if (m3.bad) out.settledBad++;
          if (u1) out.undrawnFrame1++;
          if (u3) out.undrawnSettled++;
          out.topLineDrift += Math.abs(topLine() - tl1);
          out.scrollTopDriftPx += Math.abs(view.scrollDOM.scrollTop - sy1);
        }
        out.scrollTopDriftPx = Math.round(out.scrollTopDriftPx);
        out.jumpMs = Math.round(performance.now() - t0);
        // collapse all / expand all from the middle and from the bottom
        const coll = [];
        for (const frac of [0.5, 0.98]) {
          view.scrollDOM.scrollTop = view.scrollDOM.scrollHeight * frac;
          await settle();
          for (const on of [true, false]) {
            const tc = performance.now();
            ed.collapseAll(on);
            await frame();
            await frame();
            const m1 = misaligned();
            const u1 = undrawn();
            await settle(20);
            const m3 = misaligned();
            const u3 = undrawn();
            coll.push({
              frac,
              on,
              ms: Math.round(performance.now() - tc),
              f1bad: m1.bad,
              f1worst: m1.worst,
              settledBad: m3.bad,
              u1,
              u3,
            });
          }
        }
        out.collapse = coll;
        const st1 = ed.heightStats();
        out.stats = {};
        for (const k of [
          "checks",
          "staleTrue",
          "repairs",
          "gutterSyncs",
          "gapFixes",
          "capped",
          "stillStale",
          "remeasures",
        ])
          out.stats[k] = st1[k] - st0[k];
        out.roundHist = roundHist;
        out.contentH1 = Math.round(view.contentHeight);
        return out;
      });
      console.log(
        JSON.stringify({
          engine: process.argv[2] || "chromium",
          lang,
          wrap: wrapArg,
          est,
          ...r,
          warns: warns.length,
          errs,
        })
      );
      await ctx.close();
    }
  }
  await browser.close();
})();
