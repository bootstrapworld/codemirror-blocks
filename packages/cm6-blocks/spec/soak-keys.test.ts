/** @jest-environment jsdom */
/*
 * The soak's `keys` op (spec/soak-gen.ts `keysStep`, spec/soak-jsdom.ts `runKeys`, e2e/soak-run.ts): the generator is deterministic and
 * shrinkable, every chord it writes is matched by the editor's own matcher with a Mac's Option values and with plain ones, and the jsdom
 * runner replays a record, and two findings of the soak (moves that glued text) are kept as regressions.
 */
import { chordMatches, commandOf } from "../src/input/keys";
import {
  chordInit,
  chordOf,
  EDITING_KEYS,
  genKeyPresses,
  keyify,
  KEY_COMMANDS,
  KeyPress,
  keysStep,
  makeSequence,
  mulberry32,
  playwrightChord,
  shrink,
  Step,
} from "./soak-gen";
import { runJsdom } from "./soak-jsdom";

const ev = (init: object) => new KeyboardEvent("keydown", init);
const FOLD_COMMAND = {
  foldAt: "foldBlock",
  unfoldAt: "unfoldBlock",
  foldAll: "collapseAll",
  unfoldAll: "expandAll",
} as const;

describe("the keys op: chords and events", () => {
  test("every command's event, Option values or plain, in both modes and on both platforms, is its chord for the editor's matcher", () => {
    for (const c of KEY_COMMANDS)
      for (const structured of [false, true])
        for (const platformMac of [false, true])
          for (const p of [false, true])
            for (const o of [false, true]) {
              const press: KeyPress = { c, o, p };
              const chord = chordOf(press, structured, platformMac)!;
              expect(chord).toBeTruthy();
              const e = ev({ bubbles: true, ...chordInit(chord, o) });
              if (c in FOLD_COMMAND) {
                // (CodeMirror's keys, not the shared table's: block mode's own matcher knows the Cmd-Alt ones)
                if (!structured)
                  expect(commandOf(e, true)).toBe(
                    FOLD_COMMAND[c as keyof typeof FOLD_COMMAND]
                  );
              } else expect(chordMatches(chord, e)).toBe(true);
            }
  });
  test("Option values are really rewritten (≠ – ß, a no-break space), the physical code stays", () => {
    const init = (chord: string) => chordInit(chord, true);
    expect(init("Alt-=")).toMatchObject({ key: "≠", code: "Equal" });
    expect(init("Alt--")).toMatchObject({ key: "–", code: "Minus" });
    expect(init("Alt-s")).toMatchObject({ key: "ß", code: "KeyS" });
    expect(init("Alt-Space")).toMatchObject({ key: " ", code: "Space" });
    expect(chordInit("Alt-=", false).key).toBe("=");
    expect(chordInit("Alt-Space", false).key).toBe(" ");
    expect(playwrightChord("Shift-Ctrl-Alt-ArrowDown")).toBe(
      "Shift+Control+Alt+ArrowDown"
    );
    expect(playwrightChord("Cmd-Alt-[")).toBe("Alt+Meta+BracketLeft");
  });
});

describe("the keys op: generator", () => {
  test("a key step has 1 to 6 presses, both kinds of values, deterministic from the seed", () => {
    const a = keysStep(mulberry32(5));
    expect(keysStep(mulberry32(5))).toEqual(a);
    let option = 0;
    let plain = 0;
    let noise = 0;
    const rnd = mulberry32(9);
    for (let i = 0; i < 300; i++) {
      const ps = genKeyPresses(rnd);
      expect(ps.length).toBeGreaterThanOrEqual(1);
      expect(ps.length).toBeLessThanOrEqual(6);
      for (const p of ps) {
        if (p.c === "noise") noise++;
        else if (p.o) option++;
        else plain++;
      }
    }
    expect(noise).toBeGreaterThan(20);
    expect(Math.abs(option - plain)).toBeLessThan(0.2 * (option + plain));
  });
  test("both engines get key steps, with the other steps of a seed unchanged; both modes appear; CMB6_SOAK_KEY_STEPS=0 turns it off", () => {
    for (const engine of ["jsdom", "chromium"] as const) {
      const ops = new Set(
        Array.from({ length: 40 }, (_, i) =>
          makeSequence(engine, i, 40).steps.map((s) => s.op)
        ).flat()
      );
      expect(ops.has("keys")).toBe(true);
    }
    const modes = new Set(
      Array.from({ length: 30 }, (_, i) =>
        makeSequence("jsdom", i, 30).steps.filter((s) => s.op === "keys")
      )
        .flat()
        .map((s) => s.mode)
    );
    expect([...modes].sort()).toEqual(["blocks", "structured"]);
    const steps: Step[] = Array.from({ length: 50 }, () => ({ op: "x" }));
    const before = process.env.CMB6_SOAK_KEY_STEPS;
    process.env.CMB6_SOAK_KEY_STEPS = "0";
    keyify(steps, 3);
    expect(steps.every((s) => s.op === "x")).toBe(true);
    process.env.CMB6_SOAK_KEY_STEPS = "1";
    keyify(steps, 3);
    expect(steps.every((s) => s.op === "keys")).toBe(true);
    if (before === undefined) delete process.env.CMB6_SOAK_KEY_STEPS;
    else process.env.CMB6_SOAK_KEY_STEPS = before;
  });
  test("the shrinker drops steps and then the presses of a key step that stays", async () => {
    const press = (c: string): KeyPress => ({
      c: c as "next",
      o: false,
      p: false,
    });
    const steps: Step[] = [
      { op: "focus", a: 0.1 },
      {
        op: "keys",
        a: 0.2,
        mode: "blocks",
        presses: [
          press("next"),
          press("grow"),
          press("moveUp"),
          press("first"),
        ],
      },
    ];
    // (the failure needs only the grow)
    const out = await shrink(
      steps,
      async (cand) =>
        cand.some(
          (s) =>
            s.op === "keys" &&
            (s.presses as KeyPress[]).some((p) => p.c === "grow")
        ),
      50
    );
    expect(out).toHaveLength(1);
    expect((out[0].presses as KeyPress[]).map((p) => p.c)).toEqual(["grow"]);
  });
  test("only the moves may change the text", () => {
    expect([...EDITING_KEYS].sort()).toEqual(["moveDown", "moveUp"]);
  });
});

