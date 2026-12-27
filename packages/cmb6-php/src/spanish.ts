/**
 * PHP's blocks in Spanish (what each block is called and what a screen reader says of it), as a `Locale` of the PHP table, code `es`:
 * `withLocales(phpTable, { es: phpEs })`. Parse errors stay in English.
 */
import {
  rowWords as L,
  rows,
  spanishTableWords,
  type Locale,
} from "@bootstrapworld/cm6-blocks";
import { COLON } from "./statement-forms";

const MODS = "[?modifiers:${modifiers} ]";
const PARAMS = "${params.length|parámetro|parámetros}";
const ARGS = "${args.length|argumento|argumentos}";
const RETURNS = "[?type:, que devuelve ${type}]";
const BASE = "[?base:, extiende ${base}]";
const AS = "[?implements:, como ${implements}]";
const USES = "[?uses:, usa ${uses}]";
const stmts = (label: string, one = "instrucción", many = "instrucciones") =>
  L(label, `\${body.length|${one}|${many}}`);
const typeDeclaration = (label: string, bases: string) =>
  L(label, `${MODS}${label} \${name}${bases}: \${body.describe}`);
const callable = (label: string) =>
  L(label, `${MODS}${label} \${name} con ${PARAMS}${RETURNS}`);
const lambda = (label: string, uses: string) =>
  L(label, `${label} con ${PARAMS}${RETURNS}${uses}: \${body.describe}`);
const ifRow = L("si", "si ${test}[?else:, ${else.describe}]");
const elseIf = L("si no, si", "si no, si ${test}: ${body.describe}");
const declarator = (label: string) =>
  L(label, "${name}[?value:, con valor ${value}]");
const update = L("actualización");
const count = "${body.length|instrucción|instrucciones}";

