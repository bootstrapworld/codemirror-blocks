// XML as the demo page and the fuzzers of @bootstrapworld/cm6-blocks see it (listed in cm6-blocks/spec/languages.ts)
import type { LanguageEntry } from "../../cm6-blocks/spec/language-entry";
import { xmlParser, xmlTable, xmlEs } from "../src";
import { soak } from "./soak";

export const xml: LanguageEntry = {
  id: "xml",
  name: "XML",
  parser: xmlParser,
  table: xmlTable,
  spoken: { es: xmlEs },
  draw: { order: 6, times: 83, plus: 31, chance: 1 / 8 },
  soak,
  sample: `<?xml version="1.0"?>
<!-- the stand's stock -->
<stock>
  <fruit id="a">
    <name>apple</name>
    <price currency="USD">0.50</price>
  </fruit>
  <fruit id="p">
    <name>pear</name>
    <note>Ripe <b>in autumn</b>.</note>
    <organic/>
  </fruit>
</stock>
`,
  constructs: `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE catalog>
<!-- every kind of thing -->
<c:catalog xmlns:c="urn:example" xml:lang="en">
  <c:book id="1" note='a "quoted" word'>
    <title>A &amp; B &#233;</title>
    <summary>one <b>two</b> <i>three</i> four</summary>
    <![CDATA[if (a < b) f("</p>");]]>
    <empty/>
    <empty attr="" />
    <nothing></nothing>
  </c:book>
  <?pi do something ?>
</c:catalog>
`,
  steps: {
    start: [
      '<h id="a">Title</h>\n<p n="x">one <b>two</b> three</p>\n<br/>',
      "<l>\n  <i>a</i>\n  <i>b</i>\n</l>\n<p>done</p>\n",
      '<a>\n  <!-- c -->\n  <img src="x"/>\n  <s></s>\n</a>',
    ],
    snippets: ["<b>x</b>", "<br/>", "word", "<p></p>", "<!-- c -->"],
    words: ["<", ">", "/", " ", "\n", "x", "<b>", "</b>", "=", '"', "<!--"],
  },
  fuzz: {
    comments: { line: "<!--", open: "<!--", close: "-->" },
    openers: ["<!--", '<x a="', "<x>", "<x><y>", "<![CDATA[", "<"],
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
      "<x/>",
      "<!--",
      "-->",
      "&",
      "&amp;",
      "<![CDATA[",
      "]]>",
    ],
  },
};
