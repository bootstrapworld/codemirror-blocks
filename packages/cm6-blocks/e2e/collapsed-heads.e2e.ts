// A collapsed block is drawn as its head and an ellipsis, in every language (soak seed 17056). A language's own `display` for a part of a
// block (Rust's attributed item, JSON's and SQL's and HTML's `> .blocks-args[data-slot=...]`) outweighed the core rule that hides the parts,
// so a collapsed root was drawn whole in nine languages: collapsing showed nothing, and the heights learned from such a root estimated
// every collapsed root as an expanded one (a narrow window: 138,000 px for 9,800, and CodeMirror's measure loop gave up again and again).
import { test, expect } from "@playwright/test";

/* eslint-disable @typescript-eslint/no-explicit-any */
const LANGS = [
  "scheme",
  "wescheme",
  "pyret",
  "javascript",
  "python",
  "html",
  "css",
  "rust",
  "json",
  "sql",
  "xml",
  "java",
  "go",
  "cpp",
  "csharp",
  "lua",
];
/** the parts a collapsed root of these kinds still shows on purpose, besides its head (a rule that names `.blocks-collapsed`) */
const SHOWN: Record<string, Record<string, string[]>> = {
  scheme: { define: ["name"] },
  wescheme: { define: ["name"] },
  go: {
    function: ["name"],
    method: ["name"],
    "type-definition": ["name"],
  },
  html: { element: ["name"] },
  rust: { function: ["name"] },
};

for (const lang of LANGS)
  test(`a collapsed root is drawn as its head (${lang})`, async ({ page }) => {
    await page.goto(`/index.html?lang=${lang}`);
    await page.waitForSelector(".cm-content [role=treeitem]");
    const found: { kind: string; h0: number; h1: number; shown: string[] }[] =
      await page.evaluate(async () => {
        const ed = (window as any).demo.ed;
        const frame = () =>
          new Promise((r) =>
            requestAnimationFrame(() => requestAnimationFrame(r))
          );
        const out: any[] = [];
        for (const r0 of ed.roots()) {
          if (!r0.slots.length || !ed.renderer.has(r0)) continue;
          const el0 = ed.renderer.element(r0);
          if (!el0.isConnected) continue;
          const h0 = el0.getBoundingClientRect().height;
          ed.collapse(r0, true);
          await frame();
          const el = ed.renderer.element(ed.doc.byId.get(r0.id));
          const shown = Array.from(el.children as HTMLCollection)
            .filter(
              (c) =>
                !c.classList.contains("blocks-operator") &&
                !c.classList.contains("blocks-comment") &&
                getComputedStyle(c).display !== "none"
            )
            .map((c) => c.getAttribute("data-slot") ?? c.className);
          out.push({
            kind: r0.kind,
            h0,
            h1: el.getBoundingClientRect().height,
            shown,
          });
          ed.collapse(ed.doc.byId.get(r0.id) ?? r0, false);
          await frame();
        }
        return out;
      });
    expect(found.length).toBeGreaterThan(0);
    for (const f of found) {
      expect(
        f.shown,
        `${lang} ${f.kind}: what a collapsed root shows besides its head`
      ).toEqual(SHOWN[lang]?.[f.kind] ?? []);
      // (a tall root collapses to about one line: its head)
      if (f.h0 > 60)
        expect(f.h1, `${lang} ${f.kind}: ${f.h0}px expanded`).toBeLessThan(
          0.6 * f.h0
        );
    }
  });
