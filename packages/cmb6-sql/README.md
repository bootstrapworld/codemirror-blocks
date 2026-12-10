# cmb6-sql

Standard SQL for [`@bootstrapworld/cm6-blocks`](../cm6-blocks/), built on a Lezer grammar of its own ([`src/sql.grammar`](src/sql.grammar)):
CodeMirror's SQL grammar keeps a statement as a flat run of words, with no clauses or expressions to make blocks of.

```ts
import {
  createBlockEditor,
  withLocales,
  spanishEditor,
} from "@bootstrapworld/cm6-blocks";
import { sqlParser, sqlTable, sqlEs } from "@bootstrapworld/cmb6-sql";

createBlockEditor(parent, "SELECT name FROM students;\n", {
  parser: sqlParser,
  table: withLocales(sqlTable, { es: sqlEs }),
  editorLocales: { es: spanishEditor },
});
```

## What the grammar reads

- `SELECT` (`DISTINCT`, `AS`), `FROM`, joins (inner, left, right, full, cross; `ON`, `USING`), `WHERE`, `GROUP BY`, `HAVING`,
  `ORDER BY`, `LIMIT ... OFFSET`, in that order, and subqueries
- `INSERT INTO` (`VALUES` or a query), `UPDATE ... SET`, `DELETE FROM`
- `CREATE TABLE` (columns, their constraints, table constraints), `DROP TABLE`
- `AND`, `OR`, `NOT`, comparisons, arithmetic and `||`, `LIKE`, `IN`, `BETWEEN`, `IS NULL`, `EXISTS`, `CASE`, function calls
- `--` and `/* */` comments

Keywords are read in any case. Anything else (`UNION`, `WITH`, `ALTER TABLE`, views, a dialect's own words) is a parse error, and
the file is edited as text until it is fixed.

A statement that another follows must end with `;`. The `;` belongs to the statement, so it moves with its block, and the editor
adds one where an edit would leave two statements without one between them.

## What is a block

A statement, each of its clauses and joins, a column or table definition and each of its constraints, a subquery, and every
expression, down to names and values.

## Changing the grammar

`npm run grammar --workspace=@bootstrapworld/cmb6-sql` writes `src/parser.ts` and `src/parser.terms.ts`; a test fails if they are
not what the grammar says. A new keyword also goes in [`src/keywords.ts`](src/keywords.ts).
