// Every gap that takes a block can be hit: with the pointer in the middle of it during a drag, it is the one that is marked. A gap takes the
// pointer around its box too during a drag, and those of the lists of a heading are side by side (`fun f(): …`: the parameters, the return type).
// (Two gaps can be at one place, the end of a body and the start of the `else` after it: either is right.)
import { test, expect } from "./fixtures";
import type { EditorInternals } from "../src/editor/lezer-view";

const editor = (): EditorInternals =>
  (window as unknown as { demo: { ed: EditorInternals } }).demo.ed;

/** each language's sample, and more headings with empty lists after it */
const LANGS: Record<string, string> = {
  scheme: "",
  javascript: "class A {}\nfunction f() {}\nif (a) { b(); }\nlet y = 1;\n",
  python: "class A:\n    pass\ndef f(): pass\ndef g(a=1): pass\nimport os\n",
  wescheme: "",
  pyret: "\nfun f1(): 1 end\nfun f2(a): 1 end\n",
  html: "",
  css: "",
  rust: "\nfn f1() {}\nfn f2(a: u8) {}\nfn f3() { if a { b(); } }\nstruct P1 { x: i32 }\n",
  json: "",
  sql: "\nSELECT a;\nSELECT a FROM b;\n",
  xml: "",
  java: "\nclass A1 { void f() { if (a) { b(); } } }\n",
  go: "\nfunc f1() {}\nfunc f2(a int) {}\n",
  cpp: "\nclass A1 {};\nenum E1 {};\nint f1() {}\n",
  csharp: "\nclass A1 { void f() { if (a) { b(); } } }\n",
  lua: "\nlocal function f1() end\nlocal x1 = 1\n",
};

for (const [lang, more] of Object.entries(LANGS))
  test(`the middle of a gap marks that gap: ${lang}`, async ({ page }) => {
    await page.setViewportSize({ width: 1600, height: 2600 });
    await page.goto(`/index.html?lang=${lang}`);
    await page.waitForSelector(".cm-content [role=treeitem]");
    const ed = await page.evaluateHandle(editor);
    await ed.evaluate(
      ({ view }, insert) =>
        view.dispatch({ changes: { from: view.state.doc.length, insert } }),
      more
    );
    const template = page.locator("#templates button").first();
    const { x, y } = (await template.boundingBox())!;
    // (the mouse has another id in each page in Firefox, and the drag listens to the pointer that began it)
    const pointer = await page.evaluateHandle(() => {
      const mouse = { id: -1 };
      const note = (e: PointerEvent) => void (mouse.id = e.pointerId);
      window.addEventListener("pointerdown", note, true);
      return mouse;
    });
    await page.mouse.move(x + 20, y + 20);
    await page.mouse.down();
    await page.mouse.move(x + 40, y + 60, { steps: 4 });
    await page.waitForSelector(".blocks-dragging");
    const { tried, wrong } = await ed.evaluate((ed, mouse) => {
      const wrong: string[] = [];
      let tried = 0;
      const place = (gap: Element | null) => {
        const id = gap?.closest("[data-id]")?.getAttribute("data-id");
        const owner = ed.doc.byId.get(Number(id));
        const name = gap?.getAttribute("data-slot");
        const slot = owner?.slots.find((s) => s.name === name);
        const index = gap?.getAttribute("data-index");
        return { slot, text: slot && `${owner!.kind}.${name}[${index}]` };
      };
      const gaps = document.querySelectorAll(
        ".cm-content .blocks-gap:not(.blocks-piece)"
      );
      for (const gap of gaps) {
        const { slot, text } = place(gap);
        const box = gap.getBoundingClientRect();
        const clientX = box.x + box.width / 2;
        const clientY = box.y + box.height / 2;
        const at = document.elementFromPoint(clientX, clientY);
        if (!box.width || !at) continue;
        if (!slot || !ed.hasPlace(slot)) continue;
        tried++;
        at.dispatchEvent(
          new PointerEvent("pointermove", {
            bubbles: true,
            clientX,
            clientY,
            buttons: 1,
            pointerId: mouse.id,
            isPrimary: true,
            pointerType: "mouse",
          })
        );
        const marked = document.querySelector(".blocks-drop-target");
        const its = marked?.getBoundingClientRect();
        const there =
          !!its &&
          !!place(marked).slot &&
          its.left <= clientX &&
          its.right >= clientX &&
          its.top <= clientY &&
          its.bottom >= clientY;
        if (!there) wrong.push(`${text}: ${place(marked).text}`);
      }
      return { tried, wrong };
    }, pointer);
    expect(wrong).toEqual([]);
    expect(tried).toBeGreaterThan(10);
    await page.keyboard.press("Escape");
    await page.mouse.up();
  });
