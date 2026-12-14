/* eslint-disable no-console */
// Probe 7: collapse all / expand all on the big documents, from the middle and the bottom, with each spike switch set:
// measure rounds (max per measure call), give-ups, the first-frames misalignment of the gutter, an undrawn viewport, and whether the
// block at the top of the scroller is still there afterwards.
const { chromium, webkit } = require("playwright");
const engine = process.argv[2] === "webkit" ? webkit : chromium;
const dir = process.env.DEMO || "_vseed";
const configs = ["", "est", "est,seed", "est,seed,anchor"];
(async () => {
  const browser = await engine.launch();
  for (const lang of ["scheme", "javascript", "python"]) {
    for (const cfg of configs) {
      for (const prescroll of [false, true]) {
        const ctx = await browser.newContext({
          viewport: { width: 900, height: 700 },
        });
        await ctx.addInitScript(
          (c) => localStorage.setItem("cmbSpike", c),
          cfg
        );
        const page = await ctx.newPage();
        const warns = [];
        page.on("console", (m) => {
          if (/Measure loop|Viewport failed/.test(m.text()))
            warns.push(m.text());
        });
        const errs = [];
        page.on("pageerror", (e) => errs.push(String(e).slice(0, 140)));
        await page.goto(`http://127.0.0.1:8181/${dir}/index.html?lang=${lang}`);
        await page.waitForFunction(() => window.demo && window.demo.ed);
        await page.evaluate(
          (n) => {
            const t = window.demo.ed.view.state.doc.toString();
            const per = t.split("\n").length;
            window.demo.show(t.repeat(Math.max(1, Math.ceil(n / per))));
          },
          Number(process.env.LINES || 3000)
        );
        await page.waitForTimeout(600);
        const r = await page.evaluate(async (prescroll) => {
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
          if (prescroll) {
            // every root measured once (a user who has read the whole program)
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
          }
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
          // the root whose line is at the top of the scroller, by its document line
          const topRootLine = () => {
            const r = view.scrollDOM.getBoundingClientRect();
            const el = document.elementFromPoint(r.left + 60, r.top + 5);
            const line = el && el.closest && el.closest(".cm-line");
            if (!line) return -1;
            try {
              return view.state.doc.lineAt(view.posAtDOM(line, 0)).number;
            } catch (_) {
              return -2;
            }
          };
          const out = [];
          for (const frac of [0.5, 0.98]) {
            view.scrollDOM.scrollTop = view.scrollDOM.scrollHeight * frac;
            await settle();
            for (const on of [true, false]) {
              const before = topRootLine();
              maxRounds = 0;
              ed.collapseAll(on);
              await frame();
              await frame();
              const m2 = misaligned();
              const u2 = undrawn();
              await settle(20);
              const m = misaligned();
              out.push({
                frac,
                on,
                rounds: maxRounds,
                f2bad: m2.bad,
                f2worst: m2.worst,
                settledBad: m.bad,
                u2,
                u: undrawn(),
                topKept: topRootLine() === before,
                top: [before, topRootLine()],
              });
            }
          }
          return out;
        }, prescroll);
        const sum = (k) =>
          r.reduce((a, x) => a + (typeof x[k] === "boolean" ? +x[k] : x[k]), 0);
        console.log(
          JSON.stringify({
            lines: Number(process.env.LINES || 3000),
            lang,
            cfg: cfg || "none",
            prescroll,
            maxRounds: Math.max(...r.map((x) => x.rounds)),
            rounds: r.map((x) => x.rounds).join(" "),
            f2bad: sum("f2bad"),
            f2worst: Math.max(...r.map((x) => x.f2worst)),
            settledBad: sum("settledBad"),
            undrawnF2: sum("u2"),
            undrawnSettled: sum("u"),
            topKept: sum("topKept") + "/" + r.length,
            warns: warns.length,
            errs,
          })
        );
        await ctx.close();
      }
    }
  }
  await browser.close();
})();
