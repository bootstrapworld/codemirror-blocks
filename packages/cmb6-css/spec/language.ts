// CSS as the demo page and the fuzzers of @bootstrapworld/cm6-blocks see it (listed in cm6-blocks/spec/languages.ts)
import type { LanguageEntry } from "../../cm6-blocks/spec/language-entry";
import { cssParser, cssTable, cssEs } from "../src";
import { soak } from "./soak";

export const css: LanguageEntry = {
  id: "css",
  name: "CSS",
  parser: cssParser,
  table: cssTable,
  spoken: { es: cssEs },
  draw: { order: 2, times: 97, plus: 41, chance: 0.16 },
  soak,
  sample: `/* the page's theme */
@import "fonts.css";
:root {
  --accent: #3366cc;
  --gap: 8px;
}
body {
  margin: 0 auto;
  max-width: 40em;
  font-family: Helvetica, sans-serif;
}
nav > a:hover, .card h2 {
  color: var(--accent) !important;
  width: calc(100% - var(--gap));
  transition: color 0.2s ease, width 1s;
}
@media screen and (max-width: 600px) {
  body {
    font-size: 14px;
  }
}
@keyframes fade {
  from { opacity: 0; }
  50% { opacity: 0.5; }
  to { opacity: 1; }
}
`,
  constructs: `/* a small style sheet with comments */
@import url("fonts.css") screen;
:root {
  --accent: #3366cc;
  --gap: 8px;
}
html, body {
  margin: 0 auto !important;
  font: 14px/1.5 "Open Sans", sans-serif;
}
nav > a:hover, .card h2::after {
  color: var(--accent, black);
  width: calc((100% - var(--gap)) / 2);
  transition: color 0.2s ease, width 1s;
  content: "x";
}
@media screen and (max-width: 600px) {
  body {
    font-size: 12px;
  }
  .card {
    &:focus {
      outline: none;
    }
    background: linear-gradient(to right, red 10%, blue);
  }
}
@keyframes fade {
  from { opacity: 0; }
  50%, 75% { opacity: 0.5; }
  to { opacity: 1; transform: translate(10px, 0) rotate(45deg); }
}
@font-face {
  font-family: "A";
  src: url(a.woff) format("woff");
}
@supports (display: grid) {
  main { display: grid; }
}
`,
  steps: {
    start: [
      "a {\n  color: red;\n  margin: 0 auto;\n}\n.box > p:hover {\n  width: calc(100% - 10px);\n}\nh1 {}",
      "@media screen {\n  nav, main {\n    transition: opacity 1s, color 2s;\n  }\n}\n:root { --gap: 4px }",
      "@keyframes fade {\n  from { opacity: 0 }\n  to { opacity: 1 }\n}\nh1 { background: rgb(0, 0, 0) !important }",
    ],
    snippets: ["a { b: c }", "p {}", "red", "10px", "color: red"],
    words: [
      "(",
      ")",
      " ",
      "\n",
      "x",
      "12",
      "{",
      "}",
      ";",
      ":",
      ",",
      '"',
      "/*c*/",
    ],
  },
  fuzz: {
    comments: { line: "/*", open: "/*", close: "*/" },
    openers: ["/*", '"', "(", "{", "@media screen {", "a { b: "],
    tokens: [
      "(",
      ")",
      "{",
      "}",
      '"',
      "'",
      "/*",
      "*/",
      "//",
      ":",
      ";",
      ",",
      "@media ",
      "!important",
      "url(",
      ".c",
      "&",
      "\n",
      "\n  ",
      " ",
      "x",
      "a { b: c }",
    ],
  },
};
