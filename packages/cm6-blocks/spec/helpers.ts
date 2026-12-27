// shared by the jsdom specs of the Lezer editor
import {
  allowStale,
  createBlockEditor,
  inState,
  EditorInternals,
  InternalOptions,
  treeOf,
} from "../src/editor/lezer-view";
import type { EditorState } from "@codemirror/state";
import { cssParser, cssTable } from "@bootstrapworld/cmb6-css";
import { rustParser, rustTable } from "@bootstrapworld/cmb6-rust";
import { walk } from "../src/model/doc";
import type { BNode } from "../src/model/types";
import { schemeParser, schemeTable } from "@bootstrapworld/cmb6-scheme";
import {
  javascriptParser,
  javascriptTable,
} from "@bootstrapworld/cmb6-javascript";
import { pythonParser, pythonTable } from "@bootstrapworld/cmb6-python";
import { weschemeParser, weschemeTable } from "@bootstrapworld/cmb6-wescheme";
import { pyretParser, pyretTable } from "@bootstrapworld/cmb6-pyret";
import { htmlParser, htmlTable } from "@bootstrapworld/cmb6-html";
import { jsonParser, jsonTable } from "@bootstrapworld/cmb6-json";
import { sqlParser, sqlTable } from "@bootstrapworld/cmb6-sql";
import { xmlParser, xmlTable } from "@bootstrapworld/cmb6-xml";
import { javaParser, javaTable } from "@bootstrapworld/cmb6-java";
import { goParser, goTable } from "@bootstrapworld/cmb6-go";
import { phpParser, phpTable } from "@bootstrapworld/cmb6-php";
import { wastParser, wastTable } from "@bootstrapworld/cmb6-wast";
import { yamlParser, yamlTable } from "@bootstrapworld/cmb6-yaml";
import { sassParser, sassTable } from "@bootstrapworld/cmb6-sass";
import { luaParser, luaTable } from "@bootstrapworld/cmb6-lua";
import { cppParser, cppTable } from "@bootstrapworld/cmb6-cpp";
import { csharpParser, csharpTable } from "@bootstrapworld/cmb6-csharp";

const zeroRect = {
  x: 0,
  y: 0,
  width: 0,
  height: 0,
  top: 0,
  left: 0,
  right: 0,
  bottom: 0,
  toJSON: () => ({}),
};
if (!Range.prototype.getClientRects)
  Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
if (!Range.prototype.getBoundingClientRect)
  Range.prototype.getBoundingClientRect = () => zeroRect as DOMRect;

/** the languages whose programs are calls and values: HTML has neither, so the cases written about `f(1, g(2), 3)` leave it out */
export const withCalls = (l: string): boolean => l !== "html";
export const OPTS: Record<string, InternalOptions> = {
  scheme: { parser: schemeParser as never, table: schemeTable },
  wescheme: { parser: weschemeParser as never, table: weschemeTable },
  javascript: { parser: javascriptParser as never, table: javascriptTable },
  python: { parser: pythonParser as never, table: pythonTable },
  pyret: { parser: pyretParser as never, table: pyretTable },
  html: { parser: htmlParser as never, table: htmlTable },
};
/** languages that `make` knows but whose programs have no calls (and JSON is one value), so the tests written around `OPTS` and `TEXT` do not iterate them */
const MORE_OPTS: Record<string, InternalOptions> = {
  css: { parser: cssParser as never, table: cssTable },
  rust: { parser: rustParser as never, table: rustTable },
  json: { parser: jsonParser as never, table: jsonTable },
  sql: { parser: sqlParser as never, table: sqlTable },
  xml: { parser: xmlParser as never, table: xmlTable },
  java: { parser: javaParser as never, table: javaTable },
  go: { parser: goParser as never, table: goTable },
  php: { parser: phpParser as never, table: phpTable },
  wast: { parser: wastParser as never, table: wastTable },
  yaml: { parser: yamlParser as never, table: yamlTable },
  sass: { parser: sassParser as never, table: sassTable },
  lua: { parser: luaParser as never, table: luaTable },
  cpp: { parser: cppParser as never, table: cppTable },
  csharp: { parser: csharpParser as never, table: csharpTable },
};
export const TEXT: Record<string, string> = {
  scheme: "(f 1 (g 2) 3)\n(h 4)\n(k 5)",
  wescheme: "(f 1 (g 2) 3)\n(h 4)\n(k 5)",
  javascript: "f(1, g(2), 3);\nh(4);\nk(5);",
  python: "f(1, g(2), 3)\nh(4)\nk(5)",
  pyret: "f(1, g(2), 3)\nh(4)\nk(5)",
  html: "<p>one <b>two</b> three</p>\n<ul><li>4</li></ul>\n<p>5</p>",
};
/** the document's text */
export const text = (ed: EditorInternals): string =>
  ed.view.state.doc.toString();
/** every block of the document, a block before the blocks inside it */
export const all = (ed: EditorInternals): BNode[] => {
  const o: BNode[] = [];
  ed.roots().forEach((r) => walk(r, (n) => o.push(n)));
  return o;
};
/** a keydown on `el`; false when something prevented the browser's own action */
export const key = (
  el: Element,
  k: string,
  mods: KeyboardEventInit = {}
): boolean =>
  el.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: k,
      bubbles: true,
      cancelable: true,
      ...mods,
    })
  );
/**
 * A structural snapshot of a tree, for the test that a state's tree is never written to: every node's id, kind, offsets, the id of its
 * parent, the name of its slot, and the ids of its children, one line each.
 */
export function snapshotIn(ed: EditorInternals, state: EditorState): string[] {
  return inState(ed, state, () => snapshot(treeOf(ed, state)));
}
export function snapshot(roots: readonly BNode[]): string[] {
  return allowStale(() => snapshotOf(roots)); // (it looks at states on purpose, old ones too)
}
function snapshotOf(roots: readonly BNode[]): string[] {
  const out: string[] = [];
  const go = (n: BNode, path: string): void => {
    out.push(
      `${path} #${n.id} ${n.kind} ${n.from}-${n.to}${n.keywordTo === undefined ? "" : `/${n.keywordTo}`} parent=${n.parent?.id ?? "-"} slot=${n.slot?.name ?? "-"} ${n.value ?? ""} [${n.slots.map((s) => `${s.name}:${s.nodes.map((c) => c.id).join(",")}${s.owner === n ? "" : "!"}`).join(" ")}]`
    );
    n.slots.forEach((s) =>
      s.nodes.forEach((c, i) => {
        if (c.parent !== n || c.slot !== s)
          out.push(`${path}.${s.name}${i} LINK BROKEN`);
        go(c, `${path}.${s.name}${i}`);
      })
    );
  };
  roots.forEach((r, i) => go(r, `r${i}`));
  return out;
}
const made: EditorInternals[] = [];
export function make(
  l: string,
  text?: string,
  extra: Partial<InternalOptions> = {}
): EditorInternals {
  const parent = document.createElement("div");
  document.body.appendChild(parent);
  // (every node of every state is frozen: a write to a published tree throws where it is made)
  const ed = createBlockEditor(parent, text ?? TEXT[l], {
    ...(OPTS[l] ?? MORE_OPTS[l]),
    freezeTrees: true,
    detectStale: true,
    ...extra,
  });
  made.push(ed);
  return ed;
}
afterEach(() => {
  while (made.length) {
    const ed = made.pop() as EditorInternals;
    const parent = ed.view.dom.parentElement;
    ed.destroy();
    parent?.remove();
  }
});
