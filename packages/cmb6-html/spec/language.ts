// HTML as the demo page and the fuzzers of @bootstrapworld/cm6-blocks see it (listed in cm6-blocks/spec/languages.ts)
import type { LanguageEntry } from "../../cm6-blocks/spec/language-entry";
import { htmlParser, htmlTable, htmlEs } from "../src";
import { soak } from "./soak";

export const html: LanguageEntry = {
  id: "html",
  name: "HTML",
  parser: htmlParser,
  table: htmlTable,
  spoken: { es: htmlEs },
  draw: { order: 4, times: 61, plus: 29, chance: 1 / 6 },
  soak,
  sample: `<!DOCTYPE html>
<html>
  <head>
    <title>Fruit</title>
  </head>
  <body>
    <!-- the list -->
    <h1 id="top">Fruit &amp; nuts</h1>
    <ul class="food">
      <li>apples</li>
      <li><a href="#pears">pears</a></li>
    </ul>
    <p>Ripe <b>in autumn</b>.</p>
    <img src="fruit.png" alt="a basket">
  </body>
</html>
`,
  constructs: `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <title>Constructs</title>
    <style>p { color: teal }</style>
  </head>
  <body>
    <!-- every kind of thing -->
    <h1 id="top" class='big x' data-n=3 hidden>A &amp; B</h1>
    <p>one <b>two</b> <i>three</i> four</p>
    <ul>
      <li><a href="#top">up</a></li>
      <li><br></li>
    </ul>
    <input disabled value="">
    <svg viewBox="0 0 1 1"><path d="M0 0" /></svg>
    <textarea>a < b</textarea>
    <script>if (a < b) f("</p>");</script>
  </body>
</html>
`,
  steps: {
    start: [
      '<h1 id="a">Title</h1>\n<p class="x">one <b>two</b> three</p>\n<br>',
      "<ul>\n  <li>a</li>\n  <li>b</li>\n</ul>\n<p>done</p>\n",
      "<div>\n  <!-- c -->\n  <img src=x alt>\n  <span></span>\n</div>",
    ],
    snippets: ["<b>x</b>", "<br>", "word", "<p></p>", "<!-- c -->"],
    words: ["<", ">", "/", " ", "\n", "x", "<b>", "</b>", "=", '"', "<!--"],
  },
  fuzz: {
    comments: { line: "<!--", open: "<!--", close: "-->" },
    openers: ["<!--", '<a href="', "<div>", "<ul><li>", "<script>", "<"],
    tokens: [
      "<",
      ">",
      "/",
      "</",
      '"',
      "'",
      "=",
      " ",
      "\n",
      "\n  ",
      "x",
      "<b>x</b>",
      "<br>",
      "<!--",
      "-->",
      "&",
      "&amp;",
      "<script>",
      "</script>",
    ],
  },
};
