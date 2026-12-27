// CSS keeps `;` between declarations, outside their blocks: moves have to carry it (soak seeds 14648 and 40387).
import type { EditorInternals } from "../src/editor/lezer-view";
import { terminator } from "../../cmb6-css/src/css-semicolons";
import { make } from "./helpers";

const body = (ed: EditorInternals) =>
  ed.roots()[0].slots.find((s) => s.name === "body")!;

test("a declaration and a bare @import need `;`; rules and comments do not", () => {
  expect(terminator("color: red")).toBe(";");
  expect(terminator("--gap: {}")).toBe(";");
  expect(terminator("@import url(a.css)")).toBe(";");
  expect(terminator("color: red;")).toBe("");
  expect(terminator("a:hover { b: c }")).toBe("");
  expect(terminator("/* note: x */")).toBe("");
});

test("declarations moved together keep a `;` between them, and are found again", () => {
  const ed = make("css", "a {\n  x: 1;\n  y: 2;\n  z: 3\n}\n");
  const [x, y] = body(ed).nodes;
  ed.moveNodes([x, y], { slot: body(ed), index: 3 });
  const text = ed.view.state.doc.toString();
  expect(text.replace(/\s+/g, " ")).toContain("z: 3; x: 1; y: 2");
  expect(ed.modeProblem()).toBeNull();
});

test("pasting several declarations keeps them apart", () => {
  const ed = make("css", "a {\n  x: 1;\n}\n");
  ed.pasteTexts(body(ed).nodes[0], ["y: 2", "z: 3"], false);
  expect(ed.view.state.doc.toString().replace(/\s+/g, " ")).toContain(
    "x: 1; y: 2; z: 3"
  );
});
