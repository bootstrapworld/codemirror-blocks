// yaml for the soak runner of @bootstrapworld/cm6-blocks (`npm run soak`)
import type { SoakLanguage } from "../../cm6-blocks/spec/soak-language";
import { int, pick, type Rnd } from "../../cm6-blocks/spec/soak-random";

const KEYS = ["a", "b", "name", "run", "on", "x-y", '"q k"', "3"];
const WORDS = ["one", "two words", "http://a.b/c", "it's", "a#b", "v1.2"];

export const soak: SoakLanguage = {
  snippets: [
    "1",
    "word",
    '"s"',
    "true",
    "k: 2",
    "- i",
    "[1, 2]",
    "{a: 1}",
    "m:\n  n: 1\n  o: 2",
    "- p: 1\n  q: 2",
    "|\n  text\n    more",
    "*a",
  ],
  words: [
    ":",
    ": ",
    "- ",
    " ",
    "  ",
    "\n",
    "\n  ",
    "x",
    "1",
    '"',
    "'",
    "[",
    "}",
    ",",
    "# c\n",
    "|",
    "&a ",
    "---\n",
  ],
  broken: [
    "a: [1",
    "a: 1\n b: 2",
    "- a\nb: 1",
    "a: }",
    '"abc',
    "a: @x",
    "{a: 1",
    "a: b: c",
    "\ta: 1",
  ],
  start: [
    "name: x\non:\n  push:\n    branches: [main]\njobs:\n  test:\n    steps:\n      - uses: a/b@v1\n      - name: t # c\n        run: |\n          npm ci\n            npm test\n",
    "- a\n- b: 1\n  c: 2\n- - d\n  - e\n",
    "# top\na: 1\n\n# about b\nb:\n  # in b\n  c: 2 # after c\n  d: >-\n    one\n\n    two\n",
    "---\na: &x\n  b: 1\n...\n---\n- *x\n- !t 2\n",
    '{\n  "a": [1, 2],\n  "b": {\n    "c": null\n  }\n}\n',
    "? k\n: v\n? [a, b]\n: - 1\n  - 2\n",
  ],
  comment: "#",
  typed: [
    ":",
    " ",
    "- ",
    "x",
    "1",
    "\n",
    '"',
    "[",
    "]",
    "{}",
    "k: v",
    "k: ",
    "# c\n",
    "|",
    "- a\n- b",
  ],
  // (a document is a list or a mapping, not both: another one starts where the kind changes)
  wrap(forms: string[]): string {
    let last = "";
    return forms
      .map((f) => {
        const [first] = /^(?![#\s]).*/m.exec(f) ?? [];
        if (first === undefined) return f;
        const plain = !/^(---|\.\.\.|[%{])/m.test(f);
        const kind = !plain ? "" : /^-(\s|$)/.test(first) ? "list" : "mapping";
        const goesOn = kind !== "" && kind === last;
        last = kind;
        return (goesOn || /^(---|%)/.test(first) ? "" : "---\n") + f;
      })
      .join("");
  },
  program(rnd: Rnd): string {
    const scalar = (): string =>
      pick(rnd, [
        () => String(int(rnd, -9, 99)),
        () => pick(rnd, WORDS),
        () => `"${pick(rnd, WORDS)}"`,
        () => pick(rnd, ["true", "null", "~", "1.5", "'s'"]),
      ])();
    const flow = (d: number): string => {
      if (d <= 0 || rnd() < 0.5) return scalar();
      const items = Array.from({ length: int(rnd, 0, 3) }, () => flow(d - 1));
      return rnd() < 0.5
        ? `[${items.join(", ")}]`
        : `{${items.map((x, i) => `k${i}: ${x}`).join(", ")}}`;
    };
    const indent = (s: string[], by: string): string[] =>
      s.map((l) => (l ? by + l : l));
    /** what comes after a `key:` or a `-`: the rest of its line, and the lines after it */
    const value = (d: number, inItem: boolean): string[] => {
      const r = rnd();
      if (r < 0.06) return [""];
      if (d <= 0 || r < 0.45) return [" " + scalar()];
      if (r < 0.55) return [" " + flow(2)];
      if (r < 0.65)
        return [
          " " + pick(rnd, ["|", ">-", "|+", ">"]),
          ...pick(rnd, [
            ["  one", "    two", "", "  three"],
            ["  text"],
            ["    a", "    b"],
          ]),
        ];
      const own = rnd() < 0.7 ? mapping(d - 1) : sequence(d - 1);
      const mark = rnd() < 0.06 ? pick(rnd, [" &a", " !t"]) : "";
      if (inItem && !mark && !own[0].startsWith("#"))
        return [" " + own[0], ...indent(own.slice(1), "  ")];
      return [mark, ...indent(own, "  ")];
    };
    const note = (out: string[]): void => {
      if (rnd() < 0.12) out.push(pick(rnd, ["# note", "# a b c", "#x"]));
    };
    const mapping = (d: number): string[] => {
      const out: string[] = [];
      for (let i = int(rnd, 1, 4); i > 0; i--) {
        note(out);
        const [first, ...more] = value(d, false);
        const after = !more.length && rnd() < 0.08 ? " # c" : "";
        out.push(`${pick(rnd, KEYS)}:${first}${after}`, ...more);
      }
      return out;
    };
    const sequence = (d: number): string[] => {
      const out: string[] = [];
      for (let i = int(rnd, 1, 4); i > 0; i--) {
        note(out);
        const [first, ...more] = value(d, true);
        out.push(`-${first}`, ...more);
      }
      return out;
    };
    const document = (): string[] => (rnd() < 0.75 ? mapping(3) : sequence(3));
    const out = document();
    if (rnd() < 0.1) out.unshift("---");
    if (rnd() < 0.1) out.push("---", ...document());
    return out.join("\n") + (rnd() < 0.8 ? "\n" : "");
  },
};
