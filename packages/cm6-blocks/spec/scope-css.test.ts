import { scopeCss } from "../src/editor/lezer-view";
import { injectSheets } from "../src/editor/lezer-view";
import { statementsCss } from "../src/index";

test("every selector of a sheet goes under the scope, commas inside :has() kept", () => {
  expect(
    scopeCss(
      "/* c */\n.a, .b > .c { x: y }\n.cm-line:has(> .n, .m) > .w { p: q }",
      ":where(.l)"
    )
  ).toBe(
    ":where(.l) .a, :where(.l) .b > .c { x: y }:where(.l) .cm-line:has(> .n, .m) > .w { p: q }"
  );
});

test("the shared statements sheet reaches only the language that brings it", () => {
  const el = document.createElement("div");
  document.body.appendChild(el);
  document.head
    .querySelectorAll("style[data-cm6-blocks]")
    .forEach((s) => s.remove());
  injectSheets(el, { lang: "cpp", css: statementsCss + ".own { a: b }" });
  const sheet = document.head.querySelector(
    'style[data-cm6-blocks="cpp"]'
  )!.textContent!;
  expect(sheet).toContain(":where(.blocks-lang-cpp) .cm-line > .blocks-node");
  expect(sheet).toContain(".own { a: b }");
  // (no rule of it is left unscoped)
  for (const sel of sheet
    .split("{")
    .slice(0, -1)
    .map((s) => s.split("}").pop()!.trim()))
    for (const part of sel.split(/,(?![^(]*\))/))
      expect(
        part.trim().startsWith(":where(.blocks-lang-cpp)") ||
          part.includes(".own")
      ).toBe(true);
});
