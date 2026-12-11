// after the highlighting of @lezer/java (see csharp.grammar)
import { styleTags, tags as t } from "@lezer/highlight";

export const csharpHighlighting = styleTags({
  null: t.null,
  "is as new typeof": t.operatorKeyword,
  "this base": t.self,
  "class struct interface enum delegate var": t.definitionKeyword,
  "namespace using": t.moduleKeyword,
  "switch while for foreach in if else case default do break continue return yield try catch finally throw await lock":
    t.controlKeyword,
  "public private protected internal static abstract sealed virtual override readonly const async partial event":
    t.modifier,
  IntegerLiteral: t.integer,
  FloatingPointLiteral: t.float,
  "StringLiteral InterpolatedString": t.string,
  CharacterLiteral: t.character,
  LineComment: t.lineComment,
  BlockComment: t.blockComment,
  Directive: t.processingInstruction,
  BooleanLiteral: t.bool,
  PrimitiveType: t.standard(t.typeName),
  TypeName: t.typeName,
  Identifier: t.variableName,
  "MethodName/Identifier": t.function(t.variableName),
  Definition: t.definition(t.variableName),
  ArithOp: t.arithmeticOperator,
  LogicOp: t.logicOperator,
  BitOp: t.bitwiseOperator,
  CompareOp: t.compareOperator,
  AssignOp: t.definitionOperator,
  UpdateOp: t.updateOperator,
  "( )": t.paren,
  "[ ]": t.squareBracket,
  "{ }": t.brace,
  ".": t.derefOperator,
  ", ;": t.separator,
});
