/* eslint-disable no-console */
// A table of what run.js measured: node e2e/latency/show.js file.jsonl [filter=value ...]
const fs = require("fs");
const [file, ...where] = process.argv.slice(2);
const cond = where.map((w) => w.split("="));
const r = (x) => (x == null ? "" : String(Math.round(x)));
for (const l of fs.readFileSync(file, "utf8").trim().split("\n")) {
  const o = JSON.parse(l);
  if (!cond.every(([k, v]) => v.split(",").includes(String(o[k])))) continue;
  if (o.errors && !o.action) {
    console.log(
      o.browser,
      o.cpu + "x",
      o.lang,
      o.doc,
      "ERRORS",
      o.errors.join(" | ")
    );
    continue;
  }
  const c = o.cpuMs;
  console.log(
    [
      o.browser.slice(0, 2),
      o.cpu + "x",
      o.lang.padEnd(10),
      o.doc.padEnd(6),
      o.action.padEnd(15),
      o.first
        ? `first ${r(o.first.p50)}/${r(o.first.p95)}`.padEnd(16) +
          `settled ${r(o.settled.p50)}/${r(o.settled.p95)}`.padEnd(20)
        : "".padEnd(36),
      (o.frames
        ? `frames ${r(o.frames.p50)}/${r(o.frames.p95)}/${r(o.frames.max)} late ${o.frames.late}/${o.frames.n}`
        : ""
      ).padEnd(34),
      o.blank !== undefined ? `blank ${o.blank}` : "",
      o.wrote !== undefined ? `wrote ${o.wrote}/${o.n}` : "",
      // (only Chromium tells)
      c ? `cpu ${c.task} (js ${c.script} lay ${c.layout} sty ${c.style})` : "",
      `load ${o.load}`,
    ].join(" ")
  );
}
