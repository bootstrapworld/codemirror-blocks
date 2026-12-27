// Sass as the demo page and the fuzzers of @bootstrapworld/cm6-blocks see it (listed in cm6-blocks/spec/languages.ts)
import type { LanguageEntry } from "../../cm6-blocks/spec/language-entry";
import { sassParser, sassTable, sassEs } from "../src";
import { soak } from "./soak";

export const sass: LanguageEntry = {
  id: "sass",
  name: "Sass (SCSS)",
  parser: sassParser,
  table: sassTable,
  spoken: { es: sassEs },
  draw: { order: 13, times: 109, plus: 47, chance: 1 / 12 },
  soak,
  sample: `// the colours and sizes of the page
@use "sass:math";
$accent: #3366cc;
$gap: 8px;
$sizes: (small: 12px, medium: 16px, large: 24px);

@mixin card($padding: $gap) {
  padding: $padding;
  border-radius: math.div($gap, 2);
  &:hover {
    @content;
  }
}

.card {
  @include card($gap * 2) {
    color: $accent;
  }
  h2 {
    margin: 0 auto;
  }
}

@each $name, $size in $sizes {
  .text-#{$name} {
    font-size: $size;
  }
}
`,
  constructs: `// a tour of the forms
@use "sass:math";
@use "config" with ($gap: 4px);
$accent: #3366cc !default;
$fonts: "Open Sans", serif;
$sizes: (small: 12px, "large": 24px);

%base {
  margin: 0 auto;
}

/* a function with branches */
@function scale($n, $by: 2) {
  @if $n > 10 {
    @return $n * $by;
  } @else if $n == 0 {
    @return -$by;
  } @else {
    @return math.div($n, 2) + 1;
  }
}

@mixin theme($color, $rest...) {
  color: $color;
  @content;
}

.card, .box-#{$accent} {
  @extend %base;
  width: calc(100% - #{$accent});
  font: {
    family: $fonts;
    size: scale(12px, $by: 3);
  }
  transition: color 0.2s ease, width 1s;
  &:hover > a {
    @include theme(red, 1px) {
      top: 0; // here
    }
  }
}

@each $name, $size in $sizes {
  .text-#{$name} {
    font-size: $size;
  }
}
@for $i from 1 through 3 {
  .w-#{$i} { width: 10px * $i; }
}
@while $i > 0 {
  $i: $i - 1 !global;
}
@media screen and (max-width: 600px) {
  .card { display: none; }
}
@debug "done";
`,
  steps: {
    start: [
      "$a: 1px;\n.b {\n  margin: $a * 2 auto;\n  &:hover {\n    @include m($a, 2);\n  }\n}\nh1 {}",
      "@mixin m($a, $b: 2) {\n  width: $a;\n  @content;\n}\n@each $k, $v in (a: 1, b: 2) {\n  .#{$k} { top: $v }\n}",
      "@function f($n) {\n  @if $n > 1 {\n    @return $n;\n  } @else {\n    @return f($n + 1);\n  }\n}\nh1 { font: { size: f(1) } }",
    ],
    snippets: ["a { b: c }", "$x: 1;", "red", "10px", "@include m(1);"],
    words: [
      "(",
      ")",
      " ",
      "\n",
      "x",
      "$x",
      "{",
      "}",
      ";",
      ":",
      ",",
      '"',
      "/*c*/",
      "//c\n",
    ],
  },
  fuzz: {
    comments: { line: "//", open: "/*", close: "*/" },
    openers: ["/*", '"', "(", "{", "#{", "@if $a {", "a { b: ", "$m: (a: "],
    tokens: [
      "(",
      ")",
      "{",
      "}",
      "#{",
      '"',
      "'",
      "/*",
      "*/",
      "//",
      ":",
      ";",
      ",",
      "$",
      "$x",
      "...",
      "@if ",
      "@else ",
      "@include ",
      "!default",
      "url(",
      ".c",
      "&",
      "-",
      "\n",
      "\n  ",
      " ",
      "x",
      "a { b: c }",
    ],
  },
};
