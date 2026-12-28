/**
 * The heights of the editor's lines as CodeMirror holds them, kept in step with the page (doc/experiments/cm6-height-measurement.md):
 * the estimates of the roots CodeMirror has not drawn, the re-measure a change of a root's size asks for, and what is left to do when
 * CodeMirror's measure loop gives up: draw the viewport it chose last, and draw the gutter's numbers beside their lines again.
 */
import { BlockType, EditorView, type ViewUpdate } from "@codemirror/view";
import type { Text } from "@codemirror/state";
import type { Renderer } from "./render";
import type { BNode } from "../model/types";
import { walk } from "../model/doc";

/**
 * What the height check did (`ed.heightStats()`), to watch it in the soak for false positives and for cost. Plain counters: nothing is
 * measured or read for them beyond what the check does anyway, except the clock around `heightsStale` (its own cost is the point).
 */
export interface HeightStats {
  /** checks that ran (calls within one frame, and calls while a check is pending, make one) */
  checks: number;
  /** `heightsStale` calls, and how many of them said the page's lines are not the heights CodeMirror holds */
  staleCalls: number;
  staleTrue: number;
  /** milliseconds spent inside `heightsStale` in all (the page's layout is read there) */
  staleMs: number;
  /** `remeasureHeights` calls from anywhere (a collapse, an edit box, the check) and those made by the check itself */
  remeasures: number;
  repairs: number;
  /** repairs after which the line heights CodeMirror holds were the same (nothing changed: the check had cried wolf) */
  falsePositives: number;
  /** repairs after which `heightsStale` still said stale (the repair did not help) */
  stillStale: number;
  /** of the `stillStale` ones, those where the page was no longer stale 1 s after (a lag) and those where it still was */
  stillStaleHealed: number;
  stillStaleNever: number;
  /** checks that found something to repair (stale heights, or a gutter that disagrees with the lines) and did not, because `gutterRepairs` had reached its cap of 2 */
  capped: number;
  /** of those, the ones where the heights were stale (a repair `remeasureHeights` should have made) */
  cappedStale: number;
  /** gutter redraws (`syncGutters`) the check made, when only the numbers disagreed with the lines */
  gutterSyncs: number;
  /** times CodeMirror left lines of its viewport off the page, and they were drawn: a measure loop gave up (`drawViewport`), or it did not take the viewport for a new one (`afterScroll`) */
  redraws: number;
  /**
   * checks skipped because the editor is not in view (`view.inView`): CodeMirror measures nothing then, by design, so the page's lines
   * always disagree with its heights. Before this guard such an editor (0 px high, below a narrow zoomed window whose toolbar fills it) made
   * most of the soak's stale readings and nearly all of its repairs, none of which changed a height (doc/experiments/cm6-height-measurement.md)
   */
  outOfView: number;
  /** CodeMirror's private height map was not the shape `heights.seed` marks (a CodeMirror whose internals changed): the line keeps its old height */
  privateFailures: number;
}

/** what the heights need of the editor; each is read when it is used (the editor makes its view after this) */
export interface HeightHost {
  /** true once the editor is destroyed */
  gone(): boolean;
  isBlockMode(): boolean;
  /** the top-level nodes of the current state */
  roots(): readonly BNode[];
  /** a node of the current state, by id */
  byId(id: number): BNode | null | undefined;
  /** whether a node is a root (top-level) */
  isTop(n: BNode): boolean;
  /** whether a root is drawn as a block (an error or an empty top-level node is not) */
  drawn(n: BNode): boolean;
  renderer: Renderer;
}

/** what `giveHeight` uses of CodeMirror's private view state */
export interface PrivateHeights {
  heightMap: {
    updateHeight(
      oracle: unknown,
      offset: number,
      force: boolean,
      measured: unknown
    ): PrivateHeights["heightMap"];
  };
  heightOracle: { setDoc(doc: Text): unknown };
  updateViewportLines(): void;
}

/** the line at `pos` is `height` high: said to CodeMirror's height map as its own measure says it (its `MeasuredHeights`) */
export function giveHeight(
  vs: PrivateHeights,
  doc: Text,
  pos: number,
  height: number
): void {
  const measured = {
    from: pos,
    heights: [height],
    index: 0,
    get more(): boolean {
      return this.index < this.heights.length;
    },
    hasGap: () => false,
  };
  const oracle = vs.heightOracle.setDoc(doc);
  vs.heightMap = vs.heightMap.updateHeight(oracle, 0, false, measured);
  vs.updateViewportLines();
}

