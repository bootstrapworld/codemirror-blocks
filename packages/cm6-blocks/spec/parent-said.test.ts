/** @jest-environment jsdom */
import { createLezerBlockEditor } from "../src/lezer-view";
import { OPTS } from "./helpers";

test("block mode: Left from a block with nothing to collapse says the parent", () => {
  const parent = document.createElement("div");
  document.body.appendChild(parent);
  const ed = createLezerBlockEditor(parent, "(f (g 1) 2)", OPTS.scheme);
  const all: ReturnType<typeof ed.roots> = [];
  const walk = (n: (typeof all)[number]): void => {
    all.push(n);
    n.slots.forEach((s) => s.nodes.forEach(walk));
  };
  ed.roots().forEach(walk);
  const one = all.find((n) => n.value === "1")!;
  ed.focusNode(one);
  ed.said.length = 0;
  ed.renderer
    .element(one)
    .dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true })
    );
  expect(ed.said.join("|")).toMatch(/at level 2/);
  // whatever moves the focus (Up onto the parent, a click): to a block that holds the one that had it
  ed.focusNode(one);
  ed.said.length = 0;
  ed.focusNode(one.parent!.parent!);
  expect(ed.said.join("|")).toMatch(/at level 1/);
  // not for a move to a child or a sibling
  ed.said.length = 0;
  ed.focusNode(one);
  expect(ed.said.join("|")).not.toMatch(/at level/);
  ed.destroy();
});
