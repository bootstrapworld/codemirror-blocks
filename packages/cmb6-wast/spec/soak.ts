// wast for the soak runner of @bootstrapworld/cm6-blocks (`npm run soak`)
import type { SoakLanguage } from "../../cm6-blocks/spec/soak-language";
import { int, pick, type Rnd } from "../../cm6-blocks/spec/soak-random";

const VARS = ["$x", "$y", "$n", "0", "1"];
const FUNCS = ["$f", "$g", "$run"];
const TYPES = ["i32", "i64", "f64"];
const OPS = ["i32.add", "i32.sub", "i32.mul", "i32.lt_s", "i32.eq"];

export const soak: SoakLanguage = {
  snippets: [
    "42",
    "$x",
    '"s"',
    "i32",
    "nop",
    "i32.const 1",
    "(i32.const 2)",
    "(local.get $x)",
    "(param $p i32)",
    "(func $h)",
    "(then nop)",
    "block nop end",
  ],
  words: [
    "(",
    ")",
    " ",
    "\n",
    "$x",
    "end",
    "else ",
    "block ",
    '"',
    "(;c;)",
    ";; c\n",
    "i32.",
    "=",
  ],
  broken: [
    "(func",
    "(func))",
    "(func block nop)",
    "(func end)",
    '(data "abc)',
    "(func (; c)",
    "(func if else else end)",
    "(module (func ) [ )",
  ],
  start: [
    '(module\n  ;; adds\n  (func $add (export "add") (param $a i32) (param $b i32) (result i32)\n    (i32.add (local.get $a) (local.get $b))))\n',
    "(func $f (param $n i32) (result i32)\n  (local $i i32)\n  block $done\n    loop $again\n      local.get $n\n      i32.eqz\n      br_if $done\n      br $again\n    end\n  end\n  local.get $i)\n",
    '(module\n  (import "env" "log" (func $log (param i32)))\n  (memory 1)\n  (global $g (mut i32) (i32.const 0))\n  (data (i32.const 0) "hello")\n  (start $log))\n',
    "(func\n  (if (local.get 0)\n    (then (call $f))\n    (else (; c ;) (call $g (i32.const 1)))))\ni32.const 1\nif\n  nop\nelse\n  drop\nend\n",
    "(module)\n",
  ],
  comment: ";;",
  typed: [
    "(",
    ")",
    " ",
    "$x",
    "nop",
    "\n",
    "(nop)",
    "i32.const 1",
    "end",
    "(; c ;)",
    ";; c\n",
    '"a',
    "block ",
  ],
  program(rnd: Rnd): string {
    const indent = (lines: string[]): string[] => lines.map((l) => "  " + l);
    const expr = (d: number): string => {
      const r = rnd();
      if (d <= 0 || r < 0.3)
        return rnd() < 0.5
          ? `(i32.const ${int(rnd, 0, 99)})`
          : `(local.get ${pick(rnd, VARS)})`;
      if (r < 0.75) return `(${pick(rnd, OPS)} ${expr(d - 1)} ${expr(d - 1)})`;
      if (r < 0.85) return `(call ${pick(rnd, FUNCS)} ${expr(d - 1)})`;
      return `(i32.load offset=${int(rnd, 0, 9)} ${expr(d - 1)})`;
    };
    const body = (d: number): string[] => {
      const out: string[] = [];
      for (let i = int(rnd, 0, 4); i > 0; i--) {
        if (rnd() < 0.1) out.push(pick(rnd, [";; note", "(; a b ;)"]));
        out.push(...instruction(d));
      }
      return out;
    };
    const instruction = (d: number): string[] => {
      const r = rnd();
      if (d <= 0 || r < 0.6)
        return [
          pick(rnd, [
            () => `i32.const ${int(rnd, 0, 99)}`,
            () => `local.get ${pick(rnd, VARS)}`,
            () => pick(rnd, OPS),
            () => `local.set ${pick(rnd, VARS)}`,
            () => `call ${pick(rnd, FUNCS)}`,
            () => `(local.set ${pick(rnd, VARS)} ${expr(2)})`,
            () => `(drop ${expr(1)})`,
          ])(),
        ];
      if (r < 0.75) {
        const word = pick(rnd, ["block", "loop"]);
        const label = rnd() < 0.5 ? " $l" : "";
        return rnd() < 0.5
          ? [`${word}${label}`, ...indent(body(d - 1)), "end"]
          : [`(${word}${label}`, ...indent(body(d - 1)), ")"];
      }
      if (r < 0.87)
        return [
          `if${rnd() < 0.3 ? " (result i32)" : ""}`,
          ...indent(body(d - 1)),
          ...(rnd() < 0.5 ? ["else", ...indent(body(d - 1))] : []),
          "end",
        ];
      return [
        `(if ${expr(1)}`,
        `  (then ${expr(1)})${rnd() < 0.5 ? "" : ")"}`,
        ...[],
      ].flatMap((l, i, all) =>
        i === 1 && !l.endsWith("))") && all.length
          ? [l, `  (else ${expr(1)}))`]
          : [l]
      );
    };
    const field = (): string[] => {
      const r = rnd();
      if (r < 0.6)
        return [
          `(func ${pick(rnd, FUNCS)}${rnd() < 0.6 ? ` (param $x ${pick(rnd, TYPES)})` : ""}${rnd() < 0.4 ? " (result i32)" : ""}`,
          ...indent(body(2)),
          ")",
        ];
      return [
        pick(rnd, [
          "(memory 1)",
          "(global $n (mut i32) (i32.const 0))",
          '(import "env" "log" (func $log (param i32)))',
          '(export "f" (func $f))',
          '(data (i32.const 0) "a b")',
          "(type $t (func (param i32)))",
          "(table 2 funcref)",
        ]),
      ];
    };
    const out: string[] = [];
    for (let i = int(rnd, 1, 5); i > 0; i--) {
      if (rnd() < 0.2) out.push(`;; ${pick(rnd, ["note", "TODO", "a b c"])}`);
      out.push(...field());
      if (rnd() < 0.15) out.push("");
    }
    const all = rnd() < 0.6 ? ["(module", ...indent(out), ")"] : out;
    return all.join("\n") + (rnd() < 0.7 ? "\n" : "");
  },
};
