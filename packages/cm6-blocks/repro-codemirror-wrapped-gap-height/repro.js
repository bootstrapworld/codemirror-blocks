import { EditorView, lineNumbers } from "@codemirror/view";

const frames = async (n) => {
  for (let i = 0; i < n; i++)
    await new Promise((resolve) => requestAnimationFrame(resolve));
};

/**
 * 100 short lines, one of `length` characters, and 300 short ones. The editor shows its end. The cursor goes to the line before the long one and
 * then to the line after it, which draws and measures these two, but never the long one: the height map has a gap of one line for it.
 */
async function check(length) {
  const short = (n) => Array.from({ length: n }, (_, i) => `line ${i + 1}`);
  const long = "word ".repeat(length / 5);
  const doc = [...short(100), long, ...short(300)].join("\n");
  const view = new EditorView({
    parent: document.body,
    doc,
    scrollTo: EditorView.scrollIntoView(doc.length),
    extensions: [
      lineNumbers(),
      EditorView.lineWrapping,
      EditorView.theme({
        "&": { height: "300px", width: "300px" },
        ".cm-scroller": { overflow: "auto" },
      }),
    ],
  });
  await frames(5);
  const after = view.state.doc.line(102).from;
  for (const anchor of [view.state.doc.line(100).from, after]) {
    view.dispatch({ selection: { anchor } });
    await frames(5);
  }
  await new Promise((resolve) => setTimeout(resolve, 1000));
  const line = [...view.contentDOM.querySelectorAll(".cm-line")].pop();
  const { top } = view.lineBlockAt(view.posAtDOM(line));
  const number = [
    ...view.dom.querySelectorAll(".cm-lineNumbers .cm-gutterElement"),
  ].pop();
  const drawn = line.getBoundingClientRect().top;
  const result = {
    length,
    gap: view.contentDOM.querySelector(".cm-gap").getBoundingClientRect()
      .height,
    lineAfter: view.lineBlockAt(after).top,
    // how much lower the last line is than CodeMirror thinks, and than its own number
    lineOff: drawn - (view.documentTop + top),
    numberOff: drawn - number.getBoundingClientRect().top,
  };
  view.destroy();
  return result;
}

async function run() {
  // (10 characters fit in one line: the control)
  const results = [await check(10), await check(60), await check(200)];
  window.gapReproResults = results;
  const output = document.createElement("pre");
  output.textContent = results
    .map(
      (r) =>
        `a long line of ${r.length} characters: ${Math.abs(r.lineOff) < 0.5 ? "PASS" : "FAIL"} ` +
        `(the space above the cursor is ${r.gap.toFixed(2)}px high, the line after it starts at ${r.lineAfter.toFixed(2)}px in the height map; ` +
        `the last line is drawn ${r.lineOff.toFixed(2)}px below lineBlockAt, ${r.numberOff.toFixed(2)}px below its number)`
    )
    .join("\n");
  document.body.prepend(output);
}

run().catch((error) => console.error(String(error)));
