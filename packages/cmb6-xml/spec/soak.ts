// XML for the soak runner of @bootstrapworld/cm6-blocks (`npm run soak`)
import type { SoakLanguage } from "../../cm6-blocks/spec/soak-language";
import { int, pick, type Rnd } from "../../cm6-blocks/spec/soak-random";

const TAGS = ["item", "list", "a:b", "x", "name"];
const WORDS = ["hello", "x", "a b c", "1", "5 &amp; 6", "it's", "(see) [1]"];
const ATTRS = [
  'id="a"',
  'class="x y"',
  "n='3'",
  'xml:lang="en"',
  'v="t &lt; u"',
];

export const soak: SoakLanguage = {
  snippets: [
    "<x>1</x>",
    "<x></x>",
    "<x/>",
    "word",
    '<a n="1"/>',
    "<list><x>1</x></list>",
    "<!-- c -->",
    "<![CDATA[a<b]]>",
  ],
  words: [
    "<",
    ">",
    "/",
    " ",
    "\n",
    "x",
    "12",
    "<x>",
    "</x>",
    "=",
    '"',
    "<!--",
    "-->",
    "&",
    "<x/>",
  ],
  broken: [
    "<x",
    "<x>",
    "</x>",
    "<x a=",
    'a="',
    "<!-- open",
    "a < b",
    "<x></y>",
    "<![CDATA[",
    "<x a/>",
  ],
  start: [
    '<?xml version="1.0"?>\n<!DOCTYPE list>\n<list>\n  <item id="1">apples</item>\n  <item id="2">pears &amp; plums</item>\n</list>\n',
    "<a>\n  <b>one</b>\n  <c/>\n</a>\n<d>two</d>\n",
    '<!-- a comment -->\n<x:y xmlns:x="u">\n  <!-- inside -->\n  <x:z n="3"/>\n  <![CDATA[a < b]]>\n</x:y>',
    "<p>one <b>two</b> three</p>\ntext at the top",
    "",
  ],
  comment: "<!--",
  commentEnd: "-->",
  typed: [
    "<",
    ">",
    "</",
    "<x>",
    "x",
    " ",
    '"',
    "'",
    "<x>a</x>",
    "<!-- c -->",
    "<x><y>",
    "(",
    ")",
    "&",
    "/>",
  ],
  program(rnd: Rnd): string {
    const attrs = (): string =>
      Array.from(
        new Set(
          Array.from({ length: rnd() < 0.5 ? 0 : int(rnd, 1, 2) }, () =>
            pick(rnd, ATTRS)
          )
        )
      )
        .map((a) => " " + a)
        .join("");
    const inline = (d: number): string => {
      const r = rnd();
      if (r < 0.5 || d <= 0) return pick(rnd, WORDS);
      if (r < 0.62) return `<${pick(rnd, TAGS)}${attrs()}/>`;
      const tag = pick(rnd, TAGS);
      return `<${tag}${attrs()}>${inline(d - 1)}</${tag}>`;
    };
    const node = (d: number): string[] => {
      const r = rnd();
      if (r < 0.1) return [`<!-- ${pick(rnd, ["note", "TODO", "a b"])} -->`];
      const tag = pick(rnd, TAGS);
      if (d > 0 && r < 0.5) {
        const kids = Array.from({ length: int(rnd, 0, 3) }, () =>
          node(d - 1)
        ).flat();
        return [
          `<${tag}${attrs()}>`,
          ...kids.map((l) => "  " + l),
          `</${tag}>`,
        ];
      }
      if (r < 0.58) return [`<${tag}${attrs()}/>`];
      const parts = Array.from({ length: int(rnd, 0, 3) }, () => inline(2));
      return [`<${tag}${attrs()}>${parts.join(" ")}</${tag}>`];
    };
    const out: string[] = [];
    for (let i = int(rnd, 1, 6); i > 0; i--) {
      out.push(...node(2));
      if (rnd() < 0.15) out.push("");
    }
    return out.join("\n") + (rnd() < 0.7 ? "\n" : "");
  },
};
