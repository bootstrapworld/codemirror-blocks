# Public API audit (draft for #462)

Status: **done** (2026-12-07). The lists live in the code: the public API is `packages/cm6-blocks/src/editor/api.ts`, everything else on the
editor object is `EditorInternals` / `InternalOptions` in `internals.ts`, which the package root does not export.

## Decided

- "Lezer" is out of the names: `createBlockEditor`, `BlockEditor`, `BlockEditorOptions`, `checkBlockEditor`.
- Removed: the option `value` (use `doc`), `setBlockMode` (use `setMode`), `isBlockMode` (use `mode`).
- Public calls that take a block also take its id.
- Not public: `removeNode`, `moveNode`, `copyTexts`, `pasteTexts` (`pasteText` takes a list), `replaceWithTexts`, `insertAt`,
  `insertTemplateAt`, the activity log calls, and the testing and measuring options.
- Block data from the language (#826) is not part of 1.0.
- A table's `rules` list is now three typed fields: `kindOf`, `separatorFor`, `explain`. `lineSeparator()` returns a `separatorFor`.
- Pages and languages see blocks read only (`BNode`, `Slot` are `ReadonlyNode`, `ReadonlySlot` of `types.ts`).
- The public `LezerLanguage` has no `fromTree`. `messagesOf` and `mergeMessages` are not exported.
- Experimental (may change after 1.0): `split`, `openList`, `groups`, `chunks` of a row and `pairs` of a table.
- `Messages.phrases` is keyed by the English sentence: rewording one is a breaking change.

## Still needed for 1.0

- A build with type declarations and an `exports` map; the packages are `private`, version 0.0.0, and ship TypeScript source.
