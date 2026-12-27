// WebAssembly text as the demo page and the fuzzers of @bootstrapworld/cm6-blocks see it (listed in cm6-blocks/spec/languages.ts)
import type { LanguageEntry } from "../../cm6-blocks/spec/language-entry";
import { wastParser, wastTable, wastEs } from "../src";
import { soak } from "./soak";

export const wast: LanguageEntry = {
  id: "wast",
  name: "WebAssembly text",
  parser: wastParser,
  table: wastTable,
  spoken: { es: wastEs },
  draw: { order: 15, times: 127, plus: 61, chance: 1 / 12 },
  soak,
  sample: `(module
  ;; the page gives this one
  (import "env" "log" (func $log (param i32)))

  ;; n! = n * (n - 1)!
  (func $fact (export "fact") (param $n i32) (result i32)
    (if (result i32) (i32.lt_s (local.get $n) (i32.const 2))
      (then (i32.const 1))
      (else
        (i32.mul
          (local.get $n)
          (call $fact (i32.sub (local.get $n) (i32.const 1)))))))

  ;; the same, with a loop, as a compiler writes it
  (func $count (export "count") (param $n i32)
    loop $again
      local.get $n
      call $log
      local.get $n
      i32.const 1
      i32.sub
      local.tee $n
      br_if $again
    end))
`,
  constructs: `(module $pets
  (type $sound (func (param i32) (result i32)))
  (rec
    (type $node (struct (field $value i32) (field $next (mut (ref null $node)))))
    (type $bytes (array (mut i8))))
  (import "env" "log" (func $log (param i32)))
  (memory $mem (export "memory") 1 4)
  (table $calls 2 funcref)
  (global $count (mut i32) (i32.const 0))
  (tag $oops (param i32))

  ;; adds two numbers
  (func $add (export "add") (param $a i32) (param $b i32) (result i32)
    (i32.add (local.get $a) (local.get $b)))

  (; the sum of the first
     numbers of the memory ;)
  (func $sum (param $n i32) (result i32)
    (local $i i32) (local $total i32)
    block $done
      loop $again
        local.get $i
        local.get $n
        i32.ge_u
        br_if $done
        (local.set $total
          (i32.add (local.get $total) (i32.load offset=4 (local.get $i))))
        (local.set $i (i32.add (local.get $i) (i32.const 4)))
        br $again
      end
    end $done
    local.get $total)

  (func $choose (param $x f64) (result f64)
    local.get $x
    f64.const 0x1.8p-3
    f64.lt
    if (result f64)
      f64.const 1.5
    else
      f64.const nan
    end)

  (func $risky
    (block $caught (result i32)
      (try_table (catch $oops $caught)
        (throw $oops (i32.const 1)))
      (i32.const 0))
    call $log
    (if (global.get $count)
      (then (call_indirect $calls (type $sound) (i32.const 1) (i32.const 0)) drop)
      (else unreachable)))

  (elem (i32.const 0) $sum $sum)
  (data (i32.const 8) "hello\\00" "\\ff")
  (export "sum" (func $sum))
  (start $risky))

(assert_return (invoke "add" (i32.const 1) (i32.const 2)) (i32.const 3))
`,
  steps: {
    start: [
      "(func $f (param $a i32) (result i32)\n  local.get $a\n  if\n    call $g\n  end\n  (i32.add (local.get $a) (i32.const 1)))\n(memory 1)\n(func $k\n  nop)",
      '(table 1 funcref)\n(start $f)\n(module\n  (memory 1)\n  (func $f\n    (if (i32.const 1)\n      (then (call $g))\n      (else (nop))))\n  (export "f" (func $f)))',
      "(func\n  block $a\n    loop $b\n      br $b\n    end\n  end)\n(global $x i32 (i32.const 3))",
    ],
    item: "(param i64)",
    snippets: ["nop", "(call $h)", "i32.const 2", "42", "(func $k)"],
    words: [
      "(",
      ")",
      " ",
      "\n",
      "$x",
      "12",
      "end",
      "block ",
      '"',
      ";;c\n",
      "(;c;)",
    ],
  },
  fuzz: {
    comments: { line: ";;", open: "(;", close: ";)" },
    openers: ["(;", '"', "(", "(func (block ", "block ", "if ", '(data "a'],
    tokens: [
      "(",
      ")",
      '"',
      ";;",
      "(;",
      ";)",
      "end ",
      "else ",
      "if ",
      "block ",
      "loop ",
      "try ",
      "catch ",
      "(then ",
      "(param ",
      "(result i32)",
      "i32.add ",
      "$",
      "$x",
      "=",
      "0x",
      "\n",
      "\n  ",
      " ",
      "x",
    ],
  },
};
