// F1 of the hand-testing round: a focused block of every kind (leaves, parameter lists, names, operators) draws a visible focus indicator
// that no ancestor clips. Scheme's rules for the name, the parameters and a lambda's parameters set their own border with more classes than
// the focus rule, so a focused `x` in `(define (square x) ...)` and the parameter list itself drew nothing.
import { test, expect } from "./fixtures";

/* eslint-disable @typescript-eslint/no-explicit-any */
for (const lang of ["scheme", "javascript", "python"]) {
  test(`every kind of focused block shows a focus ring (${lang})`, async ({
    page,
  }) => {
    await page.goto(`/index.html?lang=${lang}`);
    await page.waitForSelector(".cm-content [role=treeitem]");
    if (lang === "scheme")
      await page.evaluate(() => {
        const d = (window as any).demo;
        d.ed.view.dispatch({
          changes: {
            from: 0,
            to: d.ed.view.state.doc.length,
            insert:
              '(define (square x) (* x x))\n(define f (lambda (a b) (+ a b)))\n(define y 5)\n(cond [(> y 1) "a"] [else "b"])\n',
          },
        });
      });
    const bad: string[] = await page.evaluate(() => {
      const snap = (el: HTMLElement) => {
        const c = getComputedStyle(el);
        return {
          outline:
            c.outlineStyle !== "none" &&
            parseFloat(c.outlineWidth) > 0 &&
            !/rgba\(\d+, \d+, \d+, 0\)/.test(c.outlineColor),
          border: `${c.borderTopStyle}/${c.borderTopColor}`,
          bw: parseFloat(c.borderTopWidth) > 0 && c.borderTopStyle !== "none",
          shadow: c.boxShadow,
        };
      };
      const out: string[] = [];
      const seen = new Set<string>();
      const els = [
        ...document.querySelectorAll<HTMLElement>(
          ".cm-content [role=treeitem]"
        ),
      ];
      for (const el of els) {
        (document.activeElement as HTMLElement | null)?.blur();
        const u = snap(el);
        el.focus();
        if (document.activeElement !== el) {
          out.push("not focusable: " + el.className);
          continue;
        }
        const f = snap(el);
        const ring =
          f.outline ||
          (f.bw && f.border !== u.border) ||
          (f.shadow !== "none" && f.shadow !== u.shadow);
        const what = `${el.className.replace(/blocks-(node|focused)\s*/g, "")} "${(el.textContent ?? "").slice(0, 16)}"`;
        if (!ring) {
          if (!seen.has(what)) out.push("no ring: " + what);
          seen.add(what);
        }
        // not clipped: no ancestor that clips has an edge inside the block's box (an outline needs 3px)
        const r = el.getBoundingClientRect();
        const room = f.outline ? 3 : 0;
        for (let p = el.parentElement; p; p = p.parentElement) {
          if (p.classList.contains("cm-content")) break;
          const o = getComputedStyle(p);
          if (/hidden|clip|auto|scroll/.test(o.overflowX + o.overflowY)) {
            const pr = p.getBoundingClientRect();
            if (
              r.left - room < pr.left - 0.5 ||
              r.right + room > pr.right + 0.5 ||
              r.top - room < pr.top - 0.5 ||
              r.bottom + room > pr.bottom + 0.5
            )
              out.push(`clipped by ${p.className}: ${what}`);
          }
        }
      }
      return out;
    });
    expect(bad).toEqual([]);
  });
}

// The focus shows also on a block that is selected (its outline took the place of the focus outline: with several blocks selected nothing said
// which one the keys act on), and in forced colours (Windows' contrast themes), where every border and outline has the same colour and no
// shadow is drawn, so that only the form can tell.
for (const forced of [false, true])
  for (const lang of ["scheme", "javascript", "python"])
    test(`the focus shows on a plain and on a selected block (${lang}${forced ? ", forced colours" : ""})`, async ({
      page,
    }) => {
      await page.emulateMedia({ forcedColors: forced ? "active" : "none" });
      await page.goto(`/index.html?lang=${lang}`);
      await page.waitForSelector(".cm-content [role=treeitem]");
      const same = await page.evaluate((forced) => {
        const { ed } = (window as any).demo;
        const node = ed
          .roots()
          .find((r: any) => r.kind !== "comment" && r.slots.length > 0);
        const look = (): string => {
          const c = getComputedStyle(ed.renderer.element(node));
          const outline =
            c.outlineStyle === "none"
              ? "none"
              : `${c.outlineStyle} ${c.outlineWidth} ${c.outlineColor}`;
          return `${outline} | ${c.borderTopStyle} ${c.borderTopWidth} ${c.borderTopColor} | ${c.boxShadow}`;
        };
        const out: string[] = [];
        for (const what of ["plain", "selected"]) {
          if (what === "selected") ed.toggleSelect(node);
          // (a control of the page takes the focus: a block that is only blurred can get it back)
          document.querySelector<HTMLElement>("#lang")!.focus();
          if (document.activeElement?.id !== "lang") out.push("no blur");
          const without = look();
          ed.focusNode(node);
          const now = look();
          if (now === without) out.push(`${what}: ${without}`);
          // (one colour for every border: only an outline says it for sure)
          if (forced && now.startsWith("none")) out.push(`${what}: no outline`);
        }
        return out;
      }, forced);
      expect(same).toEqual([]);
    });
