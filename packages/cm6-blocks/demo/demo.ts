// EXPERIMENT: a page that runs the Lezer block editor in a browser.
import { redo, undo } from "@codemirror/commands";
import { StateEffect, StateField } from "@codemirror/state";
import { Decoration, EditorView, lineNumbers } from "@codemirror/view";
import {
  checkBlockEditor,
  createBlockEditor,
  EditorInternals,
} from "../src/lezer-view";
import { keysProbe, keysNodes } from "../spec/keys-probe";
import { mountModeToggle, ModeToggle } from "../src/mode";
import { outlineStats } from "../src/morph";
import { mountKeyProbe } from "./key-probe";
import { mountSpeechPanel } from "./speech-panel";
import { BIG } from "./samples";
import { spanishEditor } from "../src/locales/es";
import { schemeEs } from "@bootstrapworld/cmb6-scheme";
import { javascriptEs } from "@bootstrapworld/cmb6-javascript";
import { pythonEs } from "@bootstrapworld/cmb6-python";
import { withLocales } from "../src/lezer";
import { schemeParser, schemeTable } from "@bootstrapworld/cmb6-scheme";
import {
  javascriptParser,
  javascriptTable,
} from "@bootstrapworld/cmb6-javascript";
import { pythonParser, pythonTable } from "@bootstrapworld/cmb6-python";
import {
  weschemeParser,
  weschemeTable,
  weschemeEs,
  weschemePlt,
  weschemeClassroom,
} from "@bootstrapworld/cmb6-wescheme";

import { pyretEs, pyretParser, pyretTable } from "@bootstrapworld/cmb6-pyret";
import { htmlEs, htmlParser, htmlTable } from "@bootstrapworld/cmb6-html";
import { jsonEs, jsonParser, jsonTable } from "@bootstrapworld/cmb6-json";
import { cssEs, cssParser, cssTable } from "@bootstrapworld/cmb6-css";
import { rustEs, rustParser, rustTable } from "@bootstrapworld/cmb6-rust";

