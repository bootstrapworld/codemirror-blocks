/** @jest-environment jsdom */
/*
 * Twenty-ninth round: the text/blocks toggle. `ed.setMode` and `ed.mode` (lezer-view.ts), the button and the dialog (mode.ts). The animation is
 * morph.ts (Playwright: e2e/ported/morph.e2e.ts); jsdom has no `Element.animate`, so every switch here is at once, as with reduced motion.
 */
import { redo, undo, undoDepth } from "@codemirror/commands";
import { make } from "./helpers";
import { mountModeToggle } from "../src/mode";

const SRC = "(a 1)\n(b 2)\n";
const press = (el: Element) =>
  el.dispatchEvent(new MouseEvent("click", { bubbles: true }));

describe("the mode of the editor", () => {
  test("starts as blocks; setMode switches, and says so to who listens", () => {
    const ed = make("scheme", SRC);
    const seen: string[] = [];
    const stop = ed.onModeChange((m) => seen.push(m));
    expect(ed.mode).toBe("blocks");
    expect(ed.setMode("text")).toBeNull();
    expect(ed.mode).toBe("text");
    expect(ed.view.dom.querySelector(".blocks-node")).toBeNull();
    expect(ed.setMode("blocks")).toBeNull();
    expect(ed.view.dom.querySelector(".blocks-node")).not.toBeNull();
    stop();
    ed.setMode("text");
    expect(seen).toEqual(["text", "blocks"]);
  });

  test("text that does not parse stays text, and the answer says why; it switches once the text is fixed", () => {
    const ed = make("scheme", SRC);
    ed.setMode("text");
    ed.view.dispatch({ changes: { from: 0, to: SRC.length, insert: "(((" } });
    expect(ed.modeProblem()).toMatch(/Missing|Unexpected/);
    expect(ed.setMode("blocks")).toMatch(/Missing|Unexpected/);
    expect(ed.mode).toBe("text");
    ed.setBlockMode(true); // (the old name: silent, and still refused)
    expect(ed.mode).toBe("text");
    ed.view.dispatch({ changes: { from: 0, to: 3, insert: "(f x)" } });
    expect(ed.modeProblem()).toBeNull();
    expect(ed.setMode("blocks")).toBeNull();
    expect(ed.mode).toBe("blocks");
  });

  test("the history is kept over a switch, and starts over when the text was edited in text mode", () => {
    const ed = make("scheme", SRC);
    ed.removeNode(ed.roots()[0]);
    expect(undoDepth(ed.view.state)).toBe(1);
    ed.setMode("text");
    ed.setMode("blocks");
    expect(undoDepth(ed.view.state)).toBe(1);
    ed.setMode("text");
    ed.view.dispatch({ changes: { from: 0, insert: "(z 0)\n" } });
    ed.setMode("blocks");
    expect(undoDepth(ed.view.state)).toBe(0);
  });

  test.each(["scheme", "wescheme", "javascript", "python"])(
    "%s: the history is kept over blocks <-> structured when the text was not edited, and starts over when it was (as with text mode)",
    (lang) => {
      const src =
        lang === "python"
          ? "a = 1\nb = 2\n"
          : lang === "javascript"
            ? "a = 1;\nb = 2;\n"
            : "(a)\n(b)\n";
      const ed = make(lang, src);
      ed.removeNode(ed.roots()[0]);
      const edited = ed.view.state.doc.toString();
      ed.setMode("structured");
      ed.setMode("blocks");
      expect(undoDepth(ed.view.state)).toBe(1);
      ed.setMode("structured");
      undo(ed.view); // an undo made in structured mode reaches the block edit
      expect(ed.view.state.doc.toString()).toBe(src);
      redo(ed.view);
      expect(ed.view.state.doc.toString()).toBe(edited);
      ed.view.dispatch({ changes: { from: 0, insert: " " } });
      ed.setMode("blocks");
      expect(undoDepth(ed.view.state)).toBe(0);
    }
  );

  describe.each(["scheme", "wescheme", "javascript", "python"])(
    "%s: text-mode edits that net to zero keep the history",
    (l) => {
      const prep = () => {
        const ed = make(l);
        const start = ed.view.state.doc.toString();
        ed.removeNode(ed.roots()[0]);
        const after = ed.view.state.doc.toString();
        const depth = undoDepth(ed.view.state);
        expect(depth).toBeGreaterThan(0);
        ed.setMode("text");
        return { ed, start, after, depth };
      };
      const type = (ed: ReturnType<typeof make>, from: number, ins = "x") =>
        ed.view.dispatch({ changes: { from, insert: ins } });
      test("a letter typed and deleted", () => {
        const { ed, after, start, depth } = prep();
        type(ed, 0, " ");
        ed.view.dispatch({ changes: { from: 0, to: 1 } });
        expect(ed.setMode("blocks")).toBeNull();
        expect(undoDepth(ed.view.state)).toBeGreaterThanOrEqual(depth);
        expect(ed.view.state.doc.toString()).toBe(after);
        while (undo(ed.view));
        expect(ed.view.state.doc.toString()).toBe(start);
        while (redo(ed.view));
        expect(ed.view.state.doc.toString()).toBe(after);
      });
      test("the document replaced by the same text", () => {
        const { ed, after, depth } = prep();
        ed.view.dispatch({
          changes: { from: 0, to: after.length, insert: after },
        });
        ed.setMode("blocks");
        expect(undoDepth(ed.view.state)).toBeGreaterThanOrEqual(depth);
      });
      test("a net-zero edit and then a real one clears it", () => {
        const { ed } = prep();
        type(ed, 0, " ");
        ed.view.dispatch({ changes: { from: 0, to: 1 } });
        ed.view.dispatch({
          changes: { from: ed.view.state.doc.length, insert: " " },
        });
        ed.setMode("blocks");
        expect(undoDepth(ed.view.state)).toBe(0);
      });
      test("a real edit clears it", () => {
        const { ed } = prep();
        type(ed, 0, " ");
        ed.setMode("blocks");
        expect(undoDepth(ed.view.state)).toBe(0);
      });
      test("an undo in text mode that restores the starting text keeps it", () => {
        const { ed, after } = prep();
        type(ed, 0, " ");
        // (the text-mode edit is in the history too: undo it)
        undo(ed.view);
        expect(ed.view.state.doc.toString()).toBe(after);
        ed.setMode("blocks");
        expect(undoDepth(ed.view.state)).toBeGreaterThan(0);
      });
    }
  );

  test("a block that has the focus leaves it with the text cursor at its start; the focus stays in the editor", () => {
    const ed = make("scheme", SRC);
    const b = ed.roots()[1];
    ed.focusNode(b);
    ed.setMode("text");
    expect(ed.view.state.selection.main.head).toBe(b.from);
    expect(ed.view.contentDOM.contains(document.activeElement)).toBe(true);
  });

  test("the keys of the blocks do nothing in text mode", () => {
    const ed = make("scheme", SRC);
    ed.setMode("text");
    ed.view.contentDOM.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "F3",
        bubbles: true,
        cancelable: true,
      })
    );
    expect(document.querySelector(".blocks-search")).toBeNull();
    expect(ed.view.contentDOM.getAttribute("role")).toBe("textbox");
  });
});

