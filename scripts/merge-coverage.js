/*
 * Add what the browser tests covered (.coverage/e2e/, see packages/cm6-blocks/e2e/fixtures.ts) to jest's coverage and write the sum to
 * .coverage/lcov.info. Which files count is jest's `collectCoverageFrom`: a file that jest's report does not have is left out.
 * Run `npm run coverage` for all of it.
 */
const fs = require("fs");
const path = require("path");
const { createCoverageMap } = require("istanbul-lib-coverage");
const libReport = require("istanbul-lib-report");
const reports = require("istanbul-reports");

const root = path.resolve(__dirname, "..");
const dir = path.resolve(process.argv[2] ?? path.join(root, ".coverage"));
const read = (file) => JSON.parse(fs.readFileSync(file, "utf8"));

const map = createCoverageMap(read(path.join(dir, "coverage-final.json")));
const counted = new Set(map.files());
const e2e = path.join(root, ".coverage/e2e");
const parts = fs.existsSync(e2e) ? fs.readdirSync(e2e) : [];
if (!parts.length) {
  console.error(`No browser coverage in ${e2e}`);
  process.exit(1);
}
for (const part of parts) {
  const data = read(path.join(e2e, part));
  for (const file of Object.keys(data))
    if (!counted.has(file)) delete data[file];
  map.merge(data);
}

const context = libReport.createContext({ dir, coverageMap: map });
reports.create("lcovonly", { projectRoot: root }).execute(context);
reports.create("json-summary").execute(context);
reports.create("text-summary").execute(context);
