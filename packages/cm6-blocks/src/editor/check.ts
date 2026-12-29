/*
 * The editor's checker, for tests and the soak: the live block tree, its links, the root decorations and the drawn DOM, each held to what a
 * fresh parse and a fresh drawing of the same text give.
 */
import type { Parser, Tree } from "@lezer/common";
import { contentHash } from "../model/hash";
import { isDamage } from "../language/lezer";
import { withoutSkippedRules } from "../language/skipped-rules";
import {
  checkerAccess,
  isDrawnRoot,
  widgetNode,
  type EditorInternals,
} from "./lezer-view";
import { Renderer } from "../draw/render";
import type { BNode } from "../model/types";

/**
 * How often the editor's tree differed from a fresh parse of the same text
 * while the text had Lezer error nodes, and the editor's roots were exactly what
 * its own (incrementally reparsed) Lezer tree gives. Lezer's incremental parse
 * is not guaranteed to recover from errors the way a fresh parse does.
 */
export const divergences = { count: 0 };

/* ------------------------------------------------------------- the checker */

const FIELDS = [
  "kind",
  "from",
  "to",
  "value",
  "dataType",
  "modifier",
  "tail",
  "keyword",
  "keywordTo",
  "brackets",
] as const;

/** where two DOM trees first differ, as a short description (for the checker's message) */
function domDiff(live: Element, fresh: Element, path = ""): string {
  const here = `${path}/${live.className.toString().split(" ").slice(0, 2).join(".")}`;
  const names = new Set([
    ...live.getAttributeNames(),
    ...fresh.getAttributeNames(),
  ]);
  for (const a of names)
    if (live.getAttribute(a) !== fresh.getAttribute(a))
      return `${here} @${a}: live ${live.getAttribute(a)}, fresh ${fresh.getAttribute(a)}`;
  if (live.children.length !== fresh.children.length)
    return `${here}: ${live.children.length} children, fresh ${fresh.children.length}`;
  if (live.children.length === 0 && live.textContent !== fresh.textContent)
    return `${here}: text ${live.textContent}, fresh ${fresh.textContent}`;
  for (let i = 0; i < live.children.length; i++) {
    const d = domDiff(live.children[i], fresh.children[i], `${here}[${i}]`);
    if (d) return d;
  }
  return "";
}

/**
 * The live block tree equals a fresh parse of the text (kinds, slots, values,
 * ranges); links and byId are right; decorations match the roots; the live DOM
 * equals a fresh drawing. Empty is fine.
 */