const nodes: Locale["nodes"] = {
  Integer: L("número"),
  Float: L("número"),
  String: L("cadena"),
  HeredocString: L("texto"),
  ShellExpression: L("orden del sistema"),
  Boolean: L("booleano"),
  null: L("nulo"),
  VariableName: L("variable"),
  DynamicVariable: L("variable variable"),
  Name: L("nombre"),
  Alias: L("nombre"),
  QualifiedName: L("nombre calificado"),
  UsePrefix: L("espacio de nombres"),
  UseKind: L("clase de nombre"),
  Visibility: L("visibilidad"),
  Modifiers: L("modificadores"),
  MatchDefault: L("por defecto"),
  ...rows(
    [
      "NamedType",
      "UnionType",
      "IntersectionType",
      "OptionalType",
      "ParenthesizedType",
      "TypeNumber",
      "TypeString",
      "TypeBool",
      "CastType",
    ],
    L("tipo")
  ),
  ...rows(
    [
      "ArithOp",
      "ConcatOp",
      "CompareOp",
      "LogicOp",
      "BitOp",
      "ControlOp",
      "UpdateOp",
    ],
    L("operador")
  ),
  LineComment: L("comentario"),
  BlockComment: L("comentario"),

  Html: L(
    "texto de la página",
    "texto de la página: ${parts.length|parte|partes}"
  ),
  HtmlText: L("texto de la página"),
  HtmlEcho: L("salida en la página", "mostrar ${values}"),

  Block: stmts("bloque"),
  ColonBlock: stmts("bloque"),
  ExpressionStatement: L("instrucción", "${expr.describe}"),
  EchoStatement: L("mostrar", "mostrar ${values}"),
  IfStatement: ifRow,
  ElseIf: elseIf,
  ElseIfWords: elseIf,
  Else: L("si no", "si no: ${body.describe}"),
  SwitchStatement: L("según", "según ${test}: ${body.describe}"),
  SwitchBlock: stmts("casos", "caso", "casos"),
  CaseStatement: L("caso", `caso \${test}: ${count}`),
  DefaultStatement: L("caso por defecto", `caso por defecto: ${count}`),
  WhileStatement: L("mientras", "mientras ${test}: ${body.describe}"),
  DoStatement: L("hacer mientras", "hacer ${body.describe}, mientras ${test}"),
  ForStatement: L(
    "bucle for",
    "bucle for[?parts: con ${parts.header}]: ${body.describe}"
  ),
  SequenceExpression: L("secuencia", "${items.and}"),
  ForeachStatement: L(
    "bucle for-each",
    "para cada ${item} de ${iterable}: ${body.describe}"
  ),
  ReturnStatement: L("devolver", "devolver[?value: ${value}]"),
  BreakStatement: L("salir", "salir[?value: de ${value}]"),
  ContinueStatement: L("continuar", "continuar[?value: con el bucle ${value}]"),
  GotoStatement: L("ir a", "ir a ${label}"),
  LabelStatement: L("etiqueta", "etiqueta ${name}"),
  TryStatement: L(
    "intentar",
    "intentar: ${body.describe}[?handlers:, ${handlers.length|manejador|manejadores}]"
  ),
  CatchClause: L(
    "capturar",
    "capturar ${type}[?name: como ${name}]: ${body.describe}"
  ),
  FinallyClause: L("finalmente", "finalmente: ${body.describe}"),
  DeclareStatement: L(
    "declarar",
    "declarar ${settings}[?body:: ${body.describe}]"
  ),
  Directive: L("ajuste", "${name} es ${value}"),
  UnsetStatement: L("eliminar", "eliminar ${names.and}"),
  GlobalDeclaration: L("global", "global ${names.and}"),
  FunctionStaticDeclaration: L(
    "variable estática",
    "estática ${vars.describe}"
  ),

  NamespaceDefinition: L("espacio de nombres", "espacio de nombres ${name}"),
  NamespaceBlock: L(
    "espacio de nombres",
    "espacio de nombres[?name: ${name}]: ${body.describe}"
  ),
  NamespaceUseDeclaration: L(
    "usar",
    "usar [?kind:${kind} ][?prefix:de ${prefix} ]${names.and}"
  ),
  UseClause: L(
    "nombre importado",
    "[?kind:${kind} ]${name}[?alias: como ${alias}]"
  ),

  FunctionDefinition: callable("función"),
  MethodDeclaration: callable("método"),
  MethodSignature: callable("firma de método"),
  Parameter: L(
    "parámetro",
    `${MODS}parámetro [?type:\${type} ]\${name}[?value:, por defecto \${value}]`
  ),
  ClassDeclaration: typeDeclaration("clase", BASE + AS),
  InterfaceDeclaration: typeDeclaration("interfaz", BASE),
  TraitDeclaration: typeDeclaration("rasgo", ""),
  EnumDeclaration: typeDeclaration("enumeración", AS),
  DeclarationList: stmts("cuerpo de la clase", "miembro", "miembros"),
  EnumBody: stmts("cuerpo de la enumeración", "miembro", "miembros"),
  EnumCase: L(
    "caso de enumeración",
    `${MODS}caso \${name}[?value:, igual a \${value}]`
  ),
  PropertyDeclaration: L(
    "propiedad",
    `${MODS}propiedad [?type:\${type} ]\${vars.describe}[?hooks:, con \${hooks.length|gancho|ganchos}]`
  ),
  ConstDeclaration: L(
    "constante",
    `${MODS}constante [?type:\${type} ]\${vars.describe}`
  ),
  VariableDeclarator: declarator("variable"),
  ConstDeclarator: declarator("constante"),
  PropertyHook: L(
    "gancho de propiedad",
    `${MODS}\${name}[?params: con ${PARAMS}][?body:: \${body.describe}]`
  ),
  UseDeclaration: L(
    "uso de un rasgo",
    "usar rasgo ${names.and}[?rules: con ${rules.length|regla|reglas}]"
  ),
  UseInsteadOfClause: L("regla de rasgo", "${method} en vez de ${names.and}"),
  UseAsClause: L(
    "regla de rasgo",
    "${method} como [?visibility:${visibility} ]${name}"
  ),

  BinaryExpression: L("operación", "${left} ${rest.spaced}"),
  UnaryExpression: L("operación unaria", "${op} ${value}"),
  PrefixUpdate: { ...update, describe: "${op} ${value}" },
  PostfixUpdate: { ...update, describe: "${value} ${op}" },
  AssignmentExpression: L("asignación", "asignar ${value} a ${target}"),
  UpdateAssignment: L("asignación compuesta", "${target} ${op} ${value}"),
  ConditionalExpression: L(
    "condicional",
    "si ${test}, entonces ${then}, si no ${else}"
  ),
  ElvisExpression: L("condicional", "${test}, o si no ${else}"),
  MatchExpression: L(
    "match",
    "match de ${test}: ${arms.length|opción|opciones}"
  ),
  MatchArm: L("opción", "${values.and}: ${result}"),
  CastExpression: L("conversión", "${value} convertido a ${type}"),
  IncludeExpression: L("incluir", "${keyword} ${value}"),
  CloneExpression: L("clonar", "clonar ${value}"),
  PrintIntrinsic: L("imprimir", "imprimir ${value}"),
  ThrowExpression: L("lanzar", "lanzar ${value}"),
  YieldFrom: L("ceder desde", "ceder desde ${value}"),
  YieldExpression: L("ceder", "ceder[?value: ${value}]"),
  ParenthesizedExpression: L("paréntesis", "${value} entre paréntesis"),
  DynamicMemberName: L("nombre calculado", "el llamado ${value}"),
  FunctionExpression: lambda("función anónima", USES),
  ArrowFunction: lambda("función flecha", ""),
  NewExpression: L("objeto nuevo", `nuevo \${type} con ${ARGS}`),
  AnonymousClass: L(
    "clase anónima",
    `nueva ${MODS}clase con ${ARGS}${BASE}${AS}: \${body.describe}`
  ),
  CallExpression: L("llamada", `llamada a \${func} con ${ARGS}`),
  NamedArgument: L("argumento con nombre", "${name}: ${value}"),
  SpreadArgument: L("expansión", "[?value:cada uno de ${value}]"),
  Reference: L("referencia", "referencia a ${value}"),
  Pair: L("par", "${key} a ${value}"),
  ArrayExpression: L(
    "arreglo",
    "arreglo de ${elements.length|elemento|elementos}"
  ),
  ListExpression: L("lista", "lista de ${elements.and}"),
  SubscriptExpression: L(
    "elemento de arreglo",
    "${object}[?index: en ${index}]"
  ),
  MemberExpression: L("miembro", "${field} de ${object}"),
  NullMember: L("miembro seguro", "${field} de ${object}, si existe"),
  ScopedExpression: L("miembro de clase", "${field} de ${object}"),
};

export const phpEs: Locale = {
  name: "Español",
  nodes: {
    ...nodes,
    ...Object.fromEntries(COLON.map((name) => [`Colon${name}`, nodes[name]])),
  },
  words: spanishTableWords,
};
