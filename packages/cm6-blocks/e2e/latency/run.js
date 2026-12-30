/* eslint-disable no-console */
// How long a person waits for the editor: real input events in a real browser, timed to the frame that shows the result (page.ts).
//   node e2e/latency/run.js --langs scheme,python --docs 50,300,2000,10000,deep,list --cpu 1,4 --browser chromium --out file.jsonl
// More: --only action,action  --reps 10  --port 8185  --profile (a CPU profile of each action, its top functions in the output)
const fs = require("fs");
const http = require("http");
const os = require("os");
const path = require("path");
const esbuild = require("esbuild");
const playwright = require("@playwright/test");
const { program, deep, longList } = require("./programs");

const args = {};
for (let i = 2; i < process.argv.length; i++)
  if (process.argv[i].startsWith("--")) {
    const v = process.argv[i + 1];
    args[process.argv[i].slice(2)] = v && !v.startsWith("--") ? v : true;
  }
const list = (name, or) => String(args[name] ?? or).split(",");
const LANGS = list("langs", "scheme,python,javascript,pyret");
const DOCS = list("docs", "50,300,2000,10000,deep,list");
const CPUS = list("cpu", "1").map(Number);
const BROWSER = args.browser ?? "chromium";
const REPS = Number(args.reps ?? 10);
const PORT = Number(args.port ?? 8185);
const ONLY = args.only ? new Set(list("only")) : null;
const ROOT = path.join(__dirname, "../..");
const OUT = path.resolve(
  args.out ?? path.join(__dirname, "../out/latency.jsonl")
);
// (--pages dir: pages that were built before, to compare two versions of the editor in turn; --build: only build them, there)
const BUILD = path.resolve(
  args.pages ?? path.join(__dirname, "../out/latency-page")
);

function build() {
  fs.mkdirSync(BUILD, { recursive: true });
  for (const l of LANGS)
    esbuild.buildSync({
      stdin: {
        contents: `import { ${l} } from "../cmb6-${l}/spec/language"; import { start } from "./e2e/latency/page"; start(${l});`,
        resolveDir: ROOT,
        loader: "ts",
      },
      bundle: true,
      format: "iife",
      minify: !args.profile,
      loader: { ".css": "text" },
      outfile: path.join(BUILD, `${l}.js`),
    });
  fs.copyFileSync(
    path.join(__dirname, "page.html"),
    path.join(BUILD, "page.html")
  );
}
const serve = () =>
  http
    .createServer((req, res) => {
      const js = req.url.endsWith(".js");
      res.writeHead(200, {
        "content-type": js ? "text/javascript" : "text/html",
      });
      fs.createReadStream(
        path.join(BUILD, js ? path.basename(req.url) : "page.html")
      ).pipe(res);
    })
    .listen(PORT, "127.0.0.1");

const pct = (a, p) => {
  const s = [...a].sort((x, y) => x - y);
  return s.length
    ? +s[Math.min(s.length - 1, Math.ceil(p * s.length) - 1)].toFixed(1)
    : null;
};
const spread = (a) => ({ p50: pct(a, 0.5), p95: pct(a, 0.95), max: pct(a, 1) });

