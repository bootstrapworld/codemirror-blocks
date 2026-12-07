# Public API audit (draft for #462)

Status: **done** (2026-12-07). The lists live in the code: the public API is `packages/cm6-blocks/src/api.ts`, everything else on the
editor object is `EditorInternals` / `InternalOptions` in `lezer-view.ts`, which the package root does not export.

## Decided

- "Lezer" is out of the names: `createBlockEditor`, `BlockEditor`, `BlockEditorOptions`, `checkBlockEditor`.
- Removed: the option `value` (use `doc`), `setBlockMode` (use `setMode`), `isBlockMode` (use `mode`).
- Public calls that take a block also take its id.
- Not public: `removeNode`, `moveNode`, `copyTexts`, `pasteTexts` (`pasteText` takes a list), `replaceWithTexts`, `insertAt`,
  `insertTemplateAt`, the activity log calls, and the testing and measuring options.
- Block data from the language (#826) is not part of 1.0.

## Still needed for 1.0

- A build with type declarations and an `exports` map; the packages are `private`, version 0.0.0, and ship TypeScript source.
- The same pass over `BlockTable`, `BlockRow`, `Locale`, `BNode`, `Slot` and `Messages`.
- `lezerLanguage` and `LezerLanguage` keep their names (they are about Lezer parsers); confirm.
