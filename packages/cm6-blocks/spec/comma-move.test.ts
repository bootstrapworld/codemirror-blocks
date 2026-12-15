/** @jest-environment jsdom */
// Soak seeds 384871, 217504, 417176: a block moved within a comma expression (`a = 1, b = 2, c`) keeps the commas.
import { walk } from "../src/model/doc";
import { make } from "./helpers";
import type { BNode } from "../src/model/types";

const press = (ed: ReturnType<typeof make>, code: string, n: BNode): void => {
  ed.renderer.element(n).dispatchEvent(
    new KeyboardEvent("keydown", {
      key: code,
      code,
      altKey: true,
      bubbles: true,
      cancelable: true,
    })
  );
};
const nodeAt = (ed: ReturnType<typeof make>, src: string): BNode => {
  const t = ed.view.state.doc.toString();
  let r!: BNode;
  ed.roots().forEach((x) =>
    walk(x, (n) => {
      if (!r && t.slice(n.from, n.to) === src) r = n;
    })
  );
  return r;
};

test.each([
  [
    "a = 1, b = true, c = d\n",
    "b = true",
    "PageUp",
    "b = true, a = 1, c = d\n",
  ],
  [
    "// x\nm = X, m.e = true, m.d = m\n",
    "m.e = true",
    "PageUp",
    "// x\nm.e = true, \nm = X, m.d = m\n",
  ],
  [
    "a = 1, b = true, c = d;\n",
    "b = true",
    "PageUp",
    "b = true, a = 1, c = d;\n",
  ],
  [
    "a = 1, b = true, c = d;\n",
    "b = true",
    "PageDown",
    "a = 1, c = d, b = true;\n",
  ],
  ["f(), 2, g();\n", "2", "PageUp", "2, f(), g();\n"],
])("%j: %s %s", (src, what, key, want) => {
  const ed = make("javascript", src);
  const n = nodeAt(ed, what);
  ed.focusNode(n);
  press(ed, key, n);
  expect(ed.view.state.doc.toString()).toBe(want);
});

// Soak seed 114570: a block moved above a comment that sits at column 0 inside an indented Python block kept the block's indentation.
test("python: a statement moved above a column-0 comment stays in its block", () => {
  const src = "if a:\n    x = 1\n\n# c\n    y = 2\n    h = 3\n";
  const ed = make("python", src);
  const n = nodeAt(ed, "h = 3");
  ed.focusNode(n);
  press(ed, "PageUp", n);
  const out = ed.view.state.doc.toString();
  expect(out).toMatch(/\n {4}h = 3\n/);
  expect(out).not.toMatch(/\nh = 3/);
});
