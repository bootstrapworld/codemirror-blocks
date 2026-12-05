// The old editor's specs (React): every answer the blocks keep about the ids inside a node is checked again when used. Not part of
// globalSetup.ts, which the CodeMirror 6 editor's specs share and which must not load React.
import { keptAnswerCheck } from "../src/ui/ToplevelBlock";

keptAnswerCheck.enabled = true;
