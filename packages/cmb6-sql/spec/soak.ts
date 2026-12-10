// sql for the soak runner of @bootstrapworld/cm6-blocks (`npm run soak`)
import type { SoakLanguage } from "../../cm6-blocks/spec/soak-language";
import { int, pick, type Rnd } from "../../cm6-blocks/spec/soak-random";

const TABLES = ["students", "grades", "pets", "t", "u"];
const COLUMNS = ["id", "name", "age", "score", "t.id", "u.name", "key"];

export const soak: SoakLanguage = {
  snippets: [
    "age",
    "42",
    "'Ada'",
    "NULL",
    "a + 1",
    "age > 12",
    "COUNT(*)",
    "name AS n",
    "WHERE id = 1",
    "ORDER BY age DESC",
    "SELECT * FROM t;",
    "DELETE FROM t",
    "(SELECT a FROM u)",
  ],
  words: [
    "(",
    ")",
    " ",
    "\n",
    "x",
    "12",
    ",",
    ";",
    "'",
    '"',
    "*",
    ".",
    "=",
    "-",
    "--c\n",
    "/*c*/",
    "select ",
    "FROM ",
    "and ",
    "not ",
  ],
  broken: [
    "SELECT FROM",
    "SELECT a,",
    "WHERE",
    "(",
    "'abc",
    "/* abc",
    "UPDATE SET",
    "CREATE TABLE t (",
    "a + )",
    "SELECT 1 SELECT 2",
  ],
  start: [
    "SELECT s.name, COUNT(*) AS n\nFROM students s\nLEFT JOIN grades g ON g.sid = s.id\nWHERE s.age > 12 AND g.score >= 80\nGROUP BY s.name\nHAVING COUNT(*) > 1\nORDER BY n DESC\nLIMIT 10;\n",
    "-- a class\nCREATE TABLE students (\n  id INTEGER PRIMARY KEY,\n  name VARCHAR(50) NOT NULL,\n  age INT DEFAULT 0 CHECK (age >= 0)\n);\n\nINSERT INTO students (id, name) VALUES (1, 'Ada'), (2, 'Al');\nUPDATE students SET age = age + 1, name = 'A' WHERE id = 1;\nDELETE FROM students WHERE name LIKE 'a%';\n",
    "select distinct name from pets where id in (select pet from owners) or not exists (select * from t where a between 1 and 2);\nselect case when age > 3 then 'old' else 'young' end from pets inner join t using (id); -- ages\n",
    "SELECT 1;\nDROP TABLE IF EXISTS t;\n",
    "",
  ],
  comment: "--",
  typed: [
    "(",
    ")",
    ",",
    ";",
    "'",
    "x",
    " ",
    "1",
    "*",
    " = 2",
    "a.b",
    "count(x)",
    "WHERE x > 1",
    "select 1;",
    "DELETE FROM t;\n",
    "-- c",
    "/* c */",
    "))",
  ],
  program(rnd: Rnd): string {
    const column = (): string => pick(rnd, COLUMNS);
    const table = (): string => pick(rnd, TABLES);
    const atom = (): string =>
      pick(rnd, [column(), column(), String(int(rnd, 0, 99)), "'a b'", "NULL"]);
    const value = (d: number): string => {
      const r = rnd();
      if (d <= 0 || r < 0.6) return atom();
      if (r < 0.7)
        return `${value(d - 1)} ${pick(rnd, ["+", "-", "*"])} ${atom()}`;
      if (r < 0.8) return `${pick(rnd, ["max", "count"])}(${value(d - 1)})`;
      if (r < 0.85) return `(${value(d - 1)})`;
      if (r < 0.92)
        return `case when ${condition(d - 1)} then ${atom()} else ${atom()} end`;
      return `(SELECT ${column()} FROM ${table()})`;
    };
    const condition = (d: number): string => {
      const r = rnd();
      if (d > 0 && r < 0.2)
        return `${condition(d - 1)} ${pick(rnd, ["AND", "or"])} ${condition(d - 1)}`;
      if (r < 0.28) return `${column()} IS ${rnd() < 0.5 ? "NOT " : ""}NULL`;
      if (r < 0.36) return `${column()} BETWEEN ${atom()} AND ${atom()}`;
      if (r < 0.44) return `${column()} IN (${atom()}, ${atom()})`;
      if (r < 0.5) return `NOT ${column()} LIKE 'a%'`;
      if (r < 0.54 && d > 0)
        return `EXISTS (SELECT * FROM ${table()} WHERE ${condition(d - 1)})`;
      return `${column()} ${pick(rnd, ["=", "<>", "<", ">="])} ${value(d - 1)}`;
    };
    const several = (n: number, f: () => string): string =>
      Array.from({ length: int(rnd, 1, n) }, f).join(", ");
    const select = (): string => {
      const clauses = [
        `SELECT ${rnd() < 0.15 ? "DISTINCT " : ""}${
          rnd() < 0.15
            ? "*"
            : several(3, () => value(2) + (rnd() < 0.2 ? " AS c" : ""))
        }`,
        `FROM ${table()}${rnd() < 0.3 ? " x" : ""}`,
      ];
      if (rnd() < 0.3)
        clauses.push(
          `${pick(rnd, ["", "INNER ", "LEFT ", "right outer "])}JOIN ${table()} ON ${condition(0)}`
        );
      if (rnd() < 0.5) clauses.push(`WHERE ${condition(2)}`);
      if (rnd() < 0.2) clauses.push(`GROUP BY ${several(2, column)}`);
      if (rnd() < 0.1) clauses.push(`HAVING ${condition(1)}`);
      if (rnd() < 0.3)
        clauses.push(
          `ORDER BY ${several(2, () => column() + pick(rnd, ["", " DESC", " asc"]))}`
        );
      if (rnd() < 0.15) clauses.push(`LIMIT ${int(rnd, 1, 20)}`);
      return clauses.join(rnd() < 0.6 ? "\n" : " ");
    };
    const statement = (): string => {
      const r = rnd();
      if (r < 0.55) return select();
      if (r < 0.67)
        return `INSERT INTO ${table()}${rnd() < 0.6 ? " (id, name)" : ""} VALUES ${several(3, () => `(${several(3, atom)})`)}`;
      if (r < 0.77)
        return `UPDATE ${table()} SET ${several(2, () => `name = ${value(2)}`)}${rnd() < 0.7 ? ` WHERE ${condition(1)}` : ""}`;
      if (r < 0.85)
        return `DELETE FROM ${table()}${rnd() < 0.7 ? ` WHERE ${condition(1)}` : ""}`;
      if (r < 0.95) {
        const parts = Array.from(
          { length: int(rnd, 1, 3) },
          (_, i) =>
            `c${i} ${pick(rnd, ["INT", "VARCHAR(20)", "DECIMAL(8, 2)"])}${pick(rnd, ["", "", " PRIMARY KEY", " NOT NULL", " DEFAULT 0", " UNIQUE"])}`
        );
        return `CREATE TABLE ${table()} (\n  ${parts.join(",\n  ")}\n)`;
      }
      return `DROP TABLE ${rnd() < 0.5 ? "IF EXISTS " : ""}${table()}`;
    };
    const forms = Array.from({ length: int(rnd, 1, 4) }, () => {
      const note =
        rnd() < 0.2 ? `-- ${pick(rnd, ["note", "all of them"])}\n` : "";
      return note + statement() + ";" + (rnd() < 0.15 ? " -- done" : "");
    });
    return forms.join(rnd() < 0.3 ? "\n\n" : "\n") + (rnd() < 0.7 ? "\n" : "");
  },
};