/** in the page: scroll to the middle of the program and choose blocks there: a number, and a block that can be taken out of its list */
function choose() {
  const ed = window.lat.ed();
  const { view } = ed;
  const box = view.scrollDOM.getBoundingClientRect();
  const far = (el) => {
    const r = el.getBoundingClientRect();
    if (
      r.top < box.top + 5 ||
      r.bottom > box.bottom - 5 ||
      r.left < box.left + 45 ||
      r.left > box.right - 40 ||
      !r.width
    )
      return Infinity;
    return (
      Math.abs(r.top - (box.top + box.bottom) / 2) +
      Math.abs(r.left - box.left) / 50
    );
  };
  let leaf = null,
    word = null,
    item = null;
  let a = Infinity,
    w = Infinity,
    b = Infinity;
  for (const el of view.contentDOM.querySelectorAll(".blocks-node")) {
    const n = ed.renderer.nodeOf(el);
    if (!n) continue;
    const slot = ed.slotOfNode(n);
    const d = far(el);
    if (!n.slots.length && /^\d+$/.test(el.textContent) && d < a)
      [a, leaf] = [d, n];
    if (!n.slots.length && /^\w+$/.test(el.textContent) && d < w)
      [w, word] = [d, n];
    if (
      n.slots.length &&
      slot &&
      slot.kind === "list" &&
      ed.parentOfNode(n)?.kind !== "program" &&
      d < b
    )
      [b, item] = [d, n];
  }
  // (a program with no number in view: any word)
  leaf = leaf ?? word;
  item = item ?? leaf;
  return { leaf: leaf && leaf.id, item: item && item.id };
}