const LANGS = {
  rust: {
    opts: {
      parser: rustParser as never,
      table: withLocales(rustTable, { es: rustEs }),
    },
    sample: `// a point on a plane
use std::fmt;

#[derive(Debug, Clone)]
struct Point {
    x: i32,
    y: i32,
}

fn distance(a: &Point, b: &Point) -> i32 {
    let dx = a.x - b.x;
    let dy = a.y - b.y;
    dx * dx + dy * dy
}

fn main() {
    let mut total = 0;
    for i in 0..10 {
        total += i;
    }
    match total {
        0 => println!("none"),
        n if n > 5 => println!("big: {}", n),
        _ => (),
    }
}
`,
  },
  css: {
    opts: {
      parser: cssParser as never,
      table: withLocales(cssTable, { es: cssEs }),
    },
    sample: `/* the page's theme */
@import "fonts.css";
:root {
  --accent: #3366cc;
  --gap: 8px;
}
body {
  margin: 0 auto;
  max-width: 40em;
  font-family: Helvetica, sans-serif;
}
nav > a:hover, .card h2 {
  color: var(--accent) !important;
  width: calc(100% - var(--gap));
  transition: color 0.2s ease, width 1s;
}
@media screen and (max-width: 600px) {
  body {
    font-size: 14px;
  }
}
@keyframes fade {
  from { opacity: 0; }
  50% { opacity: 0.5; }
  to { opacity: 1; }
}
`,
  },
  scheme: {
    opts: {
      parser: schemeParser as never,
      table: withLocales(schemeTable, { es: schemeEs }),
    },
    sample: `(define (square x) (* x x))
(define (fact n)
  (if (<= n 1)
      1
      (* n (fact (- n 1)))))
(define (grade score)
  (cond [(>= score 90) "A"]
        [(>= score 80) "B"]
        [else "C"]))
(fact 5)
(square (fact 3))
`,
  },
  wescheme: {
    opts: {
      parser: weschemeParser as never,
      table: withLocales(weschemeTable, {
        es: weschemeEs,
        "en-x-plt": weschemePlt,
        "en-x-class": weschemeClassroom,
      }),
    },
    sample: `(define-struct point (x y))
(define (distance a b)
  (sqrt (+ (sqr (- (point-x a) (point-x b)))
           (sqr (- (point-y a) (point-y b))))))
(define (grade score)
  (cond [(>= score 90) "A"]
        [(>= score 80) "B"]
        [else "C"]))
(let ([p (make-point 3 4)]
      [q (make-point 0 0)])
  (distance p q))
(case (grade 85)
  [("A" "B") 'good]
  [else 'ok])
`,
  },
  pyret: {
    opts: {
      parser: pyretParser as never,
      table: withLocales(pyretTable, { es: pyretEs }),
    },
    sample: `include gdrive-sheets
fun fact(n :: Number) -> Number:
  doc: "the factorial of n"
  if n <= 1:
    1
  else:
    n * fact(n - 1)
  end
where:
  fact(0) is 1
  fact(5) is 120
end

data Shape:
  | circle(radius :: Number)
  | rect(w :: Number, h :: Number)
end

fun area(s :: Shape) -> Number:
  cases (Shape) s:
    | circle(r) => 3 * r * r
    | rect(w, h) => w * h
  end
end

total = for fold(acc from 0, x from [list: 1, 2, 3]):
  acc + fact(x)
end

check:
  area(rect(2, 3)) is 6
  total is 9
end
`,
  },
  json: {
    opts: {
      parser: jsonParser as never,
      table: withLocales(jsonTable, { es: jsonEs }),
    },
    sample: `{
  "name": "fruit-stand",
  "open": true,
  "owner": null,
  "fruit": [
    { "kind": "apple", "price": 0.5 },
    { "kind": "pear", "price": 0.75 }
  ],
  "hours": { "from": 9, "to": 17 }
}
`,
  },
  html: {
    opts: {
      parser: htmlParser as never,
      table: withLocales(htmlTable, { es: htmlEs }),
    },
    sample: `<!DOCTYPE html>
<html>
  <head>
    <title>Fruit</title>
  </head>
  <body>
    <!-- the list -->
    <h1 id="top">Fruit &amp; nuts</h1>
    <ul class="food">
      <li>apples</li>
      <li><a href="#pears">pears</a></li>
    </ul>
    <p>Ripe <b>in autumn</b>.</p>
    <img src="fruit.png" alt="a basket">
  </body>
</html>
`,
  },
  javascript: {
    opts: {
      parser: javascriptParser as never,
      table: withLocales(javascriptTable, { es: javascriptEs }),
    },
    sample: `function fact(n) {
  if (n <= 1) {
    return 1;
  } else {
    return n * fact(n - 1);
  }
}
let total = 0;
for (const x of [1, 2, 3]) {
  total = total + fact(x);
}
while (total > 10) {
  total = total - 10;
}
console.log(total, "done");
`,
  },
  python: {
    opts: {
      parser: pythonParser as never,
      table: withLocales(pythonTable, { es: pythonEs }),
    },
    sample: `def fact(n):
    if n <= 1:
        return 1
    else:
        return n * fact(n - 1)

total = 0
for x in [1, 2, 3]:
    total = total + fact(x)
while total > 10:
    total = total - 10
print(total, "done")
`,
  },
};
type LangName = keyof typeof LANGS;

const $ = <T extends HTMLElement>(id: string) =>
  document.getElementById(id) as T;
let ed: EditorInternals | null = null;
let toggle: ModeToggle | null = null;
let lang: LangName = "scheme";
/** the spoken language the editor is in (a code of the language's table, kept across a new document or language when the new one has it) */
let locale = "en";

function bigDoc(l: LangName): string {
  const s = LANGS[l].sample;
  const per = s.split("\n").length;
  return s.repeat(Math.ceil(3000 / per));
}

/** the options a page (the soak's Chromium runner) may choose per editor; the defaults are those of the demo */
interface ShowOptions {
  lineNumbers?: boolean;
  lineWrapping?: boolean;
  collapseAll?: boolean;
  fastErrors?: boolean;
  skipRoots?: boolean;
  activityLimit?: number | null;
  freshParseBelow?: number | null;
}