// eslint-disable-next-line complexity -- flat: one check after another
export function checkBlockEditor(ed: EditorInternals): string[] {
  const problems: string[] = [];
  const say = (m: string) => {
    if (problems.length < 30) problems.push(m);
  };
  const inner = checkerAccess(ed);
  const state = ed.view.state;
  const text = state.doc.toString();
  const prog = ed.doc.program;
  const roots = prog.slots[0].nodes;
  if (prog.to !== text.length)
    say(`program ends at ${prog.to}, the text has ${text.length}`);

  const refVersion = {};
  const compareLists = (live: BNode[], ref: BNode[], out: string[]): void => {
    const compare = (l: BNode, r: BNode, path: string): void => {
      for (const f of FIELDS) {
        if (l[f] !== r[f])
          return void out.push(
            `${path}: ${f} is ${String(l[f])}, expected ${String(r[f])}`
          );
      }
      if (l.slots.length !== r.slots.length)
        return void out.push(
          `${path}: ${l.slots.length} slots, expected ${r.slots.length}`
        );
      l.slots.forEach((ls, i) => {
        const rs = r.slots[i];
        if (ls.name !== rs.name || ls.kind !== rs.kind)
          return void out.push(`${path}: slot ${i} differs`);
        if (ls.nodes.length !== rs.nodes.length)
          return void out.push(
            `${path}.${ls.name}: ${ls.nodes.length} nodes, expected ${rs.nodes.length}`
          );
        ls.nodes.forEach((c, j) =>
          compare(c, rs.nodes[j], `${path}.${ls.name}[${j}]`)
        );
      });
      // the content hash (cached per document version) is the fresh parse's, for every node
      if (
        out.length === 0 &&
        contentHash(l, state.doc) !== contentHash(r, refVersion)
      )
        out.push(`${path}: content hash differs from a fresh parse's`);
    };
    if (live.length !== ref.length)
      return void out.push(`${live.length} roots, expected ${ref.length}`);
    live.forEach((r, i) => compare(r, ref[i], `roots[${i}]`));
  };
  const freshTree = withoutSkippedRules(ed.options.parser as Parser).parse(
    text
  );
  const fresh = ed.language.parse(text);
  const diff: string[] = [];
  compareLists(roots, fresh, diff);
  if (diff.length) {
    const own = state.field(inner.field).tree;
    const mine: string[] = [];
    compareLists(roots, ed.language.fromTree(own, text), mine);
    let errors = false;
    for (const t of [own, freshTree])
      t.iterate({
        enter: (n) => {
          if (isDamage(ed.language.table, n, text)) errors = true;
        },
      });
    // (Lezer puts a skipped comment in another node when it reads on from an old tree: inside the statement before it, which ends without a
    // `;`, or as the parent of what follows an unterminated one. Neither tree has an error, and the editor draws what its own tree gives:
    // what is held to the fresh parse is the tree without its comments)
    const plain = (t: Tree): string => {
      let out = "";
      const walkIt = (c: ReturnType<Tree["cursor"]>): void => {
        do {
          const comment = /Comment$/.test(c.name);
          if (!comment) out += c.name;
          if (c.firstChild()) {
            if (!comment) out += "(";
            walkIt(c);
            if (!comment) out += ")";
            c.parent();
          }
          if (!comment) out += ",";
        } while (c.nextSibling());
      };
      walkIt(t.cursor());
      // (a node that held only a comment is no node with children)
      return out.replace(/([^,(]|^)\(\)/g, "$1");
    };
    if (mine.length === 0 && (errors || plain(own) === plain(freshTree)))
      divergences.count++;
    else
      for (const d of mine.length ? mine : diff)
        say(mine.length ? `(not what its own tree gives) ${d}` : d);
  }

  let damaged = false;
  state.field(inner.field).tree.iterate({
    enter: (n) => {
      if (isDamage(ed.language.table, n, text)) damaged = true;
    },
  });
  const seen = new Set<BNode>();
  const links = (n: BNode, path: string): void => {
    if (seen.has(n)) return say(`${path}: in the tree twice`);
    seen.add(n);
    if (ed.doc.byId.get(n.id) !== n)
      say(`${path}: byId does not hold node ${n.id}`);
    for (const slot of n.slots) {
      if (slot.owner !== n) say(`${path}.${slot.name}: slot owner wrong`);
      slot.nodes.forEach((c, i) => {
        // (a root has no parent and no slot of its own: the state's program node and slot are found with `parentOf` / `slotOf`)
        const top = n.kind === "program";
        if (
          (top
            ? c.parent !== null || c.slot !== null
            : c.parent !== n || c.slot !== slot) ||
          (top && ed.slotOfNode(c) !== slot) ||
          (top && ed.parentOfNode(c) !== n)
        )
          say(`${path}.${slot.name}[${i}]: parent/slot link wrong`);
        // (what is put back together from a text with an error can be out of order)
        const before = slot.nodes[i - 1] as BNode | undefined;
        if (!damaged && before && c.from < before.to)
          say(
            `${path}.${slot.name}[${i}] [${c.from},${c.to}) begins inside the block before it [${before.from},${before.to})`
          );
        links(c, `${path}.${slot.name}[${i}]`);
      });
    }
  };
  links(prog, "program");
  for (const n of ed.renderer.selected())
    if (ed.doc.byId.get(n.id) !== n)
      say(`node ${n.id} is selected but no longer in the tree`);
  if (ed.doc.byId.size !== seen.size)
    say(`byId holds ${ed.doc.byId.size} nodes, the tree has ${seen.size}`);

  const decos: { from: number; to: number; node: BNode }[] = [];
  state.field(inner.field).decos.between(0, state.doc.length, (from, to, d) => {
    decos.push({ from, to, node: widgetNode(d) });
  });
  for (const d of decos)
    if (!roots.some((r) => r.id === d.node.id))
      say(`a decoration for node ${d.node.id}, which is not a root`);
  const vp = ed.view.viewport;
  const on = inner.blockMode();
  let freshR: Renderer | null = null;
  for (const r of roots) {
    const mine = decos.filter((d) => d.node.id === r.id);
    if (r.kind === "error" || !isDrawnRoot(r)) {
      if (mine.length) say(`error root ${r.id} has a decoration`);
      continue;
    }
    if (mine.length !== 1) {
      say(`root ${r.id} [${r.from},${r.to}) has ${mine.length} decorations`);
      continue;
    }
    if (mine[0].from !== r.from || mine[0].to !== r.to)
      say(
        `root ${r.id}: decoration [${mine[0].from},${mine[0].to}), node [${r.from},${r.to})`
      );
    if (!ed.renderer.has(r)) {
      if (on && r.from >= vp.from && r.to <= vp.to)
        say(`root ${r.id} is in the viewport and has no element`);
      continue;
    }
    const el = ed.renderer.element(r);
    if (on && r.from >= vp.from && r.to <= vp.to && !el.isConnected)
      say(
        `root ${r.id} is in the viewport and its element is not in the document`
      );
    if (!freshR) {
      freshR = new Renderer(ed.language, ed.msg);
      freshR.slotOf = ed.renderer.slotOf;
      freshR.attached = ed.renderer.attached;
      freshR.isAttached = ed.renderer.isAttached;
      freshR.foldable = ed.renderer.foldable;
      freshR.adoptSelection(ed.renderer);
    }
    // (an open edit box, or the refusal under it, is in the block's DOM and not in a fresh drawing)
    if (el.querySelector(".blocks-edit")) continue;
    // (the popup of the focused block's comment may be held at the bottom edge: that is where it is, not what is drawn)
    const held = Array.from(el.querySelectorAll(".blocks-comment-above"));
    held.forEach((h) => h.classList.remove("blocks-comment-above"));
    // (and the tooltip of a comment is there only while the mouse is on its block)
    const tips = [el, ...Array.from(el.querySelectorAll("[data-comment]"))]
      .filter(
        (x) =>
          x.hasAttribute("title") &&
          x.getAttribute("title") === x.getAttribute("data-comment")
      )
      .map((x) => [x, x.getAttribute("title")!] as const);
    tips.forEach(([x]) => x.removeAttribute("title"));
    const same = freshR.element(r).isEqualNode(el);
    const why = same ? "" : domDiff(el, freshR.element(r));
    held.forEach((h) => h.classList.add("blocks-comment-above"));
    tips.forEach(([x, t]) => x.setAttribute("title", t));
    if (!same)
      say(`root ${r.id}: its DOM is not what a fresh drawing gives (${why})`);
  }
  return problems;
}
