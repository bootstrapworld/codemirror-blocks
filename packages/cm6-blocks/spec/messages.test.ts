/** @jest-environment jsdom */
// The words the editor says come from the table's `messages` (English when it has none), and a fixed sentence goes through its `phrases`.
import { createBlockEditor } from "../src/editor/lezer-view";
import { redo, undo } from "@codemirror/commands";
import { englishMessages, type Messages } from "../src";
import { schemeParser, schemeTable } from "@bootstrapworld/cmb6-scheme";
import { describeKinds, summarizeProgram } from "../src/feedback/summary";
import { messagesOf } from "../src/feedback/messages";
import { walk } from "../src/model/doc";
import type { EditorInternals } from "../src/editor/lezer-view";
import type { BNode } from "../src/model/types";

/** a made-up language of words: every message is wrapped, so a test can tell which one was said */
const shout: Partial<Messages> = {
  and: " AND ",
  editing: (w) => `EDIT<${w}>`,
  editingComment: (w) => `EDITCOMMENT<${w}>`,
  inserted: (w) => `INS<${w}>`,
  changed: (w) => `CHG<${w}>`,
  deleted: (w) => `DEL<${w}>`,
  cut: (w) => `CUT<${w}>`,
  copied: (w) => `COPY<${w}>`,
  collapsed: (w) => `COLL<${w}>`,
  cannotPaste: (over, before) => `NOPASTE<${over}|${before}>`,
  undid: (w) => `UNDONE<${w ?? ""}>`,
  redid: (w) => `REDONE<${w ?? ""}>`,
  position: (n, c) => `${n}/${c}`,
  searchingBy: (t, p) => `BY<${t}|${p}>`,
  searchingFor: (t, p) => `FOR<${t}|${p}>`,
  atLevel: (w, l) => `${w}@${l}`,
  inside: " IN ",
  noChildren: "NOKIDS",
  summary: (c) => `TOP<${c}>`,
  nothing: "NOTHING",
  count: (n, l) => `${n}x${l}`,
  list: (p) => p.join(" + "),
  phrases: {
    "Nothing selected": "NADA",
    "Fix the parse errors first": "ARREGLE",
    "Use enter to edit": "ENTER",
  },
};

const mount = (
  messages?: Partial<Messages>,
  text = "(f 1 (g 2) 3)\n(h 4)\n"
) => {
  const parent = document.createElement("div");
  document.body.appendChild(parent);
  return createBlockEditor(parent, text, {
    parser: schemeParser as never,
    table: { ...schemeTable, messages },
    freezeTrees: true,
  });
};
const find = (ed: EditorInternals, src: string): BNode => {
  let f: BNode | null = null;
  ed.roots().forEach((r) =>
    walk(
      r,
      (n) =>
        !f &&
        n.slots.length === 0 &&
        ed.view.state.doc.sliceString(n.from, n.to) === src &&
        (f = n)
    )
  );
  return f!;
};
const key = (el: Element, k: string, mods: Partial<KeyboardEventInit> = {}) =>
  el.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: k,
      bubbles: true,
      cancelable: true,
      ...mods,
    })
  );
const typeInto = (ed: EditorInternals, node: BNode, value: string) => {
  ed.focusNode(node);
  key(ed.renderer.element(node), "Enter");
  const box = ed.view.dom.querySelector(
    "input.blocks-edit"
  ) as HTMLInputElement;
  box.value = value;
  key(box, "Enter");
};
const last = (ed: EditorInternals) => ed.said[ed.said.length - 1];

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

describe("messagesOf", () => {
  test("a table with no messages says the English ones; its own are put over them", () => {
    expect(messagesOf()).toBe(englishMessages);
    const m = messagesOf({ and: " y " });
    expect(m.and).toBe(" y ");
    expect(m.changed("x")).toBe("changed x"); // (the rest stays English)
  });
  test("the English messages are the words the editor always had", () => {
    const m = englishMessages;
    expect(m.editing("x")).toBe(
      "editing x.  Use Enter to save, and Alt-Q to cancel"
    );
    expect(m.cannotPaste(true, false)).toBe("Cannot paste over this node.");
    expect(m.cannotPaste(false, true)).toBe("Cannot paste before this node.");
    expect(m.cannotPaste(false, false)).toBe("Cannot paste after this node.");
    expect(m.undid()).toBe("UNDID");
    expect(m.undid("changed 1")).toBe("UNDID: changed 1");
    expect(m.position(2, 5)).toBe("2 of 5");
    expect(m.count(1, "call")).toBe("1 call");
    expect(m.count(3, "class")).toBe("3 classes");
    expect(m.list(["a"])).toBe("a");
    expect(m.list(["a", "b"])).toBe("a and b");
    expect(m.list(["a", "b", "c"])).toBe("a, b, and c");
  });
});

