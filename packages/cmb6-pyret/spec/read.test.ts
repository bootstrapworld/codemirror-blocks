import type { SyntaxNode, Tree } from "@lezer/common";
import { pyretParser, pyretErrors, explainPyret } from "../src/tree";

/** the tree as an s-expression, with the text of leaves */
function show(text: string): string {
  const tree: Tree = pyretParser.parse(text);
  const one = (n: SyntaxNode): string => {
    const kids: string[] = [];
    for (let k = n.firstChild; k; k = k.nextSibling) kids.push(one(k));
    return kids.length
      ? `(${n.name} ${kids.join(" ")})`
      : `${n.name}:${text.slice(n.from, n.to)}`;
  };
  const out: string[] = [];
  for (let k = tree.topNode.firstChild; k; k = k.nextSibling) out.push(one(k));
  return out.join(" ");
}

/** every child lies inside its parent, in order, with no overlap */
function check(text: string): void {
  const tree = pyretParser.parse(text);
  const walk = (n: SyntaxNode, from: number, to: number): void => {
    let prev = from;
    for (let k = n.firstChild; k; k = k.nextSibling) {
      expect(k.from).toBeGreaterThanOrEqual(prev);
      expect(k.to).toBeLessThanOrEqual(to);
      expect(k.to).toBeGreaterThanOrEqual(k.from);
      prev = k.to;
      walk(k, k.from, k.to);
    }
  };
  walk(tree.topNode, 0, text.length);
}