async function measure(browser, lang, doc, cpu, write) {
  const context = await browser.newContext({
    viewport: { width: 1100, height: 800 },
  });
  if (BROWSER === "chromium")
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e).slice(0, 200)));
  page.setDefaultTimeout(40000);
  const cdp = BROWSER === "chromium" ? await context.newCDPSession(page) : null;
  if (cdp) await cdp.send("Performance.enable");
  if (cdp && args.profile) {
    await cdp.send("Profiler.enable");
    await cdp.send("Profiler.setSamplingInterval", { interval: 200 });
  }
  const slow = async (on) =>
    cdp &&
    cpu > 1 &&
    cdp.send("Emulation.setCPUThrottlingRate", { rate: on ? cpu : 1 });
  const want = (name) => !ONLY || ONLY.has(name);
  const frame = () =>
    page.evaluate(
      () => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 25)))
    );
  const metrics = async () => {
    if (!cdp) return null;
    const m = Object.fromEntries(
      (await cdp.send("Performance.getMetrics")).metrics.map((x) => [
        x.name,
        x.value * 1000,
      ])
    );
    return {
      task: m.TaskDuration,
      script: m.ScriptDuration,
      layout: m.LayoutDuration,
      style: m.RecalcStyleDuration,
    };
  };
  const diff = (a, b) =>
    a && Object.fromEntries(Object.keys(a).map((k) => [k, b[k] - a[k]]));

  const samples = new Map();
  const add = (name, s) =>
    samples.has(name) ? samples.get(name).push(s) : samples.set(name, [s]);
  const tops = new Map();
  const words = () =>
    page.evaluate(() => window.lat.ed().view.state.doc.toString());
  /** do `act`, which makes one trusted event of `type`, and time it */
  async function time(name, type, act) {
    if (!want(name)) return act();
    await page.evaluate((t) => window.lat.arm(t), type);
    const a = await metrics();
    const was = await words();
    if (args.profile) await cdp.send("Profiler.start");
    await act();
    const r = await page.evaluate(() => window.lat.result);
    if (args.profile) {
      const { profile } = await cdp.send("Profiler.stop");
      const t = tops.get(name) ?? tops.set(name, new Map()).get(name);
      count(profile, t);
    }
    add(name, {
      ...r,
      cpu: diff(a, await metrics()),
      wrote: (await words()) !== was,
    });
  }
  const press = (name, key) =>
    time(name, "keydown", () => page.keyboard.press(key));
  /** the same event with the wait for its result, but not timed */
  const quietly = async (f) => (await f(), await frame(), await frame());
  const focus = (id) =>
    page.evaluate((id) => {
      const ed = window.lat.ed();
      ed.clearSelection();
      ed.focusNode(ed.doc.byId.get(id));
    }, id);
  const boxOf = (id) =>
    page.evaluate((id) => {
      const ed = window.lat.ed();
      const n = ed.doc.byId.get(id);
      if (!n) return null;
      const r = ed.renderer.element(n).getBoundingClientRect();
      return { x: r.left, y: r.top, w: r.width, h: r.height };
    }, id);
  const middle = async () => {
    await page.evaluate(() => {
      const { view } = window.lat.ed();
      const E = view.constructor;
      view.dispatch({
        effects: E.scrollIntoView(Math.floor(view.state.doc.length / 2), {
          y: "center",
        }),
      });
    });
    await frame();
    await frame();
    await frame();
  };

  // 1. first load: from the navigation to the painted program (the page makes the editor as soon as its script has run)
  let text = "";
  for (let i = 0; i < (want("load") ? 5 : 1); i++) {
    await slow(false);
    await page.goto(`http://127.0.0.1:${PORT}/${lang}`);
    await page.waitForFunction(() => window.lat);
    if (!text) {
      const sample = await page.evaluate(() => window.lat.constructs);
      text =
        doc === "deep"
          ? deep(lang, 40)
          : doc === "list"
            ? longList(lang, 1000)
            : program(lang, Number(doc), sample);
    }
    await slow(true);
    const before = await metrics();
    const r = await page.evaluate(async (t) => {
      const after = () =>
        new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
      const a = performance.now();
      window.lat.open(t);
      const made = performance.now() - a;
      await after();
      const first = performance.now() - a;
      let changed = false;
      let settled = first;
      const o = new MutationObserver(() => (changed = true));
      o.observe(document, {
        subtree: true,
        childList: true,
        attributes: true,
        characterData: true,
      });
      while (performance.now() - a - settled < 300) {
        await after();
        if (changed) settled = performance.now() - a;
        changed = false;
      }
      o.disconnect();
      return { made, first, settled, frames: [] };
    }, text);
    add("load", { ...r, cpu: diff(before, await metrics()) });
  }
  const info = await page.evaluate(() => {
    const ed = window.lat.ed();
    let nodes = 0;
    const w = (n) => (nodes++, n.slots.forEach((s) => s.nodes.forEach(w)));
    ed.roots().forEach(w);
    return {
      lines: ed.view.state.doc.lines,
      chars: ed.view.state.doc.length,
      roots: ed.roots().length,
      nodes,
      errors: ed.errorCount(),
    };
  });

  const settle = async (name, f) => {
    try {
      await f();
    } catch (e) {
      errors.push(`${name}: ${String(e.message ?? e).slice(0, 160)}`);
      await page.keyboard.press("Escape").catch(() => {});
    }
  };
  const reset = async (mode = "blocks", second) => {
    await page.evaluate(
      ([t, m, s]) => void window.lat.open(t, m, s),
      [text, mode, second]
    );
    await middle();
  };
  const group = async (names, f) =>
    names.some(want) ? settle(names[0], f) : undefined;
  const MOD = "ControlOrMeta+";

  await group(["arrow"], async () => {
    await reset();
    await focus((await page.evaluate(choose)).leaf);
    await frame();
    for (let i = 0; i < REPS * 2; i++)
      await press("arrow", i < REPS ? "ArrowDown" : "ArrowUp");
  });
  await group(
    ["select", "delete", "undo", "redo", "cut", "paste"],
    async () => {
      await reset();
      for (let i = 0; i < REPS; i++) {
        const { item } = await page.evaluate(choose);
        await focus(item);
        await frame();
        await press("select", "Space");
        await press("delete", "Delete");
        await press("undo", MOD + "z");
        await press("redo", MOD + "Shift+z");
        await quietly(() => page.keyboard.press(MOD + "z"));
        await focus((await page.evaluate(choose)).item);
        await quietly(() => page.keyboard.press("Space"));
        await press("cut", MOD + "x");
        await press("paste", MOD + "v");
        await quietly(() => page.keyboard.press(MOD + "z"));
        await quietly(() => page.keyboard.press(MOD + "z"));
      }
    }
  );
  await group(["openBox", "boxChar", "boxCommit"], async () => {
    await reset();
    for (let i = 0; i < REPS; i++) {
      const at = await boxOf((await page.evaluate(choose)).leaf);
      await time("openBox", "pointerdown", () =>
        page.mouse.click(at.x + at.w / 2, at.y + at.h / 2)
      );
      await press("boxChar", "1");
      await press("boxChar", "2");
      await press("boxCommit", "Enter");
      await quietly(() => page.keyboard.press(MOD + "z"));
    }
  });
  await group(["topChar", "topBoxChar", "topCommit"], async () => {
    await reset();
    for (let i = 0; i < REPS; i++) {
      // (the caret on the blank line nearest to the middle of the program)
      await page.evaluate(() => {
        const { view } = window.lat.ed();
        const { doc } = view.state;
        let n = doc.lineAt(doc.length / 2).number;
        while (n < doc.lines && doc.line(n).length) n++;
        view.dispatch({
          selection: { anchor: doc.line(n).from },
          scrollIntoView: true,
        });
        view.contentDOM.focus();
      });
      await frame();
      await press("topChar", "4");
      await press("topBoxChar", "2");
      await press("topCommit", "Enter");
      await quietly(() => page.keyboard.press(MOD + "z"));
      await quietly(() => page.keyboard.press("Escape"));
    }
  });
  await group(["dragStart", "dragMove", "drop"], async () => {
    await reset();
    for (let i = 0; i < Math.ceil(REPS / 2); i++) {
      const at = await boxOf((await page.evaluate(choose)).item);
      const x = at.x + 4,
        y = at.y + 4;
      await page.mouse.move(x, y);
      await page.mouse.down();
      await time("dragStart", "pointermove", () =>
        page.mouse.move(x + 8, y + 6)
      );
      await page.evaluate(() => window.lat.startFrames());
      const a = await metrics();
      for (let k = 1; k <= 60; k++)
        await page.mouse.move(x + 8 + 3 * k, y + 6 + 120 * Math.sin(k / 8));
      const frames = await page.evaluate(() => window.lat.stopFrames());
      if (want("dragMove"))
        add("dragMove", {
          frames: frames.slice(1).map((f) => f.ms),
          cpu: diff(a, await metrics()),
          moves: 60,
        });
      // let go over a gap that takes the block (the first one above the middle), as a person who found one
      const gap = await page.evaluate(
        (item) => {
          const ed = window.lat.ed();
          const box = ed.view.scrollDOM.getBoundingClientRect();
          const src = ed.renderer.elementOf(item);
          for (const g of ed.view.contentDOM.querySelectorAll(".blocks-gap")) {
            const r = g.getBoundingClientRect();
            if (
              src?.contains(g) ||
              r.top < box.top + 60 ||
              r.bottom > box.bottom - 60 ||
              r.right > box.right ||
              !r.width
            )
              continue;
            return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
          }
          return null;
        },
        (await page.evaluate(choose)).item
      );
      if (gap) await page.mouse.move(gap.x, gap.y, { steps: 3 });
      await time("drop", "pointerup", () => page.mouse.up());
      await quietly(() => page.keyboard.press(MOD + "z"));
    }
  });
  await group(["fold", "unfold", "collapseAll", "expandAll"], async () => {
    await reset();
    for (let i = 0; i < Math.ceil(REPS / 2); i++) {
      await focus((await page.evaluate(choose)).item);
      await frame();
      await press("fold", "ArrowLeft");
      await press("unfold", "ArrowRight");
      await press("collapseAll", "Shift+ArrowLeft");
      await press("expandAll", "Shift+ArrowRight");
      await middle();
    }
  });
  await group(["searchOpen", "searchChar", "searchNext"], async () => {
    await reset();
    await focus((await page.evaluate(choose)).item);
    await press("searchOpen", "F3");
    for (const c of "10") await press("searchChar", c);
    await press("searchGo", "Enter");
    for (let i = 0; i < REPS; i++) await press("searchNext", "PageDown");
  });
  await group(["selectAll"], async () => {
    await reset();
    for (let i = 0; i < Math.ceil(REPS / 2); i++) {
      await focus((await page.evaluate(choose)).leaf);
      await press("selectAll", MOD + "a");
      await quietly(() => page.keyboard.press("Escape"));
    }
  });
  const scroll = async (name) => {
    if (!want(name)) return;
    await page.evaluate(() => (window.lat.ed().view.scrollDOM.scrollTop = 0));
    await frame();
    await frame();
    await page.mouse.move(500, 400);
    await page.evaluate(() => window.lat.startFrames());
    const a = await metrics();
    // (a fast flick: 300 px for each frame, about 18,000 px a second)
    for (let k = 0; k < 120; k++) await page.mouse.wheel(0, 300);
    await frame();
    const frames = await page.evaluate(() => window.lat.stopFrames());
    add(name, {
      frames: frames.slice(1).map((f) => f.ms),
      blank: frames.filter((f) => f.blank).length,
      cpu: diff(a, await metrics()),
      moves: 120,
    });
  };
  await group(["scroll"], async () => (await reset(), await scroll("scroll")));
  await group(["toText", "toBlocks"], async () => {
    await reset();
    for (let i = 0; i < Math.ceil(REPS / 2); i++) {
      await time("toText", "click", () => page.click("#a .blocks-toggle-btn"));
      await time("toBlocks", "click", () =>
        page.click("#a .blocks-toggle-btn")
      );
    }
  });
  for (const mode of ["structured", "text"]) {
    const c = `${mode}Char`,
      a = `${mode}Arrow`;
    await group([c, a, `${mode}Scroll`], async () => {
      await reset(mode);
      await page.evaluate(() => {
        const { view } = window.lat.ed();
        const { doc } = view.state;
        const at = doc.toString().indexOf("10", doc.length / 2 - 60);
        view.dispatch({
          selection: { anchor: at < 0 ? Math.floor(doc.length / 2) : at + 1 },
          scrollIntoView: true,
        });
        view.focus();
      });
      await frame();
      for (let i = 0; i < REPS; i++) await press(c, "7");
      for (let i = 0; i < REPS; i++)
        await press(a, i % 2 ? "ArrowLeft" : "ArrowDown");
      await scroll(`${mode}Scroll`);
    });
  }
  // two views: a character in the text beside the blocks, and a box written with blocks on both sides
  await group(["twoChar", "twoCommit"], async () => {
    await reset("text", "blocks");
    await page.evaluate(() => {
      const { view } = window.lat.ed();
      const { doc } = view.state;
      const at = doc.toString().indexOf("10", doc.length / 2 - 60);
      view.dispatch({
        selection: { anchor: at < 0 ? Math.floor(doc.length / 2) : at + 1 },
      });
      const other = window.lat.second().view;
      other.dispatch({
        effects: other.constructor.scrollIntoView(
          at < 0 ? Math.floor(doc.length / 2) : at,
          { y: "center" }
        ),
      });
      view.focus();
    });
    await frame();
    await frame();
    for (let i = 0; i < REPS; i++) await press("twoChar", "7");
    await reset("blocks", "blocks");
    for (let i = 0; i < REPS; i++) {
      const at = await boxOf((await page.evaluate(choose)).leaf);
      await quietly(() => page.mouse.click(at.x + at.w / 2, at.y + at.h / 2));
      await page.waitForSelector("#a .blocks-edit:focus", { timeout: 5000 });
      await quietly(() => page.keyboard.press("1"));
      await press("twoCommit", "Enter");
      await quietly(() => page.keyboard.press(MOD + "z"));
    }
  });

  for (const [action, all] of samples) {
    const row = {
      browser: BROWSER,
      cpu,
      lang,
      doc,
      ...info,
      action,
      n: all.length,
      load: +os.loadavg()[0].toFixed(1),
    };
    if (all[0].first !== undefined) {
      row.first = spread(all.map((s) => s.first));
      row.settled = spread(all.map((s) => s.settled));
      if (all[0].made !== undefined) row.made = spread(all.map((s) => s.made));
    }
    const f = all.flatMap((s) =>
      s.frames.slice(all[0].first === undefined ? 0 : 1)
    );
    if (f.length)
      row.frames = {
        n: f.length,
        ...spread(f),
        late: f.filter((x) => x > 25).length,
      };
    if (all[0].wrote !== undefined)
      row.wrote = all.filter((s) => s.wrote).length;
    if (all[0].blank !== undefined) row.blank = all[0].blank;
    if (all[0].cpu)
      row.cpuMs = Object.fromEntries(
        Object.keys(all[0].cpu).map((k) => [
          k,
          +(
            pct(
              all.map((s) => s.cpu[k]),
              0.5
            ) / (all[0].moves ?? 1)
          ).toFixed(2),
        ])
      );
    if (tops.has(action)) row.top = top(tops.get(action), all.length);
    write(row);
  }
  if (errors.length)
    write({ browser: BROWSER, cpu, lang, doc, errors: [...new Set(errors)] });
  await Promise.race([
    context.close(),
    new Promise((r) => setTimeout(r, 5000)),
  ]);
}

