/*
 * The mode of the editor (blocks or text) as CodeMirror state: one immutable value, changed by a transaction that carries the `setMode`
 * effect. `entryDoc` is the document when text mode began (null in blocks): going back to blocks clears the undo history only if the
 * text differs from it, so an edit that nets to zero keeps the history (the net-zero undo rule).
 */
import { StateEffect, StateField, Text } from "@codemirror/state";

export type Mode = "blocks" | "text";
export type ModeState = { readonly mode: Mode; readonly entryDoc: Text | null };

export const setMode = StateEffect.define<Mode>();

export const modeField = StateField.define<ModeState>({
  create: () => ({ mode: "blocks", entryDoc: null }),
  update(v, tr) {
    let next = v;
    for (const e of tr.effects)
      if (e.is(setMode) && e.value !== next.mode)
        next = {
          mode: e.value,
          entryDoc: e.value === "text" ? tr.newDoc : null,
        };
    return next;
  },
});
