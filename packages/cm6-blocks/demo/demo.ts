// The demo: a page that runs the block editor in a browser.
import { LANGUAGES, perLanguage } from "../spec/languages";
import { redo, undo } from "@codemirror/commands";
import { StateEffect, StateField } from "@codemirror/state";
import { foldGutter, foldKeymap, foldService } from "@codemirror/language";
import { Decoration, EditorView, keymap, lineNumbers } from "@codemirror/view";
import {
  matchKeywords,
  pyretFold,
} from "@bootstrapworld/codemirror-lang-pyret";
import { createBlockEditor, EditorInternals } from "../src/editor/lezer-view";
import { checkBlockEditor } from "../src/editor/check";
import { keysProbe, keysNodes } from "../spec/keys-probe";
import { mountModeToggle, ModeToggle } from "../src/ui/mode";
import type { Mode } from "../src/editor/mode-state";
import { outlinePace, outlineStats } from "../src/ui/morph";
import { mountKeyProbe } from "./key-probe";
import { mountSpeechPanel } from "./speech-panel";
import { sharedDocument } from "./shared-document";
import { mountSplitBar } from "./split-bar";
import { spanishEditor } from "../src/feedback/locales/es";
import { withLocales } from "../src/language/lezer";

const LANGS = perLanguage((l) => ({
  opts: {
    parser: l.parser as never,
    table: withLocales(
      // (Pyret in text mode: `fun` marked with its `end`; the highlighting and indentation are the table's own)
      l.id === "pyret"
        ? {
            ...l.table,
            extensions: [...(l.table.extensions ?? []), matchKeywords()],
          }
        : l.table,
      l.spoken
    ),
  },
  sample: l.sample,
  constructs: l.constructs,
}));
for (const l of LANGUAGES)
  document.getElementById("lang")!.append(new Option(l.name, l.id));
type LangName = keyof typeof LANGS;

const $ = <T extends HTMLElement>(id: string) =>
  document.getElementById(id) as T;
let ed: EditorInternals | null = null;
let toggle: ModeToggle | null = null;
/** the second view of the document, when it is shown: an editor of its own, in a mode of its own */
let second: { ed: EditorInternals; toggle: ModeToggle } | null = null;
let shared = sharedDocument();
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

/** what both views of the document are made with */
function editorOptions(more: ShowOptions = {}) {
  return {
    ...LANGS[lang].opts,
    // (the editor's own words in Spanish are a pack of their own, for every language; a language's blocks in Spanish are its table's locale)
    editorLocales: { es: spanishEditor },
    locale,
    extensions: [
      pageMarks,
      // (Pyret: the page's own folding, in every mode; a fold in blocks mode collapses the block, and a collapsed block shows as folded)
      ...(lang === "pyret"
        ? [foldGutter(), keymap.of(foldKeymap), foldService.of(pyretFold)]
        : []),
      ...(more.lineNumbers === false ? [] : [lineNumbers()]),
      ...(more.lineWrapping ? [EditorView.lineWrapping] : []),
      shared.extension,
    ],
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
  };
}

function hideSecond(): void {
  second?.toggle.destroy();
  if (second) shared.remove(second.ed.view);
  second?.ed.destroy();
  second = null;
  $("editor2").textContent = "";
}

mountSplitBar(
  $("splitBar"),
  [$("app"), $("app2")],
  matchMedia("(max-width: 600px)")
);

/** show or hide the second view of the document; it starts in `mode`, or in the mode the first one is not in */
function showSecond(
  on: boolean,
  mode: Mode = ed!.mode === "text" ? "blocks" : "text"
): void {
  hideSecond();
  $("app2").hidden = !on;
  $("splitBar").hidden = !on;
  $("app2").classList.toggle("Editor", on); // (the page has one `.Editor` for each view that is shown)
  $("second").setAttribute("aria-pressed", String(on));
  if (!on) return;
  const other = createBlockEditor(
    $("editor2"),
    ed!.view.state.doc.toString(),
    editorOptions()
  );
  shared.add(other.view);
  other.setMode(mode);
  const button = mountModeToggle(other, $("app2"), {
    cycle: location.search.includes("structured"),
  });
  $("editor2").parentElement!.prepend(button.button);
  second = { ed: other, toggle: button };
}

function show(
  text: string,
  reconcile = true,
  anchors = true,
  more: ShowOptions = {}
): void {
  const mode = ed?.mode ?? "blocks"; // (the mode stays across a new document or language)
  const secondMode = second?.ed.mode;
  hideSecond();
  toggle?.destroy();
  ed?.destroy();
  $("editor").textContent = "";
  shared = sharedDocument();
  const t0 = performance.now();
  ed = createBlockEditor($("editor"), text, {
    ...editorOptions(more),
    reconcile,
    anchors,
  });
  shared.add(ed.view);
  ed.setMode(mode);
  syncLocales();
  toggle = mountModeToggle(ed, $("app"), {
    cycle: location.search.includes("structured"), // (?structured: the button cycles text, structured, blocks)
  });
  // (the button sits in the editor's own corner, not over the toolbar)
  $("editor").parentElement!.prepend(toggle.button);
  if (secondMode) showSecond(true, secondMode);
  const ms = performance.now() - t0;
  const demo = {
    ed,
    lang,
    createMs: ms,
    outlineStats,
    outlinePace,
    firstDrawMs: -1,
    paintedMs: -1,
    setLanguage,
    setLocale,
    show,
    showSecond,
    /** the editor of the second view, or null */
    second: () => second?.ed ?? null,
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
    `${s.edits} edits, ${s.rootsRebuilt} roots rebuilt${heap()}`;
}
/** the JavaScript heap in use, where the browser tells it (`performance.memory`: Chrome and Edge only, and rounded); the DOM is not in it */
function heap(): string {
  const m = (performance as { memory?: { usedJSHeapSize: number } }).memory;
  return m ? `, ${(m.usedJSHeapSize / 1048576).toFixed(1)} MB JS heap` : "";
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
  second?.ed.setLocale(code);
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
$("constructs").addEventListener("click", () => show(LANGS[lang].constructs));
$("small").addEventListener("click", loadSample);
$("second").addEventListener("click", () => showSecond(!second));
setInterval(stats, 1000);
const q = new URLSearchParams(location.search);
if (q.has("probe")) mountKeyProbe(); // (?probe: a panel that lists the keys the page receives)
mountSpeechPanel(); // (a panel with the latest thing a screen reader is given)
if (q.get("lang") && q.get("lang")! in LANGS) {
  lang = q.get("lang") as LangName;
  $<HTMLSelectElement>("lang").value = lang;
}
if (q.get("locale")) locale = q.get("locale")!;
if (q.get("big")) loadBig();
else if (q.get("constructs")) show(LANGS[lang].constructs);
else loadSample();
if (q.has("second")) showSecond(true); // (?second: two views of the document)
