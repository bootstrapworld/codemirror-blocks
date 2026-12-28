/**
 * A transaction filter that reads `tr.state` and then refuses the transaction (or replaces it) leaves a mark on the state the transaction
 * started from. CodeMirror's `ParseContext.changes` gives the new parse context the very same `skipped` array as the old one when it is
 * empty, and a parse that stops at the end of the viewport adds the range it skipped to it, in the coordinates of the document it parsed:
 * the one that was refused. The next transaction on the old state maps that range through changes of the document it really has and
 * throws "Position N is out of range for changeset of length M" from `ParseContext.changes`.
 *
 * It needs a language with a stream parser (the Pyret mode is one) and a parse that stops short of the end of the document; plain
 * CodeMirror shows it (spec/language-skips.test.ts). `keepLanguageSkips(state)` is called before such a state is read; the function it
 * returns, called when the state is thrown away, takes back what that parse added.
 */
import type {
  EditorState,
  StateField,
  TransactionSpec,
} from "@codemirror/state";
import { Language } from "@codemirror/language";

type Skips = { context: { skipped: unknown[] } };
// (`Language.state` is not in the declarations; it is the field that holds the parse context of every language)
const languageState = (Language as unknown as { state: StateField<Skips> })
  .state;

export function keepLanguageSkips(state: EditorState): () => void {
  const held = languageState ? state.field(languageState, false) : undefined;
  const skipped = held?.context?.skipped;
  if (!Array.isArray(skipped)) return () => {};
  const n = skipped.length;
  return () => {
    if (skipped.length > n) skipped.length = n;
  };
}

/** the state that `spec` would make of `state`, only to look at: also where the same edit is made after it, that is another transaction, with a parse of its own */
export function trialState(
  state: EditorState,
  spec: TransactionSpec
): EditorState {
  const forget = keepLanguageSkips(state);
  const after = state.update(spec).state;
  forget();
  return after;
}
