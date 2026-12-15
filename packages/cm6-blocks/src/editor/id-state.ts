/*
 * Which blocks are selected, and which are collapsed, as CodeMirror state: two fields, each one immutable set of BNode ids (copy on write:
 * a change makes a new Set, the old one is never touched). One effect is one gesture (select all, collapse all: ONE effect with the
 * whole change). They are not in the undo history: a collapse is a view of the text, not an edit.
 *
 * A BNode keeps its id through a reparse (`reconcile` keeps the old objects), so ids are not positions and need no mapping. When the
 * document changes, an id that the tree no longer has drops out; the editor says which are alive through the `aliveIds` facet (its tree
 * field is read first, so the answer is the new tree's).
 */
import {
  EditorState,
  Facet,
  StateEffect,
  type StateEffectType,
  StateField,
  type Extension,
} from "@codemirror/state";

/** the ids that were added to a set and those that were removed from it, by one gesture */
export type IdChange = { add?: readonly number[]; remove?: readonly number[] };

/** the editor's answer to "is this id of a node of the current tree?" for a state (it reads the tree field of that state first) */
export const aliveIds = Facet.define<
  (state: EditorState) => (id: number) => boolean,
  ((state: EditorState) => (id: number) => boolean) | null
>({ combine: (v) => v[0] ?? null });

const EMPTY: ReadonlySet<number> = new Set<number>();

/** a field of an id set, changed by two effects: `replace` (the whole new set) and `change` (ids added and removed) */
function idSetField(): {
  field: StateField<ReadonlySet<number>>;
  replace: StateEffectType<ReadonlySet<number>>;
  change: StateEffectType<IdChange>;
} {
  const replace = StateEffect.define<ReadonlySet<number>>();
  const change = StateEffect.define<IdChange>();
  const field = StateField.define<ReadonlySet<number>>({
    create: () => EMPTY,
    update(v, tr) {
      let next: Set<number> | null = null; // (made at the first change: an update that changes nothing keeps `v` itself)
      let alive: ((id: number) => boolean) | null | undefined;
      const live = (): ((id: number) => boolean) | null =>
        alive === undefined
          ? (alive = tr.state.facet(aliveIds)?.(tr.state) ?? null)
          : alive;
      for (const e of tr.effects) {
        if (e.is(replace)) {
          const l = live();
          next = new Set(l ? [...e.value].filter(l) : e.value);
        } else if (e.is(change)) {
          const l = live();
          next ??= new Set(v);
          for (const id of e.value.remove ?? []) next.delete(id);
          for (const id of e.value.add ?? []) if (!l || l(id)) next.add(id);
        }
      }
      if (tr.docChanged && (next ?? v).size) {
        const l = live();
        if (l) {
          const from: ReadonlySet<number> = next ?? v;
          let gone = false;
          for (const id of from)
            if (!l(id)) {
              gone = true;
              break;
            }
          if (gone) next = new Set([...from].filter(l));
        }
      }
      if (!next) return v;
      if (next.size === 0 && v.size === 0) return v;
      if (sameSet(next, v)) return v;
      return next.size ? next : EMPTY;
    },
  });
  return { field, replace, change };
}

function sameSet(a: ReadonlySet<number>, b: ReadonlySet<number>): boolean {
  if (a.size !== b.size) return false;
  for (const x of a) if (!b.has(x)) return false;
  return true;
}

const sel = idSetField();
const fold = idSetField();

/** the selected blocks (ids) */
export const selectionField = sel.field;
/** the whole new selection */
export const setSelection = sel.replace;
/** ids selected and unselected by one gesture */
export const changeSelection = sel.change;
/** nothing selected */
export const clearSelection = sel.replace.of(EMPTY);
/** the collapsed blocks (ids) */
export const collapsedField = fold.field;
/** the whole new set of collapsed blocks */
export const setCollapsed = fold.replace;
/** ids collapsed and expanded by one gesture */
export const changeCollapsed = fold.change;

/** flip the given ids of the selection: the effect for a gesture that toggles (the state is read when the transaction is made) */
export function toggleSelect(
  state: EditorState,
  ids: readonly number[]
): StateEffect<IdChange> {
  return flip(state.field(selectionField), ids, changeSelection);
}
/** flip the given ids of the collapsed set */
export function toggleFold(
  state: EditorState,
  ids: readonly number[]
): StateEffect<IdChange> {
  return flip(state.field(collapsedField), ids, changeCollapsed);
}
function flip(
  have: ReadonlySet<number>,
  ids: readonly number[],
  effect: StateEffectType<IdChange>
): StateEffect<IdChange> {
  const add: number[] = [];
  const remove: number[] = [];
  for (const id of ids) (have.has(id) ? remove : add).push(id);
  return effect.of({ add, remove });
}

/** the two fields (the fact of which ids are alive comes from the editor: `aliveIds`) */
export const idStateFields: Extension = [selectionField, collapsedField];
