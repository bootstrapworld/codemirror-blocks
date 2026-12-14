/* eslint-disable no-console */
const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage();
  await p.goto(
    "http://127.0.0.1:8181/" + (process.argv[2] || "_repro") + "/index.html"
  );
  await p.waitForFunction(() => window.result);
  console.log(JSON.stringify(await p.evaluate(() => window.result)));
  await b.close();
})();
