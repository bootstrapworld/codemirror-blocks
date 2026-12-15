// For a language's tests of its table: draw a program and give back the words on its blocks.
import {
  createBlockEditor,
  EditorInternals,
  InternalOptions,
} from "../src/editor/lezer-view";
import { checkBlockEditor } from "../src/editor/check";

const zeroRect = {
  x: 0,
  y: 0,
  width: 0,
  height: 0,
  top: 0,
  left: 0,
  right: 0,
  bottom: 0,
  toJSON: () => ({}),
};
if (!Range.prototype.getClientRects)
  Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
if (!Range.prototype.getBoundingClientRect)
  Range.prototype.getBoundingClientRect = () => zeroRect as DOMRect;

const made: EditorInternals[] = [];
export function drawn(
  options: InternalOptions,
  text: string
): { ed: EditorInternals; words: string } {
  const parent = document.createElement("div");
  document.body.appendChild(parent);
  const ed = createBlockEditor(parent, text, options);
  made.push(ed);
  expect(checkBlockEditor(ed)).toEqual([]);
  const words = ed
    .roots()
    .filter((r) => r.kind !== "error")
    .map((r) => ed.renderer.element(r).textContent ?? "")
    .join(" | ")
    .replace(/\s+/g, " ");
  return { ed, words };
}
afterEach(() => {
  while (made.length) made.pop()!.destroy();
});
