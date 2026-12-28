/*
 * The animation when the editor switches between text and blocks (the old editor's "morph", plain DOM, no animation library): the words of the
 * program float from where they are written in the text to where they are in the blocks (and back), as if the blocks were built around them.
 *
 * It is made of the page itself, and knows nothing of a language: the words on the screen before the switch (the text nodes of the editor's
 * lines, cut at spaces and brackets) are matched, in order, with the words on the screen after it. A matched word is a copy that is moved from
 * one place to the other (a word of a keyword or of an operator, as well as of a literal); a word with no match fades out where it was, or in
 * where it is. Only the words that are in view before the switch, or after it, are animated.
 *
 *   switchWithMorph(editorElement, toBlocks, () => { switch the mode...; return ok }, { scroller, lines })
 *
 * `scroller` is the element that scrolls the lines (`view.scrollDOM`), `lines` the element whose text is the program (`view.contentDOM`).
 * Where the toolbar is a `.toolbar-pane` child of the editor element, it opens before the words float to the blocks, and closes after they float
 * to the text (see core.css, `data-morph-toolbar`).
 */
import { treesOf } from "../draw/focus";

/** where a word is on the page, and how it looks */
type Word = {
  text: string;
  rect: { left: number; top: number; width: number; height: number };
  fontSize: number;
  fontFamily: string;
  fontWeight: string;
  color: string;
};

/** how long the words take to float */
export const MORPH_MS = 900;
/** the most words that are animated (the rest appear and disappear) */
const MAX_WORDS = 400;
/** what a word is: not spaces, and not brackets */
const WORD = /[^\s()[\]{}]+/g;
/** text that is not part of the program that is drawn: popups, hints, numbers */
const SKIP =
  '[aria-hidden="true"], .blocks-comment, .blocks-comment-badge, .screenreader-only, .cm-gutters, .cmb-morph, .blocks-edit';

/** a rectangle on the page */
type Rect = { left: number; top: number; width: number; height: number };

/** a structure (node) as it is on the page in one mode: its box, how deep it is (parents are drawn behind children), whether it has no children */
export type OutlineBox = {
  id: number;
  depth: number;
  leaf: boolean;
  rect: Rect;
  /** in blocks: the element, read for the look the outline grows into */
  el?: HTMLElement;
  /** in text: the look its block will have (read from a hidden block of its kind: the text has none drawn) */
  look?: Look;
};

/**
 * Where the structures are, in each mode (the editor knows; this file knows no language). `text()` is the extent of each node of the text
 * (its start to its end, the union of its lines); `blocks()` is the rectangle of its block. Both give the nodes in view only, and are called
 * in the mode they measure. The same node has the same `id` in both modes. `rootsOnly`: only the top-level blocks (depth 0).
 */
export type OutlineSource = {
  text(rootsOnly: boolean): OutlineBox[];
  blocks(rootsOnly: boolean): OutlineBox[];
};

/** the two parts of the editor the morph reads: what scrolls, and what holds the lines (and, to draw the structures as boxes too, where they are) */
export type MorphParts = {
  scroller: HTMLElement;
  lines: HTMLElement;
  outlines?: OutlineSource;
  /**
   * Keeps the same part of the program on the screen across the switch: `save()` is called before it and notes what is at the top of the
   * view; the function it returns, called after, gives the scroll position that puts that part at the same place again. (The other mode has
   * other heights, and left alone the editor can come to rest on another part: the words would then slide in from far away.)
   */
  anchor?: { save(): () => number };
  /** the editor's own element, when it is not inside the element that is switched as this file sees it (a shadow root between them): it gets the mark that the words float too */
  apart?: HTMLElement;
};

/** the most outline boxes that are animated */
export const MAX_BOXES = 300;
/** what the last switch with outlines measured and drew (for measuring the cost) */
export const outlineStats = {
  beforeMs: 0,
  afterMs: 0,
  seen: 0,
  drawn: 0,
};

