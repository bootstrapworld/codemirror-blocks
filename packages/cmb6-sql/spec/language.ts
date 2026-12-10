// SQL as the demo page and the fuzzers of @bootstrapworld/cm6-blocks see it (listed in cm6-blocks/spec/languages.ts)
import type { LanguageEntry } from "../../cm6-blocks/spec/language-entry";
import { sqlParser, sqlTable, sqlEs } from "../src";
import { soak } from "./soak";

export const sql: LanguageEntry = {
  id: "sql",
  name: "SQL",
  parser: sqlParser,
  table: sqlTable,
  spoken: { es: sqlEs },
  draw: { order: 6, times: 101, plus: 67, chance: 1 / 9 },
  soak,
  sample: `-- a class and its grades
CREATE TABLE students (
  id INTEGER PRIMARY KEY,
  name VARCHAR(50) NOT NULL,
  age INTEGER
);

INSERT INTO students (id, name, age) VALUES (1, 'Ada', 13), (2, 'Alan', 14);

SELECT s.name, AVG(g.score) AS average
FROM students s
LEFT JOIN grades g ON g.student = s.id
WHERE s.age >= 13
GROUP BY s.name
ORDER BY average DESC;

UPDATE students SET age = age + 1 WHERE name = 'Ada';
DELETE FROM students WHERE age > 18;
`,
  constructs: `/* a tour of the forms */
CREATE TABLE IF NOT EXISTS students (
  id INTEGER PRIMARY KEY,
  name VARCHAR(50) NOT NULL UNIQUE,
  age INT DEFAULT 0 CHECK (age >= 0),
  fee DECIMAL(8, 2)
);

CREATE TABLE grades (
  student INTEGER REFERENCES students (id),
  course CHAR(10) NOT NULL,
  score INTEGER,
  PRIMARY KEY (student, course),
  FOREIGN KEY (student) REFERENCES students (id)
);

INSERT INTO students (id, name, age) VALUES (1, 'Ada', 13), (2, 'Alan', 14);
INSERT INTO grades SELECT id, 'math', NULL FROM students;

-- who did well
SELECT DISTINCT s.name AS student, COUNT(*) AS n, MAX(g.score) best
FROM students AS s
INNER JOIN grades g ON g.student = s.id
LEFT OUTER JOIN students t USING (id)
WHERE (s.age BETWEEN 12 AND 15 OR s.name LIKE 'A%')
  AND g.score IS NOT NULL
  AND NOT s.id IN (3, 4)
GROUP BY s.name
HAVING COUNT(*) > 1
ORDER BY n DESC, s.name ASC
LIMIT 10 OFFSET 5;

SELECT name,
  CASE WHEN age < 13 THEN 'junior' ELSE 'senior' END AS level,
  -age + 20 * 2,
  (SELECT AVG(score) FROM grades) AS average
FROM (SELECT * FROM students) AS everyone
WHERE EXISTS (SELECT * FROM grades WHERE student = everyone.id);

UPDATE students SET age = age + 1, name = 'Ada L.' WHERE id = 1;
DELETE FROM grades WHERE score < 50;
DROP TABLE IF EXISTS grades;
`,
  steps: {
    start: [
      "SELECT a, f(b), c;\nSELECT x FROM t WHERE a > 1 AND b = 'x' ORDER BY x;\nDELETE FROM t;",
      "CREATE TABLE p (\n  id INT PRIMARY KEY,\n  n VARCHAR(9)\n);\n-- c\nINSERT INTO p (id) VALUES (1), (2);",
      "select x.a as b\nfrom t x\njoin u on u.id = x.id\nwhere x.a in (1, 2);\nupdate t set a = a + 1;",
    ],
    snippets: ["SELECT 1;", "SELECT 2;", "count(x)", "42", "a = 1"],
    item: "x",
    words: ["(", ")", " ", "\n", "x", "12", ",", ";", "'", "--c\n", "/*c*/"],
  },
  fuzz: {
    comments: { line: "--", open: "/*", close: "*/" },
    openers: ["/*", "'", '"', "(", "SELECT (", "CREATE TABLE t ("],
    tokens: [
      "(",
      ")",
      ",",
      ";",
      ".",
      "*",
      "'",
      '"',
      "--",
      "/*",
      "*/",
      "=",
      "-",
      " ",
      "\n",
      "\n  ",
      "SELECT ",
      "from ",
      "WHERE ",
      "join ",
      "CASE ",
      "END",
      "AND ",
      "x",
      "1",
    ],
  },
};
