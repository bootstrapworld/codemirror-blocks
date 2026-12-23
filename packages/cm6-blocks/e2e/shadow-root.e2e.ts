// The editor in a shadow root does what it does in the plain page. There `document.activeElement` is the root's host, never the block or box
// that has the focus, and an event that reaches the document names the host as its target. Every test runs in both places, with real keys
// and presses.
import * as path from "path";
import { buildSync } from "esbuild";
import {
  chromium,
  expect,
  test,
  webkit,
  type Browser,
  type Page,
} from "./fixtures";

/* eslint-disable @typescript-eslint/no-explicit-any */
const page_ = buildSync({
  stdin: {
    contents: `
      import { schemeParser, schemeTable } from "../../cmb6-scheme/src";
      import { createBlockEditor } from "../src/editor/lezer-view";
      import { mountModeToggle } from "../src/ui/mode";
      const roots = new Map(); // (a closed root cannot be asked of its host)
      const shadow = (into, mode) => {
        const host = document.createElement("div");
        into.appendChild(host);
        const root = host.attachShadow({ mode });
        roots.set(host, root);
        return root;
      };
      const add = (into, tag, id, text = "") => {
        const el = document.createElement(tag);
        el.id = id;
        el.textContent = text;
        into.appendChild(el);
        return el;
      };
      const focused = () => {
        let a = document.activeElement;
        while (roots.get(a)?.activeElement) a = roots.get(a).activeElement;
        return a;
      };
      const slice = (n) => ed.view.state.doc.sliceString(n.from, n.to);
      const all = (list) =>
        list.flatMap((n) => [n, ...all(n.slots.flatMap((s) => s.nodes))]);
      const find = (text) => all(ed.roots()).find((n) => slice(n) === text);
      let ed;
      window.t = {
        start(where, text, height) {
          add(document.body, "p", "label", "a label");
          add(document.body, "input", "outside");
          add(document.body, "div", "trash", "trash").className = "TrashCan";
          const into =
            where === "page"
              ? document.body
              : where === "open"
                ? shadow(document.body, "open")
                : shadow(shadow(document.body, "open"), "closed");
          this.island = add(shadow(document.body, "open"), "input", "island");
          add(into, "input", "beside");
          const app = add(into, "div", "app");
          const parent = add(app, "div", "editor");
          parent.style.height = height + "px";
          ed = createBlockEditor(parent, text, { parser: schemeParser, table: schemeTable });
          ed.view.dom.style.height = "100%";
          this.ed = ed;
          this.into = into;
          this.toggle = mountModeToggle(ed, app, { outlines: false });
          this.toggle.button.id = "toggle";
        },
        add,
        find,
        focused,
        text: () => ed.view.state.doc.toString(),
        selected: () => ed.selectedBlocks().map(slice),
        /** what has the focus, in words */
        where() {
          const a = focused();
          if (!a || a === document.body) return "nothing";
          if (a === ed.view.contentDOM) return "the text";
          if (a.matches(".blocks-edit")) return "box: " + a.value;
          const n = ed.mode === "blocks" && ed.view.contentDOM.contains(a) && ed.renderer.nodeOf(a);
          if (n) return slice(n);
          return a.id || a.name || a.textContent || a.className;
        },
        /** the point of a block to press: the middle of its left edge, where a compound block has no other block */
        point(text) {
          const r = ed.renderer.element(find(text)).getBoundingClientRect();
          return [r.left + 3, r.top + r.height / 2];
        },
        middle(el) {
          const r = el.getBoundingClientRect();
          return [r.left + r.width / 2, r.top + r.height / 2];
        },
        /** a clipboard event as the browser sends it: at what has the focus (WebKit's real keys would write the clipboard of this computer) */
        clip(type, data = "", at = focused() ?? document.body) {
          const e = new ClipboardEvent(type, {
            bubbles: true, cancelable: true, composed: true, clipboardData: new DataTransfer(),
          });
          e.clipboardData.setData("text/plain", data);
          at.dispatchEvent(e);
          return e.clipboardData.getData("text/plain");
        },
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
  "the page": "page",
  "a shadow root": "open",
  "a closed shadow root in another": "nested",
};

/** a comment whose popup has several lines */
const LONG = "word ".repeat(40).trim();
const PROGRAM = "(f x y)\n(g 1 2)\n(h 3)\n";

/** the editor under test, in one of the places */
class Editor {
  constructor(readonly page: Page) {}
  /** run `body` (the source of an expression) in the page; `t` is what the page's script gives */
  run = (body: string): Promise<any> => this.page.evaluate(body);
  where = (): Promise<string> => this.run("t.where()");
  text = (): Promise<string> => this.run("t.text()");
  /** the program, its lines joined */
  async expect(text: string, where: string): Promise<void> {
    await expect
      .poll(
        async () => [
          (await this.text()).trim().replace(/\n/g, " | "),
          await this.where(),
        ],
        { timeout: 2000 }
      )
      .toEqual([text, where]);
    // (and it stays so: what gives the focus back does it a moment later)
    await this.page.waitForTimeout(120);
    expect(await this.where()).toBe(where);
  }
  /** (a person holds the button for a moment, `delay` in ms) */
  async press(x: number, y: number, delay = 120): Promise<void> {
    await this.page.mouse.click(x, y, { delay });
  }
  async click(block: string, delay?: number): Promise<void> {
    const [x, y] = await this.run(`t.point(${JSON.stringify(block)})`);
    await this.press(x, y, delay);
  }
  async clickOn(element: string): Promise<void> {
    const [x, y] = await this.run(`t.middle(${element})`);
    await this.press(x, y);
  }
  async focus(block: string): Promise<void> {
    await this.run(`void t.ed.focusNode(t.find(${JSON.stringify(block)}))`);
    expect(await this.where()).toBe(block);
  }
  async keys(...keys: string[]): Promise<void> {
    for (const k of keys) await this.page.keyboard.press(k);
  }
  type = (text: string): Promise<void> => this.page.keyboard.type(text);
}

/** open the box of `y` with a text that does not parse: it is refused, and red */
async function refuse(e: Editor): Promise<void> {
  await e.click("y");
  await e.type("(a");
  await e.keys("Enter");
  await e.expect("(f x y) | (g 1 2) | (h 3)", "box: (a");
  expect(await e.run(RED)).toBe(true);
}
/** the box that has the focus is red (an expression for `run`) */
const RED = `t.focused().matches(".blocks-edit.blocks-error")`;

/** how many boxes are open, and a gap of `(g 1 2)` (expressions for `run`) */
const BOXES = `t.ed.view.dom.querySelectorAll(".blocks-edit").length`;
const GAP = `t.ed.renderer.element(t.find("(g 1 2)")).querySelector(".blocks-gap")`;
/** the box that `refuse` left is the only one, with its text, red, and it has the focus */
async function stillRefused(e: Editor): Promise<void> {
  await e.expect("(f x y) | (g 1 2) | (h 3)", "box: (a");
  expect(await e.run(RED)).toBe(true);
  expect(await e.run(BOXES)).toBe(1);
}

/** a program that is far longer than the editor is high, and its lines joined; its last line is `(k 9)` */
const FAR = "(f x y)\n" + "(g 1 2)\n".repeat(200) + "(k 9)\n";
const FAR_JOINED = FAR.trim().replace(/\n/g, " | ");
/** scroll to the end of the program: the open box, which is at its start, is out of the page */
async function scrollAway(e: Editor): Promise<void> {
  // (a block that goes out of the page within 500 ms of a key is scrolled back to: a person scrolls later)
  await e.page.waitForTimeout(550);
  // (CodeMirror keeps the line of the text cursor drawn, so the cursor goes to the end; the box that loses the focus can put it at the start
  // again, or in WebKit scroll back: a second time does it)
  await expect
    .poll(
      async () => {
        await e.run(
          "t.ed.view.dispatch({ selection: { anchor: t.text().length } })"
        );
        await e.run("t.ed.view.scrollDOM.scrollTop = 1e6");
        await e.page.waitForTimeout(100);
        return e.run(
          `${BOXES} === 0 && t.ed.renderer.element(t.find("9")).isConnected`
        );
      },
      { intervals: [50] }
    )
    .toBe(true);
}
/** the refused box is back: the only one, in view, red, with its text and the focus */
async function cameBack(e: Editor): Promise<void> {
  await e.expect(FAR_JOINED, "box: (a");
  expect(await e.run(RED)).toBe(true);
  expect(await e.run(BOXES)).toBe(1);
  expect(
    await e.run(`(() => {
      const a = t.focused().getBoundingClientRect();
      const b = t.ed.view.scrollDOM.getBoundingClientRect();
      return a.height > 0 && a.top >= b.top && a.bottom <= b.bottom;
    })()`)
  ).toBe(true);
}

/** what is done in every place: the name of the test, its steps, and the program and height of the editor when not the usual ones (`touch`: with a touch screen) */
const STEPS: Record<
  string,
  {
    program?: string;
    height?: number;
    touch?: boolean;
    steps(e: Editor): Promise<void>;
  }
> = {
  "a click focuses a block, and its box is written": {
    async steps(e) {
      await e.click("(f x y)");
      await e.expect("(f x y) | (g 1 2) | (h 3)", "(f x y)");
      expect(await e.run("t.ed.hasFocus")).toBe(true);
      await e.click("y");
      await e.expect("(f x y) | (g 1 2) | (h 3)", "box: y");
      await e.type("why");
      await e.keys("Enter");
      await e.expect("(f x why) | (g 1 2) | (h 3)", "why");
      // (left by a press elsewhere, the box is written too)
      await e.click("x");
      await e.type("ex");
      await e.click("(g 1 2)");
      await e.expect("(f ex why) | (g 1 2) | (h 3)", "(g 1 2)");
    },
  },
  "a refused box keeps the focus": {
    async steps(e) {
      await refuse(e);
      await e.click("(g 1 2)");
      await e.expect("(f x y) | (g 1 2) | (h 3)", "box: (a");
      await e.clickOn("t.into.querySelector('#beside')");
      await e.expect("(f x y) | (g 1 2) | (h 3)", "box: (a");
      await e.keys("Escape");
      await e.expect("(f x y) | (g 1 2) | (h 3)", "y");
    },
  },
  ...Object.fromEntries(
    // (the press and its click each take the focus: with a quick press the box must take it back twice in a moment)
    [0, 60, 150].map((ms) => [
      `a refused box keeps the focus after a press of ${ms} ms on another block`,
      {
        async steps(e: Editor) {
          await refuse(e);
          await e.click("(g 1 2)", ms);
          await e.expect("(f x y) | (g 1 2) | (h 3)", "box: (a");
          expect(await e.run(RED)).toBe(true);
        },
      },
    ])
  ),
  "a refused box keeps the focus after a double click, and after quick Tabs": {
    async steps(e) {
      await refuse(e);
      const [x, y] = await e.run(`t.point("(g 1 2)")`);
      await e.page.mouse.dblclick(x, y);
      await e.expect("(f x y) | (g 1 2) | (h 3)", "box: (a");
      await e.keys("Tab", "Tab", "Tab");
      await e.expect("(f x y) | (g 1 2) | (h 3)", "box: (a");
      expect(await e.run(RED)).toBe(true);
    },
  },
  ...Object.fromEntries(
    // (a click on a value opens its box: the one that is refused must not be closed for it)
    [0, 60, 150].map((ms) => [
      `a refused box keeps its text after a press of ${ms} ms on a single value`,
      {
        async steps(e: Editor) {
          await refuse(e);
          for (const value of ["1", "x", "1"]) {
            await e.click(value, ms);
            await stillRefused(e);
          }
          await e.keys("Escape");
          await e.expect("(f x y) | (g 1 2) | (h 3)", "y");
          await e.click("1", ms);
          await e.expect("(f x y) | (g 1 2) | (h 3)", "box: 1");
        },
      },
    ])
  ),
  "a refused box keeps its text after a click on a gap, a double click on a value, Tab and Enter":
    {
      async steps(e) {
        await refuse(e);
        await e.clickOn(GAP);
        await stillRefused(e);
        const [x, y] = await e.run(`t.point("1")`);
        await e.page.mouse.dblclick(x, y);
        await stillRefused(e);
        await e.keys("Tab", "Enter", "Shift+Tab", "Enter");
        await stillRefused(e);
        // (mended, it is written by the click that opens the next box)
        await e.keys("ControlOrMeta+a");
        await e.type("why");
        await e.click("1");
        await e.expect("(f x why) | (g 1 2) | (h 3)", "box: 1");
      },
    },
  "a refused box for a new block keeps its text after a click on a single value":
    {
      async steps(e) {
        await e.clickOn(GAP);
        await e.type("(a");
        await e.keys("Enter");
        await stillRefused(e);
        await e.click("1");
        await stillRefused(e);
        await e.keys("Escape");
        expect(await e.text()).toBe(PROGRAM);
        expect(await e.run(BOXES)).toBe(0);
      },
    },
  "a click goes to what was pressed when the box it closes moves the lines": {
    async steps(e) {
      // (`(a (b (c d)))` is several lines high, so all that is below it moves down when it is written)
      const DEEP = "(a (b (c d)))";
      const write = async (text = DEEP) => {
        await e.run(
          `void t.ed.view.dispatch({ changes: { from: 0, to: t.text().length, insert: ${JSON.stringify(PROGRAM)} } })`
        );
        await e.click("y");
        await e.type(text);
      };
      /** where the middle of an element is; the press there must find it moved */
      const moved = async (at: string, delay?: number) => {
        const [x, y] = await e.run(at);
        await e.press(x, y, delay);
        expect((await e.run(at))[1]).not.toBe(y);
      };
      const after = `(f x ${DEEP}) | (g 1 2) | (h 3)`;
      for (const delay of [0, 120]) {
        await write();
        await moved(`t.middle(t.ed.renderer.element(t.find("1")))`, delay);
        await e.expect(after, "box: 1");
        await e.keys("Escape");
        await write();
        await moved(`t.point("(g 1 2)")`, delay);
        await e.expect(after, "(g 1 2)");
        expect(await e.run(BOXES)).toBe(0);
        await write();
        await moved(`t.middle(${GAP})`, delay);
        await e.expect(after, "box: ");
        await e.type("0");
        await e.keys("Enter");
        await e.expect(`(f x ${DEEP}) | (g 0 1 2) | (h 3)`, "0");
      }
    },
  },
  "a double click goes to what was pressed when the box it closes moves the lines":
    {
      program: "(f x y)\n(g 1 2)\n(h 3)\n(i 4)\n(j 5)\n(k 6)\n",
      async steps(e) {
        const DEEP = "(a (b (c d)))";
        const after = `(f x ${DEEP}) | (g 1 2) | (h 3) | (i 4) | (j 5) | (k 6)`;
        /** write the box of `y`, and press twice at the place `at` */
        const twice = async (at: string) => {
          await e.click("y");
          await e.type(DEEP);
          const [x, y] = await e.run(at);
          await e.page.mouse.dblclick(x, y, { delay: 40 });
          expect((await e.run(at))[1]).not.toBe(y);
        };
        const undo = async () => {
          await e.run(
            `void t.ed.roots().forEach((n) => t.ed.collapse(n, false))`
          );
          await e.run(
            `void t.ed.view.dispatch({ changes: { from: 0, to: t.text().length, insert: "(f x y)\\n(g 1 2)\\n(h 3)\\n(i 4)\\n(j 5)\\n(k 6)\\n" } })`
          );
        };
        const collapsed = `t.ed.roots().filter((n) => t.ed.renderer.isCollapsed(n)).map((n) => t.ed.view.state.doc.sliceString(n.from, n.to)).join()`;
        // (a block is collapsed, and only that one)
        await twice(`t.point("(j 5)")`);
        await e.expect(after, "(j 5)");
        expect(await e.run(collapsed)).toBe("(j 5)");
        await undo();
        // (a value has its box, and nothing is collapsed)
        await twice(`t.middle(t.ed.renderer.element(t.find("4")))`);
        await e.expect(after, "box: 4");
        expect(await e.run(collapsed)).toBe("");
        await e.keys("Escape");
        await undo();
        await twice(
          `t.middle(t.ed.renderer.element(t.find("(i 4)")).querySelector(".blocks-gap"))`
        );
        await e.expect(after, "box: ");
        expect(await e.run(collapsed)).toBe("");
        await e.keys("Escape");
        // (the next double click is an ordinary one)
        await e.page.waitForTimeout(550);
        const [x, y] = await e.run(`t.point("(g 1 2)")`);
        await e.page.mouse.dblclick(x, y, { delay: 40 });
        await e.expect(after, "(g 1 2)");
        expect(await e.run(collapsed)).toBe("(g 1 2)");
      },
    },
  "a click goes to the gap that was pressed when the box writes in the same list":
    {
      async steps(e) {
        const gap = (i: number) =>
          `t.middle(t.ed.renderer.element(t.find("(g 1 2)")).querySelectorAll(".blocks-gap")[${i}])`;
        const press = async (at: string) => {
          const [x, y] = await e.run(at);
          await e.press(x, y);
        };
        await press(gap(0));
        await e.type("(a (b c))");
        // (the last gap of the list: its index goes from 2 to 3)
        await press(gap(2));
        await e.expect("(f x y) | (g (a (b c)) 1 2) | (h 3)", "box: ");
        await e.type("9");
        await e.keys("Enter");
        await e.expect("(f x y) | (g (a (b c)) 1 2 9) | (h 3)", "9");
        // (the one gap of an empty list)
        await e.run(
          `void t.ed.view.dispatch({ changes: { from: 0, to: t.text().length, insert: "(f x y)\\n(h)\\n" } })`
        );
        await e.click("y");
        await e.type("(a (b (c d)))");
        await press(
          `t.middle(t.ed.renderer.element(t.find("(h)")).querySelector(".blocks-gap"))`
        );
        await e.expect("(f x (a (b (c d)))) | (h)", "box: ");
        await e.type("7");
        await e.keys("Enter");
        await e.expect("(f x (a (b (c d)))) | (h 7)", "7");
      },
    },
  "a click goes to what was pressed when the editor shrinks away from the pointer":
    {
      program: "(f x (a (b (c (d e)))))\n(h 3)\n",
      async steps(e) {
        await e.run(
          `void (t.ed.view.dom.style.height = "auto", t.ed.view.dom.parentElement.style.height = "auto")`
        );
        await e.focus("(a (b (c (d e))))");
        await e.keys("ControlOrMeta+Enter");
        await e.keys("ControlOrMeta+a");
        await e.type("z");
        // (a box of many lines, for a text of one)
        await e.keys(...Array<string>(9).fill("Shift+Enter"));
        const [x, y] = await e.run(
          `t.middle(t.ed.renderer.element(t.find("3")))`
        );
        await e.press(x, y);
        expect(
          await e.run(`t.ed.view.dom.getBoundingClientRect().bottom`)
        ).toBeLessThan(y);
        await e.expect("(f x z) | (h 3)", "box: 3");
      },
    },
  "a refused box keeps its text after taps": {
    touch: true,
    async steps(e) {
      await refuse(e);
      const tap = async (at: string) => {
        const [x, y] = await e.run(at);
        await e.page.touchscreen.tap(x, y);
      };
      // (the second tap on a block that has the focus opens its box)
      for (const block of ["1", "1", "(g 1 2)", "(g 1 2)"]) {
        await tap(`t.point("${block}")`);
        await stillRefused(e);
      }
      await tap(`t.middle(${GAP})`);
      await stillRefused(e);
    },
  },
  "a refused box that was scrolled out of the page comes back when another would open":
    {
      program: FAR,
      async steps(e) {
        await e.click("y");
        await e.type("(a");
        await e.keys("Enter");
        const ways: (() => Promise<void>)[] = [
          () => e.click("9"),
          () => e.click("9", 0),
          () =>
            e.clickOn(
              `t.ed.renderer.element(t.find("(k 9)")).querySelector(".blocks-gap")`
            ),
          async () => {
            await e.focus("9");
            await e.keys("Enter");
          },
          () => e.run(`void t.ed.edit(t.find("9"))`),
        ];
        for (const open of ways) {
          await scrollAway(e);
          await open();
          await cameBack(e);
        }
        await e.keys("Escape");
        await e.expect(FAR_JOINED, "y");
        expect(await e.run(BOXES)).toBe(0);
        await scrollAway(e);
        await e.click("9");
        await e.expect(FAR_JOINED, "box: 9");
      },
    },
  "a refused box of text typed at the top level comes back too": {
    program: FAR,
    async steps(e) {
      await e.run("t.ed.topLevelInput(0, 0, '(a', 'type')");
      await e.keys("Enter");
      await cameBack(e);
      await scrollAway(e);
      await e.click("9");
      await cameBack(e);
      await e.keys("Escape");
      expect(await e.text()).toBe(FAR);
      expect(await e.run(BOXES)).toBe(0);
    },
  },
  "a refused box out of the page whose block is removed lets another open": {
    program: FAR,
    async steps(e) {
      await e.click("y");
      await e.type("(a");
      await e.keys("Enter");
      await scrollAway(e);
      await e.run("t.ed.view.dispatch({ changes: { from: 0, to: 8 } })");
      await e.click("9");
      await e.expect(FAR_JOINED.slice(10), "box: 9");
      expect(await e.run(BOXES)).toBe(1);
    },
  },
  "a refused box in a block that was collapsed comes back": {
    async steps(e) {
      await refuse(e);
      await e.run(`t.ed.collapse(t.find("(f x y)"), true)`);
      await e.click("1");
      await stillRefused(e);
      expect(await e.run("t.focused().getClientRects().length")).toBe(1);
    },
  },
  "delete, undo and redo": {
    async steps(e) {
      await e.focus("x");
      await e.keys("Space");
      await e.focus("y");
      await e.keys("Delete");
      await e.expect("(f y) | (g 1 2) | (h 3)", "y");
      await e.focus("(h 3)");
      await e.keys("ControlOrMeta+z");
      await e.expect("(f x y) | (g 1 2) | (h 3)", "y");
      await e.focus("(h 3)");
      await e.keys("ControlOrMeta+Shift+z");
      await e.expect("(f y) | (g 1 2) | (h 3)", "y");
    },
  },
  "copy, cut and paste": {
    async steps(e) {
      const real = e.page.context().browser()?.browserType() === chromium;
      const clip = async (key: string, type: string, data = "") =>
        real
          ? e.keys(`ControlOrMeta+${key}`)
          : e.run(`t.clip("${type}", ${JSON.stringify(data)})`);
      await e.focus("y");
      await clip("c", "copy");
      await e.focus("1");
      await clip("v", "paste", "y");
      await e.expect("(f x y) | (g 1 y 2) | (h 3)", "y");
      await e.focus("x");
      await e.keys("Space");
      await clip("x", "cut");
      await e.expect("(f y) | (g 1 y 2) | (h 3)", "y");
    },
  },
  "a copy of something outside is the focused block's": {
    async steps(e) {
      const copied = (at: string) =>
        e.run(`t.clip("copy", "as it was", ${at})`);
      const label = "document.querySelector('#label')";
      const beside = "t.into.querySelector('#beside')";
      await e.focus("(g 1 2)");
      expect(await copied(label)).toBe("(g 1 2)");
      expect(await copied(beside)).toBe("(g 1 2)");
      // (one that is on a block is that block's)
      expect(await copied(`t.ed.renderer.element(t.find("1"))`)).toBe("1");
      // (with the focus in a box or outside the editor it is the browser's)
      await e.click("y");
      expect(await copied(label)).toBe("as it was");
      expect(await copied("t.focused()")).toBe("as it was");
      await e.keys("Escape");
      await e.clickOn(beside);
      expect(await copied(label)).toBe("as it was");
      expect(await copied(beside)).toBe("as it was");
    },
  },
  "a comment is edited, and its popup stays in the editor": {
    program: `(f x y)\n(g 1 2)\n(h 3) ; ${LONG}\n`,
    height: 200,
    async steps(e) {
      const above = () =>
        e.run(`!!t.ed.view.dom.querySelector(".blocks-comment-above")`);
      await e.focus("(h 3)");
      await expect.poll(above).toBe(true);
      await e.focus("x");
      await expect.poll(above).toBe(false);
      await e.focus("(h 3)");
      await e.keys("Shift+Control+BracketRight");
      await e.expect(`(f x y) | (g 1 2) | (h 3) ; ${LONG}`, `box: ${LONG}`);
      await e.type("four");
      await e.keys("Enter");
      await e.expect("(f x y) | (g 1 2) | (h 3) ; four", "(h 3)");
    },
  },
  "the mode is switched": {
    async steps(e) {
      const mode = () => e.run("t.ed.mode");
      await e.focus("(g 1 2)");
      await e.run(`void t.ed.setMode("text")`);
      await e.expect("(f x y) | (g 1 2) | (h 3)", "the text");
      await e.type("7 ");
      await e.expect("(f x y) | 7 (g 1 2) | (h 3)", "the text");
      await e.run(`void t.ed.setMode("blocks")`);
      await e.focus("7");
      await e.clickOn("t.toggle.button");
      await expect.poll(mode).toBe("text");
      await e.expect("(f x y) | 7 (g 1 2) | (h 3)", "toggle");
    },
  },
  "the mode button has the focus after a press, also when the editor updates during it":
    {
      async steps(e) {
        const text = "(f x y) | (g 1 2) | (h 3)";
        const mode = () => e.run("t.ed.mode");
        const press = async () => {
          const [x, y] = await e.run("t.middle(t.toggle.button)");
          await e.page.mouse.move(x, y);
          await e.page.mouse.down();
          // (WebKit gives a pressed button no focus, and an editor that updates then puts it on its text)
          await e.run("t.ed.view.dispatch({})");
          await e.page.mouse.up();
        };
        await e.focus("(g 1 2)");
        await press();
        await expect.poll(mode).toBe("text");
        await e.page.waitForTimeout(300);
        await e.expect(text, "toggle");
        // (a page that keeps the focus where it is by preventing the press has it stay in the editor)
        await e.run(
          `t.toggle.button.addEventListener("mousedown", (e) => e.preventDefault())`
        );
        await e.run("void t.ed.view.focus()");
        await press();
        await expect.poll(mode).toBe("blocks");
        await e.page.waitForTimeout(300);
        expect(await e.run("t.ed.hasFocus")).toBe(true);
      },
    },
  "the dialog of a program that cannot be blocks": {
    async steps(e) {
      const beside = "t.into.querySelector('#beside')";
      await e.run(`void t.ed.setMode("text")`);
      await e.run(`t.ed.view.dispatch({ changes: { from: 0, insert: "(" } })`);
      const text = "((f x y) | (g 1 2) | (h 3)";
      for (const [field, name] of [
        [beside, "beside"],
        ["document.querySelector('#outside')", "outside"],
      ]) {
        await e.run(`void ${field}.focus()`);
        await e.run("t.toggle.toggle()");
        await e.expect(text, "Close");
        await e.keys("Tab");
        await e.expect(text, "Close");
        // (something of the page that is added now, and takes the focus, does not keep it)
        await e.run(`void t.add(t.into, "input", "late").focus()`);
        await e.expect(text, "Close");
        await e.keys("Escape");
        await e.expect(text, name);
      }
    },
  },
  "the dialog gives the focus back to a field in another shadow root": {
    async steps(e) {
      const text = "((f x y) | (g 1 2) | (h 3)";
      await e.run(`void t.ed.setMode("text")`);
      await e.run(`t.ed.view.dispatch({ changes: { from: 0, insert: "(" } })`);
      await e.run("void t.island.focus()");
      await e.expect(text, "island");
      await e.run("t.toggle.toggle()");
      await e.expect(text, "Close");
      await e.keys("Escape");
      await e.expect(text, "island");
    },
  },
  "help and search": {
    async steps(e) {
      const text = "(f x y) | (g 1 2) | (h 3)";
      await e.focus("(g 1 2)");
      await e.keys("Shift+Control+Slash");
      await e.expect(text, "Close");
      await e.keys("Escape");
      await e.expect(text, "(g 1 2)");
      await e.keys("F3");
      await e.expect(text, "searchString");
      await e.type("3");
      await e.keys("Tab", "Tab");
      await e.expect(text, "isExactMatch");
      await e.keys("Enter");
      await e.expect(text, "3");
    },
  },
  "an edit made elsewhere replaces the focused block": {
    async steps(e) {
      const change = (from: number, to: string, insert: string) =>
        e.run(
          `t.ed.view.dispatch({ changes: { from: ${from}, to: ${to}, insert: "${insert}" } })`
        );
      await e.focus("y");
      await change(5, "6", "(k z)");
      await e.expect("(f x (k z)) | (g 1 2) | (h 3)", "(k z)");
      await change(0, "t.text().length", "");
      await e.expect("", "the text");
    },
  },
  "the focus stays when its block is hidden or scrolled away": {
    program: "(f x y)\n" + "(g 1 2)\n".repeat(60),
    async steps(e) {
      const text = await e.run("t.text().trim().replaceAll('\\n', ' | ')");
      await e.focus("y");
      await e.run(`t.ed.collapse(t.find("(f x y)"), true)`);
      await e.expect(text, "(f x y)");
      // (CodeMirror keeps the line of the text cursor drawn: the cursor goes to the end first)
      await e.run(
        `t.ed.view.dispatch({ selection: { anchor: t.text().length } })`
      );
      await e.run("t.ed.view.scrollDOM.scrollTop = 1e6");
      await e.expect(text, "the text");
    },
  },
  "a key redraws the focused block": {
    async steps(e) {
      const text = "(f x y) | (g 1 2) | (h 3)";
      await e.focus("y");
      await e.keys("Shift+ArrowLeft");
      await e.expect(text, "(f x y)");
      await e.keys("Shift+ArrowRight");
      await e.expect(text, "(f x y)");
      await e.keys("ArrowRight", "ArrowRight");
      await e.expect(text, "f");
      // (the block around it is selected, the focus stays)
      await e.keys("Alt+Equal", "Alt+Equal");
      await e.expect(text, "f");
      expect(await e.run("t.selected()")).toEqual(["(f x y)"]);
    },
  },
  "a focus that is lost right after a press in the editor comes back": {
    async steps(e) {
      const text = "(f x y) | (g 1 2) | (h 3)";
      await e.run(
        `addEventListener("click", () => setTimeout(() => t.focused().blur()), { once: true })`
      );
      const [x, y] = await e.run(`t.point("(g 1 2)")`);
      await e.page.mouse.click(x, y);
      await e.expect(text, "(g 1 2)");
      // (after a press elsewhere the user has left)
      await e.focus("(g 1 2)");
      await e.clickOn("document.querySelector('#label')");
      await e.expect(text, "nothing");
    },
  },
  "the editor is given the focus": {
    async steps(e) {
      const text = "(f x y) | (g 1 2) | (h 3)";
      await e.focus("(g 1 2)");
      await e.clickOn("document.querySelector('#outside')");
      expect(await e.run("t.ed.hasFocus")).toBe(false);
      await e.run("void t.ed.focus()");
      await e.expect(text, "(g 1 2)");
      expect(await e.run("t.ed.hasFocus")).toBe(true);
    },
  },
  "a block is dragged to the trash can": {
    async steps(e) {
      const [x, y] = await e.run(`t.point("(g 1 2)")`);
      const to = await e.run("t.middle(document.querySelector('#trash'))");
      await e.click("y");
      await e.type("why");
      await e.page.mouse.move(x, y);
      await e.page.mouse.down();
      await e.page.mouse.move(x + 20, y + 5, { steps: 3 });
      await e.page.mouse.move(to[0], to[1], { steps: 5 });
      await e.page.mouse.up();
      await e.expect("(f x why) |  | (h 3)", "(h 3)");
    },
  },
};

for (const engine of [chromium, webkit])
  test.describe(engine.name(), () => {
    let browser: Browser;
    test.beforeAll(async () => {
      browser = await engine.launch();
    });
    test.afterAll(() => browser.close());
    for (const [name, { program, height, touch, steps }] of Object.entries(
      STEPS
    ))
      for (const [place, where] of Object.entries(PLACES))
        test(`${engine.name()}, ${place}: ${name}`, async () => {
          const page = await browser.newPage({
            viewport: { width: 1100, height: 800 },
            hasTouch: touch,
          });
          const errors: string[] = [];
          page.on("pageerror", (e) => errors.push(e.message));
          await page.setContent("<!doctype html><body></body>");
          await page.addScriptTag({ content: page_ });
          await page.evaluate(
            ([where, text, h]) => (window as any).t.start(where, text, h),
            [where, program ?? PROGRAM, height ?? 300] as const
          );
          await steps(new Editor(page));
          expect(errors).toEqual([]);
          await page.close();
        });
  });
