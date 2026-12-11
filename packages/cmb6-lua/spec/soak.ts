// lua for the soak runner of @bootstrapworld/cm6-blocks (`npm run soak`)
import type { SoakLanguage } from "../../cm6-blocks/spec/soak-language";
import { int, pick, type Rnd } from "../../cm6-blocks/spec/soak-random";

const NAMES = ["a", "b", "score", "player", "x", "part"];
const FNS = ["print", "f", "warn", "run", "task.wait", "Vector3.new"];
const TYPES = [
  "number",
  "string",
  "boolean",
  "Player",
  "number?",
  "{ number }",
  "{ [string]: number }",
  "string | nil",
  "(number) -> ()",
];

export const soak: SoakLanguage = {
  snippets: [
    "x",
    "42",
    '"s"',
    "true",
    "nil",
    "f(1)",
    "a + b",
    "y = 1",
    "local z = 2",
    "return x",
    "{ 1, 2 }",
    "function() end",
    "part.Position",
    "a:b()",
    "-1",
    "[[long]]",
  ],
  words: [
    "(",
    ")",
    " ",
    "\n",
    "x",
    "12",
    "{",
    "}",
    "[",
    "]",
    ";",
    ",",
    '"',
    "`",
    ".",
    ":",
    "-",
    "=",
    "--c\n",
    "--[[c]]",
    "end",
    "then ",
    "do ",
    "local ",
    ".y",
  ],
  broken: [
    "function f(",
    "x = ",
    "end",
    "if x then",
    '"abc',
    "--[[ abc",
    "a + )",
    "local = 1",
    "for do",
    "{",
  ],
  start: [
    'local Players = game:GetService("Players")\nlocal scores: { [string]: number } = {}\n\nlocal function added(player: Player)\n\tscores[player.Name] = 0\n\tplayer.CharacterAdded:Connect(function(character)\n\t\tlocal humanoid = character:WaitForChild("Humanoid")\n\t\thumanoid.Died:Connect(function()\n\t\t\tscores[player.Name] -= 1\n\t\tend)\n\tend)\nend\n\nPlayers.PlayerAdded:Connect(added)\nfor _, player in pairs(Players:GetPlayers()) do\n\tadded(player)\nend\n',
    "-- shapes\nlocal Shape = {}\n\nfunction Shape.new(w: number, h: number)\n  return { w = w, h = h }\nend\n\nfunction Shape:area()\n  return self.w * self.h\nend\n\nlocal total = 0\nfor i = 1, 10, 2 do\n  if i % 3 == 0 then\n    continue\n  elseif i > 7 then\n    break\n  else\n    total += Shape.new(i, 2).w\n  end\nend\nreturn Shape\n",
    'while true do\n  task.wait(1)\n  repeat x += 1 until x >= 10 or not busy\n  local msg = if x > 5 then "big" else `small {x}`\n  print(msg .. " " .. #msg, -x ^ 2, t[1].name)\nend\n',
    'type Point = { x: number, y: number }\nexport type Fn<T> = (T) -> T\nlocal p: Point = { x = 1, ["y"] = 2; 3 }\ndo\n  local a, b: string = 1, "two"\n  a, b = b, a\nend\nworkspace.Part.Touched:Connect(function(...) print(...) end) -- touched\n',
    "",
  ],
  comment: "--",
  typed: [
    "(",
    ")",
    "{",
    "}",
    "[",
    "x",
    " ",
    ";",
    ",",
    ":",
    '"',
    "`",
    "g(1)",
    "local z = 1",
    "function h() end\n",
    "-- c",
    "--[[ c ]]",
    "end",
    "))",
    "if x then",
    "-",
    ".",
  ],
  program(rnd: Rnd): string {
    const name = () => pick(rnd, NAMES);
    const type = () => pick(rnd, TYPES);
    const atom = (): string =>
      pick(rnd, [
        String(int(rnd, 0, 99)),
        "1.5",
        '"s' + int(rnd, 0, 9) + '"',
        "'q'",
        "true",
        "nil",
        name(),
        name(),
        "part.Name",
      ]);
    const list = (n: number, of: () => string): string =>
      Array.from({ length: int(rnd, 0, n) }, of).join(", ");
    const expr = (d: number): string => {
      const r = rnd();
      if (d <= 0 || r < 0.45) return atom();
      if (r < 0.55)
        return `${expr(d - 1)} ${pick(rnd, ["+", "-", "*", "//", "..", "<", "==", "~=", "and", "or"])} ${atom()}`;
      if (r < 0.65) return `${pick(rnd, FNS)}(${list(3, () => expr(d - 1))})`;
      if (r < 0.7) return `${name()}:${pick(rnd, ["Clone", "Destroy"])}()`;
      if (r < 0.74) return `${name()}[ ${expr(d - 1)} ]`;
      if (r < 0.78) return `{ ${list(3, () => expr(d - 1))} }`;
      if (r < 0.81)
        return `{ ${name()} = ${atom()}, [ ${atom()} ] = ${expr(d - 1)} }`;
      if (r < 0.84) return `function(v) return v end`;
      if (r < 0.87) return `${pick(rnd, ["not ", "-", "#"])}${name()}`;
      if (r < 0.9) return `(${expr(d - 1)})`;
      if (r < 0.93) return `if ${name()} then ${atom()} else ${expr(d - 1)}`;
      if (r < 0.96) return `${name()} :: ${pick(rnd, ["any", "number"])}`;
      if (r < 0.98) return "`hi {name}`";
      return "[[two\nlines]]";
    };
    const indent = (lines: string[]): string[] => lines.map((l) => "\t" + l);
    const statement = (d: number): string[] => {
      const r = rnd();
      if (r < 0.14)
        return [
          `local ${name()}${rnd() < 0.2 ? ": " + type() : ""}${rnd() < 0.85 ? " = " + expr(2) : ""}`,
        ];
      if (r < 0.22) return [`${name()} = ${expr(2)}`];
      if (r < 0.26)
        return [`${name()} ${pick(rnd, ["+=", "-=", "..="])} ${expr(1)}`];
      if (r < 0.34) return [`print(${expr(2)})`];
      if (r < 0.39) return [`${pick(rnd, FNS)}(${list(2, () => expr(1))})`];
      if (r < 0.43)
        return [`${name()}.${pick(rnd, ["Value", "Name"])} = ${atom()}`];
      if (r < 0.46) return ["break"];
      if (r < 0.48) return ["continue"];
      if (r < 0.52 || d <= 0) return ["-- note"];
      if (r < 0.62)
        return [
          `if ${expr(1)} then`,
          ...indent(body(d - 1)),
          ...(rnd() < 0.25
            ? [`elseif ${name()} then`, ...indent(body(d - 1))]
            : []),
          ...(rnd() < 0.4 ? ["else", ...indent(body(d - 1))] : []),
          "end",
        ];
      if (r < 0.74)
        return [
          pick(rnd, [
            `for i = 1, ${int(rnd, 1, 9)} do`,
            `for i = ${int(rnd, 5, 9)}, 1, -1 do`,
            `for _, v in pairs(${name()}) do`,
            `while ${expr(1)} do`,
          ]),
          ...indent(body(d - 1)),
          "end",
        ];
      if (r < 0.77)
        return ["repeat", ...indent(body(d - 1)), `until ${expr(1)}`];
      if (r < 0.8) return ["do", ...indent(body(d - 1)), "end"];
      if (r < 0.9)
        return [
          `${name()}.Touched:Connect(function(hit)`,
          ...indent(body(d - 1)),
          "end)",
        ];
      return [
        `local function ${pick(rnd, ["go", "stop"])}(${list(2, name)})`,
        ...indent(body(d - 1)),
        ...(rnd() < 0.4 ? [`\treturn ${expr(1)}`] : []),
        "end",
      ];
    };
    const body = (d: number): string[] => {
      const out: string[] = [];
      for (let i = int(rnd, 0, 3); i > 0; i--) out.push(...statement(d));
      return out;
    };
    const top = (): string[] => {
      const r = rnd();
      if (r < 0.08) return ["type P = { x: number, y: string? }"];
      if (r < 0.12) return [`export type T = ${type()}`];
      if (r < 0.2)
        return [
          `local ${name()} = game:GetService("${pick(rnd, ["Players", "Workspace"])}")`,
        ];
      if (r < 0.45)
        return [
          `function ${pick(rnd, ["go", "Shape.new", "Shape:area"])}(${list(2, () => name() + (rnd() < 0.3 ? ": " + type() : ""))})${rnd() < 0.2 ? ": " + type() : ""}`,
          ...indent(body(2)),
          ...(rnd() < 0.5 ? [`\treturn ${list(2, () => expr(1))}`] : []),
          "end",
        ];
      return statement(2);
    };
    // (a statement that starts with `(` would be a call of what is before it: none are written)
    const out: string[] = [];
    for (let i = int(rnd, 1, 6); i > 0; i--) {
      if (rnd() < 0.2) out.push(`-- ${pick(rnd, ["note", "TODO", "a b c"])}`);
      out.push(...top());
      if (rnd() < 0.25) out.push("");
    }
    if (rnd() < 0.1) out.push(`return ${name()}`);
    return out.join("\n") + (rnd() < 0.7 ? "\n" : "");
  },
};