/** add a CPU profile to `t`: function -> [self, with what it calls] in ms */
function count(profile, t) {
  const byId = new Map(profile.nodes.map((n) => [n.id, n]));
  const parent = new Map();
  for (const n of profile.nodes)
    for (const c of n.children ?? []) parent.set(c, n.id);
  profile.samples.forEach((id, i) => {
    const ms = (profile.timeDeltas[i] ?? 0) / 1000;
    const seen = new Set();
    for (let x = id; x !== undefined; x = parent.get(x)) {
      const { functionName, lineNumber } = byId.get(x).callFrame;
      const key = `${functionName || "(anon)"}:${lineNumber}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const e = t.get(key) ?? t.set(key, [0, 0]).get(key);
      if (x === id) e[0] += ms;
      e[1] += ms;
    }
  });
}
const top = (t, n) => {
  const by = (k) =>
    [...t]
      .filter(([f]) => !/^\((idle|root|program)\)/.test(f))
      .sort((a, b) => b[1][k] - a[1][k])
      .slice(0, k ? 45 : 14)
      .map(([f, v]) => `${(v[k] / n).toFixed(1)} ${f}`);
  return { self: by(0), total: by(1) };
};

(async () => {
  if (args.build || !args.pages) build();
  if (args.build) process.exit(0);
  for (const l of LANGS)
    if (!fs.existsSync(path.join(BUILD, `${l}.js`)))
      throw `no page for ${l} in ${BUILD}: build it first, with --build --pages ${BUILD}`;
  const server = serve();
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  const write = (row) => fs.appendFileSync(OUT, JSON.stringify(row) + "\n");
  // (Chromium's own headless mode: the drawing is that of the browser with a window, not of the old headless shell)
  const browser = await playwright[BROWSER].launch(
    BROWSER === "chromium" ? { channel: "chromium" } : {}
  );
  for (const cpu of CPUS)
    for (const lang of LANGS)
      for (const doc of DOCS) {
        const t = Date.now();
        await measure(browser, lang, doc, cpu, write);
        console.log(
          new Date().toISOString().slice(11, 19),
          BROWSER,
          `cpu ${cpu}x`,
          lang,
          doc,
          `${Math.round((Date.now() - t) / 1000)} s`,
          "load",
          os.loadavg()[0].toFixed(1)
        );
      }
  await Promise.race([
    browser.close(),
    new Promise((r) => setTimeout(r, 5000)),
  ]);
  server.close();
  process.exit(0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
