/* eslint-disable @typescript-eslint/no-explicit-any */
// Plain CodeMirror 6, no block code: does the height map pick up a new estimatedHeight of a widget that replaces a line range
// outside the viewport? (inline replace vs block replace)
import { EditorState, StateEffect, StateField } from "@codemirror/state";
import {
  Decoration,
  DecorationSet,
  EditorView,
  WidgetType,
} from "@codemirror/view";

class Box extends WidgetType {
  constructor(readonly h: number) {
    super();
  }
  eq(o: Box) {
    return o.h === this.h;
  }
  toDOM() {
    const d = document.createElement("div");
    d.style.height = this.h + "px";
    d.style.background = "#ddd";
    return d;
  }
  get estimatedHeight() {
    return this.h;
  }
}
const setH = StateEffect.define<number>();
function run(block: boolean) {
  const lines = Array.from({ length: 400 }, (_, i) => "line " + (i + 1));
  const doc = lines.join("\n");
  const st = EditorState.create({ doc });
  const from = st.doc.line(300).from,
    to = st.doc.line(305).to;
  const field = StateField.define<DecorationSet>({
    create: () =>
      Decoration.set([
        Decoration.replace({ widget: new Box(500), block }).range(from, to),
      ]),
    update(v, tr) {
      for (const e of tr.effects)
        if (e.is(setH))
          return Decoration.set([
            Decoration.replace({ widget: new Box(e.value), block }).range(
              from,
              to
            ),
          ]);
      return v.map(tr.changes);
    },
    provide: (f) => EditorView.decorations.from(f),
  });
  const parent = document.createElement("div");
  parent.style.cssText = "height: 300px; width: 400px; display: flex";
  document.body.appendChild(parent);
  const view = new EditorView({
    state: EditorState.create({
      doc,
      extensions: [
        field,
        EditorView.theme({
          "&": { height: "300px" },
          ".cm-scroller": { overflow: "auto" },
        }),
      ],
    }),
    parent,
  });
  const h = () => Math.round(view.lineBlockAt(from).height);
  const out: Record<string, unknown> = {
    block,
    inViewport: view.viewport.to >= from,
    initial: h(),
  };
  view.dispatch({ effects: setH.of(50) });
  out.afterChangeTo50 = h();
  out.contentHeight = Math.round(view.contentHeight);
  view.dispatch({ effects: setH.of(900) });
  out.afterChangeTo900 = h();
  return out;
}
(window as any).result = [run(false), run(true)];
