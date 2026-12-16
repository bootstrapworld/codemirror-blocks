import { EditorView, Decoration, WidgetType } from "@codemirror/view";

const frames = async () => {
  for (let i = 0; i < 2; i++)
    await new Promise((resolve) => requestAnimationFrame(resolve));
};

// how: "inline" changes the widgets' style attributes (the control), "stylesheet" makes the same
//      size change with a <style> added to <head>, so that nothing in the editor's DOM changes.
// mode: "min-height" keeps the content box at 600px; "balanced" grows one widget as much as the
//       other shrinks. In both, the content box keeps its height.
// forceFlag: set the private viewState.mustMeasureContent before requestMeasure() (the workaround)
async function check(how, mode, forceFlag = false) {
  const elements = [40, 240].map((height, i) => {
    const element = document.createElement("div");
    element.className = "w" + i;
    element.style.height = height + "px";
    return element;
  });
  const widget = (element) =>
    new (class extends WidgetType {
      toDOM() {
        return element;
      }
    })();
  const decorations = [
    Decoration.widget({
      widget: widget(elements[0]),
      block: true,
      side: 1,
    }).range(1),
  ];
  if (mode === "balanced")
    decorations.push(
      Decoration.widget({
        widget: widget(elements[1]),
        block: true,
        side: 1,
      }).range(3)
    );
  const view = new EditorView({
    parent: document.body,
    doc: "a\nb\nc",
    extensions: [
      EditorView.decorations.of(Decoration.set(decorations)),
      EditorView.theme({
        "&": { height: "auto" },
        ".cm-content": { minHeight: mode === "min-height" ? "600px" : "0px" },
      }),
    ],
  });
  const sheet = document.createElement("style");
  try {
    await document.fonts.ready;
    await frames();
    const before = view.contentDOM.getBoundingClientRect().height;
    const height = mode === "min-height" ? 240 : 140;
    const changed = mode === "min-height" ? [0] : [0, 1];
    if (how === "inline")
      for (const i of changed) elements[i].style.height = height + "px";
    else {
      sheet.textContent =
        changed.map((i) => ".w" + i).join(",") +
        `{height:${height}px!important}`;
      document.head.appendChild(sheet);
    }
    if (forceFlag) view.viewState.mustMeasureContent = true;
    view.requestMeasure();
    await frames();
    const line = view.contentDOM.querySelectorAll(".cm-line")[1];
    const actualTop = line.getBoundingClientRect().top - view.documentTop;
    const recordedTop = view.lineBlockAt(2).top;
    return {
      how,
      mode,
      forceFlag,
      contentHeightBefore: before,
      contentHeightAfter: view.contentDOM.getBoundingClientRect().height,
      recordedTop,
      actualTop,
      errorPx: Math.abs(recordedTop - actualTop),
    };
  } finally {
    sheet.remove();
    view.destroy();
  }
}

async function run() {
  const results = [];
  for (const how of ["inline", "stylesheet"])
    for (const mode of ["min-height", "balanced"])
      results.push(await check(how, mode));
  for (const mode of ["min-height", "balanced"])
    results.push(await check("stylesheet", mode, true));
  window.measureReproResults = results;
  const output = document.createElement("pre");
  output.textContent = results
    .map(
      (r) =>
        `${r.how}, ${r.mode}${r.forceFlag ? ", private flag set" : ""}: ` +
        `${r.errorPx < 1 ? "PASS" : "FAIL"} (line 2 recorded at ${r.recordedTop}px, ` +
        `drawn at ${r.actualTop}px)`
    )
    .join("\n");
  console.log(output.textContent);
  document.body.appendChild(output);
}

run().catch((error) => console.error(String(error)));
