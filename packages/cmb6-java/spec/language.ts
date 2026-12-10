// Java as the demo page and the fuzzers of @bootstrapworld/cm6-blocks see it (listed in cm6-blocks/spec/languages.ts)
import type { LanguageEntry } from "../../cm6-blocks/spec/language-entry";
import { javaParser, javaTable, javaEs } from "../src";
import { soak } from "./soak";

export const java: LanguageEntry = {
  id: "java",
  name: "Java",
  parser: javaParser,
  table: javaTable,
  spoken: { es: javaEs },
  draw: { order: 8, times: 67, plus: 3, chance: 1 / 8 },
  soak,
  sample: `// a bank account
public class Account {
    private String owner;
    private double balance;

    public Account(String owner) {
        this.owner = owner;
        balance = 0.0;
    }

    public void deposit(double amount) {
        if (amount > 0) {
            balance += amount;
        }
    }

    public static void main(String[] args) {
        Account a = new Account("Ada");
        for (int i = 0; i < 10; i++) {
            a.deposit(i);
        }
        System.out.println(a.balance);
    }
}
`,
  constructs: `package school.demo;

import java.util.ArrayList;
import java.util.*;
import static java.lang.Math.max;

/** a tour of the forms */
public interface Shape extends Comparable<Shape> {
    int SIDES = 4;
    double area();
    default String name() {
        return "shape";
    }
}

public abstract class Base<T> implements Shape {
    protected static final int LIMIT = 8, OTHER[] = {1, 2};
    private ArrayList<ArrayList<String>> grid = new ArrayList<ArrayList<String>>();
    static {
        init();
    }

    public Base(int x, String... rest) {
        super();
        this.x = x;
    }

    @Override
    public double area() throws IllegalStateException {
        int[][] m = new int[3][4];
        int[] a = new int[] {1, 2, 3};
        for (int i = 0; i < a.length; i++) {
            m[0][i] = a[i] * 2;
        }
        for (String s : names) {
            if (s.equals("x")) continue;
            else if (s == null) break;
        }
        while (x > 0) x--;
        do {
            ++x;
        } while (!done);
        switch (x) {
            case 1:
            case 2:
                x = 0;
                break;
            default:
                x = -1;
        }
        switch (c) {
            case 'a', 'b' -> x = 1;
            default -> {
                x = 2;
            }
        }
        try (Scanner in = new Scanner(file)) {
            in.next();
        } catch (IOException | RuntimeException e) {
            throw e;
        } finally {
            close();
        }
        Runnable r = () -> System.out.println("hi");
        names.sort((p, q) -> p.compareTo(q));
        names.forEach(System.out::println);
        Object o = x > 0 ? "yes" : null;
        if (o instanceof String t && t.length() > 0) {
            assert t != null : "no text";
        }
        outer: for (;;) {
            break outer;
        }
        synchronized (this) {
            x += (int) Math.sqrt(2.0);
        }
        return x;
    }
}

enum Color {
    RED,
    GREEN,
    BLUE;

    boolean warm() {
        return this == RED;
    }
}
`,
  steps: {
    start: [
      "class A {\n    int f(int a) {\n        int b = g(a, 1);\n        if (b > 0) {\n            h(b);\n        }\n        return b;\n    }\n}\nclass K {}",
      "class P {\n    private int x, y;\n    P(int x) {\n        this.x = x;\n    }\n    void m() {\n        switch (x) {\n            case 0:\n                f();\n                break;\n            default:\n                g(1, 2);\n        }\n    }\n}\nclass Q {}",
      "import java.util.*;\n// c\nclass M {\n    void run() {\n        int[] v = {1, 2};\n        for (int i = 0; i < 3; i++) {\n            v[i] += i;\n        }\n    }\n}",
    ],
    snippets: ["class G {}", "g();", "f(1);", "x", "int a = 1;"],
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
    openers: ["/*", '"', "'", "(", "{", "void f(int x) {\n    if (x > 0) {"],
    tokens: [
      "(",
      ")",
      "[",
      "]",
      "{",
      "}",
      "<",
      ">",
      ">>",
      '"',
      "'",
      '"""',
      "/*",
      "*/",
      "//",
      ";",
      ",",
      ".",
      "::",
      "->",
      ":",
      "?",
      "@",
      "\n",
      "\n    ",
      " ",
      "case ",
      "else ",
      "new ",
      "class A ",
      "x",
    ],
  },
};
