// C++ as the demo page and the fuzzers of @bootstrapworld/cm6-blocks see it (listed in cm6-blocks/spec/languages.ts)
import type { LanguageEntry } from "../../cm6-blocks/spec/language-entry";
import { cppParser, cppTable, cppEs } from "../src";
import { soak } from "./soak";

export const cpp: LanguageEntry = {
  id: "cpp",
  name: "C++",
  parser: cppParser,
  table: cppTable,
  spoken: { es: cppEs },
  draw: { order: 10, times: 103, plus: 71, chance: 1 / 10 },
  soak,
  sample: `// the average of some scores
#include <iostream>
#include <vector>
using namespace std;

double average(const vector<int>& scores) {
    int total = 0;
    for (int s : scores) {
        total += s;
    }
    return static_cast<double>(total) / scores.size();
}

int main() {
    vector<int> scores = {90, 72, 85};
    double mean = average(scores);
    if (mean > 80) {
        cout << "good: " << mean << endl;
    } else {
        cout << "keep going" << endl;
    }
    return 0;
}
`,
  constructs: `/* a tour of the forms */
#include <iostream>
#include "shapes.h"
#define LIMIT 8
#define SQUARE(x) ((x) * (x))
#ifndef QUIET
#endif
using std::string;
using Row = std::vector<int>;
typedef unsigned long long Big;

namespace shapes {

enum class Color { Red, Green = 2 };

struct Point {
    int x = 0;
    int y;
};

class Shape {
public:
    Shape(const string& n) : name(n) {}
    virtual ~Shape() {}
    virtual double area() const = 0;
    const string& title() const { return name; }
    static int count;
    friend std::ostream& operator<<(std::ostream& os, const Shape& s);

protected:
    string name;
};

class Square : public Shape {
public:
    Square(double s) : Shape("square"), side{s} {}
    double area() const override { return SQUARE(side); }

private:
    double side;
};

}  // namespace shapes

template <typename T, int N>
class Stack {
    T items[N];
    int size = 0;

public:
    void push(const T& item);
};

template <class T>
T biggest(T a, T b) {
    return a > b ? a : b;
}

void swap(int* a, int& b) {
    int tmp = *a;
    *a = b;
    b = tmp;
}

int main() {
    int a = 1, b = 2;
    const double PI{3.14159};
    char letter = 'q';
    bool done = false;
    int grid[2][3] = {{1, 2, 3}, {4, 5, 6}};
    std::vector<string> names{"ana", "bo"};
    auto twice = [](int n) { return n * 2; };
    swap(&a, b);
    std::cin >> a >> b;
    std::cout << biggest<int>(a, b) << ", " << names.size() << "\\n";
    for (int i = 0; i < LIMIT; ++i) {
        if (i == 3) continue;
        else if (i > 5) break;
    }
    for (auto& n : names) n += "!";
    while (!done) {
        done = true;
    }
    do {
        a--;
    } while (a > 0);
    switch (letter) {
    case 'q':
        b = sizeof(int);
        break;
    default:
        b = (int) PI;
    }
    shapes::Shape* s = new shapes::Square(2.0);
    std::cout << s->area() << std::endl;
    delete s;
    int* many = new int[LIMIT];
    delete[] many;
    try {
        throw std::runtime_error("boom");
    } catch (const std::exception& e) {
        std::cerr << e.what() << std::endl;
    }
    return 0;
}
`,
  steps: {
    start: [
      "int f(int a) {\n    int b = g(a, 1);\n    if (b > 0) {\n        h(b);\n    }\n    return b;\n}\nvoid k() {}",
      "struct P {\n    int x;\n    int y;\n};\nvoid m(P p) {\n    switch (p.x) {\n    case 0:\n        f();\n        break;\n    default:\n        g(1, 2);\n    }\n}",
      '#include <vector>\n// c\nint main() {\n    vector<int> v = {1, 2};\n    for (int i = 0; i < 3; i++) {\n        v.push_back(i);\n    }\n    cout << "n " << v.size() << endl;\n}',
    ],
    snippets: ["void g() {}", "x", "f(1)", "42", "int a = 1;"],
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
    openers: [
      "/*",
      '"',
      'R"(',
      "(",
      "{",
      "#define X ",
      "void f(int x) {\n    if (x > 0) {",
    ],
    tokens: [
      "(",
      ")",
      "[",
      "]",
      "{",
      "}",
      "<",
      ">",
      "<<",
      ">>",
      '"',
      "'",
      'R"(',
      "/*",
      "*/",
      "//",
      ";",
      ",",
      "::",
      "->",
      "&",
      "*",
      "#",
      "#include ",
      "\\",
      "?",
      ":",
      "\n",
      "\n    ",
      " ",
      "int ",
      "else ",
      "class C ",
      "template<",
      "x",
    ],
  },
};
