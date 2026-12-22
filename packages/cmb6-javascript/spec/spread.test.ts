/** @jest-environment jsdom */
/* `...xs` is ONE block, the dots with what they go with: in calls, arrays, objects, parameters and patterns. */
import { checkBlockEditor } from "../../cm6-blocks/src/editor/check";
import { withLocales } from "../../cm6-blocks/src/language/lezer";
import { make, all, text } from "../../cm6-blocks/spec/helpers";
import { javascriptEs, javascriptTable } from "../src";

type Editor = ReturnType<typeof make>;
const block = (ed: Editor, source: string) => {
  const n = all(ed).find((x) => text(ed).slice(x.from, x.to) === source);
  if (!n) throw new Error(`no block ${source}`);
  return n;
};

test.each<[string, string, string, string[]]>([
  ["f(...xs, 1);", "call", "args", ["...xs", "1"]],
  ["f(...g(x));", "call", "args", ["...g(x)"]],
  ["[a, ...b];", "array", "elements", ["a", "...b"]],
  ["x = { ...o, a: 1 };", "object", "properties", ["...o", "a: 1"]],
  ["function f(a, ...rest) {}", "function", "params", ["a", "...rest"]],
  ["g = (...rest) => 1;", "arrow", "params", ["...rest"]],
  ["let [a, ...b] = c;", "pattern", "items", ["a", "...b"]],
  ["let { a, ...b } = c;", "pattern", "items", ["a", "...b"]],
])("%s", (source, kind, name, want) => {
  const ed = make("javascript", source);
  const list = all(ed)
    .find((n) => n.kind === kind)!
    .slots.find((s) => s.name === name)!;
  expect(list.nodes.map((n) => source.slice(n.from, n.to))).toEqual(want);
  expect(checkBlockEditor(ed)).toEqual([]);
});

test.each([
  ["f(...xs, 1);", "...xs", "f(1);"],
  ["f(...xs, 1);", "xs", "f(...___, 1);"],
  ["function f(a, ...rest) {}", "...rest", "function f(a) {}"],
  ["x = { a: 1, ...o };", "...o", "x = { a: 1 };"],
])("%s without %s", (source, what, want) => {
  const ed = make("javascript", source);
  ed.removeNode(block(ed, what));
  expect(text(ed)).toBe(want);
  expect(checkBlockEditor(ed)).toEqual([]);
});

test("moves with its dots", () => {
  const ed = make("javascript", "f(1, ...xs);\ng(2);");
  ed.moveNode(block(ed, "...xs"), { slot: block(ed, "2").slot!, index: 1 });
  expect(text(ed)).toBe("f(1);\ng(2, ...xs);");
});

test("is drawn with its dots and said, in English and in Spanish", () => {
  const says = (ed: Editor) =>
    ed.view.dom
      .querySelector(`[data-id="${block(ed, "...xs").id}"]`)!
      .getAttribute("aria-label");
  const ed = make("javascript", "f(...xs);");
  expect(says(ed)).toBe("spread xs");
  expect(ed.view.dom.querySelector(".blocks-spread")!.textContent).toBe(
    "...xs"
  );
  const es = make("javascript", "f(...xs);", {
    table: withLocales(javascriptTable, { es: javascriptEs }, "es"),
  });
  expect(says(es)).toBe("propagar xs");
});