describe("the Pyret reader", () => {
  const cases: [string, string][] = [
    ["1 + 2", "(Binary Number:1 Op:+ Number:2)"],
    ["x = 5", "(Let (Binding Name:x) Number:5)"],
    ["f(1, x)", "(App Name:f (ArgList Number:1 Name:x))"],
    ["a-b", "Name:a-b"],
    ["a - b", "(Binary Name:a Op:- Name:b)"],
    [
      "fun f(x, y): x + y end",
      "(Fun Name:f (ParamList (Binding Name:x) (Binding Name:y)) (Block (Binary Name:x Op:+ Name:y)))",
    ],
    [
      'fun f(x :: Number) -> Number:\n  doc: "d"\n  x\nwhere:\n  f(1) is 1\nend',
      '(Fun Name:f (ParamList (Binding Name:x AnnName:Number)) (ReturnAnn AnnName:Number) (Doc String:"d") (Block Name:x) (Where (Block (Test (App Name:f (ArgList Number:1)) CheckOp:is Number:1))))',
    ],
    [
      "if x > 1: 1 else if x < 0: 2 else: 3 end",
      "(If (Binary Name:x Op:> Number:1) (Block Number:1) (ElseIf (Binary Name:x Op:< Number:0) (Block Number:2)) (Else (Block Number:3)))",
    ],
    [
      "data D: | a | b(x :: Number) end",
      "(Data Name:D (Variant Name:a) (Variant Name:b (ParamList (Binding Name:x AnnName:Number))))",
    ],
    [
      "cases(List) l:\n | empty => 0\n | link(f, r) => f\nend",
      "(Cases AnnName:List Name:l (CasesBranch Name:empty (Block Number:0)) (CasesBranch Name:link (ParamList (Binding Name:f) (Binding Name:r)) (Block Name:f)))",
    ],
    ["[list: 1, 2]", "(Construct Name:list Number:1 Number:2)"],
    ["lam(x): x end", "(Lambda (ParamList (Binding Name:x)) (Block Name:x))"],
    ["o.f(1)", "(App (Dot Name:o Prop:f) (ArgList Number:1))"],
    [
      "{a: 1, b: 2}",
      "(Object (Field Prop:a Number:1) (Field Prop:b Number:2))",
    ],
    ["{1; 2}", "(Tuple Number:1 Number:2)"],
    ["f (1)", "Name:f (Paren Number:1)"],
    ["# hi\nx", "LineComment:# hi Name:x"],
    [
      "check:\n  1 is 1\nend",
      "(Check (Block (Test Number:1 CheckOp:is Number:1)))",
    ],
    [
      "for map(x from l): x end",
      "(For Name:map (ForBind (Binding Name:x) Name:l) (Block Name:x))",
    ],
    ["x :: Number = 5", "(Let (Binding Name:x AnnName:Number) Number:5)"],
    [
      "f :: Number -> Number",
      "(Contract Name:f (AnnArrow AnnName:Number AnnName:Number))",
    ],
    ["type T = Number", "(TypeDef Name:T AnnName:Number)"],
    ["when x: 1 end", "(When Name:x (Block Number:1))"],
    ["x := 3", "(Assign Name:x Number:3)"],
    [
      "x = {m(self): 1 end, n: 2}",
      "(Let (Binding Name:x) (Object (MethodField Prop:m (ParamList (Binding Name:self)) (Block Number:1)) (Field Prop:n Number:2)))",
    ],
    ["{f(1); 2}", "(Tuple (App Name:f (ArgList Number:1)) Number:2)"],
    [
      "data D: | a with: m(self): 1 end sharing: n(self) -> Number: 2 end end",
      "(Data Name:D (Variant Name:a (With (MethodField Prop:m (ParamList (Binding Name:self)) (Block Number:1)))) (Sharing (MethodField Prop:n (ParamList (Binding Name:self)) (ReturnAnn AnnName:Number) (Block Number:2))))",
    ],
  ];
  test.each(cases)("%s", (text, expected) => {
    expect(show(text)).toBe(expected);
    expect(pyretErrors(text)).toEqual([]);
    check(text);
  });

  test("a comment before a variant, a row or a branch, or alone in a body, stays inside the tree (soak seeds 351141, 366849, 310795, 326231)", () => {
    for (const t of [
      "data Tree:\n  | a\n  # note\n  | b(acc :: Number)\nend\n",
      "data Opt:\n # c\n | a\n  | b(lst :: Number)\nend\n",
      "t = table: a, b :: Number\n  # TODO: fix\n  row: true, 68\n  row: true, 35\nend",
      "if x:\n  f()\nelse if y:\n  # note\nelse:\n  h()\nend\n[list: 1, 2]",
      "if x: 1 else: # c\nend",
      "fun f():\n  # only a comment\nend\nx = 1",
    ]) {
      expect(pyretErrors(t)).toEqual([]);
      check(t);
    }
  });

  test("a broken form is one error up to its own end", () => {
    const t = "fun f(: if a: 1 else: 2 end end\nx = 1";
    expect(pyretErrors(t).length).toBe(1);
    expect(show(t)).toMatch(/^⚠:.* \(Let \(Binding Name:x\) Number:1\)$/);
    expect(show(t).match(/⚠/g)?.length).toBe(1);
  });

  test("errors are nodes and the rest still reads", () => {
    expect(show("fun f(: 1 end\nx = 1")).toMatch(/^⚠:/);
    expect(pyretErrors("fun f(x): x").length).toBe(1);
    expect(show("x = 1\n)\ny = 2")).toBe(
      "(Let (Binding Name:x) Number:1) ⚠:) (Let (Binding Name:y) Number:2)"
    );
    check("fun f(x): x");
    check("if x: 1 else: 2");
    check("a +b");
  });

  describe("error recovery skips to the form's own end", () => {
    // each program has one broken form, then `y = 1`: the broken form is one error, `y = 1` is read
    const after = "\ny = 1";
    const forms: [string, string][] = [
      ["check with a name", 'check "n":\n  1 is +\nend'],
      ["else if", "fun f(x):\n  if x: 1 else if y 2 else: 3 end\nend"],
      [
        "else if, broken test",
        "fun f(x):\n  if x: 1 else if: 2 else: 3 end\nend",
      ],
      [
        "data with a method in sharing",
        "data D:\n | a(x ::)\nsharing:\n  m(self): 1 end\nend",
      ],
      [
        "data with a method in with",
        "data D:\n | a(x ::) with:\n  m(self): 1 end\nend",
      ],
      ["for", "for map(x from ): x end"],
      ["when", "when : 1 end"],
      ["cases", "cases(L) l:\n | empty => \n | link(f, r) => (f\nend"],
      ["where", "fun f(x):\n  x\nwhere:\n  f(1 is 1\nend"],
      ["ask", "ask:\n | x then: )\n | otherwise: 2\nend"],
      ["block", "block:\n  x = (\nend"],
      ["lam", "lam(x): ) end"],
      ["method", "method(self): ) end"],
      ["table", "table: a, b\n  row: 1,\nend"],
      ["examples", "examples:\n  1 is\nend"],
    ];
    test.each(forms)("%s", (_name, text) => {
      const t = text + after;
      const names: string[] = [];
      const tree = pyretParser.parse(t);
      for (let k = tree.topNode.firstChild; k; k = k.nextSibling)
        names.push(k.name);
      expect(names[names.length - 1]).toBe("Let");
      // exactly one thing before it, and it holds the whole broken form
      expect(names.length).toBe(2);
      expect(tree.topNode.lastChild!.from).toBe(text.length + 1);
      check(t);
    });
  });
});

