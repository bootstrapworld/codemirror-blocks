/*
 * The mode of the editor (text, structured or blocks) as CodeMirror state: one immutable value, changed by a transaction that carries the `setMode`
 * effect. `entryDoc` is the document when text mode began (null in blocks): going back to blocks clears the undo history only if the
 * text differs from it, so an edit that nets to zero keeps the history (the net-zero undo rule).
 */
import { StateEffect, StateField, Text } from "@codemirror/state";

export type Mode = "blocks" | "structured" | "text";
export type ModeState = { readonly mode: Mode; readonly entryDoc: Text | null };

export const setMode = StateEffect.define<Mode>();

export const modeField = StateField.define<ModeState>({
  create: () => ({ mode: "blocks", entryDoc: null }),
  // entryDoc rule: set when blocks is left (to text or to structured: both are plain text editing), kept while moving between text and
  // structured (the text is still being edited since the same start), null on entering blocks. So text <-> blocks is exactly as before.
  update(v, tr) {
    let next = v;
    for (const e of tr.effects)
      if (e.is(setMode) && e.value !== next.mode)
        next = {
          mode: e.value,
          entryDoc: e.value === "blocks" ? null : (next.entryDoc ?? tr.newDoc),
        };
    return next;
  },
});

/** a mode as the API takes it: `true` is blocks, `false` is text */
export const asMode = (m: Mode | boolean): Mode =>
  m === true ? "blocks" : m === false ? "text" : m;
