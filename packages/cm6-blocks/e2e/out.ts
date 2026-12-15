import * as fs from "fs";
import * as path from "path";

/**
 * Where the browser tests (and the jest measurements) write what they measure and draw: `e2e/out`, which git ignores. The results that the
 * experiment notes cite are kept with them, in doc/experiments/cm6-direct-tree/.
 */
export const OUT = path.join(__dirname, "out");

/** the path of `parts` in the output folder, its folder made if it is not there yet */
export function outPath(...parts: string[]): string {
  const p = path.join(OUT, ...parts);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  return p;
}
