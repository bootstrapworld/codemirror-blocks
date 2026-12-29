/** @jest-environment jsdom */
/*
 * The tree of blocks as a screen reader needs it: a tree that WebKit accepts (src/editor/tree-role.ts), every item in a group or in the tree
 * itself, and a name for the editor in every mode.
 */
import { EditorView } from "@codemirror/view";
import { checkBlockEditor } from "../src/editor/check";
import { key, make, text } from "./helpers";
import { LANGUAGES } from "./languages";

/** what WebKit's `isValidTree` refuses: anything but these on the way down to the items */
function refused(content: Element): string[] {
  const out: string[] = [];
  const look = (el: Element): void => {
    for (const c of Array.from(el.children)) {
      const role = c.getAttribute("role");
      if (role === "treeitem") continue;
      const plain = role === null && /^(DIV|SPAN)$/.test(c.tagName);
      if (!plain && role !== "group" && role !== "presentation")
        out.push(`${c.tagName}.${c.className} role=${role}`);
      look(c);
    }
  };
  look(content);
  return out;
}

/** the items whose nearest element with a role is no group and no tree */
const ungrouped = (content: Element): string[] =>
  Array.from(content.querySelectorAll("[role=treeitem]"))
    .filter(
      (el) =>
        !/^(group|tree)$/.test(
          el.parentElement!.closest("[role]")!.getAttribute("role")!
        )
    )
    .map((el) => el.getAttribute("aria-label")!);

test.each(LANGUAGES.map((l) => l.id))(
  "%s: a valid tree, also after an edit and after text mode",
  (id) => {
    const l = LANGUAGES.find((x) => x.id === id)!;
    const ed = make(id, l.sample);
    const content = ed.view.contentDOM;
    const check = (): void => {
      expect(content.querySelector("[role=treeitem]")).not.toBeNull();
      expect(refused(content)).toEqual([]);
      expect(ungrouped(content)).toEqual([]);
    };
    check();
    ed.view.dispatch({
      changes: { from: ed.view.state.doc.length, insert: "\n\n" },
    });
    check();
    ed.setMode("text");
    ed.setMode("blocks");
    check();
    expect(text(ed)).toBe(l.sample + "\n\n");
  }
);

test("the editor has a name in every mode, and the page can give its own", () => {
  const ed = make("scheme", "(f 1)");
  for (const mode of ["blocks", "structured", "text"] as const) {
    ed.setMode(mode);
    expect(ed.view.contentDOM.getAttribute("aria-label")).toBe("program");
    // (several lines: of a text box, not of a tree)
    expect(ed.view.contentDOM.getAttribute("aria-multiline")).toBe(
      mode === "blocks" ? null : "true"
    );
  }
  const own = make("scheme", "(f 1)", {
    extensions: [EditorView.contentAttributes.of({ "aria-label": "Task 1" })],
  });
  for (const mode of ["blocks", "text"] as const) {
    own.setMode(mode);
    expect(own.view.contentDOM.getAttribute("aria-label")).toBe("Task 1");
  }
});

test("a new block's box says how to use it, not what the block around it is", async () => {
  const ed = make("scheme", "(f 1 2)");
  const one = ed.renderer.element(ed.roots()[0].slots[1].nodes[0]);
  one.focus();
  key(one, "]", { ctrlKey: true });
  await new Promise((r) => setTimeout(r, 120));
  expect(document.activeElement!.classList.contains("blocks-edit")).toBe(true);
  const keys = "inserting.  Use Enter to save, and Alt-Q to cancel";
  expect(document.activeElement!.getAttribute("aria-label")).toBe(keys);
  // (the name of the box is read as it gets the focus: announced too, it would be heard twice)
  expect(ed.said).not.toContain(keys);
});

