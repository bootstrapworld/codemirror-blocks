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
      import { javascriptParser, javascriptTable } from "../../cmb6-javascript/src";
      import { pythonParser, pythonTable } from "../../cmb6-python/src";
      import { pyretParser, pyretTable } from "../../cmb6-pyret/src";
      import { lineNumbers } from "@codemirror/view";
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
            where === "open"
              ? shadow(document.body, "open")
              : where === "nested"
                ? shadow(shadow(document.body, "open"), "closed")
                : document.body;
          this.island = add(shadow(document.body, "open"), "input", "island");
          this.closedIsland = add(shadow(document.body, "closed"), "input", "closedIsland");
          add(into, "input", "beside");
          const app = add(into, "div", "app");
          let parent = add(app, "div", "editor");
          parent.style.height = height + "px";
          if (where === "slot") {
            const root = shadow(app, "open");
            add(add(root, "section", "card"), "button", "ofCard");
            add(root.getElementById("card"), "slot", "place");
            root.host.appendChild(parent);
          }
          if (where === "bare") {
            parent = shadow(parent, "closed");
            parent.host.style.height = "100%";
          }
          ed = createBlockEditor(parent, text, { parser: schemeParser, table: schemeTable });
          ed.view.dom.style.height = "100%";
          this.ed = ed;
          this.into = into;
          this.around = parent.parentNode ?? parent;
          this.toggle = mountModeToggle(ed, where === "slot" ? parent : app, { outlines: false });
          this.toggle.button.id = "toggle";
        },
        /** an editor of a language, in an element of its own in \`into\` (\`around\`: beside the first editor) */
        another(into, lang, text) {
          const [parser, table] = {
            scheme: [schemeParser, schemeTable],
            javascript: [javascriptParser, javascriptTable],
            python: [pythonParser, pythonTable],
            pyret: [pyretParser, pyretTable],
          }[lang];
          return createBlockEditor(add(into, "div", "another"), text, { parser, table, extensions: [lineNumbers()] });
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
        /** the elements that match, in the page and in every shadow root */
        seen: (selector) => [document, ...roots.values()].flatMap((r) => [...r.querySelectorAll(selector)]),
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
/** and for what depends on what is around the editor: */
const MORE_PLACES = {
  ...PLACES,
  "a shadow root that holds only the editor, not its mode button": "bare",
  "a slot of a component": "slot",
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
  /** press at one point and move to another (expressions for `run`), with the button still held; gives the point that the pointer is at */
  async drag(from: string, to: string): Promise<[number, number]> {
    const [x, y] = await this.run(from);
    const [toX, toY] = await this.run(to);
    const { mouse } = this.page;
    await mouse.move(x, y);
    await mouse.down();
    await mouse.move(x + 12, y + 4, { steps: 3 });
    await mouse.move(toX, toY, { steps: 5 });
    return [toX, toY];
  }
  async drop(from: string, to: string): Promise<void> {
    await this.drag(from, to);
    await this.page.mouse.up();
  }
  /** how many elements match, in the page and in every shadow root */
  count = (selector: string): Promise<number> =>
    this.run(`t.seen(${JSON.stringify(selector)}).length`);
}

/** where to take hold of a block, and the middle of one of the gaps in it (expressions for `run`) */
const at = (block: string) => `t.point(${JSON.stringify(block)})`;
const gapOf = (block: string, i = 0) =>
  `t.middle(t.ed.renderer.element(t.find(${JSON.stringify(block)})).querySelectorAll(".blocks-gap")[${i}])`;
/** the empty line at the end of the program */
const LAST_LINE = `(() => {
  const c = t.ed.view.coordsAtPos(t.text().length);
  return [c.left + 40, (c.top + c.bottom) / 2];
})()`;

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

/** what is done in every place: the name of the test, its steps, and the program and height of the editor and the places when not the usual ones (`touch`: with a touch screen) */
const STEPS: Record<
  string,
  {
    program?: string;
    height?: number;
    touch?: boolean;
    places?: Record<string, string>;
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
      // (one that is on another block too: Firefox sends it to where the page's selection is)
      expect(await copied(`t.ed.renderer.element(t.find("1"))`)).toBe(
        "(g 1 2)"
      );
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
    places: MORE_PLACES,
    async steps(e) {
      const mode = () => e.run("t.ed.mode");
      await e.focus("(g 1 2)");
      await e.run(`void t.ed.setMode("text")`);
      await e.expect("(f x y) | (g 1 2) | (h 3)", "the text");
      expect(await e.run("t.ed.view.hasFocus")).toBe(true);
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
      places: MORE_PLACES,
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
      // (the second field of a component that gives its focus to the first)
      await e.run(`(() => {
        const host = t.add(document.body, "div", "");
        t.two = host.attachShadow({ mode: "closed", delegatesFocus: true });
        t.add(t.two, "input", "first");
        t.second = t.add(t.two, "input", "second");
      })()`);
      for (const field of ["island", "closedIsland", "second"]) {
        const has = () =>
          e.run(`t.${field}.getRootNode().activeElement === t.${field}`);
        await e.run(`void t.${field}.focus()`);
        expect(await has()).toBe(true);
        await e.run("t.toggle.toggle()");
        await e.expect(text, "Close");
        await e.keys("Escape");
        await expect.poll(has, field).toBe(true);
        await e.page.waitForTimeout(120);
        expect(await has(), field).toBe(true);
        expect(await e.count("dialog, .blocks-mode-error")).toBe(0);
      }
    },
  },
  "help and search": {
    async steps(e) {
      const text = "(f x y) | (g 1 2) | (h 3)";
      await e.focus("(g 1 2)");
      await e.keys("Shift+Control+Slash");
      // (the title first, so that the list opens at its top)
      await e.expect(text, "Keyboard Shortcuts");
      await e.keys("Tab");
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
  "the editor looks as it does in the page": {
    places: MORE_PLACES,
    async steps(e) {
      for (const [lang, text] of Object.entries({
        scheme: "(define (f x) ; words\n  (if (> x 0) x (f 1)))\n",
        javascript:
          "function f(x) {\n  return x > 0 ? x : f(1); // words\n}\nlet y = 2;\n",
        python:
          "def f(x):\n    if x > 0: # words\n        return x\ny = f(1)\n",
      })) {
        // (the styles of every element, here and then in the page: an editor there can bring the page styles that one here lacks)
        const looks = await e.run(`(async () => {
          const seen = [];
          for (const into of [t.around, document.body]) {
            const ed = t.another(into, "${lang}", ${JSON.stringify(text)});
            await new Promise((r) => setTimeout(r, 200));
            seen.push([...ed.view.dom.querySelectorAll("*")].map((el) => {
              const s = getComputedStyle(el);
              return [el.className, [...s].map((name) => name + ": " + s.getPropertyValue(name))];
            }));
            ed.view.dom.parentElement.remove();
            ed.destroy();
          }
          const [a, b] = seen;
          return [
            a.length > 20 && a.length === b.length,
            a.flatMap(([name, list], i) =>
              list.filter((s) => !b[i]?.[1].includes(s)).map((s) => name + " " + s)
            ).slice(0, 10),
          ];
        })()`);
        expect(looks, lang).toEqual([true, []]);
      }
    },
  },
  "the mode button and its dialog look as they do in the page": {
    places: MORE_PLACES,
    async steps(e) {
      await e.run(`void t.ed.setMode("text")`);
      await e.run(`t.ed.view.dispatch({ changes: { from: 0, insert: "(" } })`);
      await e.run("t.toggle.toggle()");
      const look = (selector: string, ...props: string[]) =>
        e.run(`t.seen("${selector}").map((el) => {
          const s = getComputedStyle(el);
          return ${JSON.stringify(props)}.map((p) => s.getPropertyValue(p)).join(", ");
        })`);
      expect(
        await look("#toggle", "position", "width", "height", "border-radius")
      ).toEqual(["absolute, 34px, 34px, 3px"]);
      // (its name is for screen readers only)
      expect(await look("#toggle .btn-title", "position", "width")).toEqual([
        "absolute, 1px",
      ]);
      expect(
        await look(".blocks-mode-error", "position", "background-color")
      ).toEqual(["fixed, rgb(0, 0, 0)"]);
      expect(await look(".blocks-overlay", "position")).toEqual(["fixed"]);
    },
  },
  "the text is not seen under the words that float when the mode is switched": {
    places: MORE_PLACES,
    async steps(e) {
      for (const mode of ["text", "blocks"]) {
        // (at each frame while the words float: is any text of the editor drawn in its color, with the lines not see-through?)
        const seen = await e.run(`(async () => {
          const lines = t.ed.view.contentDOM;
          const out = [];
          t.toggle.toggle();
          const until = performance.now() + 4000;
          while (performance.now() < until) {
            if (document.querySelector(".cmb-morph")) {
              const line = lines.querySelector(".cm-line *");
              const fill = line && getComputedStyle(line).webkitTextFillColor;
              if (fill && fill !== "rgba(0, 0, 0, 0)") out.push(t.ed.mode + " " + fill);
              const { opacity, animationName } = getComputedStyle(lines);
              if (t.ed.mode === "blocks" && opacity === "1" && animationName === "none") out.push("blocks at once");
            } else if (t.ed.mode === "${mode}") break;
            await new Promise(requestAnimationFrame);
          }
          return [t.ed.mode, [...new Set(out)], t.seen("[data-morphing]").length];
        })()`);
        expect(seen).toEqual([mode, [], 0]);
      }
    },
  },
  "a block is dragged to a gap, onto a value and to an empty line": {
    places: MORE_PLACES,
    async steps(e) {
      await e.drop(at("(h 3)"), gapOf("(g 1 2)"));
      await e.expect("(f x y) | (g (h 3) 1 2)", "(h 3)");
      await e.drop(at("(h 3)"), at("y"));
      await e.expect("(f x (h 3)) | (g 1 2)", "(h 3)");
      await e.drop(at("(h 3)"), LAST_LINE);
      // (the line that it was on first is still there, empty)
      await e.expect("(f x) | (g 1 2) |  | (h 3)", "(h 3)");
    },
  },
  "a block goes to the nearest of two gaps that lie over each other": {
    async steps(e) {
      // (during a drag a gap takes the pointer around it too: the gap of the return type lies over the last one of the parameters)
      await e.run(
        `void (t.second = t.another(t.around, "pyret", "fun f(a): 1 end\\nx\\n"))`
      );
      const root = (i: number) =>
        `t.second.renderer.element(t.second.roots()[${i}])`;
      const gap = `t.middle(${root(0)}.querySelector(".blocks-gap[data-slot=params][data-index='1']"))`;
      await e.drop(`t.middle(${root(1)})`, gap);
      await expect
        .poll(() => e.run("t.second.view.state.doc.line(1).text"))
        .toBe("fun f(a, x): 1 end");
    },
  },
  "what is under a dragged block is marked, and its picture follows the pointer":
    {
      async steps(e) {
        const text = "(f x y) | (g 1 2) | (h 3)";
        const picture = async () => {
          const [x0, y0] = await e.run(at("(h 3)"));
          const box = await e.run(
            `t.ed.renderer.element(t.find("(h 3)")).getBoundingClientRect().toJSON()`
          );
          const [x, y] = await e.drag(at("(h 3)"), gapOf("(g 1 2)"));
          expect(await e.count(".blocks-gap.blocks-drop-target")).toBe(1);
          expect(
            await e.run(`t.seen(".blocks-drag-preview").map((el) => {
              const r = el.getBoundingClientRect();
              const s = getComputedStyle(el);
              const near = (a, b) => Math.abs(a - b) <= 1; // (WebKit's pointer is on whole pixels)
              return [
                s.position,
                s.pointerEvents,
                near(r.left, ${x - (x0 - box.left)}) && near(r.top, ${y - (y0 - box.top)}),
              ];
            })`)
          ).toEqual([["fixed", "none", true]]);
        };
        await picture();
        await e.page.mouse.move(
          ...((await e.run(at("1"))) as [number, number])
        );
        expect(await e.count(".blocks-drop-replace")).toBe(1);
        await e.page.mouse.move(
          ...((await e.run(LAST_LINE)) as [number, number])
        );
        expect(await e.count(".blocks-drop-target")).toBe(0);
        expect(await e.count(".cm-dropCursor")).toBe(1);
        await e.keys("Escape");
        await e.page.mouse.up();
        expect(
          await e.count(
            ".blocks-drag-preview, .cm-dropCursor, .blocks-dragging"
          )
        ).toBe(0);
        await e.expect(text, "(h 3)");
        // (in a component that is moved by a transform, `position: fixed` measures from the component)
        await e.run(
          `void (t.into.host && (t.into.host.style.transform = "translate(40px, 30px)"))`
        );
        await e.page.waitForTimeout(350);
        await picture();
        await e.page.mouse.up();
        await e.expect("(f x y) | (g (h 3) 1 2)", "(h 3)");
      },
    },
  "the picture of a dragged block is not cut off by the component": {
    async steps(e) {
      // (with a transform, the component is what `position: fixed` measures from, and what it hides is hidden)
      await e.run(`void (t.into.host && Object.assign(t.into.host.style, {
        transform: "translate(40px, 30px)", overflow: "hidden", color: "rgb(1, 2, 3)",
      }))`);
      await e.page.waitForTimeout(350);
      /** the look of the picture, and whether it is seen at a point under the component */
      const picture = (selector: string) =>
        e.run(`t.seen("${selector}").map((el) => {
          el.style.pointerEvents = "auto"; // (to be found)
          const r = el.getBoundingClientRect();
          const at = el.getRootNode().elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
          el.style.pointerEvents = "";
          const s = getComputedStyle(el);
          return [el.contains(at), s.borderTopWidth, s.overflowX, s.paddingLeft, s.backgroundColor];
        })`);
      const [x, y] = await e.drag(at("(h 3)"), "[400, 700]");
      expect(
        await e.run("t.ed.view.dom.getBoundingClientRect().bottom")
      ).toBeLessThan(y - 50);
      expect(await picture(".blocks-drag-preview")).toEqual([
        [true, "0px", "visible", "0px", "rgba(0, 0, 0, 0)"],
      ]);
      await e.keys("Escape");
      await e.page.mouse.up();
      expect(await e.count(".blocks-drag-preview")).toBe(0);
      // (and that of a template)
      await e.run(`(() => {
        const item = t.add(document.body, "button", "item", "a template");
        item.addEventListener("pointerdown", (ev) => t.ed.beginTemplateDrag(ev, "number"));
      })()`);
      await e.drag("t.middle(document.querySelector('#item'))", `[${x}, ${y}]`);
      expect(await picture(".blocks-drag-ghost")).toEqual([
        [true, "0px", "visible", "12px", "rgb(26, 115, 232)"],
      ]);
      await e.keys("Escape");
      await e.page.mouse.up();
      expect(await e.count(".blocks-drag-ghost")).toBe(0);
    },
  },
  "a block dragged to the edge of the editor scrolls it": {
    program: FAR,
    async steps(e) {
      const { mouse } = e.page;
      const box = await e.run(
        "t.ed.view.scrollDOM.getBoundingClientRect().toJSON()"
      );
      await e.drag(at("(f x y)"), `[${box.left + 200}, ${box.bottom - 3}]`);
      await expect
        .poll(() => e.run("t.ed.view.scrollDOM.scrollTop"))
        .toBeGreaterThan(400);
      // (what it is over is found again as the lines go by)
      await mouse.move(box.left + 200, box.top + 100);
      await mouse.move(
        ...((await e.run(`(() => {
          const y = t.ed.view.scrollDOM.getBoundingClientRect().top + 100;
          const gap = t.seen(".blocks-gap").find((g) => g.getBoundingClientRect().top > y);
          return t.middle(gap);
        })()`)) as [number, number])
      );
      await mouse.up();
      await expect
        .poll(e.text)
        .toMatch(/^\n(\(g 1 2\)\n)+\(g \(f x y\) 1 2\)\n/);
    },
  },
  "a block let go outside the editor is given to the page": {
    async steps(e) {
      await e.run(
        "void (t.given = [], t.ed.options.onDropOutside = (d) => t.given.push(d.text))"
      );
      // (a block that is no place for a drop is not outside)
      await e.drop(at("(h 3)"), at("(g 1 2)"));
      expect(await e.run("t.given")).toEqual([]);
      await e.drop(at("(h 3)"), "t.middle(t.into.querySelector('#beside'))");
      await e.drop(at("(h 3)"), "t.middle(document.querySelector('#outside'))");
      expect(await e.run("t.given")).toEqual(["(h 3)", "(h 3)"]);
      expect(await e.text()).toBe(PROGRAM);
    },
  },
  "a template is dragged from a toolbar in the page, and from one beside the editor":
    {
      async steps(e) {
        await e.run(`(() => {
          for (const [into, id] of [[document.body, "far"], [t.into, "near"]])
            t.add(into, "button", id, "a template").addEventListener("pointerdown", (ev) =>
              t.ed.beginTemplateDrag(ev, "number"));
        })()`);
        const tool = (id: string) => `t.middle(t.seen("#${id}")[0])`;
        const [x, y] = await e.drag(tool("far"), gapOf("(g 1 2)"));
        expect(await e.count(".blocks-gap.blocks-drop-target")).toBe(1);
        // (its name is a little below the pointer)
        expect(
          await e.run(`t.seen(".blocks-drag-ghost").map((el) => {
            const r = el.getBoundingClientRect();
            const near = (a, b) => Math.abs(a - b) <= 1;
            return [
              getComputedStyle(el).position,
              near((r.left + r.right) / 2, ${x + 14}) && near(r.top, ${y + 14}),
            ];
          })`)
        ).toEqual([["fixed", true]]);
        await e.page.mouse.up();
        await expect.poll(e.text).toBe("(f x y)\n(g 0 1 2)\n(h 3)\n");
        await e.drop(tool("near"), gapOf("(h 3)"));
        await expect.poll(e.text).toBe("(f x y)\n(g 0 1 2)\n(h 0 3)\n");
        expect(await e.count(".blocks-drag-ghost")).toBe(0);
      },
    },
  "a block is dragged with a finger, and no text is selected by it": {
    touch: true,
    async steps(e) {
      const send = (type: string, where: string) =>
        e.run(`(() => {
          const [clientX, clientY] = ${where};
          t.held ??= t.ed.renderer.element(t.find("(h 3)"));
          t.held.dispatchEvent(new PointerEvent("${type}", {
            clientX, clientY, pointerId: 7, pointerType: "touch", bubbles: true, cancelable: true, composed: true,
          }));
        })()`);
      /** (what the browser sends when a long press begins to select text: this event does not leave a shadow root) */
      const selects = () =>
        e.run(
          `t.held.dispatchEvent(new Event("selectstart", { bubbles: true, cancelable: true }))`
        );
      await send("pointerdown", at("(h 3)"));
      expect(await selects()).toBe(true);
      await e.page.waitForTimeout(450);
      expect(await selects()).toBe(false);
      await send("pointermove", gapOf("(g 1 2)"));
      await send("pointerup", gapOf("(g 1 2)"));
      await expect.poll(e.text).toBe("(f x y)\n(g (h 3) 1 2)\n\n");
      expect(
        await e.run(
          `t.ed.view.contentDOM.dispatchEvent(new Event("selectstart", { bubbles: true, cancelable: true }))`
        )
      ).toBe(true);
    },
  },
  "a block is dragged to a trash can beside the editor": {
    async steps(e) {
      await e.run(
        `void (t.add(t.into, "div", "bin", "trash").className = "TrashCan")`
      );
      const bin = "t.middle(t.into.querySelector('#bin'))";
      await e.drag(at("(g 1 2)"), bin);
      expect(await e.count("#bin.blocks-drop-target")).toBe(1);
      await e.page.mouse.up();
      await e.expect("(f x y) |  | (h 3)", "(h 3)");
      expect(await e.count("#bin.blocks-drop-target")).toBe(0);
    },
  },
  "nothing around an open dialog can be reached": {
    places: MORE_PLACES,
    async steps(e) {
      // (one that the page has put out of reach itself stays so)
      await e.run(
        `void t.add(document.body, "p", "shut").setAttribute("inert", "yes")`
      );
      const state = () =>
        e.run(`t.seen("*").filter((el) => el.matches("[inert], [aria-hidden]"))
          .map((el) => [el.id || el.className, el.getAttribute("inert"), el.getAttribute("aria-hidden")])`);
      const before = await state();
      /** the fields that take the focus */
      const reached = () =>
        e.run(`t.seen("#outside, #island, #closedIsland, #beside, #ofCard").filter((el) => {
          el.focus();
          return el.getRootNode().activeElement === el;
        }).map((el) => el.id).sort()`);
      const all = await reached();
      expect(all).toEqual([
        "beside",
        "closedIsland",
        "island",
        ...((await e.count("#ofCard")) ? ["ofCard"] : []),
        "outside",
      ]);
      const text = "(f x y) | (g 1 2) | (h 3)";
      for (const [open, close] of [
        ["Shift+Control+Slash", "Escape"],
        ["F3", "Escape"],
      ]) {
        await e.focus("(g 1 2)");
        await e.keys(open);
        await expect.poll(() => e.count(".blocks-overlay")).toBe(1);
        expect(await reached()).toEqual([]);
        expect(
          await e.run(
            `t.seen("#label, #trash, #ofCard").every((el) => el.matches("[inert][aria-hidden=true]"))`
          )
        ).toBe(true);
        await e.keys(close);
        await e.expect(text, "(g 1 2)");
        expect(await state()).toEqual(before);
      }
      expect(await reached()).toEqual(all);
    },
  },
  "the mode button pressed again while the toolbar opens makes the switch at once":
    {
      async steps(e) {
        const mode = () => e.run("t.ed.mode");
        await e.run(`(() => {
          const pane = document.createElement("div");
          pane.className = "toolbar-pane";
          pane.textContent = "a toolbar";
          pane.style.transitionDuration = "1.2s"; // (time enough for two presses on a busy computer)
          t.toggle.button.after(pane);
          t.ed.setMode("text");
        })()`);
        await e.page.waitForTimeout(1300);
        const twice: (() => Promise<void>)[] = [
          async () => {
            const [x, y] = await e.run("t.middle(t.toggle.button)");
            await e.press(x, y, 20);
            await e.press(x, y, 20);
          },
          async () => {
            await e.run("void t.toggle.button.focus()");
            await e.keys("Enter", "Enter");
          },
        ];
        for (const press of twice) {
          await press();
          // (the second one says "now", it does not switch back)
          expect(await mode()).toBe("blocks");
          await e.page.waitForTimeout(300);
          expect(await mode()).toBe("blocks");
          await e.run(`void t.ed.setMode("text")`);
          await e.page.waitForTimeout(1300);
        }
        // (any other press ends the wait too)
        await e.clickOn("t.toggle.button");
        expect(await mode()).toBe("text");
        await e.clickOn("t.into.querySelector('#beside')");
        expect(await mode()).toBe("blocks");
      },
    },
  "a box is left for a field in another component": {
    async steps(e) {
      const fields = ["island", "closedIsland"];
      let y = "y";
      for (const field of fields) {
        const next = `${y}${y}`;
        await e.click(y);
        await e.type(next);
        await e.clickOn(`t.${field}`);
        await e.expect(`(f x ${next}) | (g 1 2) | (h 3)`, field);
        await e.type("typed");
        expect(await e.run(`t.${field}.value`)).toBe("typed");
        // (the editor knows which block it was: it has the focus when the editor is given it, and after an undo)
        await e.run("void t.ed.focus()");
        await e.expect(`(f x ${next}) | (g 1 2) | (h 3)`, next);
        await e.focus("(h 3)");
        await e.keys("ControlOrMeta+z");
        await e.expect(`(f x ${y}) | (g 1 2) | (h 3)`, y);
        await e.keys("ControlOrMeta+Shift+z");
        y = next;
        // (nothing to write)
        await e.click("1");
        await e.clickOn(`t.${field}`);
        await e.expect(`(f x ${y}) | (g 1 2) | (h 3)`, field);
        // (a new block)
        await e.clickOn(GAP);
        await e.type("7");
        await e.clickOn(`t.${field}`);
        await e.expect(`(f x ${y}) | (g 7 1 2) | (h 3)`, field);
        await e.run("void t.ed.focus()");
        await e.expect(`(f x ${y}) | (g 7 1 2) | (h 3)`, "7");
        await e.keys("ControlOrMeta+z");
        // (text typed at the top level)
        await e.run("t.ed.topLevelInput(0, 0, '(a)', 'type')");
        await e.clickOn(`t.${field}`);
        await e.expect(`(a) | (f x ${y}) | (g 1 2) | (h 3)`, field);
        await e.focus("(g 1 2)");
        await e.keys("ControlOrMeta+z");
        // (a script moves the focus)
        await e.click(y);
        await e.type("z");
        await e.run(`void t.${field}.focus()`);
        await e.expect("(f x z) | (g 1 2) | (h 3)", field);
        await e.focus("(g 1 2)");
        await e.keys("ControlOrMeta+z");
      }
      // (a refused one keeps the focus)
      await e.click(y);
      await e.type("(a");
      await e.clickOn("t.closedIsland");
      await e.expect(`(f x ${y}) | (g 1 2) | (h 3)`, "box: (a");
    },
  },
  "a box is left for the second field of a component that gives its focus to the first":
    {
      async steps(e) {
        let name = "y";
        // (a component that says itself that it takes the focus is known by its open root, or by its name)
        for (const [tag, mode, tabindex] of [
          ["div", "closed", ""],
          ["div", "open", "0"],
          ["two-fields", "closed", "0"],
        ]) {
          await e.run(`(() => {
            const host = t.add(document.body, "${tag}", "");
            if ("${tabindex}") host.tabIndex = ${tabindex || -1};
            t.two = host.attachShadow({ mode: "${mode}", delegatesFocus: true });
            t.add(t.two, "input", "first");
            t.add(t.two, "input", "second");
          })()`);
          await e.click(name);
          name += "z";
          await e.type(name);
          await e.clickOn("t.two.getElementById('second')");
          await expect.poll(e.text).toBe(`(f x ${name})\n(g 1 2)\n(h 3)\n`);
          await e.page.waitForTimeout(120);
          expect(
            await e.run("t.two.activeElement?.id"),
            [tag, mode, tabindex].join(" ")
          ).toBe("second");
        }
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
      // (it is marked, also where the editor's styles are not)
      const mark = () =>
        e.run(`(() => {
          const s = getComputedStyle(document.querySelector("#trash"));
          return [s.backgroundColor, s.outlineStyle];
        })()`);
      expect(await mark()).toEqual(["rgba(26, 115, 232, 0.35)", "dashed"]);
      await e.page.mouse.up();
      expect(await mark()).toEqual(["rgba(0, 0, 0, 0)", "none"]);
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
    for (const [
      name,
      { program, height, touch, places, steps },
    ] of Object.entries(STEPS))
      for (const [place, where] of Object.entries(places ?? PLACES))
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
