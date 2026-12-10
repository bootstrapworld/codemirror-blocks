/** @jest-environment jsdom */
import { sqlParser, sqlTable, sqlEs } from "../src";
import {
  everyBlockHasASentence,
  readsAs,
} from "../../cm6-blocks/spec/language-checks";

describe("sql: sentences", () => {
  everyBlockHasASentence(sqlTable, sqlEs);
  readsAs(sqlParser, sqlTable, sqlEs, [
    [
      "SELECT a, b FROM t",
      "query: select a and b, from t",
      "consulta: seleccionar a y b, de t",
    ],
    [
      "DELETE FROM t WHERE a = 1;",
      "delete from t, where a = 1",
      "borrar de t, donde a = 1",
    ],
    [
      "UPDATE t SET a = 2;",
      "update t: set a to 2, a number",
      "actualizar t: asignar a a 2, número",
    ],
    ["DROP TABLE t;", "drop table t", "eliminar la tabla t"],
  ]);
});