describe("the Pyret reader, the rarer forms", () => {
  test.each([
    [
      "type Id<T> = List<T>",
      "(TypeDef Name:Id (TyParams Name:T) (AnnApp AnnName:List AnnName:T))",
    ],
    ["newtype Foo as FooT", "(NewType Name:Foo Name:FooT)"],
    ["shadow x = 1", "(Let (Binding Shadow:shadow Name:x) Number:1)"],
    ["var x = 1", "(Var (Binding Name:x) Number:1)"],
    ["rec f = 2", "(Rec (Binding Name:f) Number:2)"],
    ["x := 1", "(Assign Name:x Number:1)"],
    [
      "{a; b;} = t",
      "(Let (TupleBinding (Binding Name:a) (Binding Name:b)) Name:t)",
    ],
    [
      "{a; b} as c = t",
      "(Let (TupleBinding (Binding Name:a) (Binding Name:b) (Binding Name:c)) Name:t)",
    ],
    [
      "f :: (Number, String -> Boolean)",
      "(Contract Name:f (AnnArrow AnnName:Number AnnName:String AnnName:Boolean))",
    ],
    ["f :: -> Number", "(Contract Name:f (AnnArrow AnnName:Number))"],
    ["a is%(f) b", "(Test Name:a CheckOp:is (Refine Name:f) Name:b)"],
    ["a is b because c", "(Test Name:a CheckOp:is Name:b (Because Name:c))"],
    [
      "f() does-not-raise",
      "(Test (App Name:f ArgList:()) CheckOp:does-not-raise)",
    ],
    [
      "fun f<A, B>(x :: A): x end",
      "(Fun Name:f (TyParams Name:A Name:B) (ParamList (Binding Name:x AnnName:A)) (Block Name:x))",
    ],
    [
      "x :: {a :: Number, b :: String} = o",
      "(Let (Binding Name:x (AnnRecord (AnnField Prop:a AnnName:Number) (AnnField Prop:b AnnName:String))) Name:o)",
    ],
    [
      "x :: {Number; String;} = o",
      "(Let (Binding Name:x (AnnTuple AnnName:Number AnnName:String)) Name:o)",
    ],
    ["x :: M.T = 1", "(Let (Binding Name:x AnnDot:M.T) Number:1)"],
    [
      "x :: Number%(pos) = 1",
      "(Let (Binding Name:x (AnnPred AnnName:Number Name:pos)) Number:1)",
    ],
    [
      "{ref a :: Number: 1}",
      "(Object (RefField Prop:a AnnName:Number Number:1))",
    ],
    [
      "data D: a sharing: method m(self): 1 end where: 1 is 1 end",
      "(Data Name:D (Variant Name:a) (Sharing (MethodField Prop:m (ParamList (Binding Name:self)) (Block Number:1))) (Where (Block (Test Number:1 CheckOp:is Number:1))))",
    ],
    ["t.{0}", "(TupleGet Name:t Number:0)"],
    ["o.{a: 1}", "(Extend Name:o (Field Prop:a Number:1))"],
    ["o!{a: 1}", "(Update Name:o (Field Prop:a Number:1))"],
    ["o!a", "(GetBang Name:o Prop:a)"],
    ["a[0]", "(Bracket Name:a Number:0)"],
    [
      "f<Number, String>(1)",
      "(App (Inst Name:f AnnName:Number AnnName:String) (ArgList Number:1))",
    ],
  ])("%j", (text, expected) => {
    expect(show(text)).toBe(expected);
    expect(pyretErrors(text)).toEqual([]);
  });

  test.each([
    ["x = ", "the program ends where an expression was expected"],
    ["type = 1", "expected a name, found '='"],
    ["1 := 2", "only a name can be assigned to"],
    ["x.y = 2", "the left of = must be a name"],
    ["f<Number(1)", "expected > to close the type arguments"],
    ["x :: List<Number = 1", "expected > to close the type arguments"],
    ["fun f<A(x): x end", "expected > to close the type parameters"],
    ["x :: 5 = 1", "expected an annotation, found '5'"],
    ["a is% f b", "expected ( after %"],
    ["x :: Number%p = 1", "expected ( after %"],
  ])("%j says what is wrong", (text, message) => {
    expect(pyretErrors(text)[0].message).toBe(message);
    check(text);
  });
});

