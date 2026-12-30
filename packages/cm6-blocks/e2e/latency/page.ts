// The page of the latency measurements: one editor (or two on one document) with line numbers and the mode button, in one language, and the
// clock that times an input event to the frame that shows its result. Built once for each language by run.js.
import { lineNumbers } from "@codemirror/view";
import { createBlockEditor } from "../../src/editor/lezer-view";
import type { EditorInternals } from "../../src/editor/lezer-view";
import { mountModeToggle } from "../../src/ui/mode";
import type { Mode } from "../../src/editor/mode-state";
import type { LanguageEntry } from "../../spec/language-entry";
import { sharedDocument } from "../../demo/shared-document";

export interface Timing {
  type: string;
  /** ms from the input event to the end of the next painted frame */
  first: number;
  /** ms from the input event to the end of the last frame in which the page changed */
  settled: number;
  /** ms from one frame to the next, while the page was changing */
  frames: number[];
}

export function start(l: LanguageEntry): void {
  const el = (id: string): HTMLElement => document.getElementById(id)!;
  const options = { parser: l.parser as never, table: l.table };
  let eds: EditorInternals[] = [];
  const open = (text: string, mode: Mode = "blocks", second?: Mode): number => {
    for (const e of eds) e.destroy();
    eds = [];
    el("a").textContent = el("b").textContent = "";
    el("b").hidden = !second;
    const shared = sharedDocument();
    const t0 = performance.now();
    for (const [i, m] of [mode, second].entries()) {
      if (!m) continue;
      const host = document.createElement("div");
      host.className = "host";
      const pane = el(i ? "b" : "a");
      pane.append(host);
      const ed = createBlockEditor(host, text, {
        ...options,
        extensions: [lineNumbers(), shared.extension],
      }) as EditorInternals;
      ed.setMode(m);
      shared.add(ed.view);
      mountModeToggle(ed, pane);
      eds.push(ed);
    }
    return performance.now() - t0;
  };

  /** the animations that end (not the blinking of the caret). Asking makes the browser style them all: not to be asked in every frame */
  const running = (): Animation[] =>
    document
      .getAnimations()
      .filter((a) => a.effect?.getComputedTiming().endTime !== Infinity);

  /** time the next event of `type` that the user (or the test's driver) makes */
  const arm = (type: string, quiet = 120): void => {
    lat.result = new Promise<Timing>((resolve) => {
      const go = (e: Event): void => {
        // (the key itself, not the Shift or Ctrl that is pressed before it)
        if (["Shift", "Control", "Meta"].includes((e as KeyboardEvent).key))
          return;
        removeEventListener(type, go, true);
        const t0 = e.timeStamp;
        let changed = true;
        let last = t0;
        let first = 0;
        let settled = 0;
        let waiting = false;
        const frames: number[] = [];
        let pending: number[] = [];
        // (what a screen reader is given comes 50 ms later on purpose, and is not seen)
        const seen = new MutationObserver((records) => {
          for (const { target } of records)
            if (!(target as Element).closest?.("[aria-live]")) changed = true;
        });
        seen.observe(document, {
          subtree: true,
          childList: true,
          attributes: true,
          characterData: true,
        });
        const port = new MessageChannel();
        port.port1.onmessage = () => {
          // (the frame has been styled, laid out and painted)
          const now = performance.now();
          if (!first) first = now - t0;
          if (changed) {
            settled = now - t0;
            frames.push(...pending);
            pending = [];
            changed = false;
          }
          if (now - t0 - settled > quiet && !waiting) {
            // (an animation changes no node: the page is still when the last one is over)
            const last = running();
            if (!last.length) {
              seen.disconnect();
              return resolve({ type: e.type, first, settled, frames });
            }
            waiting = true;
            void Promise.allSettled(last.map((a) => a.finished)).then(() => {
              waiting = false;
              changed = true;
            });
          }
          requestAnimationFrame(tick);
        };
        const tick = (): void => {
          const now = performance.now();
          pending.push(now - last);
          last = now;
          port.port2.postMessage(0);
        };
        requestAnimationFrame(tick);
      };
      addEventListener(type, go, true);
    });
  };

  /** record every frame until `stopFrames`: ms since the one before, and whether the editor's box shows a part with no lines drawn */
  let recording = false;
  let recorded: { ms: number; blank: boolean }[] = [];
  const startFrames = (): void => {
    recording = true;
    recorded = [];
    let last = performance.now();
    const tick = (): void => {
      if (!recording) return;
      const now = performance.now();
      const { scrollDOM, viewport, state } = eds[0].view;
      const box = scrollDOM.getBoundingClientRect();
      const lines =
        eds[0].view.contentDOM.querySelectorAll(":scope > .cm-line");
      const top = lines[0]?.getBoundingClientRect().top ?? Infinity;
      const end = lines[lines.length - 1]?.getBoundingClientRect().bottom ?? 0;
      recorded.push({
        ms: now - last,
        blank:
          (viewport.from > 0 && top > box.top + 1) ||
          (viewport.to < state.doc.length && end < box.bottom - 1),
      });
      last = now;
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  };

  const lat = {
    open,
    arm,
    result: null as Promise<Timing> | null,
    startFrames,
    stopFrames: () => {
      recording = false;
      return recorded;
    },
    ed: () => eds[0],
    second: () => eds[1],
    sample: l.sample,
    constructs: l.constructs,
  };
  (window as unknown as { lat: typeof lat }).lat = lat;
}