describe("the toggle button", () => {
  const mount = () => {
    const ed = make("scheme", SRC);
    const root = ed.view.dom.parentElement as HTMLElement;
    return { ed, root, toggle: mountModeToggle(ed, root) };
  };

  test("says which mode a press leads to, and the root's classes follow the mode, also when it is switched in code", () => {
    const { ed, root, toggle } = mount();
    expect(toggle.button.textContent).toContain("Switch to text mode");
    expect(root.className).toContain("blocks");
    press(toggle.button);
    expect(ed.mode).toBe("text");
    expect(toggle.button.textContent).toContain("Switch to blocks mode");
    expect(root.classList.contains("text")).toBe(true);
    ed.setMode("blocks");
    expect(root.classList.contains("blocks")).toBe(true);
    expect(toggle.button.textContent).toContain("Switch to text mode");
    toggle.destroy();
    expect(root.querySelector(".blocks-toggle-btn")).toBeNull();
  });

  test("a press with text that does not parse opens the dialog with the message; Escape closes it and the focus goes back to the button", () => {
    const { ed, root, toggle } = mount();
    ed.setMode("text");
    ed.view.dispatch({ changes: { from: 0, to: SRC.length, insert: "(((" } });
    toggle.button.focus();
    press(toggle.button);
    const dialog = root.querySelector('[role="dialog"]')!;
    expect(dialog.textContent).toContain("Could not convert to Blocks");
    expect(ed.mode).toBe("text");
    dialog.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "Escape",
        bubbles: true,
        cancelable: true,
      })
    );
    expect(root.querySelector('[role="dialog"]')).toBeNull();
    expect(document.activeElement).toBe(toggle.button);
  });
});

