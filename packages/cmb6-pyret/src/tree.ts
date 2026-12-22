import { readerParser } from "@bootstrapworld/cm6-blocks";
import { read, type ReadError } from "./read";

/** every node type the reader makes (the first is the top) */
const NAMES = [
  "Program",
  "⚠",
  "LineComment",
  "BlockComment",
  "Name",
  "Prop",
  "Number",
  "String",
  "Boolean",
  "Blank",
  "Op",
  "CheckOp",
  "Paren",
  "Binary",
  "App",
  "ArgList",
  "Dot",
  "Bracket",
  "GetBang",
  "Extend",
  "Update",
  "TupleGet",
  "Tuple",
  "Object",
  "Field",
  "RefField",
  "MethodField",
  "Construct",
  "Inst",
  "Lambda",
  "Method",
  "UserBlock",
  "If",
  "ElseIf",
  "Else",
  "Ask",
  "AskBranch",
  "Otherwise",
  "Cases",
  "CasesBranch",
  "CasesElse",
  "For",
  "ForBind",
  "MultiLet",
  "Letrec",
  "TypeLet",
  "Block",
  "Where",
  "Doc",
  "ParamList",
  "TyParams",
  "ReturnAnn",
  "Shadow",
  "Ref",
  "Binding",
  "TupleBinding",
  "Let",
  "Var",
  "Rec",
  "Assign",
  "Contract",
  "TypeDef",
  "NewType",
  "Fun",
  "Data",
  "Variant",
  "With",
  "Sharing",
  "When",
  "Check",
  "Examples",
  "Test",
  "Refine",
  "Because",
  "Spy",
  "Use",
  "Module",
  "Include",
  "IncludeFrom",
  "Import",
  "ImportFrom",
  "ImportSpecial",
  "Provide",
  "ProvideBlock",
  "ProvideTypes",
  "AnnName",
  "AnnDot",
  "AnnApp",
  "AnnArrow",
  "AnnRecord",
  "AnnField",
  "AnnTuple",
  "AnnPred",
  "Table",
  "TableHeader",
  "TableRow",
  "TableSelect",
  "TableSieve",
  "TableOrder",
  "TableExtract",
  "TableTransform",
  "TableExtend",
  "ColumnOrder",
  "ExtendField",
  "LoadTable",
  "LoadSource",
  "Sanitize",
  "Spec",
  "SpecKind",
  "SpecName",
  "Hiding",
  "Star",
  "SpyMessage",
  "SpyField",
  "TypeBind",
  "ColumnName",
  "Direction",
  "Reactor",
] as const;

/** a Lezer parser of our own: every parse reads the whole text */
export const pyretParser = readerParser(NAMES, read);

/** the parse errors of `text` (the table's `explain` rule gives the sentence for the error node at a range) */
export function pyretErrors(text: string): ReadError[] {
  const errors: ReadError[] = [];
  read(text, errors);
  return errors;
}

let lastText: string | null = null;
let lastErrors: ReadError[] = [];
export function explainPyret(
  text: string,
  from?: number,
  to?: number
): string | undefined {
  if (text !== lastText) {
    lastText = text;
    lastErrors = pyretErrors(text);
  }
  const hit =
    from === undefined
      ? lastErrors[0]
      : (lastErrors.find((e) => e.from === from && e.to === to) ??
        lastErrors.find((e) => e.from <= from && (to ?? from) <= e.to));
  return hit?.message;
}
export type { ReadError };
