import {
  NodeSet,
  NodeType,
  Parser,
  Tree,
  type Input,
  type PartialParse,
  type TreeFragment,
} from "@lezer/common";
import { read, type N, type ReadError } from "./read";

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

const ID = new Map<string, number>(NAMES.map((n, i) => [n, i]));
const NODE_SET = new NodeSet(
  NAMES.map((name, id) =>
    NodeType.define({
      id,
      name,
      top: name === "Program",
      error: name === "⚠",
      props: [],
    })
  )
);

/** the node types as a post-order buffer of (type, from, to, size), the form `Tree.build` reads */
function toBuffer(nodes: N[]): number[] {
  const out: number[] = [];
  const put = (n: N): void => {
    const start = out.length;
    for (const k of n.kids) put(k);
    const id = ID.get(n.type);
    if (id === undefined)
      throw new Error(`Pyret reader: unknown node ${n.type}`);
    out.push(id, n.from, n.to, 0);
    out[out.length - 1] = out.length - start;
  };
  for (const n of nodes) put(n);
  return out;
}

class PyretParse implements PartialParse {
  parsedPos = 0;
  stoppedAt: number | null = null;
  constructor(private input: Input) {}
  advance(): Tree {
    const length = this.input.length;
    const text = this.input.read(0, length);
    const nodes = read(text);
    this.parsedPos = length;
    return Tree.build({
      buffer: toBuffer(nodes),
      nodeSet: NODE_SET,
      topID: 0,
      length,
    });
  }
  stopAt(pos: number): void {
    this.stoppedAt = pos;
  }
}

/** a Lezer parser of our own: every parse reads the whole text */
class PyretParser extends Parser {
  createParse(
    input: Input,
    _fragments: readonly TreeFragment[],
    _ranges: readonly { from: number; to: number }[]
  ): PartialParse {
    return new PyretParse(input);
  }
}

export const pyretParser = new PyretParser();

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
