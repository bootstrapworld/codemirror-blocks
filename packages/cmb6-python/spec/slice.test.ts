/** @jest-environment jsdom */
/* A slice's parts are one list, but its `:` needs no comma beside it (`Slot.tight`). */
import { checkBlockEditor } from "../../cm6-blocks/src/editor/check";
import { walk } from "../../cm6-blocks/src/model/doc";
import { make } from "../../cm6-blocks/spec/helpers";
import type { BNode, Slot } from "../../cm6-blocks/src/model/types";

const open = (src: string): [ReturnType<typeof make>, Slot] => {
  const ed = make("python", src);
  let slot: Slot | undefined;
  ed.roots().forEach((r) =>
    walk(r, (n: BNode) => {
      if (n.kind === "index") slot = n.slots.find((s) => s.name === "index");
    })
  );
  return [ed, slot!];
};
const result = (ed: ReturnType<typeof make>) => {
  expect(ed.errorCount()).toBe(0);
  expect(checkBlockEditor(ed)).toEqual([]);
  return ed.view.state.doc.toString();
};

describe("python slice", () => {
  test.each([
    ["a[:2]", 0, "a[z:2]"],
    ["a[:2]", 1, "a[:z, 2]"],
    ["a[1:]", 1, "a[1, z:]"],
    ["a[1:]", 2, "a[1:z]"],
    ["a[1:2]", 0, "a[z, 1:2]"],
    ["a[1:2]", 1, "a[1, z:2]"],
    ["a[1:2]", 2, "a[1:z, 2]"],
    ["a[1:2]", 3, "a[1:2, z]"],
    ["a[:]", 0, "a[z:]"],
    ["a[:]", 1, "a[:z]"],
    ["a[1, :2]", 1, "a[1, z, :2]"],
  ])("a new block in %s at %i gives %s", (src, index, want) => {
    const [ed, slot] = open(src);
    ed.insertText(slot, index, "z");
    expect(result(ed)).toBe(want);
  });

  test.each([
    ["a[x:y, z]", 2, "a[x:z]"],
    ["a[1:2]", 1, "a[1, 2]"],
    ["a[1:2:3]", 2, "a[1::3]"],
    ["a[1, :2]", 0, "a[:2]"],
    ["a[1, :2]", 2, "a[1, :]"],
    ["a[:2]", 0, "a[2]"],
  ])("removing from %s part %i gives %s", (src, i, want) => {
    const [ed, slot] = open(src);
    ed.removeNode(slot.nodes[i]);
    expect(result(ed)).toBe(want);
  });

  test.each([
    ["a[1:2]", 1, 0, "a[:1, 2]"],
    ["a[1:2]", 1, 3, "a[1, 2:]"],
    ["a[:2]", 0, 2, "a[2:]"],
    ["a[x:y, z]", 3, 1, "a[x, z:y]"],
  ])("moving in %s part %i to %i gives %s", (src, i, index, want) => {
    const [ed, slot] = open(src);
    ed.moveNode(slot.nodes[i], { slot, index });
    expect(result(ed)).toBe(want);
  });
});
