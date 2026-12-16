/**
 * Builds the packages for publishing: `npm run build:lib`.
 *
 * The source `package.json`s stay as they are (`private`, `main` pointing at `src/index.ts`) so that the workspace, Jest, esbuild and
 * `tsc` keep resolving the packages by name to their source. This script makes a second, publishable copy of each package under
 * `packages/<name>/dist/`:
 *
 *   dist/index.js          one ES module (esbuild; stylesheets are inlined as text, as in the demo)
 *   dist/types/**.d.ts     the declarations (tsc), from `src/index.ts` on
 *   dist/package.json      name, version, `exports` (types first), `dependencies` / `peerDependencies`, only what the bundle imports
 *   dist/README.md
 *
 * Publish (or `npm pack`) from `dist/`. Nothing here publishes anything. A bare import that the source `package.json` does not declare
 * is an error here, not a surprise for the person who installs the package.
 */
import { build } from "esbuild";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const only = process.argv.slice(2);
// the order matters: the declarations of a language package are checked against the editor's
const packages = [
  "cm6-blocks",
  // (the language packages, by name; one may import another that sorts before it)
  ...fs
    .readdirSync(path.join(root, "packages"))
    .filter(
      (p) =>
        p !== "cm6-blocks" &&
        fs.existsSync(path.join(root, "packages", p, "package.json"))
    )
    .sort(),
].filter((p) => only.length === 0 || only.includes(p));

const packageName = (spec) =>
  spec.startsWith("@")
    ? spec.split("/").slice(0, 2).join("/")
    : spec.split("/")[0];

/** the source files of the entries a package.json names beside its root (`"./css": "./src/css.ts"`), relative to the repository */
function subpaths(source) {
  return Object.entries(source.exports ?? {})
    .filter(([key]) => key !== ".")
    .map(([, file]) =>
      path.join(root, "packages", source.name.split("/")[1], file)
    );
}

for (const name of packages) {
  const dir = path.join(root, "packages", name);
  const dist = path.join(dir, "dist");
  const source = JSON.parse(
    fs.readFileSync(path.join(dir, "package.json"), "utf8")
  );
  fs.rmSync(dist, { recursive: true, force: true });

  // 1. the bundle: every bare import stays an import
  const result = await build({
    entryPoints: [path.join(dir, "src/index.ts"), ...subpaths(source)],
    outdir: dist,
    bundle: true,
    format: "esm",
    platform: "browser",
    target: "es2020",
    packages: "external",
    loader: { ".css": "text" },
    metafile: true,
    logLevel: "warning",
  });

  // 2. what the bundle imports, and the version each import is given
  const declared = {
    ...source.dependencies,
    ...source.peerDependencies,
  };
  const used = new Set();
  for (const out of Object.values(result.metafile.outputs))
    for (const imp of out.imports)
      if (imp.external && !imp.path.startsWith("node:"))
        used.add(packageName(imp.path));
  const missing = [...used].filter((p) => !(p in declared));
  if (missing.length)
    throw new Error(
      `${name}: the bundle imports ${missing.join(", ")}, which package.json does not declare`
    );
  const pick = (from) =>
    Object.fromEntries(
      Object.entries(from ?? {})
        .filter(([p]) => used.has(p))
        .sort(([a], [b]) => a.localeCompare(b))
    );

  // 3. the declarations (the editor's own are what a language package is checked against, through the workspace link)
  const tsconfig = path.join(dist, "tsconfig.build.json");
  fs.mkdirSync(dist, { recursive: true });
  fs.writeFileSync(
    tsconfig,
    JSON.stringify({
      extends: path.join(dir, "tsconfig.json"),
      compilerOptions: {
        noEmit: false,
        declaration: true,
        emitDeclarationOnly: true,
        outDir: path.join(dist, "types"),
        rootDir: path.join(dir, "src"),
        types: ["node"],
        // a language package is checked against the editor's built declarations, as the person who installs it will have them
        paths: Object.fromEntries(
          Object.keys(declared)
            .filter((p) => p.startsWith("@bootstrapworld/"))
            .flatMap((p) => {
              const types = path.join(
                root,
                "packages",
                p.split("/")[1],
                "dist/types"
              );
              return [
                [p, [path.join(types, "index.d.ts")]],
                [`${p}/*`, [path.join(types, "*.d.ts")]],
              ];
            })
        ),
      },
      include: [
        path.join(dir, "src"),
        // (a package's own stylesheets are imported as text)
        path.join(root, "packages/cm6-blocks/src/css.d.ts"),
      ],
    })
  );
  execFileSync(path.join(root, "node_modules/.bin/tsc"), ["-p", tsconfig], {
    stdio: "inherit",
  });
  fs.rmSync(tsconfig);
  // a declaration may not point at a stylesheet (nobody who installs the package can resolve `./x.css`)
  for (const file of walk(path.join(dist, "types")))
    if (
      /^\s*(import|export)\b.*from\s+["'][^"']*\.css["']/m.test(
        fs.readFileSync(file, "utf8")
      )
    )
      throw new Error(`${file} still mentions a .css module`);

  // 4. the package
  const pkg = {
    name: source.name,
    version: source.version,
    description: source.description,
    type: "module",
    sideEffects: false,
    main: "./index.js",
    module: "./index.js",
    types: "./types/index.d.ts",
    exports: {
      ".": { types: "./types/index.d.ts", default: "./index.js" },
      ...Object.fromEntries(
        subpaths(source).map((file) => {
          const sub = path.basename(file, ".ts");
          return [
            `./${sub}`,
            { types: `./types/${sub}.d.ts`, default: `./${sub}.js` },
          ];
        })
      ),
      "./package.json": "./package.json",
    },
    files: ["*.js", "types", "README.md"],
    dependencies: pick(source.dependencies),
    peerDependencies: pick(source.peerDependencies),
  };
  for (const k of ["dependencies", "peerDependencies"])
    if (!Object.keys(pkg[k]).length) delete pkg[k];
  fs.writeFileSync(
    path.join(dist, "package.json"),
    JSON.stringify(pkg, null, 2) + "\n"
  );
  fs.copyFileSync(path.join(dir, "README.md"), path.join(dist, "README.md"));
  const kb = (fs.statSync(path.join(dist, "index.js")).size / 1024).toFixed(0);
  // eslint-disable-next-line no-console
  console.log(
    `${source.name}: dist/ built (index.js ${kb} KB; imports ${[...used].join(", ") || "nothing"})`
  );
}

function* walk(d) {
  for (const e of fs.readdirSync(d, { withFileTypes: true }))
    if (e.isDirectory()) yield* walk(path.join(d, e.name));
    else yield path.join(d, e.name);
}