/**
 * Is the computer too slow to animate every outline? (Each costs style and layout in every frame.) No browser says how fast its computer is, so
 * the frames of the animation itself are timed: when too many are late, the outlines inside the top-level blocks go at once, and are left out of
 * every switch after it, until the page is loaded again.
 */
export const outlinePace = {
  slow: false,
  /** are the frames timed? */ timed: true,
};
/** a frame that took longer than this is late: the one before it was on the screen for two frames or more of a 60 Hz screen */
const LATE_MS = 25;
/** too many: this many late frames, and this share of all */
const LATE_FRAMES = 4;
const LATE_SHARE = 0.2;

export type Look = {
  color: string;
  width: string;
  background: string;
  radius: string;
};

/** how a block looks (what its box grows into, or from) */
export function lookOf(el: HTMLElement): Look {
  const s = getComputedStyle(el);
  return {
    color: s.borderTopColor,
    width: s.borderTopWidth,
    background: s.backgroundColor,
    radius: s.borderTopLeftRadius,
  };
}
/** how a structure looks in text: a thin border in the color of its block, no fill */
const textLook = (block: Look): Look => ({
  color: block.color,
  // (a block with no border is no box in the text either)
  width: parseFloat(block.width) > 0 ? "1px" : "0px",
  background: "rgba(0, 0, 0, 0)",
  radius: "3px",
});

/** the boxes to animate: the compound ones first (then the biggest leaves) when there are too many; parents come before their children */
function capBoxes(
  measure: () => OutlineBox[],
  view: DOMRect | null
): OutlineBox[] {
  let boxes: OutlineBox[] = [];
  try {
    boxes = measure();
  } catch {
    // (the boxes are decoration: a measure that fails is no boxes)
  }
  const seen = view ? boxes.filter((b) => meets(b.rect, view)) : boxes.slice();
  outlineStats.seen = Math.max(outlineStats.seen, seen.length);
  if (seen.length <= MAX_BOXES) return seen;
  const rank = [...seen].sort(
    (a, b) =>
      Number(a.leaf) - Number(b.leaf) ||
      (a.leaf ? b.rect.width - a.rect.width : a.depth - b.depth)
  );
  return rank.slice(0, MAX_BOXES);
}

/** is a switch with words going on (or waiting for the toolbar)? */
export const morphing = (): boolean => active !== null;

/** ends the switch that is going on, at once (the mode is switched if it was not yet); says whether it was still waiting for the toolbar */
export function endMorph(): boolean {
  if (!active) return false;
  const waiting = active.waiting();
  active.cancel();
  return waiting;
}

let active: { cancel(): void; waiting(): boolean } | null = null;

const canAnimate = () =>
  typeof Element !== "undefined" &&
  typeof Element.prototype.animate === "function" &&
  typeof document.createRange === "function" &&
  !window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/** the part of the page the editor shows its lines in */
const viewOf = (root: HTMLElement, parts: MorphParts) => {
  const scroll = parts.scroller.getBoundingClientRect();
  // (what is of it inside the editor's own box: the lines can run on past it)
  const box = root.getBoundingClientRect();
  const left = Math.max(scroll.left, box.left);
  const top = Math.max(scroll.top, box.top);
  const right = Math.min(scroll.right, box.right);
  const bottom = Math.min(scroll.bottom, box.bottom);
  return new DOMRect(
    left,
    top,
    Math.max(0, right - left),
    Math.max(0, bottom - top)
  );
};

const meets = (r: Word["rect"], v: DOMRect) =>
  r.left < v.right &&
  r.left + r.width > v.left &&
  r.top < v.bottom &&
  r.top + r.height > v.top;

