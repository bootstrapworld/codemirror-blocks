// EXPERIMENT: an entry with only the JavaScript table.
import { createBlockEditor } from "../src/editor/lezer-view";
import {
  javascriptParser,
  javascriptTable,
} from "@bootstrapworld/cmb6-javascript";

createBlockEditor(
  document.body,
  "function f(x) {\n  return x * x;\n}\nf(3);\n",
  {
    parser: javascriptParser as never,
    table: javascriptTable,
  }
);
