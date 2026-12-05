# Contributing to codemirror-blocks

If you'd like to discuss a change before spending the time to write the code,
please open an issue first and we can discuss it there.

### Steps for submitting a pull request

1. Run `npm test`, `npm run lint`, `npm run typecheck` and
   `npm run format:check` from the repository root (see the README, "Developing").
2. Write tests for your change. `npm test -- --coverage` writes a report to
   `.coverage/lcov-report/index.html`.
3. If your change touches focus, scrolling, drag and drop, the clipboard or
   typing, also run the browser tests with `npm run test:e2e`. The first time,
   install the browser with `npx playwright install chromium`. jsdom (used by
   `npm test`) can't reproduce these.
4. For a change to editing behavior, run the soak for a while
   (`npm run soak -- --hours 1`; see `packages/cm6-blocks/README.md`).
5. If you add a feature, document it in a `README.md` or in `doc/`.
6. Commit messages follow [Conventional Commits](https://www.conventionalcommits.org/):
   `type(scope): description`.