const SCHEME =
  '(define (f x) (g x 1 2))\n(h (k 1) "s" 3)\n; note\n(define y 2)\n';
const keys = (mode: string, a: number, ...cs: [string, boolean?][]): Step => ({
  op: "keys",
  a,
  mode,
  presses: cs.map(([c, o]) => ({ c, o: !!o, p: c.length % 2 === 0 })),
});

describe("the keys op: the jsdom runner", () => {
  test("a record of motion, selection, fold and move keys in both modes replays clean, the mode of before restored", () => {
    const seq = {
      engine: "jsdom" as const,
      seed: 1,
      language: "scheme" as const,
      code: SCHEME,
      motion: "reduced" as const,
      steps: [
        keys(
          "blocks",
          0.3,
          ["next"],
          ["into", true],
          ["grow", true],
          ["shrink", true]
        ),
        keys(
          "structured",
          0.3,
          ["select", true],
          ["grow"],
          ["shrink", true],
          ["siblings", true]
        ),
        keys(
          "structured",
          0.5,
          ["extendNext"],
          ["extendPrevious", true],
          ["moveDown", true],
          ["moveUp"]
        ),
        keys("blocks", 0.6, ["siblings"], ["moveUp", true], ["moveDown"]),
        keys(
          "blocks",
          0.2,
          ["foldAt", true],
          ["foldAll"],
          ["unfoldAll", true],
          ["unfoldAt"]
        ),
        keys(
          "structured",
          0.2,
          ["foldAt"],
          ["foldAll", true],
          ["unfoldAll"],
          ["last"],
          ["first", true]
        ),
        {
          op: "keys",
          a: 0.4,
          mode: "structured",
          presses: [
            { c: "noise", o: true, p: false, k: "Dead" },
            { c: "out", o: false, p: true },
          ],
        },
      ],
    };
    expect(runJsdom(seq)).toBeNull();
  });
});

// Real findings of the jsdom soak (`CMB6_SOAK_KEY_STEPS=0.7`, seeds 27 and 118, shrunk to one step each), fixed: a move keeps the separators.
describe("findings of the keys op", () => {
  test("seed 27 (python): Alt-PageUp on a statement moves the string statement after the block, and the newline is lost so it joins the next line as a subscript", () => {
    const code =
      '# TODO\ndef f(y, g):\n    return h(63 + y)\n    "s6"\n    for fact in None:\n        x = lst({(lambda g: "s4"): fact(True, "s5", acc)}, f("s8") - lst(80, x), acc([x, 58, y]))\n        True\n[lst([None]), [fact()]]\nx = lambda y: g(x(True, True, "s3"))\nfor total in 73:\n    total.n(f(None), "s8")';
    expect(
      runJsdom({
        engine: "jsdom",
        seed: 27,
        language: "python",
        code,
        motion: "reduced",
        steps: [keys("structured", 0.22520827525295317, ["moveUp"])],
      })
    ).toBeNull();
  });
  test("seed 332161 (python): Alt-PageUp on the last comment of a list moves it before the item, and the item must not end up on the comment's line", () => {
    const code =
      "\"\"\"Various types of useful iterators and generators.\"\"\"\n\n__all__ = [\n    'body_line_iterator',\n    'typed_subpart_iterator',\n    'walk',\n    # Do not include _structure() since it's part of the debugging API.\n    ]\n\n";
    expect(
      runJsdom({
        engine: "jsdom",
        seed: 332161,
        language: "python",
        code,
        motion: "reduced",
        steps: [
          {
            op: "structuredType",
            a: 0.7439564550295472,
            len: 0,
            how: "paste",
            w: "'a",
          },
          keys("structured", 0.8639558230061084, ["moveUp"]),
        ],
      })
    ).toBeNull();
  });
  test("seed 118 (scheme): moving define-struct down past 3d-point (which the grammar reads as 3 and d-point) glues the text into (3 define-structd-point ...)", () => {
    const code = "(define-struct 3d-point (x y z))\n";
    expect(
      runJsdom({
        engine: "jsdom",
        seed: 118,
        language: "scheme",
        code,
        motion: "reduced",
        steps: [keys("structured", 0.2, ["moveDown", true])],
      })
    ).toBeNull();
  });
});