describe("the Pyret reader, lambdas, loops, tables and imports", () => {
  test.each([
    ["{(x): x}", "(Lambda (ParamList (Binding Name:x)) (Block Name:x))"],
    [
      "{<A>(x :: A): x}",
      "(Lambda (TyParams Name:A) (ParamList (Binding Name:x AnnName:A)) (Block Name:x))",
    ],
    [
      "{method m(self): 1 end}",
      "(Object (MethodField Prop:m (ParamList (Binding Name:self)) (Block Number:1)))",
    ],
    ["{}", "Object:{}"],
    ["[lazy set: 1]", "(Construct Name:set Number:1)"],
    [
      "ask: | a then: 1 | otherwise: 2 end",
      "(Ask (AskBranch Name:a (Block Number:1)) (Otherwise (Block Number:2)))",
    ],
    [
      "for map(x from l) -> Number: x end",
      "(For Name:map (ForBind (Binding Name:x) Name:l) (ReturnAnn AnnName:Number) (Block Name:x))",
    ],
    [
      "order t:\n a ascending, b descending\nend",
      "(TableOrder Name:t (ColumnOrder ColumnName:a Direction:ascending) (ColumnOrder ColumnName:b Direction:descending))",
    ],
    [
      "provide: * hiding (a, b) end",
      "(ProvideBlock (Spec SpecName:* (Hiding Name:a Name:b)))",
    ],
  ])("%j", (text, expected) => {
    expect(show(text)).toBe(expected);
    expect(pyretErrors(text)).toEqual([]);
  });

  test.each([
    ["provide: * hiding a end", "expected ( after hiding"],
    [
      "fun f (x): x end",
      "a function's parameters must follow its name with no space",
    ],
    ["cases List l: | empty => 1 end", "expected ( and the type after cases"],
    ["for map x from l: x end", "expected ( after the function of the for"],
    ["order t: a sideways end", "expected ascending or descending"],
  ])("%j says what is wrong", (text, message) => {
    expect(pyretErrors(text)[0].message).toBe(message);
    check(text);
  });

  test("a method that lost its colon inside braces is one error, and what follows is read", () => {
    const text = "{method m(self) 1 end}\ny = 2";
    expect(pyretErrors(text)[0].message).toBe("expected a : here, found '1'");
    expect(show(text)).toMatch(/\(Let \(Binding Name:y\) Number:2\)$/);
  });

  test.each(["import a,", "import a, b,\n"])(
    "%j, where the names end the program, is an error and no exception",
    (text) => {
      expect(pyretErrors(text).length).toBeGreaterThan(0);
      check(text);
    }
  );

  test("an error inside a form is found for a narrower range", () => {
    const text = "x = = 1";
    const [e] = pyretErrors(text);
    expect(explainPyret(text, e.from, e.from)).toBe(e.message);
  });
});
