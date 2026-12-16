/*
 * The demo bundle for a coverage run of the browser tests: as `build:min`, but not minified and with every source file of the packages
 * instrumented by the plugin jest uses, so that the two sets of counts are of the same statements and can be added. It also clears the counts of
 * an earlier run.
 */
const fs = require("fs");
const path = require("path");
const babel = require("@babel/core");
const esbuild = require("esbuild");

const root = path.resolve(__dirname, "../../..");
const source = /[\\/]packages[\\/][^\\/]+[\\/]src[\\/].*\.[tj]sx?$/;

const instrument = {
  name: "instrument",
  setup(build) {
    build.onLoad({ filter: source }, async (args) => {
      if (args.path.includes("node_modules")) return undefined;
      const { code } = await babel.transformAsync(
        fs.readFileSync(args.path, "utf8"),
        {
          babelrc: false,
          configFile: false,
          filename: args.path,
          parserOpts: { plugins: ["typescript"] },
          plugins: [["babel-plugin-istanbul", { cwd: root, exclude: [] }]],
          sourceMaps: "inline",
        }
      );
      return { contents: code, loader: path.extname(args.path).slice(1) };
    });
  },
};

fs.rmSync(path.join(root, ".coverage/e2e"), { recursive: true, force: true });
esbuild
  .build({
    entryPoints: [path.join(__dirname, "../demo/demo.ts")],
    outfile: path.join(__dirname, "../demo/demo.js"),
    bundle: true,
    format: "iife",
    loader: { ".css": "text" },
    plugins: [instrument],
    logLevel: "warning",
  })
  .catch(() => process.exit(1));
