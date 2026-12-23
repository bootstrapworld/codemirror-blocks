// A box whose text is refused takes the focus back when it loses it. When something else does the same (a refused box in a second editor, a
// field of the page), the two must not go on for ever: that froze the page. Editors in shadow roots are here and not in
// spec/two-editors.test.ts, because jsdom does not send the blur that starts it.
import * as path from "path";
import { buildSync } from "esbuild";
import { chromium, expect, test, webkit } from "./fixtures";

const page_ = buildSync({
  stdin: {
    contents: `
      import { schemeParser, schemeTable } from "../../cmb6-scheme/src";
      import { createBlockEditor } from "../src/editor/lezer-view";
      window.editor = (into) => {
        const parent = document.createElement("div");
        parent.style.height = "150px";
        into.appendChild(parent);
        return createBlockEditor(parent, "zz\\n", { parser: schemeParser, table: schemeTable });
      };`,
    resolveDir: path.join(__dirname),
    loader: "ts",
  },
  bundle: true,
  format: "iife",
  loader: { ".css": "text" },
  write: false,
}).outputFiles[0].text;

const PLACES = {
  "the page": "document.body",
  "one shadow root": "shared",
  "a shadow root each": "root()",
};

for (const engine of [chromium, webkit])
  for (const [where, place] of Object.entries(PLACES))
    test(`${engine.name()}: refused boxes of two editors in ${where} do not fight for the focus`, async () => {
      const browser = await engine.launch();
      try {
        const page = await browser.newPage();
        await page.setContent("<!doctype html><body></body>");
        await page.addScriptTag({ content: page_ });
        const seen = await page.evaluate(`(async () => {
          let calls = 0;
          const focus = HTMLElement.prototype.focus;
          // (a stop, so that a failure ends)
          HTMLElement.prototype.focus = function (o) {
            if (++calls <= 300) focus.call(this, o);
          };
          const root = () => {
            const host = document.createElement("div");
            document.body.appendChild(host);
            return host.attachShadow({ mode: "open" });
          };
          const shared = root();
          const settle = () => new Promise((r) => setTimeout(r, 150));
          const enter = (el) =>
            el.dispatchEvent(
              new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true })
            );
          const refused = () => {
            const ed = editor(${place});
            const block = ed.roots()[0];
            ed.focusNode(block);
            enter(ed.renderer.element(block));
            const box = ed.view.dom.querySelector(".blocks-edit");
            box.value = "(a";
            enter(box);
            return box;
          };
          const a = refused();
          await settle();
          const b = refused();
          await settle();
          const kept = [];
          for (const box of [a, b, a]) {
            box.focus();
            await settle();
            kept.push(box.isConnected && box.getRootNode().activeElement === box);
          }
          return { calls, kept, red: [a, b].map((x) => x.classList.contains("blocks-error")) };
        })()`);
        expect(seen).toEqual({
          calls: expect.any(Number),
          kept: [true, true, true],
          red: [true, true],
        });
        expect((seen as { calls: number }).calls).toBeLessThan(30);
      } finally {
        await browser.close();
      }
    });