describe("three modes (stage A of cm6-plain-mode.md)", () => {
  type M = "text" | "structured" | "blocks";
  const modes: M[] = ["text", "structured", "blocks"];
  const pairs = modes.flatMap((a) =>
    modes.filter((b) => b !== a).map((b) => [a, b] as [M, M])
  );

  test.each(pairs)(
    "%s -> %s keeps the document, selection, history and folds, and says so",
    (a, b) => {
      const ed = make("scheme", SRC);
      ed.removeNode(ed.roots()[0]);
      const depth = undoDepth(ed.view.state);
      if (a !== "blocks") ed.setMode(a);
      ed.view.dispatch({ selection: { anchor: 1, head: 3 } });
      const doc = ed.view.state.doc.toString();
      const seen: M[] = [];
      ed.onModeChange((m) => seen.push(m));
      expect(ed.setMode(b)).toBeNull();
      expect(ed.mode).toBe(b);
      expect(seen).toEqual([b]);
      expect(ed.isBlockMode()).toBe(b === "blocks");
      expect(ed.view.state.doc.toString()).toBe(doc);
      expect(undoDepth(ed.view.state)).toBe(depth);
      if (b !== "blocks") {
        const s = ed.view.state.selection.main;
        expect([s.anchor, s.head]).toEqual([1, 3]);
      }
      expect(ed.view.dom.querySelector(".blocks-node") !== null).toBe(
        b === "blocks"
      );
    }
  );

  test("folds survive a round through every mode", () => {
    const ed = make("scheme", SRC);
    ed.collapseRoot(ed.roots()[0], true);
    for (const m of ["text", "structured", "text", "blocks"] as const)
      ed.setMode(m);
    expect(ed.renderer.isCollapsed(ed.roots()[0])).toBe(true);
    expect(ed.renderer.isCollapsed(ed.roots()[1])).toBe(false);
  });

  test("structured looks and keys like text, and needs no parse; blocks does", () => {
    const ed = make("scheme", SRC);
    ed.setMode("structured");
    expect(ed.view.contentDOM.getAttribute("role")).toBe("textbox");
    ed.view.dispatch({ changes: { from: 0, to: SRC.length, insert: "(((" } });
    expect(ed.modeProblem()).not.toBeNull();
    expect(ed.setMode("blocks")).toMatch(/Missing|Unexpected/);
    expect(ed.mode).toBe("structured");
    expect(ed.setMode("text")).toBeNull();
    expect(ed.setMode("structured")).toBeNull();
    ed.view.dispatch({ changes: { from: 0, to: 3, insert: "(f x)" } });
    expect(ed.setMode("blocks")).toBeNull();
  });

  test("the old boolean calls keep their meaning", () => {
    const ed = make("scheme", SRC);
    ed.setMode(false);
    expect(ed.mode).toBe("text");
    ed.setMode(true);
    expect(ed.mode).toBe("blocks");
    ed.setMode("structured");
    ed.setBlockMode(true);
    expect(ed.mode).toBe("blocks");
  });

  test("the net-zero rule: edits since blocks was left count, across text and structured", () => {
    const ed = make("scheme", SRC);
    ed.removeNode(ed.roots()[0]);
    const depth = undoDepth(ed.view.state);
    ed.setMode("structured");
    ed.view.dispatch({ changes: { from: 0, insert: " " } });
    ed.setMode("text");
    ed.view.dispatch({ changes: { from: 0, to: 1 } });
    ed.setMode("structured");
    ed.setMode("blocks");
    expect(undoDepth(ed.view.state)).toBeGreaterThanOrEqual(depth);
    ed.setMode("structured");
    ed.view.dispatch({ changes: { from: 0, insert: " " } });
    ed.setMode("text");
    ed.setMode("blocks");
    expect(undoDepth(ed.view.state)).toBe(0);
  });

  test("the announcements name the mode", () => {
    jest.useFakeTimers();
    const ed = make("scheme", SRC);
    const say = (m: M) => {
      ed.setMode(m);
      jest.advanceTimersByTime(600);
      return document.body.textContent;
    };
    expect(say("structured")).toContain("Structured Mode Enabled");
    expect(say("text")).toContain("Text Mode Enabled");
    expect(say("blocks")).toContain("Block Mode Enabled");
    jest.useRealTimers();
  });

  test("the cycling button: text, structured, blocks, text; classes and labels follow", () => {
    const ed = make("scheme", SRC);
    const root = ed.view.dom.parentElement as HTMLElement;
    const t = mountModeToggle(ed, root, { cycle: true });
    ed.setMode("text");
    expect(t.button.textContent).toContain("Switch to structured mode");
    press(t.button);
    expect(ed.mode).toBe("structured");
    expect(root.classList.contains("structured")).toBe(true);
    expect(root.classList.contains("text")).toBe(false);
    expect(t.button.textContent).toContain("Switch to blocks mode");
    press(t.button);
    expect(ed.mode).toBe("blocks");
    expect(root.classList.contains("blocks")).toBe(true);
    press(t.button);
    expect(ed.mode).toBe("text");
  });

  test("the plain button keeps the old pair, and takes structured to blocks", () => {
    const ed = make("scheme", SRC);
    const root = ed.view.dom.parentElement as HTMLElement;
    const t = mountModeToggle(ed, root);
    ed.setMode("structured");
    expect(t.button.textContent).toContain("Switch to blocks mode");
    press(t.button);
    expect(ed.mode).toBe("blocks");
  });
});
