/*
 * The editor's stylesheets, and how they get into the page or the shadow root that something of the editor is in.
 */
import coreCss from "./css/core.css";
import dropTargetCss from "./css/drop-target.css";
import statementsCssText from "./css/statements.css";

/**
 * `css` with every selector under `:where(scope)`: the same specificity, but for that language only. The sheet of the statement languages
 * (`statementsCss`) is part of each of their sheets, and the sheets of the languages a page has used stay in it, so a rule of it that was not
 * scoped drew every other language too (a Scheme definition was a block, not a grid, once C++ had been on the page). No at-rules in it.
 */
export function scopeCss(css: string, scope: string): string {
  return css.replace(/\/\*[\s\S]*?\*\//g, "").replace(
    /([^{}]+)\{/g,
    (_m, sel: string) =>
      sel
        .split(/,(?![^(]*\))/)
        .map((x) => `${scope} ${x.trim()}`)
        .join(", ") + " {"
  );
}

/** the sheets that shadow roots of a page share, by their text */
const adopted = new WeakMap<Document, Map<string, CSSStyleSheet>>();

/**
 * Give a shadow root the sheet `css`; false where the browser cannot. CodeMirror's own sheet is adopted by a shadow root, and an adopted sheet
 * comes after every `<style>` there, though in the page it comes before the editor's: so the editor's are adopted too, after it, and of two
 * rules that weigh the same the editor's holds in both.
 */
function adopt(root: ShadowRoot, css: string): boolean {
  const doc = root.ownerDocument;
  const Sheet = (doc.defaultView as typeof globalThis | null)?.CSSStyleSheet;
  if (!root.adoptedStyleSheets || !Sheet) return false;
  let sheets = adopted.get(doc);
  if (!sheets) adopted.set(doc, (sheets = new Map()));
  let sheet = sheets.get(css);
  if (!sheet) {
    sheet = new Sheet();
    sheet.replaceSync(css);
    sheets.set(css, sheet);
  }
  if (!root.adoptedStyleSheets.includes(sheet))
    root.adoptedStyleSheets = [...root.adoptedStyleSheets, sheet];
  return true;
}

/** put the sheet `css` into the root that `el` is in, once: in the page a `<style data-cm6-blocks="name">`, in a shadow root an adopted sheet */
function put(el: Element, name: string, css: string | undefined): void {
  if (!css) return;
  const root = el.getRootNode() as Document | ShadowRoot;
  if ("host" in root && adopt(root, css)) return;
  const have = Array.from(
    root.querySelectorAll?.("style[data-cm6-blocks]") ?? []
  ).some((s) => s.getAttribute("data-cm6-blocks") === name);
  if (have) return;
  const st = el.ownerDocument.createElement("style");
  st.setAttribute("data-cm6-blocks", name);
  st.textContent = css;
  ((root as Document).head ?? root).appendChild(st);
}

/**
 * The editor's sheets go into the root its element is in, once each: the core one ("core") and one for the language (`table.css`). Nothing
 * else in the page is touched.
 */
export function injectSheets(
  el: Element,
  table: { lang?: string; css?: string }
): void {
  put(el, "core", coreCss);
  // (the statement languages begin their sheet with the shared one)
  const css =
    table.lang && table.css?.startsWith(statementsCssText)
      ? scopeCss(statementsCssText, `:where(.blocks-lang-${table.lang})`) +
        table.css.slice(statementsCssText.length)
      : table.css;
  put(el, table.lang ?? "lang", css);
}

/** are they in the same tree: the page, or one shadow root? Styles reach only what is in their own */
const together = (a: Element, b: Element): boolean =>
  a.getRootNode() === b.getRootNode();

/** the core sheet for `el`, a part of the editor (its mode button) that a page may put outside the shadow root of `editor` */
export function injectBeside(el: Element, editor: Element): void {
  if (!together(el, editor)) injectSheets(el, {});
}

/** the look of a drop target for `el`, an element of the page (a trash can): only that, the rest of the core sheet is not for the page around an editor */
export function injectDropTarget(el: Element, editor: Element): void {
  if (!together(el, editor)) put(el, "drop-target", dropTargetCss);
}