function detectStale(): boolean {
  try {
    return localStorage.getItem("cmbDetectStale") === "1";
  } catch {
    return false;
  }
}

/** the page's own marks, to try from the console what the old editor's `markText` did: `demo.mark("1", "background: yellow")` */
const addMark = StateEffect.define<{
  from: number;
  to: number;
  style: string;
} | null>();
const pageMarks = StateField.define({
  create: () => Decoration.none,
  update(marks, tr) {
    marks = marks.map(tr.changes);
    for (const e of tr.effects)
      if (e.is(addMark)) {
        const v = e.value;
        marks = v
          ? marks.update({
              add: [
                Decoration.mark({ attributes: { style: v.style } }).range(
                  v.from,
                  v.to
                ),
              ],
              sort: true,
            })
          : Decoration.none;
      }
    return marks;
  },
  provide: (f) => EditorView.decorations.from(f),
});

/** mark the `nth` place where `code` is written; false if it is not in the program. Only the text of a whole block shows in block mode */
function mark(code: string, style: string, nth = 0): boolean {
  const doc = ed!.view.state.doc.toString();
  let from = doc.indexOf(code);
  for (let i = 0; i < nth && from >= 0; i++) from = doc.indexOf(code, from + 1);
  if (from < 0) return false;
  ed!.view.dispatch({
    effects: addMark.of({ from, to: from + code.length, style }),
  });
  return true;
}

function show(
  text: string,
  reconcile = true,
  anchors = true,
  more: ShowOptions = {}
): void {
  const mode = ed?.mode ?? "blocks"; // (the mode stays across a new document or language)
  toggle?.destroy();
  ed?.destroy();
  $("editor").textContent = "";
  const t0 = performance.now();
  ed = createBlockEditor($("editor"), text, {
    ...LANGS[lang].opts,
    // (the editor's own words in Spanish are a pack of their own, for every language; a language's blocks in Spanish are its table's locale)
    editorLocales: { es: spanishEditor },
    locale,
    extensions: [
      pageMarks,
      ...(more.lineNumbers === false ? [] : [lineNumbers()]),
      ...(more.lineWrapping ? [EditorView.lineWrapping] : []),
    ],
    reconcile,
    anchors,
    // (the browser tests set this, to run with every state frozen and the stale-read detector on: `CMB_DETECT=1` in e2e/playwright.config.ts)
    ...(detectStale() ? { freezeTrees: true, detectStale: true } : {}),
    ...(more.collapseAll ? { collapseAll: true } : {}),
    ...(more.fastErrors === false ? { fastErrors: false } : {}),
    ...(more.skipRoots === false ? { skipRoots: false } : {}),
    ...(more.activityLimit ? { activityLimit: more.activityLimit } : {}),
    ...(more.freshParseBelow !== null && more.freshParseBelow !== undefined
      ? { freshParseBelow: more.freshParseBelow }
      : {}),
    focusToolbar: () =>
      ($("templates").querySelector("button") as HTMLElement | null)?.focus(),
  });
  ed.setMode(mode);
  syncLocales();
  toggle = mountModeToggle(ed, $("app"), {
    cycle: location.search.includes("structured"), // (?structured: the button cycles text, structured, blocks)
    outlines: () => $<HTMLInputElement>("outlines").checked, // (the morph draws a box around each structure: morph.ts)
  });
  const ms = performance.now() - t0;
  const demo = {
    ed,
    lang,
    createMs: ms,
    outlineStats,
    firstDrawMs: -1,
    paintedMs: -1,
    setLanguage,
    setLocale,
    show,
    loadBig,
    loadSample,
    mark,
    clearMarks: () => ed!.view.dispatch({ effects: addMark.of(null) }),
    undo: () => undo(ed!.view),
    redo: () => redo(ed!.view),
    check: () => checkBlockEditor(ed!),
    /** what the soak's `keys` op reads (shared with the jsdom runner) */
    keysProbe: (structured: boolean) => keysProbe(ed!, structured),
    keysNodes: (structured: boolean) => keysNodes(ed!, structured),
  };
  (window as unknown as { demo: unknown }).demo = demo;
  const poll = () => {
    if (
      document.querySelector(".cm-content .blocks-node") ||
      (ed && ed.mode !== "blocks")
    ) {
      demo.firstDrawMs = performance.now();
      requestAnimationFrame(() =>
        setTimeout(() => (demo.paintedMs = performance.now()), 0)
      );
    } else requestAnimationFrame(poll);
  };
  poll();
  const bar = $("templates");
  bar.textContent = "";
  bar.classList.add("blocks-toolbar");
  const lab = document.createElement("span");
  lab.textContent =
    "Tap to insert after the focused block, or press and hold, then drag into the program: ";
  lab.style.cssText =
    "flex: none; align-self: center; font-size: 12px; max-width: 14em;";
  bar.appendChild(lab);
  for (const t of ed.templates()) {
    const b = document.createElement("button");
    b.textContent = t.name;
    b.dataset.template = t.name;
    b.className = "blocks-toolbar-item";
    b.addEventListener("mousedown", (e) => e.preventDefault()); // keep the focus on the block
    b.addEventListener("pointerdown", (e) => ed!.beginTemplateDrag(e, t.name)); // dragging it into the program inserts it there; a plain click inserts it after the focused block
    b.addEventListener("click", () =>
      ed!.insertTemplate(
        t.name,
        (ed!.mode === "blocks" ? ed!.focusedNode() : null) ?? ed!.lastFocused()
      )
    );
    bar.appendChild(b);
  }
  // Tab from the last button goes back into the editor, to the block that had the focus
  if (!bar.dataset.tabs)
    bar.addEventListener("keydown", (e) => {
      const last = bar.querySelector("button:last-of-type");
      if (e.key === "Tab" && !e.shiftKey && e.target === last) {
        e.preventDefault();
        ed!.focusEditor();
      }
    });
  bar.dataset.tabs = "1";
  stats();
}

