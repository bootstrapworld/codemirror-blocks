// Lua (Roblox's Luau) as the demo page and the fuzzers of @bootstrapworld/cm6-blocks see it (listed in cm6-blocks/spec/languages.ts)
import type { LanguageEntry } from "../../cm6-blocks/spec/language-entry";
import { luaParser, luaTable, luaEs } from "../src";
import { soak } from "./soak";

export const lua: LanguageEntry = {
  id: "lua",
  name: "Lua (Roblox)",
  parser: luaParser,
  table: luaTable,
  spoken: { es: luaEs },
  draw: { order: 12, times: 107, plus: 31, chance: 1 / 12 },
  soak,
  sample: `-- give every player a score
local Players = game:GetService("Players")

local function onJoin(player)
  print("Welcome, " .. player.Name)
  local score = Instance.new("IntValue")
  score.Name = "Score"
  score.Parent = player

  player.CharacterAdded:Connect(function(character)
    task.wait(1)
    score.Value += 10
  end)
end

Players.PlayerAdded:Connect(onJoin)
`,
  constructs: `-- a tour of the forms
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local part = workspace:WaitForChild("Part") :: BasePart
local inventory = { "sword", coins = 0, ["max level"] = 99 }

type Pet = { name: string, age: number? }
export type Callback<T> = (T, string) -> ()

local Shape = {}

function Shape.new(width: number, height: number)
  return { width = width, height = height }
end

function Shape:area(): number
  return self.width * self.height
end

local function sum(...): (number, string)
  local total = 0
  for index, value in ipairs({ ... }) do
    total += value
  end
  return total, "ok"
end

for i = 10, 1, -1 do
  if i % 2 == 0 then
    continue
  elseif i > 7 then
    print(i .. " is big")
  else
    break
  end
end

while part.Transparency < 1 do
  part.Transparency += 0.1
  task.wait(0.5)
end

repeat
  inventory.coins = inventory.coins + 1
until inventory.coins >= 10 or not part

do
  local first, second = inventory[1], #inventory
  first, second = second, first
end

local message = if inventory.coins > 5 then "rich" else "poor"
print(\`You are {message}\`, -2 ^ 2, [[a long
string]])

part.Touched:Connect(function(hit)
  --[[ only players
  have a Humanoid ]]
  if hit.Parent:FindFirstChild("Humanoid") then
    part:Destroy()
  end
end)

return Shape
`,
  steps: {
    start: [
      "local function f(a)\n  local b = g(a, 1)\n  if b > 0 then\n    h(b)\n  end\n  return b\nend\nf(1)",
      "local P = { x = 1, y = 2 }\nfor i = 1, 3 do\n  if i > P.x then\n    f(i)\n  else\n    g(1, 2)\n  end\nend",
      'local part = workspace.Part\n-- c\npart.Touched:Connect(function(hit)\n  print(hit.Name)\n  while a do\n    a = hit:IsA("Part")\n  end\nend)',
    ],
    snippets: ["f(2)", "x = 1", "local z = 2", "42", "g()"],
    item: "x",
    words: [
      "(",
      ")",
      " ",
      "\n",
      "x",
      "12",
      "{",
      "}",
      ";",
      ",",
      '"',
      "--c\n",
      "--[[c]]",
      "end",
    ],
  },
  fuzz: {
    comments: { line: "--", open: "--[[", close: "]]" },
    openers: [
      "--[[",
      '"',
      "`",
      "[[",
      "(",
      "{",
      "local function f(x)\n  if x then",
    ],
    tokens: [
      "(",
      ")",
      "[",
      "]",
      "{",
      "}",
      '"',
      "'",
      "`",
      "--",
      "--[[",
      "]]",
      "[[",
      "[==[",
      "]==]",
      ";",
      ",",
      ":",
      "::",
      "->",
      "...",
      "..",
      ".",
      "=",
      "-",
      "<",
      "\n",
      "\n  ",
      " ",
      "end ",
      "else ",
      "then ",
      "function f() ",
      "return ",
      "x",
    ],
  },
};
