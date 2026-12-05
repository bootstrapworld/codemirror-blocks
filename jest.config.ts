/*
 * For a detailed explanation regarding each configuration property and type check, visit:
 * https://jestjs.io/docs/configuration
 */

const sharedConfig = {
  // A list of paths to modules that run some code to configure or set up the testing framework before each test
  setupFilesAfterEnv: [
    "<rootDir>/packages/codemirror-blocks/spec/globalSetup.ts",
  ],
  // (a worktree of the repository has the same package names: not another copy)
  modulePathIgnorePatterns: ["<rootDir>/.claude/"],
  // The packages of the monorepo are used from their source, as one copy of each:
  // a language is a module of its own that imports the editor by its name, and
  // the editor's tests import the languages by theirs.
  moduleNameMapper: {
    "^@bootstrapworld/codemirror-blocks$":
      "<rootDir>/packages/codemirror-blocks/src/CodeMirrorBlocks.tsx",
    "^@bootstrapworld/codemirror-blocks/testing$":
      "<rootDir>/packages/codemirror-blocks/src/toolkit/test-utils.tsx",
    "^@bootstrapworld/codemirror-blocks/conformance$":
      "<rootDir>/packages/codemirror-blocks/src/toolkit/comment-conformance.ts",
    "^@bootstrapworld/codemirror-blocks/debug$":
      "<rootDir>/packages/codemirror-blocks/src/toolkit/debug.ts",
    "^@bootstrapworld/(wescheme|lambda|routine|example)$":
      "<rootDir>/packages/$1/src/index.ts",
  },
  // A shared CI runner, with coverage instrumentation, is several times slower than a laptop: a test that takes 1 s here took more than 5 s there
  // (spec/destroy.test.ts, 2026-12-04, with nothing wrong). A test that hangs is found at 30 s as well as at 5.
  testTimeout: process.env.CI ? 30000 : 5000,
  // The test environment that will be used for testing
  testEnvironment: "jsdom",
  // A map from regular expressions to paths to transformers
  transform: {
    // (a stylesheet is imported as text, as the bundler's text loader does)
    "\\.css$": "<rootDir>/scripts/jest-css-text.cjs",
    "\\.[jt]sx?$": [
      "babel-jest",
      { configFile: "./packages/codemirror-blocks/.babelrc.js" },
    ],
  },
  // An array of regexp pattern strings that are matched against all source file paths, matched files will skip transformation
  // All imported modules in your tests should be mocked automatically
  // automock: false,

  // Stop running tests after `n` failures
  // bail: 0,

  // The directory where Jest should store its cached dependency information
  // cacheDirectory: "/tmp/jest_rs",

  // Automatically clear mock calls and instances between every test
  clearMocks: true,

  // A path to a custom dependency extractor
  // dependencyExtractor: undefined,

  // Make calling deprecated APIs throw helpful error messages
  // errorOnDeprecated: false,

  // Force coverage collection from ignored files using an array of glob patterns
  // forceCoverageMatch: [],

  // A path to a module which exports an async function that is triggered once before all test suites
  // globalSetup: undefined,

  // A path to a module which exports an async function that is triggered once after all test suites
  // globalTeardown: undefined,

  // A set of global variables that need to be available in all test environments
  // globals: {},

  // The maximum amount of workers used to run your tests. Can be specified as % or a number. E.g. maxWorkers: 10% will use 10% of your CPU amount + 1 as the maximum worker number. maxWorkers: 2 will use a maximum of 2 workers.
  // maxWorkers: "50%",

  // An array of directory names to be searched recursively up from the requiring module's location
  // moduleDirectories: [
  //   "node_modules"
  // ],

  // An array of file extensions your modules use
  // moduleFileExtensions: [
  //   "js",
  //   "jsx",
  //   "ts",
  //   "tsx",
  //   "json",
  //   "node"
  // ],

  // An array of regexp pattern strings, matched against all module paths before considered 'visible' to the module loader
  // modulePathIgnorePatterns: [],

  // Activates notifications for test results
  // notify: false,

  // An enum that specifies notification mode. Requires { notify: true }
  // notifyMode: "failure-change",

  // A preset that is used as a base for Jest's configuration
  // preset: undefined,

  // Run tests from one or more projects
  // projects: undefined,

  // Use this configuration option to add custom reporters to Jest
  // reporters: undefined,

  // Automatically reset mock state between every test
  // resetMocks: false,

  // Reset the module registry before running each individual test
  // resetModules: false,

  // A path to a custom resolver
  // resolver: undefined,

  // Automatically restore mock state between every test
  // restoreMocks: false,

  // The root directory that Jest should scan for tests and modules within
  // rootDir: undefined,

  // A list of paths to directories that Jest should use to search for files in
  // roots: [
  //   "<rootDir>"
  // ],

  // Allows you to use a custom runner instead of Jest's default test runner
  // runner: "jest-runner",

  // The paths to modules that run some code to configure or set up the testing environment before each test
  // setupFiles: [],

  // The number of seconds after which a test is considered as slow and reported as such in the results.
  // slowTestThreshold: 5,

  // A list of paths to snapshot serializer modules Jest should use for snapshot testing
  // snapshotSerializers: [],

  // Options that will be passed to the testEnvironment
  // testEnvironmentOptions: {},

  // Adds a location field to test results
  // testLocationInResults: false,

  // An array of regexp pattern strings that are matched against all modules before the module loader will automatically return a mock for them
  // unmockedModulePathPatterns: undefined,

  // Indicates whether each individual test should be reported during the run
  // verbose: undefined,

  // An array of regexp patterns that are matched against all source file paths before re-running tests in watch mode
  // watchPathIgnorePatterns: [],

  // Whether to use watchman for file crawling
  // watchman: true,
};

