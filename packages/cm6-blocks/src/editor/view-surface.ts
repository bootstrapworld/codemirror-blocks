/*
 * The editor object stands in for a CodeMirror 6 `EditorView`: code that holds an `EditorView` (a command, `undo(view)`, a plugin's helper)
 * works on the editor object too. The public members of `EditorView` are forwarded to the real view (`ed.view`), which is kept.
 * `destroy` is the editor's own (it also stops the block layer, then destroys the view).
 */
import { EditorView } from "@codemirror/view";

/** the members of `EditorView` that are forwarded (`destroy` is not: the editor has its own) */
export const VIEW_MEMBERS = [
  "state",
  "viewport",
  "visibleRanges",
  "inView",
  "composing",
  "compositionStarted",
  "root",
  "dom",
  "scrollDOM",
  "contentDOM",
  "dispatch",
  "update",
  "setState",
  "themeClasses",
  "requestMeasure",
  "plugin",
  "documentTop",
  "documentPadding",
  "scaleX",
  "scaleY",
  "elementAtHeight",
  "lineBlockAtHeight",
  "viewportLineBlocks",
  "lineBlockAt",
  "contentHeight",
  "moveByChar",
  "moveByGroup",
  "visualLineSide",
  "moveToLineBoundary",
  "moveVertically",
  "domAtPos",
  "posAtDOM",
  "posAtCoords",
  "posAndSideAtCoords",
  "coordsAtPos",
  "coordsForChar",
  "defaultCharacterWidth",
  "defaultLineHeight",
  "textDirection",
  "textDirectionAt",
  "lineWrapping",
  "bidiSpans",
  "hasFocus",
  "focus",
  "setRoot",
  "scrollSnapshot",
  "setTabFocusMode",
] as const;

/** what `ed` has of an `EditorView` (type only) */
export type ViewSurface = Pick<EditorView, (typeof VIEW_MEMBERS)[number]>;

/** forward the members of `view()` to `target`, except those it has already */
const WHOLE =
  "a program drawn as blocks is, to CodeMirror, one widget for each top-level block, so this answers for the whole top-level block, not for the block or character inside it";

/**
 * The members that answer differently while blocks are drawn, and what to say about each (measured in a browser; the line and height
 * queries are right, only as coarse as the widgets, and are not listed).
 */
export const BLOCK_MODE_NOTES: Partial<Record<keyof ViewSurface, string>> = {
  coordsAtPos: WHOLE,
  coordsForChar:
    "there are no characters on the page inside a block: this is null there",
  posAtCoords: WHOLE,
  posAndSideAtCoords: WHOLE,
  posAtDOM: WHOLE,
  domAtPos: WHOLE,
  moveByChar: WHOLE + ". Move between blocks with `focusNode`",
  moveByGroup: WHOLE + ". Move between blocks with `focusNode`",
  moveVertically: WHOLE + ". Move between blocks with `focusNode`",
  moveToLineBoundary: WHOLE + ". Move between blocks with `focusNode`",
  visualLineSide: WHOLE,
  visibleRanges:
    "the text drawn as blocks is not in it. Use `viewport` for what is on screen, or `roots()`",
};

export function forwardView<T extends object>(
  target: T,
  view: () => EditorView,
  /** called each time one of the forwarded members is used */
  used: (name: (typeof VIEW_MEMBERS)[number]) => void = () => {}
): T & ViewSurface {
  for (const name of VIEW_MEMBERS) {
    if (name in target) continue;
    const method =
      typeof Object.getOwnPropertyDescriptor(EditorView.prototype, name)
        ?.value === "function";
    const of = view as unknown as () => Record<string, unknown>;
    Object.defineProperty(
      target,
      name,
      method
        ? {
            value: (...a: unknown[]) => {
              used(name);
              return (of()[name] as (...x: unknown[]) => unknown)(...a);
            },
          }
        : {
            get: () => {
              used(name);
              return of()[name];
            },
          }
    );
  }
  return target as T & ViewSurface;
}
