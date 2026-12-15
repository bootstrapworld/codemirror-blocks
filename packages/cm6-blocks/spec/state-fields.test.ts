/** @jest-environment jsdom */
/* Selection and collapse as CodeMirror state: two immutable id sets (src/id-state.ts), read by the renderer, changed by effects. */
import { EditorInternals } from "../src/editor/lezer-view";
import { checkBlockEditor } from "../src/editor/check";
import { walk } from "../src/model/doc";
import {
  changeCollapsed,
  changeSelection,
  collapsedField,
  selectionField,
  setCollapsed,
  setSelection,
} from "../src/editor/id-state";
import { setSoundsOn, soundField } from "../src/feedback/sound-state";
import { make } from "./helpers";
import type { BNode } from "../src/model/types";

const all = (ed: EditorInternals): BNode[] => {
  const o: BNode[] = [];
  ed.roots().forEach((r) => walk(r, (n) => o.push(n)));
  return o;
};
const calls = (ed: EditorInternals): BNode[] =>
  all(ed).filter((n) => n.slots.some((q) => q.name === "args"));
const picked = (ed: EditorInternals): ReadonlySet<number> =>
  ed.view.state.field(selectionField);

describe("selection field", () => {
  it("is readable from the view state, and an effect changes it", () => {
    const ed = make("scheme");
    expect(picked(ed).size).toBe(0);
    const n = calls(ed)[0];
    ed.view.dispatch({ effects: changeSelection.of({ add: [n.id] }) });
    expect(picked(ed).has(n.id)).toBe(true);
    expect(ed.renderer.isSelected(n)).toBe(true);
    expect(ed.renderer.element(n).getAttribute("aria-selected")).toBe("true");
    ed.view.dispatch({ effects: setSelection.of(new Set()) });
    expect(picked(ed).size).toBe(0);
    expect(ed.renderer.element(n).getAttribute("aria-selected")).toBe("false");
    expect(checkBlockEditor(ed)).toEqual([]);
  });

  it("is copy on write: the old set is never changed", () => {
    const ed = make("scheme");
    const [a, b] = calls(ed);
    ed.renderer.setSelected(a, true);
    const before = picked(ed);
    const copy = new Set(before);
    ed.renderer.setSelected(b, true);
    expect(picked(ed)).not.toBe(before);
    expect(new Set(before)).toEqual(copy);
    expect(before.has(b.id)).toBe(false);
  });

  it("drops the ids of nodes that an edit removed", () => {
    const ed = make("scheme");
    const last = ed.roots()[2];
    ed.renderer.setSelectedMany([last, ...all(ed).slice(0, 1)], true);
    expect(picked(ed).has(last.id)).toBe(true);
    ed.view.dispatch({ changes: { from: last.from - 1, to: last.to } });
    expect(picked(ed).has(last.id)).toBe(false);
    for (const n of ed.renderer.selected())
      expect(ed.doc.byId.get(n.id)).toBe(n);
    expect(checkBlockEditor(ed)).toEqual([]);
  });

  it("is independent in two editors", () => {
    const e1 = make("scheme");
    const e2 = make("scheme");
    e1.renderer.setSelected(calls(e1)[0], true);
    expect(picked(e1).size).toBe(1);
    expect(picked(e2).size).toBe(0);
  });

  it("a dropped speculative state does not change the live selection", () => {
    const ed = make("scheme");
    const n = calls(ed)[0];
    const spec = ed.view.state.update({
      effects: changeSelection.of({ add: [n.id] }),
    }).state;
    expect(spec.field(selectionField).has(n.id)).toBe(true);
    expect(picked(ed).size).toBe(0);
    expect(ed.renderer.isSelected(n)).toBe(false);
  });
});

describe("collapsed field", () => {
  const folded = (ed: EditorInternals): ReadonlySet<number> =>
    ed.view.state.field(collapsedField);

  it("is readable from the view state, and an effect changes it and paints", () => {
    const ed = make("scheme");
    const n = calls(ed)[0];
    expect(folded(ed).size).toBe(0);
    ed.view.dispatch({ effects: changeCollapsed.of({ add: [n.id] }) });
    expect(folded(ed).has(n.id)).toBe(true);
    expect(ed.renderer.isCollapsed(n)).toBe(true);
    const el = ed.renderer.element(n);
    expect(el.getAttribute("aria-expanded")).toBe("false");
    expect(el.classList.contains("blocks-collapsed")).toBe(true);
    ed.view.dispatch({ effects: setCollapsed.of(new Set()) });
    expect(el.getAttribute("aria-expanded")).toBe("true");
    expect(checkBlockEditor(ed)).toEqual([]);
  });

  it("is copy on write, and collapseAll is one new set", () => {
    const ed = make("scheme");
    ed.collapse(calls(ed)[0], true);
    const before = folded(ed);
    const copy = new Set(before);
    let sets = 0;
    let last = before;
    ed.view.dispatch = new Proxy(ed.view.dispatch, {
      apply(t, self, args) {
        t.apply(self, args as never);
        if (ed.view.state.field(collapsedField) !== last) {
          sets++;
          last = ed.view.state.field(collapsedField);
        }
      },
    });
    ed.collapseAll(true);
    expect(sets).toBe(1);
    expect(new Set(before)).toEqual(copy);
    expect(folded(ed).size).toBeGreaterThan(before.size);
  });

  it("drops the ids of removed nodes, is independent per editor, and a dropped state changes nothing", () => {
    const ed = make("scheme");
    const e2 = make("scheme");
    const last = ed.roots()[2];
    ed.collapse(last, true);
    expect(folded(ed).has(last.id)).toBe(true);
    expect(folded(e2).size).toBe(0);
    const spec = ed.view.state.update({
      effects: changeCollapsed.of({ add: [calls(ed)[0].id] }),
    }).state;
    expect(spec.field(collapsedField).size).toBe(2);
    expect(folded(ed).size).toBe(1);
    ed.view.dispatch({ changes: { from: last.from - 1, to: last.to } });
    expect(folded(ed).has(last.id)).toBe(false);
    expect(ed.renderer.collapsedNodes().length).toBe(0);
  });
});

describe("sounds field", () => {
  it("is the option, changed by setSounds, per editor, and a dropped state changes nothing", () => {
    const ed = make("scheme", undefined, { sounds: false });
    const e2 = make("scheme");
    expect(ed.soundsOn()).toBe(false);
    expect(e2.soundsOn()).toBe(true);
    ed.setSounds(true);
    expect(ed.view.state.field(soundField)).toBe(true);
    ed.view.state.update({ effects: setSoundsOn.of(false) });
    expect(ed.soundsOn()).toBe(true);
    e2.setSounds(false);
    expect(e2.soundsOn()).toBe(false);
    expect(ed.soundsOn()).toBe(true);
  });
});