function stats(): void {
  if (!ed) return;
  const s = ed.stats();
  $("stats").textContent =
    `${ed.view.state.doc.lines} lines, ${ed.doc.program.slots[0].nodes.length} roots, ${ed.view.dom.querySelectorAll(".cm-content > .cm-line > .blocks-node").length} drawn, ` +
    `${s.edits} edits, ${s.rootsRebuilt} roots rebuilt`;
}
/** the menu of spoken languages: what the editor's table offers (hidden when it has only one); the editor's own choice is shown */
function syncLocales(): void {
  const sel = $<HTMLSelectElement>("locale");
  if (!ed) return;
  const have = ed.locales();
  sel.textContent = "";
  for (const l of have) sel.add(new Option(l.name, l.code));
  locale = ed.locale();
  sel.value = locale;
  ($("localeLabel") as HTMLElement).hidden = have.length < 2;
}
function setLocale(code: string): void {
  if (!ed || !ed.setLocale(code)) return;
  locale = code;
  $<HTMLSelectElement>("locale").value = code;
}
function setLanguage(l: LangName): void {
  lang = l;
  $<HTMLSelectElement>("lang").value = l;
  loadSample();
}
function loadSample(): void {
  show(LANGS[lang].sample);
}
function loadBig(): void {
  show(bigDoc(lang));
}

$<HTMLSelectElement>("lang").addEventListener("change", (e) =>
  setLanguage((e.target as HTMLSelectElement).value as LangName)
);
$<HTMLSelectElement>("locale").addEventListener("change", (e) =>
  setLocale((e.target as HTMLSelectElement).value)
);
$("big").addEventListener("click", loadBig);
$("constructs").addEventListener("click", () => show(BIG[lang]));
$("small").addEventListener("click", loadSample);
setInterval(stats, 1000);
const q = new URLSearchParams(location.search);
if (q.has("probe")) mountKeyProbe(); // (?probe: a panel that lists the keys the page receives)
if (q.has("showSpeech")) mountSpeechPanel(); // (?showSpeech: a panel that lists what a screen reader is given)
if (q.get("lang") && q.get("lang")! in LANGS) {
  lang = q.get("lang") as LangName;
  $<HTMLSelectElement>("lang").value = lang;
}
if (q.get("locale")) locale = q.get("locale")!;
if (q.get("big")) loadBig();
else if (q.get("constructs")) show(BIG[lang]);
else loadSample();