/** The words on the screen now, in the order of the page, those near the view */
function collectWords(root: HTMLElement, parts: MorphParts): Word[] {
  const lines = parts.lines;
  const view = viewOf(root, parts);
  // (the words in view, and a little around it: a word that floats is in view at both ends (see `animate`), and words from further away would
  // only be matched with the wrong ones: the two modes show different amounts of the program on a screen)
  const near = new DOMRect(
    view.left,
    view.top - 24,
    view.width,
    view.height + 48
  );
  const words: Word[] = [];
  const range = document.createRange();
  const walker = document.createTreeWalker(lines, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n && words.length < MAX_WORDS * 2;) {
    const parent = n.parentElement;
    const text = n.textContent ?? "";
    const next = walker.nextNode();
    if (parent && text.trim() && !parent.closest(SKIP)) {
      const style = getComputedStyle(parent);
      if (style.visibility !== "hidden" && style.display !== "none") {
        for (const m of text.matchAll(WORD)) {
          range.setStart(n, m.index);
          range.setEnd(n, m.index + m[0].length);
          const box = range.getClientRects()[0];
          if (!box || box.width === 0) continue;
          const rect = {
            left: box.left,
            top: box.top,
            width: box.width,
            height: box.height,
          };
          if (!meets(rect, near)) continue;
          words.push({
            text: m[0],
            rect,
            fontSize: parseFloat(style.fontSize),
            fontFamily: style.fontFamily,
            fontWeight: style.fontWeight,
            color: style.color,
          });
        }
      }
    }
    n = next;
  }
  return words;
}

/** The words that are in both, in order: [index before, index after] */
function match(before: Word[], after: Word[]): [number, number][] {
  const n = before.length;
  const m = after.length;
  // (the longest run of the same words, in the same order)
  const table: Uint16Array[] = Array.from(
    { length: n + 1 },
    () => new Uint16Array(m + 1)
  );
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      table[i][j] =
        before[i].text === after[j].text
          ? table[i + 1][j + 1] + 1
          : Math.max(table[i + 1][j], table[i][j + 1]);
    }
  }
  const pairs: [number, number][] = [];
  for (let i = 0, j = 0; i < n && j < m;) {
    if (before[i].text === after[j].text) {
      pairs.push([i, j++]);
      i++;
    } else if (table[i + 1][j] >= table[i][j + 1]) {
      i++;
    } else {
      j++;
    }
  }
  return pairs;
}

function makeWord(word: Word, layer: HTMLElement): HTMLElement {
  const el = document.createElement("span");
  el.className = "cmb-morph";
  el.textContent = word.text;
  Object.assign(el.style, {
    position: "fixed",
    left: `${word.rect.left}px`,
    top: `${word.rect.top}px`,
    height: `${word.rect.height}px`,
    lineHeight: `${word.rect.height}px`,
    fontSize: `${word.fontSize}px`,
    fontFamily: word.fontFamily,
    fontWeight: word.fontWeight,
    color: word.color,
    whiteSpace: "pre",
    pointerEvents: "none",
  });
  layer.appendChild(el);
  return el;
}

/** the look of the block of a box (in text, the one the editor read from a hidden block of its kind) */
const blockLookOf = (b: OutlineBox): Look =>
  b.el ? lookOf(b.el) : (b.look ?? FALLBACK);

const FALLBACK: Look = {
  color: "#888",
  width: "1px",
  background: "rgba(0, 0, 0, 0)",
  radius: "3px",
};

/** a box over the page at `rect`; `before` says its look is a block's (read from it) or a text's (made from the block's) */
function makeBox(
  rect: Rect,
  look: Look,
  layer: HTMLElement,
  textSide: boolean
): HTMLElement {
  const el = document.createElement("div");
  el.className = "cmb-morph-outline";
  const l = textSide ? textLook(look) : look;
  Object.assign(el.style, {
    position: "fixed",
    left: `${rect.left}px`,
    top: `${rect.top}px`,
    width: `${Math.max(1, rect.width)}px`,
    height: `${Math.max(1, rect.height)}px`,
    boxSizing: "border-box",
    transformOrigin: "0 0",
    borderStyle: "solid",
    borderColor: l.color,
    borderWidth: l.width,
    backgroundColor: l.background,
    borderRadius: l.radius,
    pointerEvents: "none",
  });
  layer.appendChild(el);
  return el;
}