export function createHeights(host: HeightHost) {
  const { renderer } = host;
  const { isBlockMode, byId, drawn, isTop } = host;
  /** the editor's view, once it is made (`attach`); before that the estimates are CodeMirror's own */
  let view: EditorView = undefined as unknown as EditorView;
  /** a block's height changed without a document change (collapse, expand): CodeMirror re-reads the line heights only when its content's height changed or a redraw happened, and the editor box has a fixed height, so it is told (`mustMeasureContent`, the flag its own redraw sets) or the gutter's line numbers keep the old heights */
  const hstats: HeightStats = {
    checks: 0,
    staleCalls: 0,
    staleTrue: 0,
    staleMs: 0,
    remeasures: 0,
    repairs: 0,
    falsePositives: 0,
    stillStale: 0,
    stillStaleHealed: 0,
    stillStaleNever: 0,
    capped: 0,
    cappedStale: 0,
    gutterSyncs: 0,
    redraws: 0,
    outOfView: 0,
    privateFailures: 0,
  };
  // (the private flag stays. CodeMirror 6.44 sets it itself when its observer sees the content's DOM change, but a plain `requestMeasure`
  // without it was tried (2026-12-14): soak seeds 545 and 1270 (Chromium) failed 6 in 6, roots in the viewport with no element after a
  // measure loop gave up)
  const remeasureHeights = (): void => {
    hstats.remeasures++;
    (
      view as unknown as { viewState: { mustMeasureContent: unknown } }
    ).viewState.mustMeasureContent = true;
    view.requestMeasure();
  };
  /**
   * Runs `fn` once the update or measure that is in progress is over (a microtask, or the next frame when one is still going on). A
   * `dispatch` is refused while CodeMirror updates, and so is a `requestMeasure` from inside its measure loop in effect: a loop that gives up
   * (six rounds) drops the requests it holds without scheduling another measure, so a request made in its last round may never run.
   */
  const afterMeasure = (fn: () => void): void => {
    queueMicrotask(() => {
      if (host.gone()) return;
      if ((view as unknown as { updateState: number }).updateState !== 0) {
        if (typeof requestAnimationFrame !== "undefined")
          requestAnimationFrame(() => {
            if (!host.gone()) fn();
          });
        return;
      }
      fn();
    });
  };
  /**
   * CodeMirror's measure loop gives up after six rounds ("Measure loop restarted more than 5 times"): a collapse of everything in a long
   * document shrinks the content by thousands of pixels, and each round re-reads only the lines it draws. The last round's heights are
   * kept but its update is dropped, so the gutter keeps the heights of the round before (line numbers 4 to 8 px off their blocks, and more
   * further down, until the next scroll; soak seeds 3832, 4489, 3034, 3443). After an update that moved the viewport or the heights the
   * numbers are compared with the lines two frames later, and when they disagree the gutter is drawn again from the heights CodeMirror
   * holds (its own `syncGutters`, which only an update that reports a height change calls; a read of the heights from scratch finds
   * nothing new to report, as the heights are right). One try per disagreement.
   */
  let gutterRepairs = 0;
  /**
   * A page whose layout never settles (a hover that changes the line it is over, so that the pointer is over it only every other frame: soak
   * seed 7000562, 412 repairs in one sequence) is found stale again after every repair, and a clean check in between resets the cap of two.
   * The repairs are paid from a bucket that holds `REPAIR_BURST` and gets one back every `REPAIR_REFILL_MS`: a few repairs in a row (a long
   * collapse, a drop) are never refused, a loop is held to about one a second, and its next look is a second away.
   */
  const REPAIR_BURST = 6;
  const REPAIR_REFILL_MS = 1000;
  let repairTokens = REPAIR_BURST;
  let repairTokensAt = 0;
  const takeRepairToken = (): boolean => {
    const now = performance.now();
    repairTokens = Math.min(
      REPAIR_BURST,
      repairTokens + (now - repairTokensAt) / REPAIR_REFILL_MS
    );
    repairTokensAt = now;
    if (repairTokens < 1) return false;
    repairTokens--;
    return true;
  };
  const gutterStale = (): boolean => {
    const els = view.dom.querySelectorAll(".cm-lineNumbers .cm-gutterElement");
    for (const e of Array.from(els) as HTMLElement[]) {
      const n = Number(e.textContent);
      if (!(n >= 1 && n <= view.state.doc.lines)) continue;
      const h = parseFloat(e.style.height);
      if (!(h >= 0)) continue;
      const b = view.lineBlockAt(view.state.doc.line(n).from);
      if (Math.abs(b.height - h) > 1) return true;
    }
    return false;
  };
  // (the main viewport only: lines CodeMirror draws for a far selection are not compared. Its private list of viewports was used until
  // 2026-12-14; without it, 0 failures in 1,800 sequences per engine, and as many stale heights found)
  const viewportsOf = (): { from: number; to: number }[] => [view.viewport];
  /** a line of the viewport is not on the page (a line that a host's own widget stands for is not looked for) */
  const viewportUndrawn = (): boolean =>
    view.viewportLineBlocks.some((b) => {
      if (b.type !== BlockType.Text) return false;
      const { node } = view.domAtPos(b.from);
      const el = node instanceof HTMLElement ? node : node.parentElement;
      return !el?.closest(".cm-line");
    });
  /**
   * Draws the viewport when a measure left it undrawn. CodeMirror's measure loop chooses a viewport and then draws it; when it gives up
   * ("Viewport failed to stabilize"), it has chosen one and draws nothing. The page keeps the lines of the viewport before, which can all be
   * off the screen: an empty editor, and it stays empty until the next scroll or edit, because a later measure finds the viewport right
   * and has nothing to report (soak seed 7800484; in plain CodeMirror: repro-codemirror-viewport-not-drawn). An update of nothing draws it.
   * To be called when a measure's update is over, at once: CodeMirror also measures inside its own `posAtCoords`, which then reads the page
   * and throws when the line is not there (Pyret soak seed 10121). A layout that never settles is held to the repairs' tokens.
   */
  const drawViewport = (): void => {
    if (host.gone() || !view.inView || !viewportUndrawn()) return;
    if (!takeRepairToken()) {
      retryCheckLater(false, REPAIR_REFILL_MS);
      return;
    }
    hstats.redraws++;
    view.dispatch({});
  };
  /** the viewport of the last update CodeMirror made */
  let told = { from: 0, to: 0 };
  /** is the viewport another one than `told`? (by its range: inside a very long block, each measure makes the same viewport anew) */
  const untold = (): boolean =>
    told.from !== view.viewport.from || told.to !== view.viewport.to;
  /**
   * After a scroll: an update for a viewport that CodeMirror chose without one. It takes a viewport for changed only when the text in it that
   * no decoration replaces is another (`computeVisibleRanges`), and a viewport that one long block fills has none: a jump from the inside of one
   * such block to the inside of another drew nothing, and the editor stayed empty (soak seed 31001713). It takes no repair token: a scrollbar
   * dragged over long blocks needs one after the other, and as it is an update of its own (see `updated`), it cannot go round.
   */
  const afterScroll = (): void =>
    afterMeasure(() => {
      if (!untold() || !view.inView) return;
      hstats.redraws++;
      view.dispatch({});
    });
  /**
   * CodeMirror's own heights of the lines it draws are older than the page: a line is taller than the height CodeMirror holds for it (a
   * block laid out again after a drop, with nothing that told the measure loop: soak seed 9057, `lineWrapping` on, a gutter 5 px off
   * for every line below the block, the numbers and the lines each drawn from a different height until the next scroll).
   */
  const heightsStale = (): boolean => {
    const t0 = performance.now();
    const r = heightsStaleUntimed();
    hstats.staleCalls++;
    hstats.staleMs += performance.now() - t0;
    if (r) hstats.staleTrue++;
    return r;
  };
  const heightsStaleUntimed = (): boolean => {
    const vps = viewportsOf();
    for (const el of Array.from(
      view.contentDOM.querySelectorAll(":scope > .cm-line")
    ) as HTMLElement[]) {
      let pos: number;
      try {
        pos = view.posAtDOM(el, 0);
      } catch (_) {
        continue;
      }
      // (a line that the viewport does not hold is not measured again, whatever is asked of CodeMirror: see `feedBeside`)
      if (!vps.some((v) => pos >= v.from && pos <= v.to)) continue;
      const b = view.lineBlockAt(pos);
      if (b.height === 0) continue;
      if (Math.abs(el.getBoundingClientRect().height - b.height) > 1)
        return true;
    }
    return false;
  };
  /** the heights CodeMirror holds for the lines it draws (read only after a repair, which is rare) */
  const heightSignature = (): string =>
    view.contentHeight +
    ":" +
    view.viewportLineBlocks.map((b) => b.height).join(",");
  /**
   * Two frames after a repair (one of its own, then a measure round of CodeMirror's, keyed): did it change anything (else the check cried
   * wolf), and is the page still not what CodeMirror holds. Both are reads, taken in the round's read phase; the write only counts.
   */
  const repairedKey = {};
  const afterRepair = (before: string): void => {
    if (typeof requestAnimationFrame === "undefined") return;
    requestAnimationFrame(() => {
      if (host.gone()) return;
      view.requestMeasure({
        key: repairedKey,
        read: () => ({
          same: heightSignature() === before,
          // (an editor that went out of view since the repair: CodeMirror stopped measuring it, which says nothing of the repair)
          stale: view.inView && heightsStaleUntimed(),
        }),
        write: ({ same, stale }) => {
          if (host.gone()) return;
          if (same) hstats.falsePositives++;
          if (stale) {
            hstats.stillStale++;
            judgeLater();
            // (the page did not settle in two frames, e.g. a zoom still being applied: look again, the cap bounds the tries)
            retryCheckLater();
          }
        },
      });
    });
  };
  /**
   * The judgement of the `stillStale` cases: one timer of 1 s, and a count of the cases waiting for it. When it fires the page is read once
   * (a read only, it starts no repair) and all the waiting cases are counted as healed or as never healed by that one answer; a case that
   * comes while the timer runs is judged by it too (so its wait is under 1 s), the next one after it starts a new timer.
   */
  let pendingJudge = 0;
  let judgeTimer: ReturnType<typeof setTimeout> | null = null;
  const judgeLater = (): void => {
    pendingJudge++;
    if (judgeTimer !== null || typeof setTimeout === "undefined") return;
    judgeTimer = setTimeout(() => {
      judgeTimer = null;
      if (host.gone()) return;
      const n = pendingJudge;
      pendingJudge = 0;
      if (heightsStaleUntimed()) hstats.stillStaleNever += n;
      else hstats.stillStaleHealed += n;
    }, 1000);
  };
  /** a later check, after a quiet moment: used where a repair left the page stale and where the cap refused one (the cap is reset first) */
  let retryTimer: ReturnType<typeof setTimeout> | null = null;
  /* (a timer, not a measure round: what is waited for is time, 400 ms or the next token of the bucket, and no round comes for that) */
  const retryCheckLater = (resetCap = false, delay = 400): void => {
    if (retryTimer !== null || typeof setTimeout === "undefined") return;
    retryTimer = setTimeout(() => {
      retryTimer = null;
      if (host.gone()) return;
      if (resetCap) gutterRepairs = 0;
      checkGutterLater();
    }, delay);
  };
  /**
   * The check itself, two frames after the call (one of its own, then a measure round of CodeMirror's, keyed so that a check is pending at
   * most once). The read phase holds what is a read of the lines (are the heights CodeMirror holds older than the page); the write phase,
   * which comes after the round's own update of the page, compares the gutter's numbers with the lines; a repair that asks CodeMirror for
   * an update or a measure is made when the round is over (`afterMeasure`).
   * What it still catches with CodeMirror 6.44 (2026-12-13): a measure loop that gives up leaves the gutter on the heights of the round
   * before (soak seed 546, WebKit: numbers 66 px off their blocks with the check off, fixed by its gutter redraw). The checks that went
   * with it (spacer and gutter heights, a re-read after an edit, a redraw of an undrawn viewport, the "refresh" re-measure) found nothing
   * in 1,800 sequences per engine on 6.44.3 and were removed.
   */
  let gutterFrame = false;
  const gutterKey = {};
  const checkGutterLater = (): void => {
    if (gutterFrame || typeof requestAnimationFrame === "undefined") return;
    gutterFrame = true;
    requestAnimationFrame(() => {
      gutterFrame = false;
      if (host.gone()) return;
      view.requestMeasure({
        key: gutterKey,
        read: () => view.inView && heightsStale(),
        write: (heightsOld) => runGutterCheck(heightsOld),
      });
    });
  };
  const runGutterCheck = (heightsOld: boolean): void => {
    if (host.gone()) return;
    // (an editor nobody can see is not measured by CodeMirror: nothing to compare, nothing a repair could change. It is checked again when
    // it comes back: a resize, a scroll or an update that moves the viewport or the heights calls the check)
    if (!view.inView) {
      hstats.outOfView++;
      gutterRepairs = 0;
      return;
    }
    hstats.checks++;
    // (only when `drawViewport` had no token left: it comes before this)
    if (viewportUndrawn()) {
      afterMeasure(drawViewport);
      return;
    }
    if (feedBeside()) {
      hstats.gutterSyncs++;
      afterMeasure(syncGutters);
    }
    if (!heightsOld && !gutterStale()) {
      gutterRepairs = 0;
      return;
    }
    if (gutterRepairs++ >= 2) {
      hstats.capped++;
      if (heightsOld) hstats.cappedStale++;
      retryCheckLater(true);
      return;
    }
    // (a draw of the gutter again asks nothing of the page, no measure, and cannot start a loop: it takes no token, which only bound the
    // re-measures. A collapse of everything in a long document changes the heights over and over as the blocks are drawn, each time leaving the
    // gutter behind: with the tokens host.gone(), the gutter stayed wrong for a second after the last change. Soak seed 225, C++)
    if (heightsOld && !takeRepairToken()) {
      hstats.capped++;
      if (heightsOld) hstats.cappedStale++;
      retryCheckLater(false, REPAIR_REFILL_MS);
      return;
    }
    if (heightsOld) {
      hstats.repairs++;
      const before = heightSignature();
      afterMeasure(() => {
        remeasureHeights();
        afterRepair(before);
      });
      return;
    }
    hstats.gutterSyncs++;
    afterMeasure(syncGutters);
  };
  /**
   * An empty line right beside the viewport (the first line, with a viewport from 1) is drawn, but CodeMirror measures only the lines of the
   * viewport: it keeps its guess for it, the height of a line of text, which is more than an empty line has, and every number below is that
   * much too low until the line is scrolled to (soak seed 5002643, WebKit, after an undo: 12px). Such lines' heights are given to its map as
   * a measure gives them (private: `spec/height-map-private.test.ts` runs the calls against the CodeMirror installed). True if any was wrong.
   */
  const feedBeside = (): boolean => {
    const vs = (view as unknown as { viewState: PrivateHeights }).viewState;
    const { from, to } = view.viewport;
    let fed = false;
    for (const el of Array.from(
      view.contentDOM.querySelectorAll(":scope > .cm-line")
    )) {
      const pos = view.posAtDOM(el, 0);
      if (pos >= from && pos <= to) continue;
      const h = el.getBoundingClientRect().height / (view.scaleY || 1);
      const held = view.lineBlockAt(pos).height;
      if (!(h > 0) || !held || Math.abs(h - held) <= 1) continue;
      try {
        giveHeight(vs, view.state.doc, pos, h);
        fed = true;
      } catch (_) {
        hstats.privateFailures++;
      }
    }
    return fed;
  };
  /** draws the gutter again from the heights CodeMirror holds (its own `syncGutters`) */
  const syncGutters = (): void => {
    const plugins = (
      view as unknown as {
        plugins?: {
          value?: { gutters?: unknown; syncGutters?: unknown };
        }[];
      }
    ).plugins;
    const gutterView = plugins
      ?.map((p) => p.value)
      .find((v) => v && v.gutters && typeof v.syncGutters === "function");
    (gutterView as { syncGutters(d: boolean): void } | undefined)?.syncGutters(
      false
    );
  };
  // a line's height can change without a document change (a box opens in a block, the mouse is over a gap that grows, a block takes the focus):
  // CodeMirror's own observer does not see it (the editor box has a fixed height, so the content's size does not change), and the gutter
  // would keep the old heights. Each drawn root is watched.
  let heightWatch: ResizeObserver | null = null;
  let reseedTimer: ReturnType<typeof setTimeout> | null = null;
  if (typeof ResizeObserver !== "undefined") {
    heightWatch = new ResizeObserver((entries) => {
      if (host.gone()) return;
      for (const e of entries) model.learn(e.target as HTMLElement);
      // (in a task of its own: the seed's scroll, made inside this callback, changed the watched elements before the observer had delivered
      // its notes, "ResizeObserver loop completed with undelivered notifications", soak seed 1123)
      if (model.takeReseed() && reseedTimer === null)
        reseedTimer = setTimeout(() => {
          reseedTimer = null;
          if (host.gone() || !view) return;
          model.seed(host.roots());
          remeasureHeights();
        }, 0);
      remeasureHeights();
    });
    renderer.watch = (el) => heightWatch?.observe(el);
    renderer.unwatch = (el) => heightWatch?.unobserve(el);
  }
  /**
   * The heights of the roots, for CodeMirror's height map (doc/experiments/cm6-height-measurement.md). A root is one line to CodeMirror, and a
   * line it has not drawn is estimated from its text: one line of text for a root, 5 to 6 times too low on average. Its measure loop then finds
   * the truth a viewport at a time, and a collapse of everything in a long document makes it give up ("Viewport failed to stabilize": the
   * update of its last round is dropped). So each root says how high it is (`RootWidget.estimatedHeight`): the last height measured for
   * it in that collapse state, else from its source lines and its blocks, by a fit to the roots measured so far.
   * An estimate reaches the map only when a line is built again (a text change, or a refresh after a zoom). A collapse or an expand changes no
   * text, and CodeMirror keeps a line's old height through a decoration change of the same length (`HeightMapText.replace`; reproduced in plain
   * CodeMirror, still so in 6.44.3), so the lines of the roots it has not drawn are marked in its map as needing an estimate again (`seed`,
   * private fields) and the line at the top of the scroller is kept where it was. Without the marking the estimates are off too: alone they
   * made things worse (the drawn roots right, the others stale).
   */
  const model = (() => {
    const vsOf = () =>
      (view as unknown as { viewState?: { heightMap?: unknown } }).viewState;
    /** the last height of each root's line, by id and collapse state (px, unscaled) */
    const known = new Map<string, number>();
    // (running sums of height / (source lines x line height), for roots never drawn, and of the heights of collapsed roots)
    // (the fit of an expanded root's height on its source lines (times the line height) and its blocks, least squares without a constant:
    // the sums of the products of the two, and of each with the height. Source lines alone missed in WeScheme and SQL, where a one-line
    // root of many blocks stacks them: a median miss of 2.6 and 1.8 times, against 1.3 and 1.2 with the blocks counted, and no worse in
    // Scheme, JavaScript and Python (doc/experiments/cm6-height-measurement.md))
    let sLL = 0;
    let sLN = 0;
    let sNN = 0;
    let sLY = 0;
    let sNY = 0;
    let fitN = 0;
    // (what the heights learned so far were measured at: the line height, and the width when lines wrap. Learned at another, they are
    // forgotten: soak seed 1123 resized the editor narrow with wrapping on, learned one-line roots of 500 px there, and when it was made wider
    // every root CodeMirror had not drawn was estimated from them, 95 px where they measure about 34: a scroll into them gave up)
    let geometry: string | null = null;
    const geometryOf = (): string =>
      view.defaultLineHeight +
      "/" +
      (view.lineWrapping
        ? Math.round(
            Math.log(Math.max(view.contentDOM.clientWidth, 1)) / Math.log(1.05)
          )
        : "-");
    // (an estimate reaches CodeMirror only when it builds a line: those it built before anything was measured keep the first guess. Once the
    // fit has 4 roots, and again at 16, and at once when the layout changed, every root it has not drawn is given the new estimate (`seed`))
    let reseedAt = 4;
    let reseed = false;
    const forget = (): void => {
      known.clear();
      sLL = sLN = sNN = sLY = sNY = 0;
      fitN = 0;
      foldSum = foldN = 0;
      reseedAt = 4;
      // (and the estimates CodeMirror holds now are of the old layout: even the source lines alone are nearer)
      reseed = true;
    };
    const blockCount = new WeakMap<BNode, number>();
    const blocksOf = (n: BNode): number => {
      let c = blockCount.get(n);
      if (c === undefined) {
        let k = 0;
        walk(n, () => k++);
        blockCount.set(n, (c = k));
      }
      return c;
    };
    let foldSum = 0;
    let foldN = 0;
    const keyOf = (n: BNode): string =>
      n.id + (renderer.isCollapsed(n) ? "c" : "");
    const linesOf = (n: BNode): number => {
      const d = view.state.doc;
      const a = Math.min(n.from, d.length);
      return (
        d.lineAt(Math.min(Math.max(n.to, a), d.length)).number -
        d.lineAt(a).number +
        1
      );
    };
    const usable = (): boolean => !!vsOf()?.heightMap;
    /** the height of a root's line as it is now (collapsed or not) */
    const estimate = (node: BNode): number => {
      // (while the view is made, CodeMirror's own estimate: it measures the line height on its first look and builds the map again then)
      if (!view || !usable()) return -1;
      // (CodeMirror also asks the widgets of decorations it is comparing, whose node can be a copy from a state that is host.gone(): the root is
      // looked up by id in the current state, whose positions are the ones of the text being measured)
      const n = byId(node.id);
      const k = known.get(keyOf(n ?? node));
      if (k !== undefined) return k;
      if (!n) return -1;
      const lh = view.defaultLineHeight;
      if (renderer.isCollapsed(n)) return foldN ? foldSum / foldN : lh * 1.5;
      const l = linesOf(n) * lh;
      const b = blocksOf(n);
      const det = sLL * sNN - sLN * sLN;
      if (fitN >= 4 && det > 1e-6 * sLL * sNN) {
        const perLine = (sLY * sNN - sNY * sLN) / det;
        const perBlock = (sNY * sLL - sLY * sLN) / det;
        if (perLine >= 0 && perBlock >= 0)
          return Math.max(lh, perLine * l + perBlock * b);
      }
      // (too few roots measured, or roots too alike to tell the two apart: the source lines alone)
      return Math.max(lh, l * (fitN ? sLY / sLL : 2));
    };
    /** a root's element changed size: the height of its line is what CodeMirror will hold for it when it is not drawn */
    const learn = (el: HTMLElement): void => {
      if (!view || !el.isConnected) return;
      const line = el.closest(".cm-line");
      const id = Number(el.getAttribute("data-id"));
      if (!line || !(id >= 0)) return;
      const n = byId(id);
      if (!n || !isTop(n)) return;
      // (not during a drag: a finger's drag grows every gap and hole to a size a finger can hit, the roots 3 times their height, and the roots
      // not drawn were estimated from that once it was over: a scroll into them gave up, soak seed 1202. They are learned again when the
      // drag ends and they shrink back)
      if (el.closest(".blocks-dragging")) return;
      const h = line.getBoundingClientRect().height / (view.scaleY || 1);
      if (!(h > 0)) return;
      // (ids of blocks that left the tree are dropped now and then, so that a long session does not keep them all)
      if (known.size > 4 * (host.roots().length + 64))
        for (const k of Array.from(known.keys()))
          if (!byId(parseInt(k, 10))) known.delete(k);
      const g = geometryOf();
      if (g !== geometry) {
        if (geometry !== null) forget();
        geometry = g;
      }
      known.set(keyOf(n), h);
      // (a line can hold more than one root: a comment after a statement, statements CodeMirror draws on one line. Its height is the whole
      // line's, right for each root's own estimate (CodeMirror takes the highest widget of a line) but not for the fit, which it pulled
      // 3 times too high (a ratio of 5.3 to the source lines, where the lines of one root give 1.7 to 3): the roots not yet drawn were then
      // estimated 2 to 3.5 times too high, and a long scroll into them ran CodeMirror's measure loop out of rounds (soak seeds 545, 1270))
      if (line.querySelectorAll(":scope > [data-id]").length > 1) return;
      if (renderer.isCollapsed(n)) {
        foldSum += h;
        foldN++;
      } else {
        const l = linesOf(n) * view.defaultLineHeight;
        const b = blocksOf(n);
        sLL += l * l;
        sLN += l * b;
        sNN += b * b;
        sLY += l * h;
        sNY += b * h;
        fitN++;
        if (fitN === reseedAt) {
          reseedAt = reseedAt === 4 ? 16 : Infinity;
          reseed = true;
        }
      }
    };
    /** the map's node of the line at `pos`: its branches hold a left part, maybe a line break, and a right part (CodeMirror's own layout) */
    type HNode = {
      left?: HNode;
      right?: HNode;
      length: number;
      break?: number;
      outdated: boolean;
      widgetHeight?: number;
    };
    const nodeAt = (map: HNode, pos: number): HNode => {
      let n = map;
      let off = 0;
      while (n.left && n.right) {
        const rs = off + n.left.length + (n.break ?? 0);
        if (pos < rs) n = n.left;
        else {
          off = rs;
          n = n.right;
        }
      }
      return n;
    };
    /**
     * After a collapse or an expand (`changed`: the roots whose height it changes): the roots CodeMirror does not draw get their new heights
     * from CodeMirror itself. A collapse replaces no decoration (a root's widget is the same widget: `RootWidget.eq`), so CodeMirror's map
     * keeps each line as it was, with the widget height it had when it was made. Each such line's node is given the root's estimate as its
     * widget height and marked out of date; the measure that the collapse asks for anyway (`remeasureHeights`) estimates such a node again
     * from its widget height, which is a change of heights in CodeMirror's own cycle: it draws the spacers for the lines it does not draw,
     * and the line numbers and its viewport from them. (Written into the map directly, the heights came outside that cycle, and each of
     * those had to be made again by hand: soak seeds 1076 and 663, the numbers off their blocks by up to 58 px.)
     * A line is then put back where it was on the screen (CodeMirror's own anchor does not hold through this: the probe kept the top
     * line in 14 of 72 collapses, 43 with this): the line of `keep` (the block the action is about, which takes the focus), kept within
     * the scroller, else the top line. (Anchored on the top line always, a collapse of everything scrolled back to it after the focus had
     * brought the focused root into view, and the root left the page: e2e/ported/collapse-all-focus)
     */
    const seed = (changed: Iterable<BNode>, keep?: BNode | null): void => {
      const vs = vsOf();
      if (!vs || !vs.heightMap || !isBlockMode()) return;
      const d = view.state.doc;
      // (where things are before the measure moves them)
      const sd = view.scrollDOM;
      const atTop = Math.max(
        0,
        sd.getBoundingClientRect().top - view.documentTop
      );
      const k = keep ? byId(keep.id) : null;
      // (the line at the top is read from the lines CodeMirror last laid out, not with `lineBlockAtHeight`: that one measures first when a
      // measure is pending, and the collapse's is. That measure ran before the roots it had not drawn were marked, with their old, expanded
      // heights: it found the collapsed heights a viewport at a time and gave up, "Viewport failed to stabilize" (soak seed 479))
      const blocks = view.viewportLineBlocks;
      const anchor = k
        ? view.lineBlockAt(d.lineAt(k.from).from)
        : (blocks.find((b) => b.bottom > atTop) ??
          blocks[blocks.length - 1] ??
          view.lineBlockAt(view.viewport.from));
      // (how far below the scroller's top the anchor's line is to be: where it is now; a kept block is kept in the upper half of the scroller)
      const below = k
        ? Math.min(Math.max(anchor.top - atTop, 0), sd.clientHeight / 2)
        : anchor.top - atTop;
      let marked = false;
      for (const r0 of changed) {
        const r = byId(r0.id);
        if (!r || !drawn(r)) continue;
        if (renderer.has(r) && renderer.element(r).isConnected) continue; // (drawn: CodeMirror measures it)
        const h = estimate(r);
        if (!(h > 0)) continue;
        const n = nodeAt(vs.heightMap as HNode, d.lineAt(r.from).from);
        if (!("widgetHeight" in n)) {
          // (a map that is not laid out this way: CodeMirror's own estimates stand, and the soak sees the count)
          hstats.privateFailures++;
          return;
        }
        n.widgetHeight = h;
        n.outdated = true;
        marked = true;
      }
      // (after the measure that takes the new heights; a dispatch is refused while CodeMirror updates)
      if (marked && (sd.scrollTop > 0 || k))
        afterMeasure(() =>
          view.dispatch({
            effects: EditorView.scrollIntoView(anchor.from, {
              y: "start",
              yMargin: below,
            }),
          })
        );
    };
    /** the estimates have changed enough that the roots not drawn are to be given them again (once: the flag is cleared) */
    const takeReseed = (): boolean => {
      const r = reseed;
      reseed = false;
      return r;
    };
    return { estimate, learn, seed, takeReseed };
  })();
  renderer.estimate = model.estimate;
  return {
    /** the view the heights are kept for, once it is made */
    attach(v: EditorView): void {
      view = v;
      told = v.viewport;
    },
    stats: (): HeightStats => ({ ...hstats }),
    /** CodeMirror is to read the line heights again (a block's height changed without a document change) */
    remeasure: remeasureHeights,
    /** compare the gutter with the lines after the next measure */
    checkLater: checkGutterLater,
    /** CodeMirror made an update; one without a transaction is a measure's: draw what it left undrawn (one with a transaction has drawn its viewport) */
    updated(u: ViewUpdate): void {
      const moved = untold();
      told = u.view.viewport;
      // (the gutter is drawn only by an update that says that something changed: not by the one of `afterScroll`)
      if (moved && !(u.viewportChanged || u.docChanged || u.heightChanged))
        syncGutters();
      if (!u.transactions.length) drawViewport();
    },
    /** the page or the editor is scrolled, and CodeMirror is about to measure: draw what it does not tell of */
    afterScroll,
    /** the same, with the cap of repairs reset (a new action: a press ended, the mode changed) */
    checkAfresh(): void {
      gutterRepairs = 0;
      checkGutterLater();
    },
    /** a window resize or a page zoom: lines wrap differently without any editor update; a second look once the browser has settled */
    afterResize(): void {
      if (host.gone()) return;
      gutterRepairs = 0;
      remeasureHeights();
      checkGutterLater();
      retryCheckLater(true);
    },
    /** after a collapse or an expand: see `model.seed` */
    seed: model.seed,
    destroy(): void {
      if (retryTimer !== null) clearTimeout(retryTimer);
      retryTimer = null;
      if (reseedTimer !== null) clearTimeout(reseedTimer);
      reseedTimer = null;
      if (judgeTimer !== null) clearTimeout(judgeTimer);
      judgeTimer = null;
      heightWatch?.disconnect();
    },
  };
}
