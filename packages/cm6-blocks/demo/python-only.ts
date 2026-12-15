// EXPERIMENT: an entry with only the Python table.
import { createBlockEditor } from "../src/editor/lezer-view";
import { pythonParser, pythonTable } from "@bootstrapworld/cmb6-python";

createBlockEditor(document.body, "def f(x):\n    return x * x\nf(3)\n", {
  parser: pythonParser as never,
  table: pythonTable,
});
