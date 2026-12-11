// Go as the demo page and the fuzzers of @bootstrapworld/cm6-blocks see it (listed in cm6-blocks/spec/languages.ts)
import type { LanguageEntry } from "../../cm6-blocks/spec/language-entry";
import { goParser, goTable, goEs } from "../src";
import { soak } from "./soak";

export const go: LanguageEntry = {
  id: "go",
  name: "Go",
  parser: goParser,
  table: goTable,
  spoken: { es: goEs },
  draw: { order: 9, times: 103, plus: 19, chance: 1 / 10 },
  soak,
  sample: `package main

import "fmt"

// a point on a plane
type Point struct {
	X, Y int
}

func (p Point) Distance(q Point) int {
	dx := p.X - q.X
	dy := p.Y - q.Y
	return dx*dx + dy*dy
}

func main() {
	total := 0
	for i := 0; i < 10; i++ {
		total += i
	}
	switch {
	case total == 0:
		fmt.Println("none")
	case total > 5:
		fmt.Println("big:", total)
	}
}
`,
  constructs: `// a tour of the forms
package main

import (
	"fmt"
	str "strings"
)

const (
	Small = iota
	Large
)

var limit, names = 8, []string{"a", "b"}

type Table = map[string]int

type Shape interface {
	Area() float64
	fmt.Stringer
}

type Number interface {
	~int | ~float64
}

type Rect struct {
	W, H float64
	name string \`json:"name"\`
	*Rect
}

func (r *Rect) Area() float64 {
	return r.W * r.H
}

func Sum[T Number](values ...T) (total T, err error) {
	for _, v := range values {
		total += v
	}
	return
}

func worker(id int, jobs <-chan int, out chan<- string) {
	defer fmt.Println("done", id)
	for {
		select {
		case j, ok := <-jobs:
			if !ok {
				return
			}
			out <- str.Repeat("*", j)
		default:
			continue
		}
	}
}

func main() {
	var seen map[string]bool = make(map[string]bool)
	jobs := make(chan int, limit)
	out := make(chan string)
	go worker(1, jobs, out)
	func() {
		jobs <- 2
		close(jobs)
	}()
	if v, ok := seen["a"]; ok && v {
		fmt.Println(names[0], names[1:], names[:1])
	} else if len(names) > 1 {
		names = append(names, names...)
	} else {
		panic("empty")
	}
	var x any = &Rect{W: 1, H: 2}
	switch s := x.(type) {
	case Shape:
		fmt.Println(s.Area(), x.(*Rect))
	case nil, error:
	}
outer:
	for limit > 0 {
		limit--
		switch limit {
		case 3, 4:
			break outer
		default:
			fallthrough
		}
	}
}
`,
  steps: {
    start: [
      "func f(a int) int {\n\tb := g(a, 1)\n\tif b > 0 {\n\t\th(b)\n\t}\n\treturn b\n}\nfunc k() {}",
      "type P struct {\n\tx int\n\ty int\n}\nfunc m(p P) {\n\tswitch p.x {\n\tcase 0:\n\t\tf()\n\tdefault:\n\t\tg(1, 2)\n\t}\n}",
      'import "fmt"\n// c\nfunc main() {\n\tv := []int{1, 2}\n\tfor i := range v {\n\t\tfmt.Println(i)\n\t}\n}',
    ],
    snippets: ["func g() {}", "x", "f(1)", "42", "a := 1"],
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
      "//c\n",
      "/*c*/",
    ],
  },
  fuzz: {
    comments: { line: "//", open: "/*", close: "*/" },
    openers: ["/*", '"', "`", "(", "{", "func f(x int) {\n\tif x > 0 {"],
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
      "/*",
      "*/",
      "//",
      ";",
      ",",
      ":",
      ":=",
      "<-",
      "...",
      ".",
      "=",
      "\n",
      "\n\t",
      " ",
      "case ",
      "else ",
      "func f() ",
      "x",
    ],
  },
};
