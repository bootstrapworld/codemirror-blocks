// The editor that the fuzzing test files make, and the fuzzer they run. (The fuzzer is in files of its own, so that Jest runs them side by
// side: they are most of the time of the whole suite. Importing this file registers the clean-up of the editors it made.)
import {
  createBlockEditor,
  EditorInternals,
  InternalOptions,
} from "../src/editor/lezer-view";
import { checkBlockEditor, divergences } from "../src/editor/check";
import { perLanguage } from "./languages";
import { LANGS, mulberry32, randomStep } from "./steps";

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

const made: EditorInternals[] = [];
export function make(opts: InternalOptions, text: string): EditorInternals {
  const parent = document.createElement("div");
  document.body.appendChild(parent);
  const ed = createBlockEditor(
    parent,
    text,
    process.env.CMB_NORECONCILE ? { ...opts, reconcile: false } : opts
  );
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
export function fuzz(
  name: string,
  L: (typeof LANGS)[string],
  starts: string[],
  seeds: number
): void {
  {
    let steps = 0;
    let rebuilt = 0;
    let recon = 0;
    let kept = 0;
    let nodes = 0;
    let maxRoot = 0;
    let anchors = 0;
    let bails = 0;
    for (
      let seed = Number(process.env.CMB_SEED) || 1;
      seed <= (Number(process.env.CMB_SEED) || seeds);
      seed++
    ) {
      const rnd = mulberry32(seed * 7919 + name.length);
      const ed = make(L.opts, starts[seed % starts.length]);
      const log: string[] = [];
      for (let i = 0; i < 25; i++) {
        try {
          randomStep(ed, L, rnd, log);
        } catch (e) {
          throw new Error(
            `seed ${seed} step ${i}: threw ${(e as Error).message}\n${log.join("\n")}`,
            { cause: e }
          );
        }
        const problems = checkBlockEditor(ed);
        if (problems.length) {
          throw new Error(
            `seed ${seed} step ${i}: ${problems.join("; ")}\ntext: ${JSON.stringify(ed.view.state.doc.toString())}\nlog:\n  ${log.join("\n  ")}`
          );
        }
        log.push("   => " + JSON.stringify(ed.view.state.doc.toString()));
        steps++;
      }
      const st = ed.stats();
      rebuilt += st.rootsRebuilt;
      recon += st.rootsReconciled;
      kept += st.rootsKept;
      nodes += st.nodesRebuilt;
      maxRoot = Math.max(maxRoot, st.maxRootNodes);
      anchors += st.nodesAnchored;
      bails += st.anchorBails;
    }
    // eslint-disable-next-line no-console
    console.log(
      `${name}: ${steps} steps; roots rebuilt ${rebuilt} (mean ${(nodes / rebuilt).toFixed(1)} nodes, max ${maxRoot}), reconciled ${recon}, kept ${kept}, anchors taken ${anchors}, anchor bails ${bails}; divergences from a fresh parse so far ${divergences.count}`
    );
  }
}

/** a larger program, with classes, nested bodies and long argument lists: node-level reuse inside a root */
export function largePrograms(names: string[]): void {
  describe("fuzzer", () => {
    test.each(names)("%s: a larger program, 20 seeds x 25 steps", (name) => {
      fuzz(
        name,
        LANGS[name],
        [
          perLanguage((l) => l.constructs)
            [name].split("\n")
            .slice(0, 70)
            .join("\n"),
        ],
        Number(process.env.CMB_BIGSEEDS) || 20
      );
    });
  });
}