export default {
  projects: [
    {
      ...sharedConfig,
      displayName: "cmb",

      // The glob patterns Jest uses to detect test files
      testMatch: [
        "**/__tests__/**/*.[jt]s?(x)",
        "**/?(*.)+(spec|test).[tj]s?(x)",
        "<rootDir>/packages/codemirror-blocks/**/?(*-)+(spec|test).[tj]s?(x)",
        "<rootDir>/packages/cmb-toolkit/**/?(*-)+(spec|test).[tj]s?(x)",
        "<rootDir>/packages/{wescheme,lambda,routine,example}/spec/**/?(*-)+(spec|test).[tj]s?(x)",
      ],
      // (runs in Node, below; the CodeMirror 6 editor's specs are the project after this one)
      testPathIgnorePatterns: [
        "/node_modules/",
        "/cmb-toolkit/spec/webpack-",
        "/packages/cm6-blocks/",
      ],
      // (the old editor is React: its specs also check the kept answers of its blocks)
      setupFilesAfterEnv: [
        "<rootDir>/packages/codemirror-blocks/spec/globalSetup.ts",
        "<rootDir>/packages/codemirror-blocks/spec/keptAnswerSetup.ts",
      ],
    },
    {
      // the CodeMirror 6 editor does not use React: the same DOM setup as the old editor's specs, and nothing of the old editor
      ...sharedConfig,
      displayName: "cm6",
      testMatch: [
        "<rootDir>/packages/cm6-blocks/**/?(*.)+(spec|test).[tj]s?(x)",
      ],
      testPathIgnorePatterns: ["/node_modules/"],
    },
    {
      // the webpack configurations are for Node, and webpack needs APIs that
      // jsdom does not have, so no browser environment and no DOM setup
      ...sharedConfig,
      displayName: "toolkit-webpack",
      testEnvironment: "node",
      setupFilesAfterEnv: [],
      testMatch: [
        "<rootDir>/packages/cmb-toolkit/spec/webpack-test.ts",
        "<rootDir>/packages/codemirror-blocks/spec/bundle-contents-test.ts",
      ],
    },
  ],
  // Indicates whether the coverage information should be collected while executing the test
  collectCoverage: false,

  // An array of glob patterns indicating a set of files for which coverage information should be collected
  // Only the source of each package, so that the number does not depend on
  // whether lib/ (which the WeScheme specs import) has been built, and so that
  // a file no test imports still counts as uncovered.
  collectCoverageFrom: [
    "packages/*/src/**/*.{ts,tsx,js,jsx}",
    "!**/*.d.ts",
    "!**/node_modules/**",
    // (the reader taken from wescheme-js: code that is not ours, tested by
    // wescheme-js, and it is not to count for or against our number)
    "!packages/wescheme/src/reader/**",
    // (the animated mode switch measures the page and animates it, which jsdom
    // cannot: it is tested in the browser, by e2e/morph.e2e.ts and the motion soak)
    "!packages/codemirror-blocks/src/ui/morph.ts",
  ],

  // The directory where Jest should output its coverage files
  coverageDirectory: ".coverage",

  // An array of regexp pattern strings used to skip coverage collection
  // coveragePathIgnorePatterns: [
  //   "/node_modules/"
  // ],

  // Indicates which provider should be used to instrument code for coverage
  // coverageProvider: "babel",

  // A list of reporter names that Jest uses when writing coverage reports
  // coverageReporters: [
  //   "json",
  //   "text",
  //   "lcov",
  //   "clover"
  // ],

  // An object that configures minimum threshold enforcement for coverage results
  // coverageThreshold: undefined,
};
