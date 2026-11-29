/*
 * Whether the editor makes sounds, as CodeMirror state: one boolean field, set by an effect (`setSounds` of the API). Its first value is
 * the `sounds` option, which the editor gives through the `soundsInitially` facet.
 */
import { Facet, StateEffect, StateField } from "@codemirror/state";

export const soundsInitially = Facet.define<boolean, boolean>({
  combine: (v) => v[0] ?? true,
});
export const setSoundsOn = StateEffect.define<boolean>();
export const soundField = StateField.define<boolean>({
  create: (state) => state.facet(soundsInitially),
  update(v, tr) {
    for (const e of tr.effects) if (e.is(setSoundsOn)) v = e.value;
    return v;
  },
});
