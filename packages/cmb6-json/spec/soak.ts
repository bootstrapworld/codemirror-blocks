// json for the soak runner of @bootstrapworld/cm6-blocks (`npm run soak`)
import type { SoakLanguage } from "../../cm6-blocks/spec/soak-language";
import { int, pick, type Rnd } from "../../cm6-blocks/spec/soak-random";

const NAMES = ["a", "b", "name", "id", "items", "x y"];

export const soak: SoakLanguage = {
  snippets: [
    "1",
    '"s"',
    "true",
    "false",
    "null",
    "[]",
    "{}",
    "[1, 2]",
    '{"a": 1}',
    '"k": 2',
  ],
  words: [
    "{",
    "}",
    "[",
    "]",
    ",",
    ":",
    '"',
    " ",
    "\n",
    "1",
    "x",
    "true",
    "null",
    "\\",
    "//",
    "-",
  ],
  broken: [
    "{",
    "[1,",
    '{"a":}',
    "[1 2]",
    "}",
    "{a: 1}",
    '"abc',
    "1 2",
    "[1,]",
    "// c",
  ],
  start: [
    '{\n  "name": "x",\n  "tags": ["a", "b"],\n  "on": true\n}\n',
    '[\n  1,\n  2.5e3,\n  null,\n  {"a": []},\n  {}\n]\n',
    '{"a": {"b": {"c": [[1], []]}}, "d": false}\n',
    '"only a string"\n',
    "[]\n",
  ],
  comment: "",
  typed: [
    "{",
    "}",
    "[",
    "]",
    ",",
    ":",
    '"',
    "x",
    " ",
    "1",
    '"k": ',
    "[1, 2]",
    "true",
    "))",
    "{}",
  ],
  wrap: (forms: string[]): string =>
    "[\n" + forms.map((f) => f.trim()).join(",\n") + "\n]\n",
  program(rnd: Rnd): string {
    const str = (): string => JSON.stringify(pick(rnd, NAMES));
    const atom = (): string =>
      pick(rnd, [String(int(rnd, -9, 99)), str(), "true", "false", "null"]);
    const indent = (s: string): string => s.replace(/\n/g, "\n  ");
    const value = (d: number): string => {
      const r = rnd();
      if (d <= 0 || r < 0.4) return atom();
      const object = r < 0.75;
      const items = Array.from({ length: int(rnd, 0, 4) }, () =>
        object ? `${str()}: ${value(d - 1)}` : value(d - 1)
      );
      const [open, close] = object ? ["{", "}"] : ["[", "]"];
      return !items.length || rnd() < 0.3
        ? `${open}${items.join(", ")}${close}`
        : `${open}\n  ${indent(items.join(",\n"))}\n${close}`;
    };
    return value(3) + (rnd() < 0.7 ? "\n" : "");
  },
};