describe("the program summary", () => {
  const kinds = [
    { type: "call", label: "call" },
    { type: "call", label: "call" },
    { type: "def", label: "definition" },
  ];
  test("is English with no messages, and the table's words with them", () => {
    expect(summarizeProgram(kinds)).toBe(
      "At the top level, this program contains 2 calls and 1 definition."
    );
    expect(summarizeProgram(kinds, {}, messagesOf(shout))).toBe(
      "TOP<2xcall + 1xdefinition>"
    );
    expect(describeKinds([], {}, messagesOf(shout))).toBe("NOTHING");
    expect(
      summarizeProgram(
        [{ type: "c", label: "c", orphan: true }],
        {},
        messagesOf(shout)
      )
    ).toBeNull();
  });
  test("is said when the program is first drawn as blocks", () => {
    expect(mount().said[0]).toBe(
      "At the top level, this program contains 2 calls."
    );
    expect(mount(shout).said[0]).toBe("TOP<2xcall>");
  });
});

describe("what an edit says", () => {
  test("English by default", () => {
    const ed = mount();
    typeInto(ed, find(ed, "4"), "44");
    expect(ed.said).toContain(
      "editing 4.  Use Enter to save, and Alt-Q to cancel"
    );
    expect(ed.said).toContain("changed 44");
    undo(ed.view);
    expect(last(ed)).toBe("UNDID: changed 44");
  });
  test("through the table's messages: editing, changed, undone and redone", () => {
    const ed = mount(shout);
    typeInto(ed, find(ed, "4"), "44");
    expect(ed.said).toContain("EDIT<4>");
    expect(ed.said).toContain("CHG<44>");
    undo(ed.view);
    expect(last(ed)).toBe("UNDONE<CHG<44>>");
    redo(ed.view);
    expect(last(ed)).toBe("REDONE<CHG<44>>");
  });
  test("an insertion says it, and undoing it says what was undone", () => {
    const ed = mount(shout);
    ed.focusNode(find(ed, "4"));
    key(ed.renderer.element(find(ed, "4")), "]", { ctrlKey: true });
    const box = ed.view.dom.querySelector(
      "input.blocks-edit"
    ) as HTMLInputElement;
    box.value = "7";
    key(box, "Enter");
    expect(ed.said).toContain("INS<7>");
    undo(ed.view);
    expect(last(ed)).toBe("UNDONE<INS<7>>");
  });
});

describe("fixed sentences", () => {
  test("go through the phrases, and are English where the table has none for them", () => {
    const ed = mount(shout);
    ed.say("Nothing selected");
    expect(last(ed)).toBe("NADA");
    ed.say("Moved up"); // (not in the table's phrases)
    expect(last(ed)).toBe("Moved up");
    const plain = mount();
    plain.say("Nothing selected");
    expect(last(plain)).toBe("Nothing selected");
  });
  test("a refusal on a damaged program is said in the table's words", () => {
    for (const [messages, said] of [
      [shout, "ARREGLE"],
      [undefined, "Fix the parse errors first"],
    ] as const) {
      const ed = mount(messages, "(f 1 (g 2) 3)\n(h 4)");
      ed.setMode("structured");
      ed.view.dispatch({ selection: { anchor: 5, head: 10 } });
      ed.view.dispatch({
        changes: { from: ed.view.state.doc.length, insert: "\n)" },
      });
      ed.view.contentDOM.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "PageDown",
          code: "PageDown",
          altKey: true,
          bubbles: true,
          cancelable: true,
        })
      );
      expect(last(ed)).toBe(said);
    }
  });
  test("the hint after a literal gets the focus", () => {
    const ed = mount(shout);
    ed.focusNode(find(ed, "4"));
    jest.advanceTimersByTime(1300);
    expect(last(ed)).toBe("ENTER");
  });
});

describe("reading the structure aloud", () => {
  test("the ancestors and the level, in the table's words", () => {
    const ed = mount(shout);
    expect(ed.readAncestors(find(ed, "2"))).toMatch(/ IN .*@/);
    expect(ed.readChildren(find(ed, "2"))).toBe("NOKIDS");
    const en = mount();
    expect(en.readAncestors(find(en, "2"))).toMatch(/, inside .*, at level \d/);
    expect(en.readChildren(find(en, "2"))).toBe("no children");
  });
});

describe("two editors with different words do not share them", () => {
  test("each says its own", () => {
    const a = mount(shout);
    const b = mount();
    typeInto(a, find(a, "4"), "9");
    typeInto(b, find(b, "4"), "9");
    expect(a.said).toContain("CHG<9>");
    expect(a.said).not.toContain("changed 9");
    expect(b.said).toContain("changed 9");
    expect(b.said).not.toContain("CHG<9>");
  });
});
