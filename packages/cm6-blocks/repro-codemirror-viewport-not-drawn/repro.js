import { EditorView, Decoration, WidgetType } from "@codemirror/view";

const frames = async (n) => {
  for (let i = 0; i < n; i++)
    await new Promise((resolve) => requestAnimationFrame(resolve));
};

/** a block widget that is `height` pixels high, and says that it will be `estimate` */
class Box extends WidgetType {
  constructor(height, estimate) {
    super();
    this.height = height;
    this.estimate = estimate;
  }
  eq(other) {
    return other.height === this.height && other.estimate === this.estimate;
  }
  get estimatedHeight() {
    return this.estimate;
  }
  toDOM() {
    const element = document.createElement("div");
    element.style.height = this.height + "px";
    element.style.background = "#cde";
    return element;
  }
}

/** how many lines of the document are drawn inside the editor's box */
function linesOnScreen(view) {
  const box = view.scrollDOM.getBoundingClientRect();
  return [...view.contentDOM.querySelectorAll(".cm-line")].filter((line) => {
    const { top, bottom } = line.getBoundingClientRect();
    return bottom > box.top && top < box.bottom;
  }).length;
}

// 100 lines with a widget of 20px above each. `estimate`: what the widgets say; 20 is the control.
async function check(estimate) {
  const doc = Array.from({ length: 100 }, (_, i) => `line ${i + 1}`).join("\n");
  const widget = Decoration.widget({
    widget: new Box(20, estimate),
    block: true,
    side: -1,
  });
  const places = [...doc.matchAll(/^/gm)].map((m) => widget.range(m.index));
  const view = new EditorView({
    parent: document.body,
    doc,
    extensions: [
      EditorView.decorations.of(Decoration.set(places)),
      EditorView.theme({
        "&": { height: "400px" },
        ".cm-scroller": { overflow: "auto" },
      }),
    ],
  });
  const warnings = [];
  const warn = console.warn;
  console.warn = (...args) => warnings.push(args.join(" "));
  try {
    await frames(3);
    view.scrollDOM.scrollTop = view.scrollDOM.scrollHeight / 4;
    await frames(3);
    const afterScroll = linesOnScreen(view);
    await new Promise((resolve) => setTimeout(resolve, 1000));
    const aSecondLater = linesOnScreen(view);
    // any update draws the viewport that was chosen
    view.dispatch({});
    await frames(3);
    return {
      estimate,
      warnings,
      afterScroll,
      aSecondLater,
      afterDispatch: linesOnScreen(view),
    };
  } finally {
    console.warn = warn;
    // (the last one stays in the page, to look at)
    if (estimate === 20) view.destroy();
  }
}

async function run() {
  const results = [await check(20), await check(500)];
  window.viewportReproResults = results;
  const output = document.createElement("pre");
  output.textContent = results
    .map(
      (r) =>
        `estimate ${r.estimate}px, height 20px: ` +
        `${r.aSecondLater ? "PASS" : "FAIL"} (lines on screen after the scroll: ${r.afterScroll}, ` +
        `a second later: ${r.aSecondLater}, after view.dispatch({}): ${r.afterDispatch}; ` +
        `warnings: ${r.warnings.join(", ") || "none"})`
    )
    .join("\n");
  document.body.prepend(output);
}

run().catch((error) => console.error(String(error)));
