// PHP as the demo page and the fuzzers of @bootstrapworld/cm6-blocks see it (listed in cm6-blocks/spec/languages.ts)
import type { LanguageEntry } from "../../cm6-blocks/spec/language-entry";
import { phpParser, phpTable, phpEs } from "../src";
import { soak } from "./soak";

export const php: LanguageEntry = {
  id: "php",
  name: "PHP",
  parser: phpParser,
  table: phpTable,
  spoken: { es: phpEs },
  draw: { order: 14, times: 113, plus: 53, chance: 1 / 12 },
  soak,
  sample: `<?php
$title = "Scores";
$players = ["Ana" => 12, "Ben" => 7];

// the best score of all
function best(array $scores): int {
    $top = 0;
    foreach ($scores as $score) {
        if ($score > $top) {
            $top = $score;
        }
    }
    return $top;
}
?>
<h1><?= $title ?></h1>
<ul>
<?php foreach ($players as $name => $score): ?>
  <li><?= $name ?>: <?= $score ?></li>
<?php endforeach; ?>
</ul>
<?php
echo "The best is " . best($players);
`,
  constructs: `<?php
declare(strict_types=1);
namespace App\\Models;

use App\\Contracts\\Named;
use App\\Tools\\{Clock, Log as Logger};

// what a thing has to say
interface Speaks extends Named {
    const LOUD = 1;
    public function speak(string $to): void;
}

#[Entity(table: "pets")]
abstract class Pet implements Speaks {
    use Counts;
    private static ?int $count = 0;
    public string $sound = "?", $mood;

    public function __construct(protected string $name, private int|float $age = 1) {
        self::$count++;
    }

    abstract protected function legs(): int;

    public function speak(string $to, ...$words): void {
        echo "{$this->name} says $this->sound to $to\\n";
    }
}

enum Suit: string {
    case Hearts = "H";
    case Spades = "S";
    public function red(): bool {
        return $this === self::Hearts;
    }
}

/* all kinds
   of loops */
function loops(array &$items, int $n = 10): array {
    $out = [];
    for ($i = 0, $j = 1; $i < $n; $i++) {
        if ($i % 2 == 0) {
            continue;
        } elseif ($i > 7) {
            break;
        } else {
            $out[] = $items[$i] ?? null;
        }
    }
    while (count($out) > 3) {
        array_pop($out);
    }
    do {
        $n -= 1;
    } while ($n > 0 && !$items);
    return $out;
}

$double = fn(int $x): int => $x * 2;
$greet = function ($who) use ($double, &$log) {
    $log[] = $who;
    return "Hi " . $who;
};
$size = match (true) {
    $n < 10, $n === 11 => "small",
    default => "big",
};
switch ($size) {
    case "small":
    case "tiny":
        $greet(who: "you");
        break;
    default:
        unset($log);
}
try {
    $pet = new Dog("Rex", 3);
    $pet?->speak("me", ...$words);
    [$a, "b" => $b] = $pet->parts();
} catch (TypeError | ValueError $e) {
    throw new \\RuntimeException($e->getMessage(), 0, $e);
} finally {
    Logger::close();
}
$text = <<<HTML
  <p>$size</p>
    <b>{$pet->name}</b>
  HTML;
$ok = isset($a) ? (int) $a : -1;
?>
<h1><?= $text ?></h1>
<?php if ($ok): ?>
  <p>fine</p>
<?php else: ?>
  <p>not <?= $size, $ok ?></p>
<?php endif; ?>
`,
  steps: {
    start: [
      // (a text with no `<?php` is PHP: a test writes this one three times over)
      "function f($a) {\n    $b = g($a, 1);\n    if ($b > 0) {\n        h($b);\n    }\n    return $b;\n}\nf(1);",
      '<?php\n$p = ["x" => 1, "y" => 2];\nfor ($i = 1; $i < 3; $i++) {\n    if ($i > $p["x"]) {\n        f($i);\n    } else {\n        g(1, 2);\n    }\n}',
      "<?php\nclass A {\n    public $n = 1;\n    function f(int $a) {\n        while ($a) {\n            $a = $this->g($a);\n        }\n    }\n}\n?>\n<p><?= $x ?></p>\n",
    ],
    snippets: ["f(2);", "$x = 1;", "echo 2;", "42", "g()"],
    words: [
      "(",
      ")",
      " ",
      "\n",
      "x",
      "$x",
      "12",
      "{",
      "}",
      ";",
      ",",
      '"',
      "//c\n",
      "/*c*/",
    ],
  },
  fuzz: {
    comments: { line: "//", open: "/*", close: "*/" },
    openers: [
      "/*",
      '"',
      "'",
      "<<<E\n",
      "(",
      "[",
      "?>",
      "function f($x) {\n  if ($x) {",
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
      "//",
      "#",
      "/*",
      "*/",
      "<?php ",
      "<?=",
      "?>",
      "<<<E\n",
      ";",
      ",",
      ":",
      "::",
      "->",
      "=>",
      "...",
      ".",
      "=",
      "$",
      "$x",
      "&",
      "\n",
      "\n  ",
      " ",
      "else ",
      "function f() ",
      "return ",
      "x",
    ],
  },
};