test("the function in a collapsed call is hidden from a screen reader, also when the block is drawn collapsed", () => {
  const ed = make("scheme", "(f 1 (g 2))");
  const hidden = (n = ed.roots()[0]) =>
    Array.from(
      ed.renderer.element(n).querySelectorAll(":scope > [data-slot]")
    ).map((x) => x.getAttribute("aria-hidden"));
  expect(hidden()).toEqual([null, null]);
  ed.collapse(ed.roots()[0], true);
  expect(hidden()).toEqual(["true", "true"]);
  ed.setMode("text");
  ed.setMode("blocks");
  expect(hidden()).toEqual(["true", "true"]);
  ed.collapse(ed.roots()[0], false);
  expect(hidden()).toEqual([null, null]);
});

test("what a key did is assertive; the summary and the hint are polite", async () => {
  const ed = make("scheme", "(f 1 2)");
  const heard = () =>
    ["assertive", "polite"].map((l) =>
      Array.from(document.querySelectorAll(`.blocks-announcer[aria-live=${l}]`))
        .map((x) => x.textContent)
        .pop()
    );
  await new Promise((r) => setTimeout(r, 80));
  expect(heard()[0]).toBe("");
  expect(heard()[1]).toContain("this program contains 1");
  ed.renderer.element(ed.roots()[0].slots[1].nodes[0]).focus();
  await new Promise((r) => setTimeout(r, 1400));
  expect(heard()).toEqual(["", "Use enter to edit"]);
  ed.say("Moved up");
  await new Promise((r) => setTimeout(r, 80));
  expect(heard()).toEqual(["Moved up", ""]);
});

test.each([
  ["[", "before"],
  ["]", "after"],
])(
  "Ctrl-%s on a top-level block: the box is %s the block, not in it, and the tree stays valid",
  (k, side) => {
    const ed = make("scheme", "(f 1)\n(g 2)");
    const el = ed.renderer.element(ed.roots()[1]);
    const open = (): HTMLInputElement => {
      ed.renderer.element(ed.roots()[1]).focus();
      key(document.activeElement!, k, { ctrlKey: true });
      return ed.view.contentDOM.querySelector<HTMLInputElement>(
        ".blocks-edit"
      )!;
    };
    let box = open();
    expect(document.activeElement).toBe(box);
    // (the block is still the focused one, for the page and for a screen reader)
    expect(ed.focusedNode()).toBe(ed.roots()[1]);
    expect(box.closest(".blocks-node")).toBeNull();
    expect(box.closest(".cm-line")).toBe(el.closest(".cm-line"));
    const where = el.compareDocumentPosition(box);
    expect(!!(where & Node.DOCUMENT_POSITION_PRECEDING)).toBe(
      side === "before"
    );
    expect(refused(ed.view.contentDOM)).toEqual([]);
    // cancelled: nothing is left of it, and the block has the focus again
    key(box, "Escape");
    expect(document.querySelector(".blocks-pending")).toBeNull();
    expect(ed.focusedNode()).toBe(ed.roots()[1]);
    box = open();
    box.value = "9";
    key(box, "Enter");
    expect(document.querySelector(".blocks-pending")).toBeNull();
    expect(text(ed)).toBe(
      side === "before" ? "(f 1)\n9\n(g 2)" : "(f 1)\n(g 2)\n9"
    );
    expect(ed.focusedNode()!.value).toBe("9");
  }
);

test("a comment is a tooltip only under the mouse: a title is read as a description, after the name that has the comment", () => {
  const ed = make("scheme", "; about f\n(f 1)\n(g 2)");
  const roots = ed.roots().filter((n) => n.kind !== "comment");
  const [f, g] = roots.map((n) => ed.renderer.element(n));
  const over = (el: Element, pointerType: string): void => {
    const e = new Event("pointerover", { bubbles: true });
    Object.assign(e, { pointerType });
    el.dispatchEvent(e);
  };
  expect(f.getAttribute("aria-label")).toContain("with comment: about f");
  expect(f.hasAttribute("title")).toBe(false);
  over(f, "touch");
  expect(f.hasAttribute("title")).toBe(false);
  over(f.querySelector("[data-id]")!, "mouse");
  expect(f.getAttribute("title")).toBe("about f");
  expect(checkBlockEditor(ed)).toEqual([]);
  expect(f.getAttribute("title")).toBe("about f");
  over(g, "mouse");
  expect(f.hasAttribute("title")).toBe(false);
});
