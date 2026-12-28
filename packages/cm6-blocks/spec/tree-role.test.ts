/** @jest-environment jsdom */
/*
 * The tree of blocks as a screen reader needs it: a tree that WebKit accepts (src/editor/tree-role.ts), every item in a group or in the tree
 * itself, and a name for the editor in every mode.
 */
import { EditorView } from "@codemirror/view";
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
  expect(
    Array.from(document.querySelectorAll("[aria-live=assertive]")).map(
      (x) => x.textContent
    )
  ).toContain("inserting.  Use Enter to save, and Alt-Q to cancel");
});
