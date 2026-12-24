/** @jest-environment jsdom */
/*
 * What is in a `<script>`, a `<textarea>` or an `<svg>` is read as it is because of the name: where the rest would not parse without it, the
 * user cannot delete, cut or drag the name away, and is told why.
 */
import { undo, undoDepth } from "@codemirror/commands";
import { htmlEs, htmlParser, htmlTable } from "@bootstrapworld/cmb6-html";
import { withLocales, spanishEditor } from "../src";
import type { BNode } from "../src/model/types";
import { drag } from "./compat/dnd";
import { all, key, make, text as textOf } from "./helpers";

type Editor = ReturnType<typeof make>;
const DELETE =
  "Cannot delete: this name says how the rest of its element is read; edit it, or delete the whole element";
const MOVE = "Cannot move: this name says how the rest of its element is read";

const find = (ed: Editor, value: string): BNode =>
  all(ed).find((n) => n.value === value)!;
const elementOf = (ed: Editor, value: string): HTMLElement =>
  ed.renderer.element(find(ed, value)) as HTMLElement;
function select(ed: Editor, value: string): HTMLElement {
  ed.focusNode(find(ed, value));
  key(elementOf(ed, value), " ");
  return elementOf(ed, value);
}
function unchanged(ed: Editor, program: string, why: string): void {
  expect(textOf(ed)).toBe(program);
  expect(undoDepth(ed.view.state)).toBe(0);
  expect(ed.said[ed.said.length - 1]).toBe(why);
}

const STAY: [string, string][] = [
  ["script", "<script>if (a < b) f();</script>\n"],
  ["textarea", "<p><textarea>a <b> c</textarea></p>\n"],
  ["svg", '<svg><path d="M0 0" /></svg>\n'],
  ["svg", '<svg width="1"><g><path d="M0 0" /></g></svg>\n'],
  ["math", "<math><mi/></math>\n"],
  ["style", '<style>a::after { content: "<b>" }</style>\n'],
];
test.each(STAY)("Delete does not take the name %s from %j", (name, program) => {
  const ed = make("html", program);
  key(select(ed, name), "Delete");
  unchanged(ed, program, DELETE);
});

const GO: [string, string, string][] = [
  ["div", "<div>a</div>\n", "<x-tag>a</x-tag>\n"],
  // (what is in it is read the same without the name)
  ["script", "<script>f();</script>\n", "<x-tag>f();</x-tag>\n"],
  ["script", '<script src="a"></script>\n', '<x-tag src="a"></x-tag>\n'],
  ["g", "<svg><g><path /></g></svg>\n", "<svg><x-tag><path /></x-tag></svg>\n"],
  ["svg", "<svg><g></g></svg>\n", "<x-tag><g></g></x-tag>\n"],
  ["math", "<math><mi>x</mi></math>\n", "<x-tag><mi>x</mi></x-tag>\n"],
  ["textarea", "<textarea>a b</textarea>\n", "<x-tag>a b</x-tag>\n"],
  ["style", "<style>a > b { }</style>\n", "<x-tag>a > b { }</x-tag>\n"],
  ["title", "<title>a</title>\n", "<x-tag>a</x-tag>\n"],
];
test.each(GO)("Delete takes the name %s from %j", (name, program, want) => {
  const ed = make("html", program);
  key(select(ed, name), "Delete");
  expect(textOf(ed)).toBe(want);
  undo(ed.view);
  expect(textOf(ed)).toBe(program);
});

test("the name goes with what cannot do without it, and the whole element goes", () => {
  const program = '<svg><path d="M0 0" /></svg>\n';
  const ed = make("html", program);
  select(ed, "svg");
  const path = ed.roots()[0].slots.find((s) => s.name === "body")!.nodes[0];
  ed.focusNode(path);
  key(ed.renderer.element(path), " ");
  key(ed.renderer.element(path), "Delete");
  expect(textOf(ed)).toBe("<x-tag></x-tag>\n");
  undo(ed.view);
  ed.focusNode(ed.roots()[0]);
  key(ed.renderer.element(ed.roots()[0]), " ");
  key(ed.renderer.element(ed.roots()[0]), "Delete");
  expect(textOf(ed).trim()).toBe("");
});

test("cut does not take it, and leaves the clipboard as it is; nor does a drag", () => {
  const program = "<script>if (a < b) f();</script>\n<p>c</p>\n";
  const ed = make("html", program);
  const bin = document.createElement("div");
  bin.className = "TrashCan";
  document.body.appendChild(bin);
  drag(elementOf(ed, "script")).dropOnto(bin);
  unchanged(ed, program, DELETE);
  drag(elementOf(ed, "script")).dropOnto(elementOf(ed, "p"));
  unchanged(ed, program, MOVE);
  bin.remove();
  let got = "";
  const e = new Event("cut", { bubbles: true, cancelable: true });
  Object.defineProperty(e, "clipboardData", {
    value: { setData: (_: string, t: string) => (got = t), getData: () => "" },
  });
  select(ed, "script").dispatchEvent(e);
  expect(got).toBe("");
  unchanged(ed, program, DELETE);
});

test("it is said in Spanish", () => {
  const ed = make("html", STAY[0][1], {
    parser: htmlParser as never,
    table: withLocales(htmlTable, { es: htmlEs }),
    editorLocales: { es: spanishEditor },
    locale: "es",
  });
  key(select(ed, "script"), "Delete");
  unchanged(
    ed,
    STAY[0][1],
    "No se puede borrar: este nombre dice cómo se lee el resto de su elemento; edítelo, o borre el elemento entero"
  );
});
