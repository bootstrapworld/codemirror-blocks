// HTML for the soak runner of @bootstrapworld/cm6-blocks (`npm run soak`)
import type { SoakLanguage } from "../../cm6-blocks/spec/soak-language";
import { int, pick, type Rnd } from "../../cm6-blocks/spec/soak-random";

// (HTML closes some elements by itself, a `<p>` before a `<div>`: the blocks of boxes hold anything, the others only what is within a line)
const BOXES = ["div", "section", "main", "ul"];
const LINES = ["p", "h1", "span", "div"];
const VOIDS = ["br", "hr", "img", "input"];
const WORDS = ["hello", "x", "a b c", "1", "5 &amp; 6", "it's", "(see) [1]"];
const ATTRS = [
  'id="a"',
  'class="x y"',
  "hidden",
  "data-n=3",
  "title='t &lt; u'",
  'href="#"',
];

export const soak: SoakLanguage = {
  snippets: [
    "<b>x</b>",
    "<p></p>",
    "word",
    "<br>",
    '<a href="#">link</a>',
    "<ul><li>1</li></ul>",
    "<!-- c -->",
    "<img src=x alt>",
  ],
  words: [
    "<",
    ">",
    "/",
    " ",
    "\n",
    "x",
    "12",
    "<b>",
    "</b>",
    "=",
    '"',
    "<!--",
    "-->",
    "&",
    "<br>",
  ],
  broken: [
    "<div",
    "<div>",
    "</div>",
    "<a href=",
    'a="',
    "<!-- open",
    "a < b",
    "<ul><li>one<li>two</ul>",
    "<p><b></p></b>",
    "<script>",
    "<br></br>",
  ],
  start: [
    '<!DOCTYPE html>\n<html>\n  <head>\n    <title>t</title>\n    <style>p { color: red }</style>\n  </head>\n  <body>\n    <h1 id="top">Title</h1>\n    <p class="a">one <b>two</b> three</p>\n    <br>\n  </body>\n</html>\n',
    "<ul>\n  <li>apples</li>\n  <li>pears &amp; plums</li>\n</ul>\n<p>done</p>\n",
    '<!-- a comment -->\n<div>\n  <!-- inside -->\n  <img src="x.png" alt="x">\n  <input disabled value=3>\n</div>',
    '<svg viewBox="0 0 1 1"><path d="M0" /></svg>\n<script>if (a < b) f("</p>");</script>\ntext at the top',
    "",
  ],
  comment: "<!--",
  commentEnd: "-->",
  typed: [
    "<",
    ">",
    "</",
    "<b>",
    "x",
    " ",
    '"',
    "'",
    "<p>a</p>",
    "<!-- c -->",
    "<ul><li>",
    "(",
    ")",
    "&",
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
    const text = (): string => pick(rnd, WORDS);
    const inline = (d: number): string => {
      const r = rnd();
      if (r < 0.5 || d <= 0) return text();
      if (r < 0.62) return `<${pick(rnd, VOIDS)}${attrs()}>`;
      const tag = pick(rnd, ["b", "span", "a"]);
      return `<${tag}${attrs()}>${inline(d - 1)}</${tag}>`;
    };
    const line = (tag: string): string[] => {
      const parts = Array.from({ length: int(rnd, 0, 3) }, () => inline(2));
      return [`<${tag}${attrs()}>${parts.join(" ")}</${tag}>`];
    };
    const node = (d: number, inList = false): string[] => {
      const r = rnd();
      if (r < 0.1) return [`<!-- ${pick(rnd, ["note", "TODO", "a b"])} -->`];
      if (d > 0 && r < 0.5) {
        const tag = pick(rnd, BOXES);
        const kids = Array.from({ length: int(rnd, 0, 3) }, () =>
          node(d - 1, tag === "ul")
        ).flat();
        const own = inList ? "li" : "";
        const box = [
          `<${tag}${attrs()}>`,
          ...kids.map((l) => "  " + l),
          `</${tag}>`,
        ];
        return own ? ["<li>", ...box.map((l) => "  " + l), "</li>"] : box;
      }
      return line(inList ? "li" : pick(rnd, LINES));
    };
    const out: string[] = [];
    for (let i = int(rnd, 1, 6); i > 0; i--) {
      out.push(...node(2));
      if (rnd() < 0.15) out.push("");
    }
    return out.join("\n") + (rnd() < 0.7 ? "\n" : "");
  },
};
