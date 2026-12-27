// php for the soak runner of @bootstrapworld/cm6-blocks (`npm run soak`)
import type { SoakLanguage } from "../../cm6-blocks/spec/soak-language";
import { int, pick, type Rnd } from "../../cm6-blocks/spec/soak-random";

const VARS = ["$x", "$y", "$total", "$name", "$item"];
const NAMES = ["f", "g", "run", "total", "is_ok"];
const TYPES = ["int", "string", "?bool", "array", "Player"];

export const soak: SoakLanguage = {
  snippets: [
    "42",
    "$x",
    '"s"',
    "f(1)",
    "$x = 1;",
    "$a->b",
    "[1, 2]",
    "echo $x;",
    "if ($x) { f(); }",
    "function h() { }",
    "?><b>hi</b><?php",
  ],
  words: [
    "(",
    ")",
    " ",
    "\n",
    "x",
    "$x",
    "{",
    "}",
    ";",
    ":",
    ",",
    '"',
    "/*c*/",
    "// c\n",
    "?>",
    "<?php ",
    "else ",
    "->",
  ],
  broken: [
    "<?php f(",
    "<?php if ($x) {",
    "<?php $x = ",
    '<?php echo "abc;',
    "<?php }",
    "<?php function ($a",
    "<?php <<<E\nabc",
    "<?php class { }",
    "<?php f(1 2);",
  ],
  start: [
    '<?php\n$x = 1;\nif ($x > 0) {\n    echo $x, "a";\n} else {\n    f($x);\n}\n',
    "<h1><?= $title ?></h1>\n<ul>\n<?php foreach ($items as $k => $item): ?>\n  <li><?= $item ?></li>\n<?php endforeach; ?>\n</ul>\n",
    "<?php\nclass A extends B {\n    private int $n = 0;\n    public function f(string $s, ...$r): ?int {\n        return $this->n + count($r);\n    }\n}\n$a = new A();\n",
    "<?php\n// c\n$f = function ($a) use ($b) {\n    return [$a, 'k' => $b];\n};\n$g = fn($x) => $x * 2;\nswitch ($x) {\n    case 1:\n        f();\n        break;\n    default:\n        g();\n}\n",
    "<?php\ntry {\n    f();\n} catch (E $e) {\n    throw $e;\n}\n$s = <<<TXT\n  a $x\n    b\n  TXT;\n",
    "<?php\n",
  ],
  comment: "//",
  typed: [
    "(",
    ")",
    "{",
    "}",
    "$x",
    " ",
    ";",
    "f(",
    "f(1);",
    "$x = 2;\n",
    "'a",
    "/* c */",
    "// c\n",
    "else { }",
    "?>",
  ],
  program(rnd: Rnd): string {
    const v = (): string => pick(rnd, VARS);
    const atom = (): string =>
      pick(rnd, [
        v(),
        v(),
        String(int(rnd, 0, 99)),
        `"s${int(rnd, 0, 9)} $x"`,
        `'k${int(rnd, 0, 9)}'`,
        "true",
        "null",
        "[]",
        "$this->n",
        "$x[0]",
        "A::B",
      ]);
    const expr = (d: number): string => {
      const r = rnd();
      if (d <= 0 || r < 0.35) return atom();
      if (r < 0.55)
        return `${expr(d - 1)} ${pick(rnd, ["+", "-", ".", "==", "&&", "??"])} ${atom()}`;
      if (r < 0.68) return `${pick(rnd, NAMES)}(${expr(d - 1)}, ${atom()})`;
      if (r < 0.74) return `$x->${pick(rnd, NAMES)}(${expr(d - 1)})`;
      if (r < 0.8) return `(${expr(d - 1)})`;
      if (r < 0.86) return `[${expr(d - 1)}, "a" => ${atom()}]`;
      if (r < 0.9) return `fn($a) => ${expr(d - 1)}`;
      if (r < 0.94) return `new Player(${expr(d - 1)})`;
      return `!${atom()}`;
    };
    const indent = (lines: string[]): string[] => lines.map((l) => "    " + l);
    const block = (head: string, lines: string[]): string[] => [
      `${head} {`,
      ...indent(lines),
      "}",
    ];
    const params = (): string =>
      Array.from({ length: int(rnd, 0, 2) }, (_, i) =>
        rnd() < 0.5
          ? `${pick(rnd, TYPES)} $p${i}`
          : `$p${i}${rnd() < 0.3 ? " = 1" : ""}`
      ).join(", ");
    const body = (d: number): string[] => {
      const out: string[] = [];
      for (let i = int(rnd, 0, 3); i > 0; i--) {
        if (rnd() < 0.1) out.push(pick(rnd, ["// note", "# x", "/* a b */"]));
        out.push(...statement(d));
      }
      return out;
    };
    const statement = (d: number): string[] => {
      const r = rnd();
      if (d <= 0 || r < 0.35)
        return [
          pick(rnd, [
            () => `${v()} = ${expr(2)};`,
            () => `echo ${expr(1)};`,
            () => `${pick(rnd, NAMES)}(${expr(1)});`,
            () => `${v()}++;`,
            () => `return ${expr(1)};`,
          ])(),
        ];
      if (r < 0.5) {
        const lines = block(`if (${expr(1)})`, body(d - 1));
        if (rnd() < 0.5) return lines;
        const head = rnd() < 0.4 ? `} elseif (${atom()})` : "} else";
        return [...lines.slice(0, -1), ...block(head, body(d - 1))];
      }
      if (r < 0.6)
        return block(
          `foreach (${v()} as ${rnd() < 0.4 ? "$k => " : ""}$item)`,
          body(d - 1)
        );
      if (r < 0.67) return block(`while (${expr(1)})`, body(d - 1));
      if (r < 0.74) return block("for ($i = 0; $i < 3; $i++)", body(d - 1));
      if (r < 0.8)
        return [
          `switch (${v()}) {`,
          `    case ${int(rnd, 1, 9)}:`,
          ...indent(indent([...body(d - 1), "break;"])),
          "    default:",
          ...indent(indent(body(d - 1))),
          "}",
        ];
      if (r < 0.86)
        return [
          "try {",
          ...indent(body(d - 1)),
          "} catch (E $e) {",
          ...indent(body(d - 1)),
          "}",
        ];
      if (r < 0.92)
        return [
          `if (${v()}): ?>`,
          `  <b>${pick(rnd, ["yes", "a b"])}</b> <?= ${atom()} ?>`,
          "<?php endif;",
        ];
      return ["?>", `<p>text ${int(rnd, 0, 9)}</p>`, "<?php"];
    };
    const top = (): string[] => {
      const r = rnd();
      if (r < 0.2)
        return block(
          `function ${pick(rnd, NAMES)}(${params()})${rnd() < 0.3 ? ": int" : ""}`,
          body(2)
        );
      if (r < 0.3)
        return block(`class ${pick(rnd, ["A", "Player extends A"])}`, [
          `${pick(rnd, ["public", "private int"])} $n = ${int(rnd, 0, 9)};`,
          ...block(`public function ${pick(rnd, NAMES)}(${params()})`, body(1)),
        ]);
      return statement(2);
    };
    const out: string[] = [rnd() < 0.2 ? "<h1>Title</h1>\n<?php" : "<?php"];
    for (let i = int(rnd, 1, 6); i > 0; i--) {
      if (rnd() < 0.2) out.push(`// ${pick(rnd, ["note", "TODO", "a b c"])}`);
      out.push(...top());
      if (rnd() < 0.15) out.push("");
    }
    return out.join("\n") + (rnd() < 0.7 ? "\n" : "");
  },
};