const centerY = (r: Word["rect"]) => r.top + r.height / 2;

/** set on the editor while the toolbar is held open (see Editor.less) */
const TOOLBAR = "data-morph-toolbar";

/**
 * Switches the editor between text and blocks, with the words floating from the
 * one to the other. `doSwitch` makes the switch (and says if it was made); it is
 * called when the words are ready, which is not at once:
 *
 * - to blocks: the toolbar opens first (the editor is still text, which moves
 *   with it), then the words of the text are measured where they now are, the
 *   mode is switched, and the words float to the blocks;
 * - to text: the words of the blocks are measured, the mode is switched with the
 *   toolbar kept open, the words float to the text, and then the toolbar closes.
 *
 * so that nothing but the words is moving when they float. Without motion (or
 * with nothing to see) it is just `doSwitch()`.
 */
export function switchWithMorph(
  root: HTMLElement | null,
  toBlocks: boolean,
  doSwitch: () => boolean,
  parts?: MorphParts
): void {
  if (active) {
    // (a click while the toolbar is opening makes the switch now, and that is
    // all it does)
    const waiting = active.waiting();
    active.cancel();
    if (waiting) return;
  }
  if (!root || !parts || !canAnimate()) {
    doSwitch();
    return;
  }

  const mp: MorphParts = parts;
  let switched = false;
  const switchOnce = () => {
    if (switched) return true;
    switched = true;
    return doSwitch();
  };
  let waiting = false;
  let done = false;
  let before: Word[] = [];
  let fragments: HTMLElement[] = [];
  let layer: HTMLElement | undefined;
  /** the outline boxes: each node's, by id, as they are before the switch, and as they are drawn */
  let boxesBefore: OutlineBox[] = [];
  const boxEls = new Map<number, HTMLElement>();
  let outlineLayer: HTMLElement | undefined;
  /** the outlines inside the top-level blocks: they go when the computer is too slow for them */
  const inner: { el: HTMLElement; run: Animation }[] = [];
  /** the scroll position that keeps the part of the program that was on the screen (see `anchor`) */
  let restore: (() => number) | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const stop = (delayToolbar = false) => {
    if (done) return;
    done = true;
    clearTimeout(timer);
    layer?.remove();
    root.removeAttribute("data-morphing");
    mp.apart?.removeAttribute("data-morphing");
    // (a toolbar that was held open closes now; one that was opened for the
    // switch has the mode that keeps it open, a moment after it is switched)
    // (not if another switch has begun since: the marker is its own then)
    if (delayToolbar) {
      setTimeout(() => {
        if (!active) root.removeAttribute(TOOLBAR);
      }, 100);
    } else {
      root.removeAttribute(TOOLBAR);
    }
    for (const t of listened) {
      t.removeEventListener("keydown", onKey, true);
      t.removeEventListener("pointerdown", onPointer, true);
    }
    window.removeEventListener("resize", cancel);
    mp.scroller.removeEventListener("scroll", onScroll);
    if (active === handle) active = null;
  };
  // (the toggle button's own press is left to its click: that is what says whether this is switched at once or the other way: see mode.ts)
  const { trees, hosts } = treesOf(root);
  const listened = [...trees].map((t) =>
    t === root.ownerDocument ? window : t
  );
  const onButton = (e: Event) =>
    e.target instanceof Element && !!e.target.closest(".blocks-toggle-btn");
  function onKey(e: Event) {
    if (hosts.includes(e.target as Element)) return; // (it is in a tree further in, which hears it too)
    const { key } = e as KeyboardEvent;
    if (onButton(e) && (key === "Enter" || key === " ")) return;
    cancel();
  }
  function onPointer(e: Event) {
    if (hosts.includes(e.target as Element)) return;
    if (!onButton(e)) cancel();
  }
  // (the switch itself can move the lines: only a scroll that goes on from where the switch left them ends it)
  let scrolled = mp.scroller.scrollTop;
  /** the words are floating (before that, the switch itself moves the scroll position when the other mode is taller or shorter, and that is not the person scrolling) */
  let playing = false;
  function onScroll() {
    if (!switched) cancel();
    else if (!playing) scrolled = mp.scroller.scrollTop;
    else if (Math.abs(mp.scroller.scrollTop - scrolled) > 1) cancel();
  }
  function cancel() {
    if (done) return;
    // (the user wants the switch: it is made, without the words)
    const early = !switched;
    switchOnce();
    stop(early);
  }

  /** times the frames of the animation (see `outlinePace`) */
  const timeFrames = () => {
    let last = 0;
    let frames = 0;
    let late = 0;
    const frame = (now: number) => {
      if (done) return;
      // (the first frame has the start of the animation in it, which is work of its own)
      if (last && ++frames > 1 && now - last > LATE_MS) late++;
      last = now;
      if (late < LATE_FRAMES || late < frames * LATE_SHARE) {
        requestAnimationFrame(frame);
        return;
      }
      outlinePace.slow = true;
      for (const { el, run } of inner) {
        run.cancel();
        el.remove();
      }
    };
    requestAnimationFrame(frame);
  };

  /** the boxes of the structures grow from where they are to where they will be, and take the look of the other mode */
  const animateBoxes = (view: DOMRect | null): Animation[] => {
    const src = mp.outlines;
    const own = outlineLayer;
    if (!src || !own) return [];
    const t0 = performance.now();
    const after = capBoxes(
      () =>
        toBlocks ? src.blocks(outlinePace.slow) : src.text(outlinePace.slow),
      view
    );
    outlineStats.afterMs = performance.now() - t0;
    const opts: KeyframeAnimationOptions = {
      duration: MORPH_MS,
      easing: "cubic-bezier(0.25, 0.8, 0.25, 1)",
      fill: "forwards",
    };
    const out: Animation[] = [];
    const add = (b: OutlineBox, el: HTMLElement, frames: Keyframe[]) => {
      const run = el.animate(frames, opts);
      out.push(run);
      if (b.depth > 0) inner.push({ el, run });
    };
    const byId = new Map(after.map((b) => [b.id, b]));
    for (const b of boxesBefore) {
      const el = boxEls.get(b.id);
      if (!el) continue;
      const to = byId.get(b.id);
      byId.delete(b.id);
      if (!to) {
        add(b, el, [{ opacity: 1 }, { opacity: 0 }]);
        continue;
      }
      // (the look of the block, whichever side it is on; the text's is made from it)
      const block = toBlocks ? to : b;
      const blockLook = blockLookOf(block);
      const text = textLook(blockLook);
      const [a, z] = toBlocks ? [text, blockLook] : [blockLook, text];
      // (the translation is a transform; the size is the box's own, so that the border and the corners keep their look and are not stretched)
      const tr = (x: number, y: number) => `translate(${x}px, ${y}px)`;
      const size = (r: Rect) => ({
        width: `${Math.max(1, r.width)}px`,
        height: `${Math.max(1, r.height)}px`,
      });
      const frame = (l: Look) => ({
        borderColor: l.color,
        borderWidth: l.width,
        backgroundColor: l.background,
        borderRadius: l.radius,
      });
      add(b, el, [
        { transform: tr(0, 0), ...size(b.rect), ...frame(a) },
        {
          transform: tr(to.rect.left - b.rect.left, to.rect.top - b.rect.top),
          ...size(to.rect),
          ...frame(z),
        },
      ]);
    }
    // (a structure that was not drawn before: it fades in where it is)
    for (const to of [...byId.values()].sort((x, y) => x.depth - y.depth)) {
      const look = blockLookOf(to);
      const el = makeBox(to.rect, toBlocks ? look : textLook(look), own, false);
      add(to, el, [{ opacity: 0 }, { opacity: 1 }]);
    }
    if (inner.length && outlinePace.timed) timeFrames();
    outlineStats.drawn = boxesBefore.length;
    return out;
  };

  const animate = (after: Word[]) => {
    // (the blocks come in with the words: see Editor.less)
    root.setAttribute("data-morphing", "play");
    if (toBlocks) mp.apart?.setAttribute("data-morphing", "blocks play");
    scrolled = mp.scroller.scrollTop;
    playing = true;
    const view = viewOf(root, mp);
    const outlineRuns = mp.outlines && outlineLayer ? animateBoxes(view) : [];
    // (a word that would have to travel far, from or to a place outside the view, is not the same word: the two lists cover other parts of the
    // program, and the match by order pairs the words at their edges with whatever is nearest in the list. It fades, where it is)
    const reach = Math.max(150, (view?.height ?? 800) * 0.25);
    // (nor does a word float in from below the view, or out to it: it is in view at both ends, or it fades)
    const pairs = match(before, after).filter(
      ([i, j]) =>
        Math.abs(centerY(after[j].rect) - centerY(before[i].rect)) <= reach &&
        (!view || (meets(before[i].rect, view) && meets(after[j].rect, view)))
    );
    const matchedAfter = new Set(pairs.map(([, j]) => j));
    const matchedBefore = new Set(pairs.map(([i]) => i));
    const options: KeyframeAnimationOptions = {
      duration: MORPH_MS,
      easing: "cubic-bezier(0.25, 0.8, 0.25, 1)",
      fill: "forwards",
    };
    const running: Animation[] = [];
    // the words that are in both, which float
    for (const [i, j] of pairs) {
      const from = before[i];
      const to = after[j];
      const visible = view && (meets(from.rect, view) || meets(to.rect, view));
      if (!visible) {
        fragments[i].remove();
        continue;
      }
      running.push(
        fragments[i].animate(
          [
            { transform: "translate(0, 0)", fontSize: `${from.fontSize}px` },
            {
              transform: `translate(${to.rect.left - from.rect.left}px, ${
                centerY(to.rect) - centerY(from.rect)
              }px)`,
              fontSize: `${to.fontSize}px`,
              color: to.color,
            },
          ],
          options
        )
      );
    }
    // the words before that are not after fade out where they are
    before.forEach((w, i) => {
      if (matchedBefore.has(i)) return;
      if (view && !meets(w.rect, view)) {
        fragments[i].remove();
        return;
      }
      running.push(
        fragments[i].animate([{ opacity: 1 }, { opacity: 0 }], options)
      );
    });
    // the words after that were not before fade in where they are
    after.forEach((w, j) => {
      if (matchedAfter.has(j) || (view && !meets(w.rect, view)) || !layer) {
        return;
      }
      running.push(
        makeWord(w, layer).animate([{ opacity: 0 }, { opacity: 1 }], options)
      );
    });
    // (the text of the new mode is drawn from the start, and shown when the
    // words have got to it)
    running.push(...outlineRuns);
    if (!running.length) return stop();
    Promise.allSettled(running.map((a) => a.finished)).then(() => stop());
  };

  /** The mode is switched, and drawn a few frames later: wait for the page to be still */
  const play = () => {
    let last = "";
    let still = 0;
    let tries = 0;
    let fixes = 0;
    const wait = () => {
      if (done) return;
      // (the same part of the program where it was: the heights of the lines are estimated until they are measured, so this goes on while they change)
      if (restore && fixes < 10) {
        const want = restore();
        if (Math.abs(want - mp.scroller.scrollTop) > 1) {
          fixes++;
          mp.scroller.scrollTop = want;
          still = 0;
          last = "";
          timer = setTimeout(wait, 16);
          return;
        }
      }
      const now = collectWords(root, mp);
      // (the same words in the same places as the frame before)
      const seen = now
        .map(
          (w) => `${w.text}${Math.round(w.rect.left)},${Math.round(w.rect.top)}`
        )
        .join(" ");
      still = seen === last ? still + 1 : 0;
      last = seen;
      if ((still >= 2 && now.length) || ++tries > 40) {
        if (now.length) animate(now);
        else stop();
        return;
      }
      timer = setTimeout(wait, 16);
    };
    timer = setTimeout(wait, 16);
    // (a hard stop, whatever happens)
    setTimeout(() => stop(), MORPH_MS + 2500);
  };

  /** The words as they are now are drawn over the editor, and the switch is made */
  const float = () => {
    if (done || !waiting) return;
    waiting = false;
    before = collectWords(root, mp);
    restore = mp.anchor?.save();
    if (!before.length) {
      switchOnce();
      stop(true);
      return;
    }
    layer = document.createElement("div");
    layer.className = "cmb-morph-layer";
    layer.setAttribute("aria-hidden", "true");
    // (as big as the window: the clip below is measured from its box, and the
    // words are placed in the window)
    Object.assign(layer.style, {
      position: "fixed",
      inset: "0",
      pointerEvents: "none",
      zIndex: "100000",
    });
    // (the words are seen only where the editor shows its lines: one that
    // floats to a place out of view slides out of it)
    const view = viewOf(root, mp);
    if (view) {
      layer.style.clipPath = `inset(${view.top}px ${
        window.innerWidth - view.right
      }px ${window.innerHeight - view.bottom}px ${view.left}px)`;
    }
    document.body.appendChild(layer);
    const made = layer;
    if (mp.outlines) {
      outlineStats.seen = 0;
      const t0 = performance.now();
      const o = mp.outlines;
      boxesBefore = capBoxes(
        () =>
          toBlocks ? o.text(outlinePace.slow) : o.blocks(outlinePace.slow),
        view
      );
      outlineStats.beforeMs = performance.now() - t0;
      // (behind the words, parents behind children)
      outlineLayer = document.createElement("div");
      outlineLayer.className = "cmb-morph-outlines";
      made.appendChild(outlineLayer);
      const own = outlineLayer;
      for (const b of [...boxesBefore].sort((x, y) => x.depth - y.depth)) {
        boxEls.set(b.id, makeBox(b.rect, blockLookOf(b), own, toBlocks));
      }
    }
    fragments = before.map((w) => makeWord(w, made));
    root.setAttribute("data-morphing", "");
    mp.apart?.setAttribute("data-morphing", "");
    // (going to text, the toolbar stays open while the words float)
    if (!toBlocks) root.setAttribute(TOOLBAR, "");
    if (!switchOnce()) {
      stop();
      return;
    }
    if (toBlocks) mp.apart?.setAttribute("data-morphing", "blocks");
    play();
  };

  const handle = { cancel, waiting: () => waiting };
  active = handle;
  for (const t of listened) {
    t.addEventListener("keydown", onKey, true);
    t.addEventListener("pointerdown", onPointer, true);
  }
  window.addEventListener("resize", cancel);
  mp.scroller.addEventListener("scroll", onScroll);

  const pane = root.querySelector(":scope > .toolbar-pane");
  waiting = true;
  if (toBlocks && pane) {
    // the toolbar opens (the editor is text still: it moves with it), and the
    // words are measured when it has
    root.setAttribute(TOOLBAR, "");
    pane.getBoundingClientRect(); // (the transition starts at the next style)
    Promise.allSettled(pane.getAnimations().map((a) => a.finished)).then(() => {
      timer = setTimeout(float, 30);
    });
    setTimeout(float, 1500); // (whatever happens)
  } else {
    float();
  }
}
