/** @jest-environment jsdom */
/*
 * Regressions found by the soak runner (scripts/soak.js): each case is a shrunk sequence of steps, replayed with every invariant checked
 * after every step (spec/soak-jsdom.ts). `npm run soak -w @bootstrapworld/cm6-blocks -- --promote <seed>` prints a case. (No case needs a
 * timeout: a replay in jsdom is one synchronous call, with a limit of its own per step.)
 */
import { createBlockEditor } from "../src/editor/lezer-view";
import { LANGS } from "./steps";
import { runJsdom } from "./soak-jsdom";
import { checkBlockEditor } from "../src/editor/check";
import type { Sequence } from "./soak-gen";

/** the body of a test: `seq` replayed in jsdom finds nothing wrong */
const replay = (seq: Sequence) => () => expect(runJsdom(seq)).toBeNull();

it(
  "seed 18334: an open edit box among the children of a list does not shift the gap numbers when a block is moved or removed (the gaps are not at even positions)",
  replay({
    engine: "jsdom",
    seed: 18334,
    language: "python",
    code: '# a b c\ntotal = None\n[fact.lst("s0", {None: 93}), total(32) - lambda x: lst, "s8"]\nfor lst in {True: y}:\n    fact\n# note\nx = fact(acc)\ntotal.acc(n(None), 59)\n',
    steps: [
      { op: "editBox", a: 0.9357837017159909, text: "42", accept: true },
      { op: "key", key: "Control+[", a: 0.5797098914626986 },
      { op: "moveNode", a: 0.20588852162472904, b: 0.8826571924146265 },
    ],
    motion: "reduced",
  })
);
it(
  "seed 16791: a comment that text edits brought next to a block that stayed drawn is shown after the return to blocks (marker, label)",
  replay({
    engine: "jsdom",
    seed: 16791,
    language: "scheme",
    code: "(define (total n) (cond [#t #f] [else (g)]))\nfact\n",
    steps: [
      { op: "setComment", a: 0.4706993780564517, text: "note" },
      { op: "moveNode", a: 0.000825150404125452, b: 0.413669912610203 },
      { op: "toggleMode", a: 0.2818378147203475 },
      { op: "undo" },
      { op: "toggleMode", a: 0.5272719168569893 },
    ],
    motion: "reduced",
  })
);
it(
  "seed 12743: Escape on an insert box whose block an undo removed gives the focus to the block at its place (not the page body)",
  replay({
    engine: "jsdom",
    seed: 12743,
    language: "javascript",
    code: '// note\nif ((total) => g ? "s6" : true) {\n  const x = true;\n  if (null) {\n    const x = null;\n    const n = null;\n    (h) => [];\n  } else {\n    x = true;\n    var acc = 67 ? null : acc("s9");\n    let fact = h;\n  }\n  true ? {a: 75, b: true} : lst + f();\n}\n// a b c\nwhile (55) {\n  const lst = 40;\n}\nf();\n"s2";',
    steps: [
      {
        op: "pasteText",
        a: 0.45194285246543586,
        text: "{a: 1}",
        before: false,
      },
      { op: "key", key: "Control+[", a: 0.7378016810398549 },
      { op: "undo" },
    ],
    motion: "full",
  })
);
it(
  "seed 41877: focus moves out of an edit box that commits and rewrites its target (jsdom's focus() ended on the detached block: the harness now acts as Chrome does)",
  replay({
    engine: "jsdom",
    seed: 41877,
    language: "python",
    code: 'lambda y: total(g * 59, y, lambda y: "s7")\n',
    steps: [
      { op: "editBox", a: 0.9107803255319595, text: "(((", accept: true },
      { op: "insertTemplate", t: 0.35886684618890285, a: 0.9274827176705003 },
    ],
    motion: "reduced",
  })
);

it(
  "seed 11575: a pending top-level box that commits when the focus leaves it",
  replay({
    engine: "jsdom",
    seed: 11575,
    language: "python",
    code: "x = 1 + 2\nf(x, 3)\nwhile x < 9:\n    x = x + 1\n    g(x)\ny = 2",
    steps: [
      {
        op: "topLevelType",
        a: 0.18612669711001217,
        text: "(",
        accept: true,
        how: "type",
      },
      { op: "textEdit", a: 0.3408974742051214, len: 3, w: ")" },
      { op: "focus", a: 0.5597523967735469 },
    ],
    motion: "full",
  })
);
it(
  "seed 21535: a block of half-typed text whose parts are all empty still has a label",
  replay({
    engine: "jsdom",
    seed: 21535,
    language: "python",
    code: "import sys\nimport importlib.util\nimport py_compile\nimport struct\n\n",
    steps: [{ op: "textEdit", a: 0.8710412695072591, len: 0, w: ":" }],
    motion: "reduced",
  })
);
it(
  "seed 27851: closing the box of a template's hole that is piece of text that did not parse focuses the block next to it (not the page body)",
  replay({
    engine: "jsdom",
    seed: 27851,
    language: "python",
    code: 'def x(n, n):\n    x(y(), lambda x: h(59, None, None))\n    None\n    while lst.lst(total(True, 71, 92), g(None, "s6", 15)):\n        return "s8"\n# TODO\nx.g({[True]: True == g})\nwhile lambda fact: "s1":\n    [fact.f(h(h)), [], {fact(None, None): lst("s4")}]\n    g = {65: {9 + "s6": None}}\nfor f in lambda fact: n:\n    "s9"\n    y = h([x(None, True)], h("s3", ["s3"]))',
    steps: [
      {
        op: "insertTemplateAt",
        t: 0.7935750542674214,
        a: 0.003906820202246308,
        b: 0.7777902998495847,
      },
      { op: "key", key: "Escape", a: 0.2797254913020879 },
    ],
    motion: "reduced",
  })
);
it(
  "seed 10316: focusNode on a block inside a collapsed block focuses the collapsed block that holds it (a hidden element cannot take the focus in a browser)",
  replay({
    engine: "jsdom",
    seed: 10316,
    language: "scheme",
    code: '(define x fact)\n"s4"\n#f\n(define (lst n) (lambda (g) (* (lst "s6" total \'a) (lst))))\n; note\n(cond [(cond [(* (cond [30 #t] [else y]) (acc #t y)) (total (= #f "s0") (lambda (acc) \'a) "s5")] [else (n (let ([f "s3"]) "s8") (f lst 51) "s1")]) (fact (if (f total #f #f) (x \'a f) #t) (< (+ x f) (lst y)))] [else #t])\n\n(define g #t)',
    steps: [
      { op: "collapseAll", on: true },
      {
        op: "insertTemplateAt",
        t: 0.020534857641905546,
        a: 0.8344515082426369,
        b: 0.13734120456501842,
      },
      { op: "editBox", a: 0.28765273932367563, text: "foo", accept: false },
    ],
    motion: "full",
  })
);

it("a multi-line string edited in its box keeps its line breaks when the box is left (a textarea, not an input)", () => {
  const code = '"""first line\n\nsecond line"""\n';
  const parent = document.createElement("div");
  document.body.appendChild(parent);
  const ed = createBlockEditor(parent, code, LANGS.python.opts);
  let leaf = ed.roots()[0];
  while (leaf.slots.length) leaf = leaf.slots[0].nodes[0];
  ed.edit(leaf);
  const box = parent.querySelector(".blocks-edit") as HTMLTextAreaElement;
  expect(box.tagName).toBe("TEXTAREA");
  expect(box.value).toContain("\n\n");
  box.dispatchEvent(new FocusEvent("blur"));
  expect(ed.view.state.doc.toString()).toBe(code);
  ed.destroy();
});

it(
  "seed 15213: an old node that the new tree uses as an anchor (the call after a comparison, which a template splits into two statements) is not given the fields of another new node: reconcile gives up the old root (Bail) and the redo is the fresh tree",
  replay({
    engine: "jsdom",
    seed: 15213,
    language: "python",
    code: 'for lst in "s3":\n    fact = fact.lst(True, lambda h: [])\n    total = {{"s1": [49]}: None}\nfor h in "s6":\n    for fact in 68:\n        acc() - g(fact, 14) < lst.h()\n        acc = {lambda y: lambda h: None: g(True, None) == True}\n    g(n.x(True) * lst())\n    g = "s2"\n{[85 < acc, acc(None, "s3", 31)]: {None * True: {None: None}}}\n',
    steps: [
      { op: "textEdit", a: 0.9585142226424068, len: 2, w: '"' },
      {
        op: "insertTemplateAt",
        t: 0.1948692286387086,
        a: 0.45953861251473427,
        b: 0.7230334531050175,
      },
    ],
    motion: "full",
  })
);

it(
  "seed 25648: a moved node: the anchor that the old tree still holds in a `rest` slot is not changed in place as the counterpart of another new node",
  replay({
    engine: "jsdom",
    seed: 25648,
    language: "python",
    code: 'def g(n, x):\n    if n:\n        return f(27, "s5") < x()\n    if None:\n        total(True, {f: None}) == y(lambda f: acc, {"s9": 36}, y)\n        return total() + None\n    else:\n        fact = total(x - y.x())\n    n = x < None + None == "s9" + "s6"\n\nn = {f.lst(lst, n) == {None: None}: acc(49 - 31)}\n# note\nTrue\ny = {acc(True, y(True, None, 81), lambda acc: "s4"): True}\n',
    steps: [{ op: "moveNode", a: 0.8469444722868502, b: 0.6531096936669201 }],
    motion: "full",
  })
);

it(
  "seed 51015: a pasted text and a template in a comparison chain: the same anchor rule, the `rest` slot of a binary",
  replay({
    engine: "jsdom",
    seed: 51015,
    language: "python",
    code: '67\nn = "s2"\ny = True\ndef acc(fact, g):\n    h = fact == acc.total(None) < g()\n    return lst(0, h, 89) + x("s6")\n',
    steps: [
      { op: "toggleMode", a: 0.02780469600111246 },
      { op: "toggleMode", a: 0.13880405784584582 },
      {
        op: "pasteText",
        a: 0.6671620837878436,
        text: "[1, 2]",
        before: false,
      },
      { op: "insertTemplate", t: 0.808039223542437, a: 0.473476235056296 },
    ],
    motion: "reduced",
  })
);

it(
  "seed 25711: an error that an edit makes in the roots it touches makes the parser recover with zero-width error nodes in a root after them, whose text did not change: that root is not kept as it was (the errors of the touched roots are looked at even when the old tree had none)",
  replay({
    engine: "jsdom",
    seed: 25711,
    language: "python",
    code: 'y = acc(96, y(total.g("s8")), total())\nn = []\nfor f in lst(None, True):\n    while {"s2": [acc]}:\n        n = f(lst(y, 51, 96))\n        67\n# a b c\ndef g(y, h):\n    total = []\nfact = n(True, [])\n# a b c\nlambda n: [x, h(True), []]\nif h(None):\n    None\nelse:\n    None < n(None, 11) * []\n    for total in total():\n        acc = x.x()\n',
    steps: [
      { op: "replaceText", a: 0.20500417286530137, text: "g(2)" },
      {
        op: "insertText",
        a: 0.2864064467139542,
        b: 0.28833368909545243,
        text: "1",
      },
    ],
    motion: "full",
  })
);

it(
  "seed 11430: removeNode in a Python function whose parameter has a default (`final=False`, one block since the fortieth round): the removal changes only what it removes",
  replay({
    engine: "jsdom",
    seed: 11430,
    language: "python",
    code: "class IncrementalDecoder(codecs.IncrementalDecoder):\n    def decode(self, input, final=False):\n        return codecs.charmap_decode(input,self.errors,decoding_table)[0]\n\n",
    steps: [{ op: "removeNode", a: 0.596174577716738, b: 0.7119021683465689 }],
    motion: "full",
  })
);
it(
  "seed 62182: a comment that goes with a block is written on its own line above it when the block is moved inline (a line comment would swallow the rest of the line)",
  replay({
    engine: "jsdom",
    seed: 62182,
    language: "python",
    code: "",
    steps: [
      {
        op: "pasteText",
        a: 0.006176432594656944,
        text: "g(2)",
        before: false,
      },
      { op: "setComment", a: 0.011833824217319489, text: "x; y" },
      { op: "textEdit", a: 0.08497873228043318, len: 1, w: "if a:\n    b" },
      { op: "moveNode", a: 0.11347453738562763, b: 0.4890835096593946 },
      { op: "comment", a: 0.11330164573155344, text: "x; y", accept: true },
    ],
    motion: "full",
  })
);
it(
  "seed 51778: removing the only element on a line of its own between its brackets leaves no blank before the closing bracket",
  replay({
    engine: "jsdom",
    seed: 51778,
    language: "python",
    code: 'def defproperty(klass, name, doc):\n    get = getattr(klass, ("_get_" + name))\n    def set(self, value, name=name):\n        raise xml.dom.NoModificationAllowedErr(\n            "attempt to modify read-only attribute " + repr(name))\n    assert not hasattr(klass, "_set_" + name), \\\n           "expected not to find _set_" + name\n    prop = property(get, set, doc=doc)\n    setattr(klass, name, prop)\n\n',
    steps: [
      {
        op: "removeNode",
        a: 0.5209107981063426,
        b: 0.9079988349694759,
      },
    ],
    motion: "reduced",
  })
);
it(
  "seed 116728: the same in a JavaScript array",
  replay({
    engine: "jsdom",
    seed: 116728,
    language: "javascript",
    code: "a.b(c);\n[1, 2, 3];\nlet y = 5;",
    steps: [
      {
        op: "textEdit",
        a: 0.3239234590437263,
        len: 2,
        w: "\n",
      },
      {
        op: "removeNode",
        a: 0.7035086846444756,
        b: 0.6301844418048859,
      },
      {
        op: "removeNode",
        a: 0.5380800282582641,
        b: 0.7479404453188181,
      },
    ],
    motion: "reduced",
  })
);
it(
  "seed 161468: the same for the only parameter of a Python def",
  replay({
    engine: "jsdom",
    seed: 161468,
    language: "python",
    code: "def f(a, b):\n    y = a\n    return y\nf(1, 2)\n",
    steps: [
      {
        op: "textEdit",
        a: 0.1464822180569172,
        len: 3,
        w: "\n    ",
      },
      {
        op: "removeNode",
        a: 0.04251516982913017,
        b: 0.1329567302018404,
      },
    ],
    motion: "reduced",
  })
);
it(
  "seed 164059: removing a recovered error block of no width or a comment found inside a neighbour does not make an inverted change",
  replay({
    engine: "jsdom",
    seed: 164059,
    language: "python",
    code: 'total = fact(lambda fact: f < True, total.y(lambda y: True), lambda h: "s0")\n',
    steps: [
      {
        op: "insertText",
        a: 0.08443147642537951,
        b: 0.2729130282532424,
        text: "f()",
      },
      {
        op: "insertText",
        a: 0.2671851497143507,
        b: 0.2687134223524481,
        text: "True",
      },
      {
        op: "textEdit",
        a: 0.8850083558354527,
        len: 3,
        w: "    ",
      },
      {
        op: "removeNode",
        a: 0.9445901939179748,
        b: 0.9567949301563203,
      },
    ],
    motion: "reduced",
  })
);
it(
  "seed 116885: an error block of no width at the end of a parameter list is removed without an inverted change",
  replay({
    engine: "jsdom",
    seed: 116885,
    language: "python",
    code: 'class DatagramProtocol(BaseProtocol):\n    """Interface for datagram protocol."""\n\n    def datagram_received(self, data, addr):\n        """Called when some datagram is received."""\n\n    def error_received(self, exc):\n        """Called when a send or receive operation raises an OSError.\n\n        (Other than BlockingIOError or InterruptedError.)\n        """\n\n\n',
    steps: [
      {
        op: "replaceDoc",
        text: 'for g in True:\n    def fact(x, total):\n        return "s9"\n        lst = n()\n    [f(y(fact), g), g()]\n\n# TODO\ny = []\n# note\nfor g in {True: fact}:\n    {acc(True, "s6" - 44): []}\n    h(True + h, lambda fact: 23, 74) < lambda n: {acc: "s1"}\nTrue\ndef fact(n, acc):\n    if {"s3" * None: h(None)}:\n        return "s0"\n    acc = fact(h(), g.acc(None * "s0", []), g(lambda y: "s3"))\nx = lst(None)\n# note\ndef f(y, x):\n    [lst.y()]\n    total = lambda acc: [92, "s3", True + 71]\n',
      },
      {
        op: "replaceWithTexts",
        a: 0.02652803622186184,
        texts: ["x"],
      },
      {
        op: "moveNode",
        a: 0.7342839657794684,
        b: 0.6915117071475834,
      },
      {
        op: "removeNode",
        a: 0.6872087535448372,
        b: 0.9560729069635272,
      },
    ],
    motion: "full",
  })
);
it(
  "seed 173647: a comment in the rest slot of an if that lies inside a branch is removed without an inverted change",
  replay({
    engine: "jsdom",
    seed: 173647,
    language: "python",
    code: "if x:\n    f(1)\nelif y:\n    g()\nelse:\n    h()\n[1, 2]",
    steps: [
      {
        op: "comment",
        a: 0.3801471134647727,
        text: "a b c",
        accept: true,
      },
      {
        op: "insertText",
        a: 0.21993211819790304,
        b: 0.9613397843204439,
        text: "{1: 2}",
      },
      {
        op: "moveNode",
        a: 0.14793525962159038,
        b: 0.8988624224439263,
      },
      {
        op: "pasteText",
        a: 0.08687012013979256,
        text: "True",
        before: false,
      },
      {
        op: "textEdit",
        a: 0.8173128222115338,
        len: 2,
        w: "x",
      },
      {
        op: "replaceText",
        a: 0.7672946511302143,
        text: "{1: 2}",
      },
      {
        op: "setComment",
        a: 0.06996252364479005,
        text: "note",
      },
      {
        op: "pasteText",
        a: 0.8819503546692431,
        text: "x",
        before: false,
      },
      {
        op: "editBox",
        a: 0.40106450323946774,
        text: ")",
        accept: true,
      },
      {
        op: "redo",
      },
      {
        op: "comment",
        a: 0.7367090743500739,
        text: "TODO: fix",
        accept: true,
      },
      {
        op: "collapse",
        a: 0.24620524933561683,
        on: true,
      },
      {
        op: "moveNode",
        a: 0.18814783450216055,
        b: 0.45190474251285195,
      },
      {
        op: "topLevelType",
        a: 0.28964203293435276,
        text: "x",
        accept: false,
        how: "type",
      },
      {
        op: "moveNode",
        a: 0.9532708481419832,
        b: 0.07200144836679101,
      },
      {
        op: "typeIntoBlock",
        a: 0.6055222335271537,
        text: "7",
        accept: true,
      },
      {
        op: "removeNode",
        a: 0.039609107188880444,
        b: 0.8029510527849197,
      },
    ],
    motion: "full",
  })
);
it(
  "seed 126177: removing the bare parameter of an arrow function keeps the blank before the =",
  replay({
    engine: "jsdom",
    seed: 126177,
    language: "javascript",
    code: "// note\nconst total = true;\n// note\nlst;",
    steps: [
      {
        op: "textEdit",
        a: 0.5799059092532843,
        len: 1,
        w: "=>",
      },
      {
        op: "removeNode",
        a: 0.8875406570732594,
        b: 0.036220253678038716,
      },
    ],
    motion: "reduced",
  })
);
it(
  "seed 106806: removing the content of a Python grouping paren is an empty tuple, a language fact for the removal oracle",
  replay({
    engine: "jsdom",
    seed: 106806,
    language: "python",
    code: 'def defproperty(klass, name, doc):\n    get = getattr(klass, ("_get_" + name))\n    def set(self, value, name=name):\n        raise xml.dom.NoModificationAllowedErr(\n            "attempt to modify read-only attribute " + repr(name))\n    assert not hasattr(klass, "_set_" + name), \\\n           "expected not to find _set_" + name\n    prop = property(get, set, doc=doc)\n    setattr(klass, name, prop)\n\n',
    steps: [
      {
        op: "removeNode",
        a: 0.19371583359315991,
        b: 0.6721976643893868,
      },
    ],
    motion: "reduced",
  })
);
it(
  "seed 84423: two separate changes inside one root (a block moved into a neighbour in the same root) set the root's widget again, so the lines after it are drawn",
  replay({
    engine: "jsdom",
    seed: 84423,
    language: "javascript",
    code: 'total = [];\n// TODO\n"s5";\nlet g = 55;\n\n37;',
    steps: [
      {
        op: "textEdit",
        a: 0.07934253173880279,
        len: 3,
        w: "(",
      },
      {
        op: "moveNode",
        a: 0.16912874253466725,
        b: 0.6466815716121346,
      },
    ],
    motion: "reduced",
  })
);
it(
  "seed 62470: two separate changes inside one root (a block moved into a neighbour in the same root) set the root's widget again, so the lines after it are drawn",
  replay({
    engine: "jsdom",
    seed: 62470,
    language: "python",
    code: "20\n",
    steps: [
      {
        op: "insertTemplate",
        t: 0.551050785696134,
        a: 0.11744548217393458,
      },
      {
        op: "pasteText",
        a: 0.1693189616780728,
        text: '"s"',
        before: true,
      },
      {
        op: "replaceText",
        a: 0.4843867712188512,
        text: '"s"',
      },
      {
        op: "textEdit",
        a: 0.3555873150471598,
        len: 3,
        w: "lambda",
      },
      {
        op: "pasteText",
        a: 0.11830790992826223,
        text: "f()",
        before: false,
      },
      {
        op: "moveNode",
        a: 0.6960470560006797,
        b: 0.04023701651021838,
      },
      {
        op: "textEdit",
        a: 0.776112083112821,
        len: 2,
        w: ":",
      },
    ],
    motion: "reduced",
  })
);
it(
  "seed 83968: two separate changes inside one root (a block moved into a neighbour in the same root) set the root's widget again, so the lines after it are drawn",
  replay({
    engine: "jsdom",
    seed: 83968,
    language: "python",
    code: '"""      turtle-example-suite:\n\n        tdemo_fractalCurves.py\n\n',
    steps: [
      {
        op: "comment",
        a: 0.7603552658110857,
        text: "a b c",
        accept: true,
      },
      {
        op: "pasteText",
        a: 0.47595615964382887,
        text: "1",
        before: false,
      },
      {
        op: "replaceWithTexts",
        a: 0.5651380964554846,
        texts: ["f()", "f()"],
      },
      {
        op: "moveNode",
        a: 0.4744549645110965,
        b: 0.025232664542272687,
      },
      {
        op: "insertTemplate",
        t: 0.4260322309564799,
        a: 0.8441470887046307,
      },
      {
        op: "insertText",
        a: 0.41147755458950996,
        b: 0.3767599770799279,
        text: '"s"',
      },
    ],
    motion: "reduced",
  })
);
it(
  "seed 118562: two separate changes inside one root (a block moved into a neighbour in the same root) set the root's widget again, so the lines after it are drawn",
  replay({
    engine: "jsdom",
    seed: 118562,
    language: "javascript",
    code: 'describe("jsonValues", () => {\n  it("reads the pages gh prints one after another", () => {\n    expect(lib.jsonValues(\'[{"a":1}]\\n[{"a":2},{"a":3}]\\n[]\')).toEqual([\n      [{ a: 1 }],\n      [{ a: 2 }, { a: 3 }],\n      [],\n    ]);\n  });\n  it("is not fooled by brackets and quotes inside a string", () => {\n    const body = \'a ] [ " \\\\ } { b\';\n    const text = JSON.stringify([{ body }]) + "\\n" + JSON.stringify([{ body }]);\n    expect(lib.jsonValues(text)).toEqual([[{ body }], [{ body }]]);\n  });\n});\n\n',
    steps: [
      {
        op: "replaceDoc",
        text: '14 * n();\n\nvar x = "s0";\nconst acc = true;\n',
      },
      {
        op: "moveNode",
        a: 0.19346871320158243,
        b: 0.4959958225954324,
      },
      {
        op: "replaceText",
        a: 0.2383379393722862,
        text: "[1, 2]",
      },
    ],
    motion: "reduced",
  })
);
it(
  "seed 208562: two separate changes inside one root (a block moved into a neighbour in the same root) set the root's widget again, so the lines after it are drawn",
  replay({
    engine: "jsdom",
    seed: 208562,
    language: "python",
    code: 'y("s2")\n\n',
    steps: [
      {
        op: "insertTemplate",
        t: 0.8023360313382,
        a: 0.7492189684417099,
      },
      {
        op: "removeNode",
        a: 0.0018984738271683455,
        b: 0.1092046748381108,
      },
      {
        op: "moveNode",
        a: 0.6725072739645839,
        b: 0.2642213124781847,
      },
      {
        op: "undo",
      },
      {
        op: "insertTemplate",
        t: 0.8229043197352439,
        a: 0.9477159278467298,
      },
      {
        op: "moveNode",
        a: 0.2908471131231636,
        b: 0.17446365347132087,
      },
      {
        op: "undo",
      },
      {
        op: "undo",
      },
    ],
    motion: "reduced",
  })
);
it(
  "seed 83616: two separate changes inside one root (a block moved into a neighbour in the same root) set the root's widget again, so the lines after it are drawn",
  replay({
    engine: "jsdom",
    seed: 83616,
    language: "python",
    code: "61\n# note\nf = 79",
    steps: [
      {
        op: "pasteText",
        a: 0.05748125212267041,
        text: "f()",
        before: false,
      },
      {
        op: "removeNode",
        a: 0.37622712180018425,
        b: 0.4996540530119091,
      },
      {
        op: "moveNode",
        a: 0.5346126661170274,
        b: 0.6800179504789412,
      },
    ],
    motion: "reduced",
  })
);
it(
  "seed 191466: two separate changes inside one root (a block moved into a neighbour in the same root) set the root's widget again, so the lines after it are drawn",
  replay({
    engine: "jsdom",
    seed: 191466,
    language: "python",
    code: "if x:\n    f(1)\nelif y:\n    g()\nelse:\n    h()\n[1, 2]",
    steps: [
      {
        op: "toggleMode",
        a: 0.7786708446219563,
      },
      {
        op: "textEdit",
        a: 0.05832287389785051,
        len: 3,
        w: '"',
      },
      {
        op: "moveNode",
        a: 0.329264625441283,
        b: 0.12130286544561386,
      },
      {
        op: "undo",
      },
      {
        op: "toggleMode",
        a: 0.1742572053335607,
      },
      {
        op: "collapse",
        a: 0.25312654208391905,
        on: true,
      },
      {
        op: "editBox",
        a: 0.7833976212423295,
        text: "x",
        accept: true,
      },
      {
        op: "replaceDoc",
        text: "",
      },
      {
        op: "select",
        a: 0.3946039453148842,
      },
      {
        op: "topLevelType",
        a: 0.5414182045497,
        text: "(f 1)",
        accept: true,
        how: "paste",
      },
      {
        op: "topLevelType",
        a: 0.9722131700254977,
        text: "foo bar",
        accept: true,
        how: "type",
      },
      {
        op: "key",
        key: "ArrowRight",
        a: 0.6914680830668658,
      },
      {
        op: "clearSelection",
      },
      {
        op: "comment",
        a: 0.5245240018703043,
        text: "x; y",
        accept: true,
      },
      {
        op: "comment",
        a: 0.6479726200923324,
        text: "x; y",
        accept: false,
      },
      {
        op: "replaceText",
        a: 0.5932663707062602,
        text: "f()",
      },
      {
        op: "moveNode",
        a: 0.6417626179754734,
        b: 0.1663635631557554,
      },
    ],
    motion: "reduced",
  })
);
it(
  "seed 196454: a root of no width (a recovered ;) is not counted in the set size and positions, when blocks are drawn or renumbered",
  replay({
    engine: "jsdom",
    seed: 196454,
    language: "python",
    code: "71\n\n",
    steps: [
      {
        op: "pasteText",
        a: 0.17597710993140936,
        text: "1",
        before: false,
      },
      {
        op: "setComment",
        a: 0.5636834625620395,
        text: "x; y",
      },
      {
        op: "textEdit",
        a: 0.3078826814889908,
        len: 2,
        w: "",
      },
      {
        op: "textEdit",
        a: 0.31623691809363663,
        len: 1,
        w: "",
      },
      {
        op: "setComment",
        a: 0.6574691687710583,
        text: "TODO: fix",
      },
    ],
    motion: "reduced",
  })
);
it(
  "seed 166412: a root of no width (a recovered ;) is not counted in the set size and positions, when blocks are drawn or renumbered",
  replay({
    engine: "jsdom",
    seed: 166412,
    language: "python",
    code: "7\n",
    steps: [
      {
        op: "editBox",
        a: 0.7374783239793032,
        text: "(",
        accept: true,
      },
      {
        op: "redo",
      },
      {
        op: "comment",
        a: 0.6402304717339575,
        text: "x; y",
        accept: true,
      },
      {
        op: "redo",
      },
      {
        op: "pasteText",
        a: 0.9818322891369462,
        text: "1",
        before: true,
      },
      {
        op: "topLevelType",
        a: 0.8094806971494108,
        text: "(f 1)",
        accept: true,
        how: "type",
      },
      {
        op: "toggleMode",
        a: 0.397793669719249,
      },
      {
        op: "focus",
        a: 0.45591088151559234,
      },
      {
        op: "undo",
      },
      {
        op: "insertText",
        a: 0.3445836615283042,
        b: 0.6500314269214869,
        text: "{1: 2}",
      },
      {
        op: "key",
        key: "Home",
        a: 0.06607825914397836,
      },
      {
        op: "toggleMode",
        a: 0.42165031121112406,
      },
      {
        op: "comment",
        a: 0.47738968138583004,
        text: "",
        accept: true,
      },
      {
        op: "focus",
        a: 0.3098198014777154,
      },
      {
        op: "insertTemplate",
        t: 0.5767614841461182,
        a: 0.2358887221198529,
      },
      {
        op: "editBox",
        a: 0.44232661253772676,
        text: "foo",
        accept: true,
      },
      {
        op: "pasteText",
        a: 0.4793475253973156,
        text: "x",
        before: true,
      },
      {
        op: "replaceText",
        a: 0.4738032058812678,
        text: "g(2)",
      },
      {
        op: "pasteText",
        a: 0.04524213750846684,
        text: "f()",
        before: false,
      },
    ],
    motion: "reduced",
  })
);
it(
  "seed 110590: an edit that changes how the parser recovers makes the roots after it read again (an error beside it, errors between two touched roots, the same errors left beyond)",
  replay({
    engine: "jsdom",
    seed: 110590,
    language: "javascript",
    code: 'var fact = 92;\ny.n({a: null ? 53 : y, b: n < "s5"});\n// TODO\nconst y = [];\nvar acc = lst(lst.h(n, null) - null < true);\ntotal(n(null, fact));\n',
    steps: [
      {
        op: "textEdit",
        a: 0.3642166708596051,
        len: 0,
        w: "(",
      },
    ],
    motion: "reduced",
  })
);
it(
  "seed 189367: an edit that changes how the parser recovers makes the roots after it read again (an error beside it, errors between two touched roots, the same errors left beyond)",
  replay({
    engine: "jsdom",
    seed: 189367,
    language: "javascript",
    code: '// a comment\nfor (const x of [1, 2, 3]) {\n  total = total + x;\n}\nconsole.log(total, "done");\n',
    steps: [
      {
        op: "replaceDoc",
        text: "if (75) {\n  const x = true ? true : (acc) => acc;\n}\n[];\n// note\nn(h);\nconst y = lst.g();\n(g) => null;\n\nconst fact = (y) => (g) => true === true;\n// TODO\nn(x, [acc()]);\n",
      },
      {
        op: "textEdit",
        a: 0.20154931233264506,
        len: 1,
        w: "}",
      },
      {
        op: "moveNode",
        a: 0.686006881063804,
        b: 0.2439013917464763,
      },
    ],
    motion: "reduced",
  })
);
it(
  "seed 100800: an edit that changes how the parser recovers makes the roots after it read again (an error beside it, errors between two touched roots, the same errors left beyond)",
  replay({
    engine: "jsdom",
    seed: 100800,
    language: "javascript",
    code: "a.b(c);\n[1, 2, 3];\nlet y = 5;",
    steps: [
      {
        op: "pasteText",
        a: 0.030136682093143463,
        text: "true",
        before: false,
      },
      {
        op: "editBox",
        a: 0.32979863160289824,
        text: ")",
        accept: true,
      },
      {
        op: "textEdit",
        a: 0.8051465933676809,
        len: 2,
        w: "",
      },
      {
        op: "removeNode",
        a: 0.034249101066961884,
        b: 0.18531385087408125,
      },
      {
        op: "setComment",
        a: 0.4876486212015152,
        text: "x; y",
      },
      {
        op: "topLevelType",
        a: 0.8512061552610248,
        text: "foo bar",
        accept: true,
        how: "paste",
      },
      {
        op: "insertText",
        a: 0.5358822050038725,
        b: 0.3326982301659882,
        text: "[1, 2]",
      },
      {
        op: "setComment",
        a: 0.13754135579802096,
        text: "note",
      },
      {
        op: "removeNode",
        a: 0.1871915354859084,
        b: 0.6957916915416718,
      },
      {
        op: "removeNode",
        a: 0.615448051597923,
        b: 0.6046434259042144,
      },
      {
        op: "typeIntoBlock",
        a: 0.8721863895189017,
        text: "7",
        accept: false,
      },
      {
        op: "topLevelType",
        a: 0.5501355158630759,
        text: "(f 1)",
        accept: true,
        how: "type",
      },
      {
        op: "undo",
      },
      {
        op: "search",
        text: "define",
        next: false,
      },
      {
        op: "select",
        a: 0.4668796109035611,
      },
      {
        op: "key",
        key: "Backspace",
        a: 0.5518591296859086,
      },
      {
        op: "insertText",
        a: 0.9055527565069497,
        b: 0.8642652533017099,
        text: "g(2)",
      },
      {
        op: "key",
        key: "Mod+Enter",
        a: 0.5902943103574216,
      },
      {
        op: "editBox",
        a: 0.9071383941918612,
        text: "y2",
        accept: true,
      },
      {
        op: "removeNode",
        a: 0.17551913554780185,
        b: 0.5208625805098563,
      },
      {
        op: "key",
        key: "Shift+ArrowLeft",
        a: 0.47125021764077246,
      },
      {
        op: "textEdit",
        a: 0.5252554402686656,
        len: 2,
        w: " ",
      },
      {
        op: "textEdit",
        a: 0.050975498743355274,
        len: 3,
        w: '"',
      },
      {
        op: "topLevelType",
        a: 0.5817542574368417,
        text: "x",
        accept: false,
        how: "type",
      },
      {
        op: "insertTemplate",
        t: 0.7813831304665655,
        a: 0.06637405697256327,
      },
    ],
    motion: "reduced",
  })
);
it(
  "seed 196989: an edit that changes how the parser recovers makes the roots after it read again (an error beside it, errors between two touched roots, the same errors left beyond)",
  replay({
    engine: "jsdom",
    seed: 196989,
    language: "javascript",
    code: '// note\nconst total = "s8";\n',
    steps: [
      {
        op: "textEdit",
        a: 0.45316242473199964,
        len: 2,
        w: "(",
      },
      {
        op: "topLevelType",
        a: 0.05529108224436641,
        text: "(f 1)",
        accept: true,
        how: "paste",
      },
      {
        op: "replaceText",
        a: 0.05569395120255649,
        text: "g(2)",
      },
      {
        op: "removeNode",
        a: 0.2516508169937879,
        b: 0.8765634093433619,
      },
    ],
    motion: "reduced",
  })
);
it(
  "seed 152396: an edit that changes how the parser recovers makes the roots after it read again (an error beside it, errors between two touched roots, the same errors left beyond)",
  replay({
    engine: "jsdom",
    seed: 152396,
    language: "javascript",
    code: 'if (g(null ? true : null)) {\n  while (n(g(), "s3" ? n : null, n + "s9")) {\n    (g) => "s9" ? true : total({a: "s5", b: null}, 86);\n    var y = g(43, fact(), [] - h.y(true));\n    f = y(true + true, n);\n  }\n}\nf([75], (x) => true === f(), [null]);\n',
    steps: [
      {
        op: "editBox",
        a: 0.7312195945996791,
        text: "  ",
        accept: true,
      },
      {
        op: "undo",
      },
      {
        op: "insertTemplateAt",
        t: 0.3062992673367262,
        a: 0.5070303387474269,
        b: 0.47183117642998695,
      },
      {
        op: "key",
        key: "Space",
        a: 0.9567368975840509,
      },
      {
        op: "moveNode",
        a: 0.03854922135360539,
        b: 0.1303199203684926,
      },
      {
        op: "undo",
      },
      {
        op: "search",
        text: "1",
        next: false,
      },
      {
        op: "insertText",
        a: 0.27262712689116597,
        b: 0.6718298990745097,
        text: "true",
      },
      {
        op: "key",
        key: "Backspace",
        a: 0.8499687886796892,
      },
      {
        op: "select",
        a: 0.41484883963130414,
      },
      {
        op: "replaceText",
        a: 0.4580533972475678,
        text: "x",
      },
      {
        op: "moveSelection",
        a: 0.8838887352030724,
      },
      {
        op: "textEdit",
        a: 0.26219012145884335,
        len: 2,
        w: "{",
      },
      {
        op: "editBox",
        a: 0.3174007323104888,
        text: ")",
        accept: false,
      },
      {
        op: "removeNode",
        a: 0.9867883082479239,
        b: 0.6767240972258151,
      },
      {
        op: "moveNode",
        a: 0.958855259232223,
        b: 0.02473422233015299,
      },
    ],
    motion: "reduced",
  })
);
it(
  "seed 191658: an edit that changes how the parser recovers makes the roots after it read again (an error beside it, errors between two touched roots, the same errors left beyond)",
  replay({
    engine: "jsdom",
    seed: 191658,
    language: "python",
    code: '"s3"\nf = h(acc, n(f("s4"), total), None < {"s3": None})\n# TODO\ny = lambda g: lambda acc: acc - True\n"s7"\nwhile h("s1", True, None) == "s2" * True:\n    acc("s9", lst(f(), True == None, True), {None: True} - fact * True)',
    steps: [
      {
        op: "moveNode",
        a: 0.2486220367718488,
        b: 0.4519062037579715,
      },
      {
        op: "textEdit",
        a: 0.8162776913959533,
        len: 1,
        w: "12",
      },
      {
        op: "replaceDoc",
        text: "def f(a, b):\n    y = a\n    return y\nf(1, 2)\n",
      },
      {
        op: "key",
        key: "Mod+Shift+z",
        a: 0.3166285159531981,
      },
      {
        op: "search",
        text: "f",
        next: true,
      },
      {
        op: "pasteText",
        a: 0.5015405188314617,
        text: "True",
        before: true,
      },
      {
        op: "key",
        key: "Home",
        a: 0.4130794124212116,
      },
      {
        op: "setComment",
        a: 0.38144653174094856,
        text: "x; y",
      },
      {
        op: "collapse",
        a: 0.5093106171116233,
        on: false,
      },
      {
        op: "key",
        key: "ArrowRight",
        a: 0.9713748600333929,
      },
      {
        op: "textEdit",
        a: 0.1552359696943313,
        len: 2,
        w: "if a:\n    b",
      },
      {
        op: "redo",
      },
      {
        op: "typeIntoBlock",
        a: 0.42301130294799805,
        text: "7",
        accept: true,
      },
      {
        op: "redo",
      },
      {
        op: "comment",
        a: 0.2363070733845234,
        text: "TODO: fix",
        accept: true,
      },
      {
        op: "insertTemplate",
        t: 0.1564259589649737,
        a: 0.5582798400428146,
      },
      {
        op: "moveNode",
        a: 0.7241625469177961,
        b: 0.7031007537152618,
      },
      {
        op: "insertTemplate",
        t: 0.2802774936426431,
        a: 0.26203350559808314,
      },
      {
        op: "undo",
      },
      {
        op: "focus",
        a: 0.3414340091403574,
      },
      {
        op: "replaceText",
        a: 0.6876044834498316,
        text: "True",
      },
      {
        op: "pasteText",
        a: 0.17064845422282815,
        text: "g(2)",
        before: false,
      },
      {
        op: "moveSelection",
        a: 0.05412997305393219,
      },
      {
        op: "select",
        a: 0.9682135847397149,
      },
      {
        op: "key",
        key: "Space",
        a: 0.6636744572315365,
      },
      {
        op: "insertTemplateAt",
        t: 0.973084069788456,
        a: 0.7799091001506895,
        b: 0.701559656765312,
      },
      {
        op: "insertText",
        a: 0.9775334557052702,
        b: 0.08480556146241724,
        text: "f()",
      },
      {
        op: "insertText",
        a: 0.45464742043986917,
        b: 0.16827837540768087,
        text: "{1: 2}",
      },
      {
        op: "redo",
      },
      {
        op: "key",
        key: "Shift+|",
        a: 0.541248818160966,
      },
      {
        op: "insertText",
        a: 0.3187273337971419,
        b: 0.4769354846794158,
        text: "{1: 2}",
      },
      {
        op: "focus",
        a: 0.02779122651554644,
      },
      {
        op: "removeNode",
        a: 0.5102774694096297,
        b: 0.80423628189601,
      },
    ],
    motion: "reduced",
  })
);

it(
  "seed 259236: Backspace on selected blocks of a text that does not parse, where a blank and a deletion overlap, makes one change (no exception)",
  replay({
    engine: "jsdom",
    seed: 259236,
    language: "javascript",
    code: "function f(a, b) { return a * b; }\nf(1, 2);\nif (x) { f(1, 2); } else { g(); }",
    steps: [
      {
        op: "toggleMode",
        a: 0.650963586056605,
      },
      {
        op: "toggleMode",
        a: 0.3499852509703487,
      },
      {
        op: "textEdit",
        a: 0.2201427510008216,
        len: 2,
        w: "`",
      },
      {
        op: "insertText",
        a: 0.39539279928430915,
        b: 0.7781902642454952,
        text: "g(2)",
      },
      {
        op: "pasteText",
        a: 0.4924271742347628,
        text: "[1, 2]",
        before: false,
      },
      {
        op: "key",
        key: "Mod+z",
        a: 0.9194535354617983,
      },
      {
        op: "undo",
      },
      {
        op: "pasteText",
        a: 0.16597305657342076,
        text: "true",
        before: false,
      },
      {
        op: "pasteText",
        a: 0.4112097613979131,
        text: "g(2)",
        before: false,
      },
      {
        op: "setComment",
        a: 0.7979403003118932,
        text: "note",
      },
      {
        op: "replaceDoc",
        text: "var h = {a: h(n ? fact : y), b: null ? [26] : 95};\n\n",
      },
      {
        op: "collapse",
        a: 0.22280769352801144,
        on: false,
      },
      {
        op: "undo",
      },
      {
        op: "focus",
        a: 0.17188423057086766,
      },
      {
        op: "select",
        a: 0.5094033901114017,
      },
      {
        op: "textEdit",
        a: 0.8750510094687343,
        len: 2,
        w: "(",
      },
      {
        op: "select",
        a: 0.8726411641109735,
      },
      {
        op: "setComment",
        a: 0.676923583028838,
        text: "",
      },
      {
        op: "key",
        key: "Backspace",
        a: 0.6852235866244882,
      },
    ],
    motion: "full",
  })
);

it(
  "soak seed 10019: End on a long document keeps the focus in the editor when the focused block is scrolled out of the drawn part",
  replay({
    engine: "jsdom",
    seed: 10019,
    language: "javascript",
    code: 'config.module.rules.push(\n  {\n    test: /\\.rkt$/,\n    type: "asset/source",\n  },\n  {\n    test: /\\.tsx?$/,\n    use: [\n      {\n        loader: "ts-loader",\n        options: {\n          // Point directly to your custom tsconfig that excludes tests\n          configFile: path.resolve(__dirname, "../tsconfig.build.json"),\n        },\n      },\n    ],\n    exclude: /node_modules/,\n  }\n);\n\nfunction fact(y, f) {\n  var n = [];\n  let h = (h) => x(3) ? y.x() : null;\n}\n// TODO\nlet f = f(true);\nif (fact([])) {\n  x(null + 50, [null, 74]) ? (acc) => "s5" ? true : g : 47 * null;\n  if ("s8") {\n    x(total([true, null], y("s7", "s6"), f(true)), null, fact(fact(98, true, true), f.lst(), null ? 25 : null));\n    let fact = (lst) => fact;\n  }\n  if ({a: true === lst, b: g}) {\n    var lst = n() + fact(10 === "s2");\n  }\n}\n// a b c\nif (lst()) {\n  f(true ? 55 : null, acc.h(null)) ? f.y(true, null) ? (x) => null : {a: 0, b: null} : [true, x(null), acc(f, 67)];\n  {a: fact(fact.n(86, g), true, acc ? acc : "s1"), b: n.acc() + true - "s7"};\n  while (lst ? x : "s3" * [n]) {\n    const fact = acc("s5" ? (y) => null : {a: 65, b: f}, y([], acc(), x(null, null, "s2")), f("s5", "s8") === total(y, true, "s3"));\n  }\n} else {\n  null;\n}\ng;\ntrue * (acc) => fact(y);\nfunction acc(acc, lst) {\n  let acc = x(87 ? (lst) => null : lst, y(true, 9, true) * null, null);\n  "s1";\n  const fact = true;\n}\nwhile (null ? "s3" : null ? [] : {a: true, b: true}) {\n  if (lst(true, null, 59) ? (total) => "s6" : 67 ? "s0" : "s3") {\n    const total = true ? y.x() : y.x();\n    f(true ? h : y) + (g) => "s0" + lst();\n    const y = f;\n  }\n  if (true) {\n    var acc = "s4" < null;\n  }\n  33;\n}\n\n// a b c\nfor (const fact of true) {\n  function total(n, h) {\n    null + fact(acc(), f);\n    var lst = null;\n    return acc(true ? true : "s7", f(null));\n  }\n  [x < total(null, true, acc)];\n}\n\ng = n;\n\n(x) => (g) => "s3" < "s0";\n// note\nacc(true * (lst) => "s8", total(), "s3" - 88 < 67);\n\n["s6" + null < "s9", (lst) => "s6" ? fact : null, y];\n// TODO\nfunction f(total, y) {\n  return x("s9", null);\n  return null;\n  if (true) {\n    x = acc * null;\n  }\n}\ny(lst(40, true)) - h(null);\n\n// a b c\nconst lst = (acc) => lst();\n// a b c\nconst total = y.n();\nfunction total(total, g) {\n  [acc(), f((g) => acc, null ? true : true, "s5" ? 96 : "s9")];\n}\n\n// note\nvar total = (x) => (x) => "s6";\nconst n = acc("s0" + 49) - fact();\n// note\nconst fact = true;\ng = [];\nconst at = process.argv.indexOf("--port");\nconst port = at >= 0 ? Number(process.argv[at + 1]) : 8080;\nconst types = {\n  ".html": "text/html",\n  ".js": "text/javascript",\n  ".css": "text/css",\n  ".json": "application/json",\n  ".map": "application/json",\n  ".rkt": "text/plain",\n};\n\ncontainer.id = "app";\n\nconst editor = CodeMirrorBlocks(\n  container,\n  {\n    collapseAll: false,\n    value: exampleCode,\n  },\n  WeScheme\n);\n\n// for debugging purposes\nconst x = [(h) => 15] === x(x, true) < f(null, h);\nfunction y(g, lst) {\n  n(12);\n  let n = 63;\n}\n\nfor (const total of x(null, null, null)) {\n  for (const total of x(true)) {\n    const g = true;\n    let y = f.x(true);\n    var lst = {a: n(true + "s8", (total) => "s2"), b: total(acc(null), [true, "s4"], "s4")};\n  }\n}\n\n// note\nlet total = 52;\n\nwhile (n("s7", true, (h) => true)) {\n  var g = lst(fact(), h);\n  const lst = null;\n  let x = null;\n}\n// note\nconst g = true;\nfor (const x of g(lst, x, 37)) {\n  total.x(lst(), true ? acc : "s4") + [total, []];\n  acc = true;\n  if (lst()) {\n    let fact = f.lst(83, (y) => g(null));\n    let acc = h();\n    const y = n();\n  } else {\n    let y = x();\n    let x = 10 ? null : y.x(y) === [null, 60];\n  }\n}\nfact();\nconst fact = total;\n\ndescribe("promoting a failure to a regression test", () => {\n  const replay = JSON.stringify({\n    code: "(f x)\\n(g)",\n    steps: [{ op: "cut", r: [1, 2, 3, 4] }],\n  });\n  const records = [\n    { seed: 7, signature: "cut :: bad", problem: "bad", shrunkTo: 3, replay },\n    { seed: 9, signature: "cut :: bad", problem: "bad", shrunkTo: 1, replay },\n    { type: "crash", seed: 7 },\n  ];\n\n  it("finds a failure by seed or by signature text (the smallest)", () => {\n    expect(lib.findForPromote(records, "7").shrunkTo).toBe(3);\n    expect(lib.findForPromote(records, "CUT").seed).toBe(9);\n    expect(lib.findForPromote(records, "nothing")).toBeNull();\n  });\n\n  it("prints an it() in the format of the once-broke block", () => {\n    expect(lib.promoteCase(records[0])).toBe(\n      [\n        \'  it("seed 7: bad", () => {\',\n        "    check({",\n        \'      code: "(f x)\\\\n(g)",\',\n        "      steps: [",\n        "        {",\n        \'          "op": "cut",\',\n        \'          "r": [\',\n        "            1,",\n        "            2,",\n        "            3,",\n        "            4",\n        "          ]",\n        "        }",\n        "      ],",\n        "    });",\n        "  }, 120_000);",\n      ].join("\\n")\n    );\n  });\n});\n// TODO\n// note\nacc();\nconst y = lst(n(g("s7", 20)), true, total());\nwhile (n()) {\n  30;\n}\nacc;\nfor (const y of fact()) {\n  const g = (n) => true ? null : null + y ? null ? "s3" : n ? 13 : "s0" : fact();\n}\nconst REDUXFN =\n  /useSelector|useSyncExternalStore|selector|dispatch|subscribe|getSnapshot/i;\n\n/** Self time (ms) per bucket, plus inclusive time of some named functions. */\nvar g = "s0";\nlet lst = x();\nconst g = fact.lst(29);\nvar n = x(84 ? fact.f() : true);\n\n{a: null, b: ["s6", null]} - n;\nfunction y(x, total) {\n  if ((y) => null < "s0" ? "s2" : 34) {\n    g = f(lst(), g(), "s0" < lst);\n    (lst) => (acc) => total < fact(null, null);\n  } else {\n    y();\n  }\n  for (const fact of h(f, null)) {\n    var fact = fact(x.fact(), [] === true + g);\n    const y = h(y(true), total.g());\n  }\n  for (const g of lst < 99) {\n    f(fact(), total.h(), 67 < 1);\n  }\n}\nconst doJob = async (job, mode, from, size, steps) => {\n  const state = states[mode];\n  const { progress } = state;\n  let result = await runBatch(job, mode, from, size, steps, batchTimeoutMs);\n  if (result.crashed && hardStop) return; // ended by hand: not a finding\n  if (result.crashed) {\n    // Which seed did it? Run them one at a time. A seed that dies alone is a bug\n    // to report; if none does, the batch ran out of memory by adding up.\n    log(\n      `${mode} seeds ${from}-${from + size - 1}: ${result.kind} (log: ${result.log}); running them one at a time`\n    );\n    const crashes = [];\n    const alone = { passed: 0, failures: [] };\n    for (let seed = from; seed < from + size && !hardStop; seed++) {\n      const single = await runBatch(job, mode, seed, 1, steps, singleTimeoutMs);\n      if (single.crashed) {\n        crashes.push({ kind: single.kind, seed, steps, mode, log: single.log });\n      } else {\n        alone.passed += single.passed;\n        alone.failures.push(...single.failures);\n      }\n    }\n    if (!crashes.length) {\n      crashes.push({\n        kind: result.kind,\n        seeds: [from, from + size - 1],\n        mode,\n        log: result.log,\n        note: `no single seed does it: the batch of ${size} adds up, so the batch size is halved`,\n      });\n      state.batchSize = Math.max(5, Math.floor(size / 2));\n    }\n    for (const c of crashes) {\n      progress.crashes.push({ ...c, at: new Date().toISOString() });\n      record(mode, { type: "crash", ...c });\n    }\n    log(\n      `  ${crashes.length} crash record(s); ${alone.passed} seeds ran fine on their own`\n    );\n    result = alone;\n\n// a b c\nfunction y(h, fact) {\n  if ((n) => g(null)) {\n    null;\n    f();\n    var fact = [acc * true + 74 === f];\n  } else {\n    var fact = {a: true, b: true} === 74 ? acc : 69 ? total() : null;\n    return lst(lst, null);\n  }\n  total = f();\n  null;\n}\nfor (const g of total(true, 48)) {\n  if ((g) => 72 === g) {\n    92;\n  }\n}\n\n[[null ? "s7" : n, f ? null : 50], acc];\nif ([[x]]) {\n  if (true) {\n    ["s2"];\n    var acc = [];\n    var fact = n;\n  }\n  acc;\n}\nacc([x.y()], [true ? y : true], {a: g(true, null, 38), b: fact()});\nlet x = h.lst(n(null * null, {a: true, b: "s8"}), lst(null, null ? null : "s0"));\nfor (const fact of 80) {\n  function total(acc, total) {\n    n({a: null, b: true}, fact(null, 43, f), 54 - 22) === "s3";\n    n.lst(["s4" === 86, (acc) => 49]);\n  }\n  while (true) {\n    const x = acc;\n    h(true);\n    total = g.fact([]);\n  }\n}\n\nif ([fact()]) {\n  fact = y();\n  total = n(n(6), lst("s4", 66, null), lst);\n  if (n.h(null, acc.x(f, 34))) {\n    n(n) ? n.g() : null;\n    total.g(y(fact(null, 85), (fact) => "s1", "s4"), acc(total(64)));\n    let x = (n) => {a: null, b: x};\n  } else {\n    acc.acc(x(acc.total(), null ? total : n), lst(y, null, 52) * acc(true, true, null));\n    const x = 89;\n  }\n}\nmodule.exports = function gen(lines) {\n  const out = [];\n  for (let i = 0; out.length < lines; i++) out.push(...form(i));\n  return out.join("\\n");\n};\n\n// note\ncontainer.id = "app";\n\nconst editor = CodeMirrorBlocks(\n  container,\n  {\n    collapseAll: false,\n    value: exampleCode,\n  },\n  WeScheme\n);\n\n// for debugging purposes\n\n// a b c\nn((g) => true, fact(null, null), 40) ? x(null) - 8 : {a: fact === true, b: 32 - y};\nfunction f(a, b) { return a * b; }\nf(1, 2);\nif (x) { f(1, 2); } else { g(); }\n\n// note\nfunction fact(n, x) {\n  y = x("s3", acc, true) * true;\n  h(null, x);\n}\nlst.total(total(34 - null, y));\nif (acc(g(null, true))) {\n  lst("s4" ? true : "s6" * "s8");\n  f = x ? 27 ? x : true : "s1";\n  if (x) {\n    fact([] - x(true), 90 + h.fact(null, null), {a: (fact) => fact, b: x.total(68)});\n    acc = y(n(total, 97), x("s5", true, 91), null);\n    let g = [(g) => (n) => 14];\n  }\n}\n// a b c\nfunction n(total, y) {\n  ["s0", (x) => x("s6", "s4"), (n) => true];\n  "s2";\n  var fact = (h) => fact(null, x, null) ? h ? true : g : x("s8", lst, true);\n}\nacc = lst.acc(y.acc(null));\nmodule.exports = [devServerConfig, bundleConfig];\n\n// TODO\nconst flag = (name) => args.includes(`--${name}`);\nconst opt = (name) => {\n  const i = args.indexOf(`--${name}`);\n  return i === -1 ? undefined : args[i + 1];\n};\nn.f() ? acc : h(true, "s1", 63) + (y) => x;\nfor (const y of null ? total : null) {\n  y();\n  if ((f) => "s9" ? "s6" : 40) {\n    var f = acc.n();\n    true;\n  }\n}\nconst lst = x(total, 95, []);\nwhile (n()) {\n  [[]];\n}\nif (true ? fact("s1", null) : [g, "s1", true]) {\n  const h = {a: lst, b: [fact, null] ? acc() : acc ? true : acc};\n}\nfor (const f of 72 * lst) {\n  fact;\n}\nf();\nfor (const h of "s3") {\n  function x(total, f) {\n    return acc();\n  }\n  for (const acc of (x) => null) {\n    const f = 18 * (x) => total(50);\n    const h = total(x());\n  }\n  const acc = fact(lst(73, true < "s8", []), f(51));\n}\n\n// TODO\n[{a: 16, b: true}];\nlet total = 4;\nlet x = 1 + 2;\nf(x, 3);\nwhile (x < 9) { x = x + 1; g(x); }\n\n// TODO\nif ([(n) => 61, x, fact()]) {\n  {a: 41, b: "s6"};\n  while (y(true, (h) => true, null ? 21 : "s9")) {\n    n = 47;\n    const acc = null;\n  }\n}\n\nnull;\nif (lst(total, x(), n())) {\n  g.y(x(true, true, "s5"), x.h()) - g;\n}\ng(null);\ncontainer.id = "app";\n\nconst editor = CodeMirrorBlocks(\n  container,\n  {\n    collapseAll: false,\n    value: exampleCode,\n  },\n  WeScheme\n);\n\n// for debugging purposes\n{a: f(), b: n()};\nif (lst) {\n  while ([x("s2"), null + "s6"]) {\n    const total = [y(acc(h, n, g), h())];\n  }\n  const fact = y * acc();\n  for (const acc of true < lst) {\n    const h = g(69, f((lst) => f, null * 80, f("s5")), (y) => "s7");\n    var x = 18 < 94;\n  }\n} else {\n  x = {a: true, b: f} ? g : true - "s1";\n  const y = h.total(true, (y) => total());\n  null;\n}\n// a comment\nfor (const x of [1, 2, 3]) {\n  total = total + x;\n}\nconsole.log(total, "done");\n// a b c\nlet x = h(fact());\n\nfor (const lst of total(51, true, "s5")) {\n  let fact = ["s0" === acc, (g) => true, {a: true, b: null}] ? null : total(null);\n  n = (g) => y();\n}\n// a b c\nlst();\nfunction g(acc, n) {\n  var total = true;\n  function total(total, y) {\n    return 85;\n    53;\n  }\n  function y(total, total) {\n    return h();\n    x = g + null + h;\n    return x ? "s7" : true ? h.f() : y;\n  }\n}\n\n// TODO\nwhile (null) {\n  function h(n, n) {\n    n.g(x(true, null) - acc("s2", true));\n    "s4";\n  }\n  function n(g, fact) {\n    let acc = "s0";\n  }\n  while ((g) => n.lst()) {\n    (acc) => y();\n    var h = x(x(null) ? "s5" : total(true));\n    var acc = total(fact(h(51, "s8", "s3"), null, true - f), fact(y(), "s3", {a: 84, b: true}), []);\n  }\n}\nconfig.module.rules.push(\n  {\n    test: /\\.rkt$/,\n    type: "asset/source",\n  },\n  {\n    test: /\\.tsx?$/,\n    use: [\n      {\n        loader: "ts-loader",\n        options: {\n          // Point directly to your custom tsconfig that excludes tests\n          configFile: path.resolve(__dirname, "../tsconfig.build.json"),\n        },\n      },\n    ],\n    exclude: /node_modules/,\n  }\n);\n\n\nconst {\n  getWebpackBundleConfig,\n} = require("@bootstrapworld/cmb-toolkit/lib/webpack");\n\n// dist/codemirror-blocks-min.js: the editor, with no language, for a page that\n// loads it with a <script> tag (a language is another file: see wescheme, ...)\n// TODO\n',
    steps: [
      {
        op: "collapseAllThen",
        on: true,
        a: 0.1549821828957647,
        text: "1 2",
        accept: true,
      },
      {
        op: "key",
        key: "End",
        a: 0.5391628111246973,
      },
    ],
    motion: "reduced",
  })
);

it(
  "soak seed 10596: a document with a parse error is not held to a fresh parse's blocks (Lezer's incremental parse recovers from an error differently)",
  replay({
    engine: "jsdom",
    seed: 10596,
    language: "python",
    code: 'if x:\n    f(1)\nelif y:\n    g()\nelse:\n    h()\n[1, 2]\n# TODO\ny()\nlambda total: [{None: 72}]\nif True == None:\n    x = None\n    lambda x: {[None]: g("s1", lst)}\n    if acc(acc):\n        fact = ["s5", {total(None, True): True}, h(lst())]\n        True\n\n# TODO\ntotal.x()\nfor n in ["s7", True, True]:\n    def f(total, x):\n        35\n# TODO\nif True:\n    fact = "s2"\n    while 6:\n        g = []\nwhile fact(x(True, None, True), lst(), lambda y: None):\n    y()\n    g(lambda total: f(None, "s9"), 10 < n(lst), True)\n{True - None * h: 20}\n\ndef remoteref(obj):\n    oid = id(obj)\n    objecttable[oid] = obj\n    return RemoteProxy(oid)\n\n\nTrue\nlst = []\n# TODO\ny(g(), "s3")\n# TODO\nlambda g: lambda g: total()\nNone\n\nh = [True - lambda g: n, fact.h(34) - f]\nn(g())\n\nn = f\ny = total.total(None + "s5") - None\nif g.g():\n    [f * True, lambda f: 95] - "s4"\ndef lst(fact, n):\n    while 20:\n        g = h(acc([total, 44, lst], 79 == 17), n(), 88 + h("s0", h))\n        lambda acc: fact("s2", None) * 19\n        lst = {{f: x(None, fact)}: g}\n    fact = 35\ndef h(total, f):\n    y = h.total(None)\n    if n.lst(None + "s2", h < "s0"):\n        acc(28)\n        True\n        return g(True + 14, "s1", 25 * lst)\n    else:\n        "s1"\n        return f(None) < None - None\n        return acc.total("s1", lst(None, acc, 2))\n    n = [total]\nn = None\nNone\nif total(None * lst):\n    for f in acc:\n        g = "s1"\n        g = [21, lst(h.acc())]\n    if fact(total.g(29, "s3")):\n        lambda lst: x.total()\n        acc = True\n    else:\n        x = "s1"\n        acc = None\n        g = None * None == None + fact()\nelse:\n    True\n    while [None, lambda n: "s9", True]:\n        y = True\n        acc = 91\n        [acc(y, True), lambda n: g] + "s4"\ndef lst(h, lst):\n    x = x\n    total.g("s7")\nx = []\nlambda f: [{None: n}]\nfact(f(17))\n# a b c\n"s8"\ntotal()\n# a b c\nfact(70)\nNone\n# a b c\nwhile None == lst:\n    if "s7":\n        h = lambda x: total\nif 75:\n    g(lst(h.n(None), {None: 34}))\nwhile g():\n    if None:\n        f = total\n    f = y("s4")\n    while "s2":\n        n = h\n        acc = lambda h: x.total()\n        f = n(acc(90 - None))\n# TODO\nn = fact(y(), [lambda n: True], h)\nf = lambda lst: g(True, True)\n\nh = "s3"\n\n# a b c\n{x(): True}\n\nif f("s9", y, g) + None < None:\n    x = f.lst(y(), h())\nelse:\n    def acc(lst, f):\n        n = lambda lst: []\n        return h.x({"s8": 74})\n        n = True\n    fact = 73\n\nwhile lambda lst: {True: True}:\n    def total(h, lst):\n        return [None, n(n, f, fact)]\n        return g(None, lambda g: "s3")\n    lambda total: {y + True: lst.total(True)}\nlst\nwhile lambda x: total(None, lst):\n    lambda lst: "s7" * "s4" * total\n    n = lambda f: lambda fact: True + 88\n    None\nwhile "s2":\n    n(g(), {lambda acc: "s5": lst()})\nx = lst()\ndef acc(lst, g):\n    f = [lst(n, True, None), lst(True, None, f) < n]\n    while None:\n        f = [46, lambda acc: g(34, 73, None)]\nTrue\nx = {y({n: "s8"}, h("s7")): lambda fact: "s3" - fact}\n[x + lst < acc()]\nclass A:\n    def m(self):\n        return 1\nA().m()\ng.h(19)\nacc = y(y())\nlst = y({lambda g: h: "s5"}, None, n(None, None) < 2 + True)\n\ng = 59\nif True:\n    if lambda x: "s8" < True:\n        n = lambda fact: None\n        y = []\nelse:\n    [lambda g: [None]]\n    fact = True\n\nacc = []\nif []:\n    y = lambda h: y\nelse:\n    for total in fact(x, "s0", lst):\n        x(n(lambda acc: y), None, lambda acc: lambda g: n)\n    g = g(lambda x: acc(66), "s5")\n    {acc("s0", True) < x.n(33): lambda fact: [True, 59, "s5"]}\n# TODO\n[[], "s9", g()]\nacc([], True * [True, "s5"], None)\n# note\nlst = n.acc(total.y(), lambda total: True)\nwhile total(lst("s5"), x(3)):\n    if g("s0"):\n        lst = {h(): acc}\n        "s5"\n# note\n64\nlst = lst\nfact(n([79, 19]))\n# note\nwhile h(None * None, 16, lst(84)):\n    while True:\n        fact = lambda total: h(h(f), fact, y())\n        lst = g(None, lambda y: lambda lst: "s8")\n        y = h("s5")\nwhile x():\n    for lst in []:\n        "s0" + 12 == [True] == f(f, None)\n        acc = "s3"\n        lambda y: "s2"\n    y = h(None, lst(y, "s7", 54), True) + [f(23), acc]\n# a b c\n[h, n(h("s7"), f(True, lst))]\n# note\ndef total(acc, f):\n    True\n    acc = lambda y: acc\n\n# a b c\nn = 23\nn(h.n(90), "s6" == n(True), True + acc())\nh\nfor h in None:\n    while fact("s0", None) + acc + acc:\n        h = x(x.x(lambda y: g))\n        h = None\n        acc = {lambda acc: "s3" * None == "s4": lst}\n\n\ntotal = None\n"s2"\n{h: True}\ng = [g(n("s1", n), {"s6": None}, {"s4": None})]\n',
    steps: [
      {
        op: "multiSelect",
        a: 0.8206275752745569,
        n: 4,
        then: "cutPaste",
        b: 0.18233666336163878,
      },
    ],
    motion: "reduced",
  })
);

it(
  "soak seed 10569: a comment next to a block that is drawn, outside the drawn part of a long document, still marks the block after undo and redo",
  replay({
    engine: "jsdom",
    seed: 10569,
    language: "javascript",
    code: 'null ? fact("s3", null) : (acc) => null ? h() : fact(40, null, true) ? ["s2", null] : (h) => true;\nfunction lst(n, acc) {\n  f;\n  (total) => total(g("s3", "s5", null));\n}\nfunction f(total, n) {\n  while (lst("s3" - "s9")) {\n    const acc = h(null, null) - {a: lst, b: true} * true;\n    const g = acc;\n    total();\n  }\n  function g(lst, lst) {\n    return (x) => true - h(true, true);\n  }\n  const fact = [56];\n}\nacc();\n// a b c\nfunction f(g, f) {\n  const g = h;\n  if (acc()) {\n    return "s8";\n    x(acc.acc(total(true, n, null), null), y(true, "s8") - n(null), x(["s2", y]));\n    total() ? f([null, f], lst(true, true), 87 - true) : n(n(true, 14, n), [null, null, 5]);\n  } else {\n    return acc(acc(lst, fact, "s1"));\n    return 58;\n  }\n}\ntrue;\n// note\n["s5", f - null, x(true * null, f("s3", 77))];\n\n// a b c\nconst x = null;\ny();\nwhile (fact(acc(true, null))) {\n  while ({a: true, b: y ? h : f}) {\n    y(null);\n    const total = n;\n  }\n  true * x.n((g) => true);\n  true;\n}\nvar y = total();\nx = [];\n[];\n\n(x) => "s3";\nif (f(x())) {\n  acc = x;\n  let fact = null;\n} else {\n  fact = y(true);\n  while (h) {\n    [y((g) => true, 47 - 49), [], acc(true ? 84 : null)];\n  }\n  if (g(h.f(), (h) => 42)) {\n    var total = "s6";\n  } else {\n    y(lst(null));\n  }\n}\n// a b c\nconst f = true;\nconst g = g();\nfor (const n of 74) {\n  g = n(true, true, 9) ? null - null : "s0" ? 72 : "s9";\n  let x = acc;\n}\ny = (g) => "s9";\nnull ? fact ? true : null < {a: null, b: f} : {a: 24, b: true};\n// TODO\nif (f(fact + true, fact)) {\n  let h = total;\n  while ("s2") {\n    const n = {a: {a: true ? null : g, b: x.fact()}, b: null};\n    var g = null;\n    var x = "s6" ? g() : {a: x(f, "s2"), b: n(null, true)};\n  }\n}\n\nwhile (true) {\n  var lst = null;\n  for (const total of "s0") {\n    var total = y(lst.g(47, null) - n(true), [true, "s8"] ? fact(true, 23) : 80, x);\n  }\n  if (88) {\n    f(f(), y, acc(y(), f.x()));\n  } else {\n    let h = total;\n    var total = null;\n  }\n}\nh;\n// TODO\nwhile (fact(null, f) + true) {\n  while (null - null === y ? 51 : null) {\n    const f = 50;\n    let acc = lst(86 ? null : "s9" ? true ? 76 : null : fact);\n  }\n  if (total(null, (n) => 69)) {\n    const f = [true];\n    h = {a: "s9", b: true} * true ? true : "s7";\n    var f = fact({a: ["s1", null], b: x}, h(g(47, 67, 8), y(8, null, true)), (x) => 67 ? "s2" : "s0");\n  }\n}\n\nfunction f(a, b) { return a * b; }\nf(1, 2);\nif (x) { f(1, 2); } else { g(); }\nconst at = process.argv.indexOf("--port");\nconst port = at >= 0 ? Number(process.argv[at + 1]) : 8080;\nconst types = {\n  ".html": "text/html",\n  ".js": "text/javascript",\n  ".css": "text/css",\n  ".json": "application/json",\n  ".map": "application/json",\n  ".rkt": "text/plain",\n};\n\n// a comment\nfor (const x of [1, 2, 3]) {\n  total = total + x;\n}\nconsole.log(total, "done");\n\na.b(c);\n[1, 2, 3];\nlet y = 5;\n// TODO\nconst at = process.argv.indexOf("--port");\nconst port = at >= 0 ? Number(process.argv[at + 1]) : 8080;\nconst types = {\n  ".html": "text/html",\n  ".js": "text/javascript",\n  ".css": "text/css",\n  ".json": "application/json",\n  ".map": "application/json",\n  ".rkt": "text/plain",\n};\n\nh.fact(true, null === true) + y(g ? true : fact, true * n, null);\nlst();\nif (f(f(), y(null, "s4"), "s9")) {\n  if (x(g.acc("s7", 77), {a: 59, b: fact})) {\n    const total = [];\n    fact;\n    var lst = fact(["s1", true], total.x(24)) ? null : "s0";\n  }\n  28 + [null, null] ? y({a: true, b: true}, 71, lst(null)) : 89;\n  const n = fact(true ? 34 : f, [true], "s6") ? h() : y(lst) === total(true, g);\n}\nvar lst = acc(h, n, n(68)) ? 42 === "s0" + acc : x(null, null) - "s4" * null;\n\n// a b c\nif (true) {\n  var lst = h;\n  for (const f of null) {\n    fact(acc.total(63, h(true)));\n  }\n  while (36) {\n    const total = fact < [true, "s9", true] + "s2" + x(true, 28, true);\n    let y = "s5";\n  }\n}\n// a b c\n82;\nfunction f(a, b) { return a * b; }\nf(1, 2);\nif (x) { f(1, 2); } else { g(); }\n// TODO\nwhile (fact.x(y(), (y) => f)) {\n  {a: f("s4", true) ? (y) => "s4" : f ? null : x, b: y};\n  if (acc((x) => null, 75, y(total))) {\n    const lst = null + null === 78 + g.lst();\n    const y = x(n.total(true, y(true, "s7", 65)));\n  } else {\n    let x = null;\n    const total = 73;\n    x(n(n(null)), {a: x(null, 70, "s5"), b: h}, (y) => acc());\n  }\n}\nfact(x.acc(n("s9", true, 31), x("s3", 74, lst)));\n// note\nwhile (fact({a: "s3", b: true}, 65)) {\n  let x = acc.n(f(g)) + [fact];\n  var f = 10 ? null - 53 : fact(acc(h, "s4"));\n}\nf = [total(59)];\nlet x = h;\n// a b c\na.b(c);\n[1, 2, 3];\nlet y = 5;\nwhile (g.x(f("s5", "s2"), n("s3"))) {\n  true;\n  (f) => lst();\n}\nacc = null;\nvar h = {a: lst, b: total()} < "s7";\n\nconst g = [{a: h(fact, "s2", true), b: lst(3, "s5", "s8")}];\nconst fact = total;\nfor (const x of 64) {\n  lst((x) => 67);\n}\n\ng = fact(fact(true), null + null);\n\nmodule.exports = require("../codemirror-blocks/.babelrc.js");\n\n(g) => null + null ? acc(true, null, null) : (fact) => null;\nif (y) {\n  true;\n  total = fact(fact(null, true), x);\n} else {\n  let n = fact();\n  const n = f(x);\n}\n// TODO\nif (h.total() ? h(true, 28, null) : {a: null, b: 26}) {\n  null;\n}\nif ((f) => total("s7", 2, "s4")) {\n  while ([true * y, null === 16, 3 ? y : null]) {\n    const lst = g(35, fact, fact("s5") + true);\n    true;\n    x = n(null ? f : null, [null], h);\n  }\n}\ntrue;\nif (g.n(y.n(n, 57))) {\n  while (h) {\n    let fact = "s2";\n  }\n  for (const y of true) {\n    n(y(lst("s0"), true), n.g(), [true ? true : null, "s2" ? h : true]);\n  }\n} else {\n  true;\n}\n// TODO\n50 + fact < "s0" - h.fact();\nf("s3");\nf(true + "s9" + null, h([acc], null));\n\n',
    steps: [
      {
        op: "setComment",
        a: 0.5381187163293362,
        text: "TODO: fix",
      },
    ],
    motion: "reduced",
  })
);
it(
  "seed 25338: a block removed from a list whose recovered blocks are out of order (a text that does not parse) does not make a change that ends before it starts",
  replay({
    engine: "jsdom",
    seed: 25338,
    language: "python",
    code: "def _format_pipe(fd):\n    if fd == subprocess.PIPE:\n        return '<pipe>'\n    elif fd == subprocess.STDOUT:\n        return '<stdout>'\n    else:\n        return repr(fd)\n\n\n",
    steps: [
      {
        op: "multiSelect",
        a: 0.2867485862225294,
        n: 2,
        then: "cutPaste",
        b: 0.8163717177230865,
      },
      {
        op: "pasteText",
        a: 0.07092454773373902,
        text: "1",
        before: false,
      },
      {
        op: "insertTemplate",
        t: 0.7347870701923966,
        a: 0.19509052205830812,
      },
      {
        op: "insertText",
        a: 0.17380753438919783,
        b: 0.48145601782016456,
        text: "[1, 2]",
      },
      {
        op: "textEdit",
        a: 0.45606922870501876,
        len: 2,
        w: "f(",
      },
      {
        op: "insertText",
        a: 0.8378749657422304,
        b: 0.7708620433695614,
        text: '"s"',
      },
      {
        op: "undoRun",
        n: 5,
        redo: false,
      },
      {
        op: "replaceText",
        a: 0.09540216205641627,
        text: '"s"',
      },
      {
        op: "undo",
      },
      {
        op: "textEdit",
        a: 0.2447069357149303,
        len: 3,
        w: "lambda",
      },
      {
        op: "collapseBurst",
        a: 0.21199007472023368,
        n: 5,
        on: true,
      },
      {
        op: "multiSelect",
        a: 0.5664089899510145,
        n: 3,
        then: "cutPaste",
        b: 0.44846663996577263,
      },
      {
        op: "removeNode",
        a: 0.6697500410955399,
        b: 0.569190019974485,
      },
    ],
    motion: "full",
  })
);
it(
  "seed 48326: the replaceDoc step sets the selection (CodeMirror maps a selection inside the replaced text to a range that ends before it starts, and its own Delete throws: not the editor's)",
  replay({
    engine: "jsdom",
    seed: 48326,
    language: "python",
    code: 'def __dict_replace(s, d):\n    """Replace substrings of a string using a dictionary."""\n    for key, value in d.items():\n        s = s.replace(key, value)\n    return s\n\n',
    steps: [
      {
        op: "collapseAllThen",
        on: false,
        a: 0.11496339668519795,
        text: "y2",
        accept: false,
      },
      {
        op: "brokenText",
        a: 0.22915910300798714,
        w: "  stray",
        nl: false,
        back: true,
      },
      {
        op: "key",
        key: "Shift+ArrowRight",
        a: 0.7951876241713762,
      },
      {
        op: "replaceDoc",
        text: '# a comment\ntotal = 0\nfor x in [1, 2, 3]:\n    total = total + x\nprint(total, "done")\n',
      },
      {
        op: "key",
        key: "Delete",
        a: 0.40757811814546585,
      },
    ],
    motion: "reduced",
  })
);
it(
  "seed 21837: a text mended after a parse error is read again from nothing (an incremental parse from the error's recovery left a Python body going on past its dedent)",
  replay({
    engine: "jsdom",
    seed: 21837,
    language: "python",
    code: 'from _collections_abc import *\nfrom _collections_abc import __all__\n\n# a comment\ntotal = 0\nfor x in [1, 2, 3]:\n    total = total + x\nprint(total, "done")\n\ndef __dict_replace(s, d):\n    """Replace substrings of a string using a dictionary."""\n    for key, value in d.items():\n        s = s.replace(key, value)\n    return s\n\n# TODO\ntotal = 88 == {acc: True}\n"s3"\nif None:\n    f()\n    [lst(["s5", "s1", None]), acc]\nelse:\n    [[]] + (lambda x: [29, 44])\n    acc = 20\n\ndef fact(fact, g):\n    None\n    f = y(x(), [lambda n: None])\nlambda h: fact.g(75, True * 75)\nfact = y.acc(42)\nf = y(f.total(), acc("s7", fact()), h.lst())\n10 - None * h(lambda fact: x, h)\n\nwhile fact:\n    g = x()\n    h = lambda h: f.total()\n    {g.n(lambda fact: None): lst(None)}\nNone - None\n# note\nacc(lst, lambda fact: n("s1", None), h(87, acc, total) < fact)\nwhile n():\n    n.total()\n    "s6"\n# a b c\nx == [] * n("s9", True)\nn(None, 16)\n# TODO\nNone\nencoding_table = codecs.charmap_build(decoding_table)\n\n(lambda acc: lambda h: 1) < []\n{x * 0 < {77: True}: n + {None: 45}}\n\nwhile "s6":\n    acc = lambda g: f()\n    h = lambda n: g(True, total(x, "s7"))\n    lst = n([], total(fact(True, acc)))\n26 < 49\n\n54\n\n# TODO\n[h(lst(y, 36), "s5"), n - (lambda f: "s8")]\n# note\nfor g in [fact, 3]:\n    h = (lambda acc: 38) * y(12, n(81, True, None), lambda f: None)\nif "s5" + None * fact.x():\n    for acc in f(45, g):\n        acc = [h.y(29), f()]\n    for lst in x - None:\n        fact = lst + None\nMAXFDS_TO_SEND = 256\nUNSIGNED_STRUCT = struct.Struct(\'Q\')     # large enough for pid_t\n\n#\n# Forkserver class\n#\n\nh = h\n\ndef f(a, b):\n    y = a\n    return y\nf(1, 2)\n\nlambda g: f(lambda total: "s6")\n\n# a b c\nfact(26 == [y, True])\n# a b c\nwhile h(n(n, None), "s1", 78):\n    y = y()\n    if (lambda f: x()):\n        [] - True\n    "s8"\n# a b c\nh = h.total(None, total(x, ["s0", "s7", None]))\nacc([], x(64))\n\ndef y(n, g):\n    g("s1", []) == total(lst(31), "s3", [61])\n    if total():\n        h = acc < f(None, h == True, lambda h: True)\n        [x(None + "s5")]\n    else:\n        n = lambda acc: lambda x: f(68, True)\n        lambda n: {fact.n(True, 56): n.lst()}\n        return lst(True == "s8", total("s5", None, 76))\n    if fact:\n        return h(None, "s4", None)\n        {"s7": {n(): True - None}}\n        return g.f(acc.x(), True + None)\ndef f(a, b):\n    y = a\n    return y\nf(1, 2)\n{{None: 20}: n(fact - None, {g: g})}\n[]\nif {x.lst(): "s8"}:\n    total = acc.fact(lst(acc.fact(None, None)), [])\nwhile y(lst):\n    if lst(h(None), 54, 83):\n        lst = y(total)\n    else:\n        y = {g(lst("s6"), {True: None}): h(f)}\n        acc = total()\n    lambda x: h(None, 61) == [None]\ndef remoteref(obj):\n    oid = id(obj)\n    objecttable[oid] = obj\n    return RemoteProxy(oid)\n\n\nif [None, 78] - g(True, 27):\n    g = [18]\n    fact\nelse:\n    def x(lst, lst):\n        return acc()\n        g(None, 14, {{fact: 34}: lst(None)})\ndef x(f, acc):\n    lst = True\n\nfrom turtle import Shape, Turtle, mainloop, Vec2D as Vec\n\nG = 8\n\nwhile [None * x, lst("s3", None)]:\n    True\n    for f in True:\n        1\n    while (lambda total: 60):\n        g\nh.x("s7", {93 * 36: n()})\nf(True)\n# TODO\nfor total in 60:\n    y(total(True, acc()), lambda lst: None, "s9")\n    def lst(x, fact):\n        return "s2"\n        lambda x: lambda y: 13 == True\n    {lst(None, True, n): 9 + "s5"} == "s2"\n# TODO\nif acc:\n    while x():\n        fact = fact(acc(True, acc, True)) < g()\n        x(56, (lambda x: True) * 77)\n\n[y("s3" == "s0")]\nif x:\n    f(1)\nelif y:\n    g()\nelse:\n    h()\n[1, 2]\n# a b c\nn = f(h(), fact([], x()))\nwhile {f(True): []}:\n    g\n    x\n    def total(f, f):\n        acc = h\n"s5"\nacc = ["s2", {30: 44} + None]\n# TODO\nx = x(x)\n{True: fact({None: True})}\nif h.g(None):\n    def x(f, h):\n        return {y(True): 27 - True}\n        x = None\n        return lambda fact: 81\n# a b c\nn = g(g(g(96, True)), {x(True, True): y()}, x(x, n(56, "s1"), lst))\n\nfor acc in (lambda fact: None):\n    fact(x(g(), "s8"), n("s8" - "s4", None), n("s8"))\n    f = {None: fact}\n    total = "s7"\ntotal = {fact(None < 68, True, 1): [True]}\n# note\nx = None\ny\n# note\nf()\n\n# note\nwhile g.lst("s2" < None, g.f(None, None)):\n    y(True, [91, True, True] * x.n("s7"))\n    if n():\n        lst = f(g({True: True}, fact(45, None, lst), "s6"))\n        n = {None == "s8": lambda f: None} + lst.x(y(True))\n        x = h.n(fact, n(None)) + "s3"\n    if g.f(None):\n        n = lst(43 - None * lst.total(), fact(h(True), {72: None}), n(lambda n: True, y(n, True, None), True))\n        [acc, f.fact(), lambda lst: {True: None}]\n        None\n"s7"\n\ng = x\nfact = f.x(g(None + 79), True)\n# note\nwhile total():\n    acc = 30\nif "s0":\n    f.lst(lambda f: total == None, y())\nNone\ng = 17\ndef y(f, fact):\n    f = y(lambda total: fact(), True)\n    if 16:\n        fact(None < "s6", [y(True, None, True)])\n        return {True: True} * (lambda total: "s5")\n        return acc.fact(lambda n: None)\n    lst = g(fact.y({"s9": None}, ["s6"]), acc.x([], []))\n# note\ng({None: "s7"} + n(True, True))\nfor y in {None: x}:\n    60 * (lambda fact: g)\n    for total in h(None):\n        lst = x.n(64, lst(True, None, f))\n    for h in x():\n        total = None\n        None\n        y = 91\nwhile lst():\n    for h in None * 84:\n        h = (lambda fact: [total, acc]) - True\n        x(g("s3") * True * None, lst(), fact(True) * (lambda y: 79))\n        x = acc(51, None < total + acc(True, n), y(h))\n\nimport hashlib\n\nwebbrowser.open("https://xkcd.com/353/")\n\nwhile [76]:\n    [True - True]\n    def y(x, fact):\n        return n\n        return 70\n# TODO\nfact = True\nacc(n(lst("s1"), fact()), n)\n\nwhile y([50, True], True):\n    f = 44 == (lambda h: True) + y\n    acc(total(lst, 83), True, [True, True, True]) * (lambda acc: n == True)\nlst({["s6", "s3"]: n()}, acc)\nlambda acc: lambda total: lambda n: 7\nlst = fact(n(fact(13, fact)), [], g(True < "s9", acc.fact(True, lst)))\n\n_invalid_codepoints = {\n    # 0x0001 to 0x0008\n    0x1, 0x2, 0x3, 0x4, 0x5, 0x6, 0x7, 0x8,\n    # 0x000E to 0x001F\n    0xe, 0xf, 0x10, 0x11, 0x12, 0x13, 0x14, 0x15, 0x16, 0x17, 0x18, 0x19,\n    0x1a, 0x1b, 0x1c, 0x1d, 0x1e, 0x1f,\n    # 0x007F to 0x009F\n    0x7f, 0x80, 0x81, 0x82, 0x83, 0x84, 0x85, 0x86, 0x87, 0x88, 0x89, 0x8a,\n    0x8b, 0x8c, 0x8d, 0x8e, 0x8f, 0x90, 0x91, 0x92, 0x93, 0x94, 0x95, 0x96,\n    0x97, 0x98, 0x99, 0x9a, 0x9b, 0x9c, 0x9d, 0x9e, 0x9f,\n    # 0xFDD0 to 0xFDEF\n    0xfdd0, 0xfdd1, 0xfdd2, 0xfdd3, 0xfdd4, 0xfdd5, 0xfdd6, 0xfdd7, 0xfdd8,\n    0xfdd9, 0xfdda, 0xfddb, 0xfddc, 0xfddd, 0xfdde, 0xfddf, 0xfde0, 0xfde1,\n    0xfde2, 0xfde3, 0xfde4, 0xfde5, 0xfde6, 0xfde7, 0xfde8, 0xfde9, 0xfdea,\n    0xfdeb, 0xfdec, 0xfded, 0xfdee, 0xfdef,\n    # others\n    0xb, 0xfffe, 0xffff, 0x1fffe, 0x1ffff, 0x2fffe, 0x2ffff, 0x3fffe, 0x3ffff,\n    0x4fffe, 0x4ffff, 0x5fffe, 0x5ffff, 0x6fffe, 0x6ffff, 0x7fffe, 0x7ffff,\n    0x8fffe, 0x8ffff, 0x9fffe, 0x9ffff, 0xafffe, 0xaffff, 0xbfffe, 0xbffff,\n    0xcfffe, 0xcffff, 0xdfffe, 0xdffff, 0xefffe, 0xeffff, 0xffffe, 0xfffff,\n    0x10fffe, 0x10ffff\n}\n\n\nif (lambda f: 42 + lst):\n    lambda y: total(lambda g: None, y.x(True), y(True, x))\n    if (lambda fact: None):\n        h = lst(y, total(30, "s8") == x(), True)\ng = "s2" * (lambda n: g.x(True, None))\n\nlst = lambda total: [acc("s2", "s7", 84)]\nif [["s6", None, "s7"]]:\n    h = fact.acc([y]) == f(y("s5", fact), h(), h)\nelse:\n    lambda n: total\n    fact = []\n    h(n.g(x("s3", None), ["s7"]), x(True, 68) - ["s8", None], None == {True: acc})\n\ny = "s8" + True < None - True\nfor y in "s7":\n    lst = "s9"\ntotal = g(fact(None, 85) + 70 * "s4")\n"""Find modules used by a script, using introspection."""\n\nimport dis\nimport importlib._bootstrap_external\nif x:\n    f(1)\nelif y:\n    g()\nelse:\n    h()\n[1, 2]\n\n65\n\ny\nn = 99\n\nf(h(x, fact, 96), f.g(95)) < None\nfor g in g(g):\n    for n in acc.h():\n        n = "s4"\n    lambda n: x.acc()\n    g\ny = g(fact - y == acc(), 8, x.g(True < True))\nif None:\n    if f:\n        g({(lambda fact: None): y()}, acc)\n    else:\n        total = lst({True: h}) * y\n        h = None + {acc: "s3"} + (lambda lst: 36 == True)\nelse:\n    h.n(lst() * x("s6", 81, True), f.total(lst(16), y(acc, True, lst)))\n    fact = y(lambda n: f(), "s9")\n    while f(lambda fact: True, "s6"):\n        total = y({None: None} * "s7", lambda lst: f, lambda h: None)\n        f = None\n        f = []\ng = acc()\nlst = ["s3", n()]\n# TODO\nNone == True * [True, 71]\n# note\nif [lambda g: "s9"]:\n    n = y()\nelse:\n    x = g()\nfor h in None:\n    if fact(total(), lambda x: True):\n        x = g() * f("s1", total + 79)\n        x(71)\n    for acc in n(acc):\n        x = fact(39, 63)\n        fact = g() == [total(fact, 9, 59)]\n        h = n(lambda total: [None, total, None], x({77: "s1"}, None, 52), lst(n(True, "s9", True), "s9", acc(77, "s4")))\n    g = f.h()\n\nlst = n("s4", lambda n: n("s3"))\n\n# TODO\nwhile (lambda y: f) < total:\n    total(n(lambda total: "s9", x(lst, "s3")), 5 * "s7")\n64 < y\n\nwhile y:\n    if g.total():\n        f = g(f.h(), [lst(), {"s9": acc}, [85, "s3", "s2"]])\n    [None < "s3", n(None)] * (lambda fact: "s5" - 59)\n    acc = h < "s8"\n# note\nclass A:\n    def m(self):\n        return 1\nA().m()\nif {(lambda n: "s7"): []}:\n    if "s9":\n        lambda fact: "s7"\n        total = [acc, x(y(), acc < total), lst("s5")]\n    else:\n        lambda fact: 21\n        (lambda lst: [True, None, "s1"]) < True\n        "s9" + {x: lambda y: "s3"}\n    x = []\n    n = y.y(16, lst.x())\nif None:\n    acc = None\n    if fact(x < None, {None: 43}, None):\n        lst()\n        y\n        x()\n\nif None:\n    fact = True\n    if x(lambda lst: True, h.acc(None, None), h):\n        lambda g: True\n        f = y\n    else:\n        g = fact("s9", y([], total))\n        None\n        fact("s9", [f(49), None, h], total(total()))\n    lambda g: [lst(79), None * 66]\n\ny.n((lambda total: 22) - f(51, n))\n# TODO\nif True:\n    while []:\n        fact = None\n# TODO\nif [51]:\n    acc = h({fact(None): None == "s1"})\nelse:\n    f.h(True, f(lambda x: None, total, {"s8": 13}))\n# TODO\n{True: y(None)} - fact("s0" * lst)\ndef fact(g, fact):\n    return {f(True, 90, True): [g]}\nif x:\n    f(1)\nelif y:\n    g()\nelse:\n    h()\n[1, 2]\n# a comment\ntotal = 0\nfor x in [1, 2, 3]:\n    total = total + x\nprint(total, "done")\nclass IncrementalDecoder(codecs.IncrementalDecoder):\n    def decode(self, input, final=False):\n        return codecs.charmap_decode(input,self.errors,decoding_table)[0]\n\ndef _format_pipe(fd):\n    if fd == subprocess.PIPE:\n        return \'<pipe>\'\n    elif fd == subprocess.STDOUT:\n        return \'<stdout>\'\n    else:\n        return repr(fd)\n\n\n# note\nwhile (lambda y: h(63, None)):\n    while lst():\n        n = (lambda fact: {"s5": "s8"}) + lst(lst(None), lst)\n    h = g(total.x(81 == True), [])\n# a b c\nwhile (lambda lst: None):\n    def lst(g, acc):\n        acc.total((lambda y: None) < [True, total, "s0"], 3)\n        return {total(True, fact, True): fact(2, "s0")}\n        return lambda total: "s6"\n    for h in "s6":\n        h = lst.n("s2", lst)\n        n = None\n        fact = fact([True, None] * total.h(y), total(x()))\ndef f(a, b):\n    y = a\n    return y\nf(1, 2)\nacc.g()\nNone\n# a b c\ndef g(f, acc):\n    while 61:\n        n = "s6"\n        return 57\n        return fact(n("s2"))\n[None, h.h(fact(None), "s8"), total(lambda g: "s2")]\ntotal = True\ng = total([], (lambda f: 89) - y())\ndef lst(total, fact):\n    def x(fact, f):\n        n = True\n        g = fact(True - acc, acc(True, 32)) + f(True)\n        {63: None}\n    def g(h, y):\n        return "s7"\n\ndef fixb2context(root):\n    \'\'\'Removed bad AquaTk Button-2 (right) and Paste bindings.\n\n    They prevent context menu access and seem to be gone in AquaTk8.6.\n    See issue #24801.\n    \'\'\'\n    root.unbind_class(\'Text\', \'<B2>\')\n    root.unbind_class(\'Text\', \'<B2-Motion>\')\n    root.unbind_class(\'Text\', \'<<PasteSelection>>\')\n\nNone == f(n(None), "s6" == None, fact("s9"))\nif {91: g(None, "s9")}:\n    while (lambda f: 22):\n        total = 98\n        n = [acc(24, [True, True, "s3"]), acc(x(None))]\n    def y(x, f):\n        fact = None + h(59)\n        fact = acc.h(82, True) * 2 < True\n        total = [lambda x: x(None, "s1"), n.h("s6" * True), lst(lst, True) < acc("s8", "s5", True)]\ndef http2time(text):\n    """Returns time in seconds since epoch of time represented by a string.\n\n    Return value is an integer.\n\n    None is returned if the format of str is unrecognized, the time is outside\n    the representable range, or the timezone string is not recognized.  If the\n    string contains no timezone, UTC is assumed.\n\n    The timezone in the string may be numerical (like "-0800" or "+0100") or a\n    string timezone (like "UTC", "GMT", "BST" or "EST").  Currently, only the\n    timezone strings equivalent to UTC (zero offset) are known to the function.\n\n    The function loosely parses the following formats:\n\n    Wed, 09 Feb 1994 22:23:32 GMT       -- HTTP format\n    Tuesday, 08-Feb-94 14:15:29 GMT     -- old rfc850 HTTP format\n    Tuesday, 08-Feb-1994 14:15:29 GMT   -- broken rfc850 HTTP format\n    09 Feb 1994 22:23:32 GMT            -- HTTP format (no weekday)\n    08-Feb-94 14:15:29 GMT              -- rfc850 format (no weekday)\n    08-Feb-1994 14:15:29 GMT            -- broken rfc850 format (no weekday)\n\n    The parser ignores leading and trailing whitespace.  The time may be\n    absent.\n\n    If the year is given with only 2 digits, the function will select the\n    century that makes the year closest to the current date.\n\n    """\n    # fast exit for strictly conforming string\n    m = STRICT_DATE_RE.search(text)\n    if m:\n        g = m.groups()\n        mon = MONTHS_LOWER.index(g[1].lower()) + 1\n        tt = (int(g[2]), mon, int(g[0]),\n              int(g[3]), int(g[4]), float(g[5]))\n        return _timegm(tt)\n\n    # No, we need some messy parsing...\n\nacc.n(None)\n\nacc = n.f(True) < acc.x()\n# TODO\nTrue\n# note\nf([])\n# note\ntotal = acc(n.acc())\nNone < [66, None, acc] - acc(lambda x: True)\n',
    steps: [
      {
        op: "pasteText",
        a: 0.7787982316222042,
        text: "{1: 2}",
        before: true,
      },
      {
        op: "undo",
      },
    ],
    motion: "reduced",
  })
);
it(
  "seed 193771: the check lets the editor's own parse differ from a fresh one in where Lezer puts a comment (a statement that ends without a semicolon)",
  replay({
    engine: "jsdom",
    seed: 193771,
    language: "javascript",
    code: 'y = fact.x();\nconst total = x;\ntotal = (acc) => true;\nvar h = n(null, "s5");\nlst({a: {a: true, b: "s0"}, b: g(null)}, null, h());\nfact;\nwhile (f()) {\n  ({a: f(), b: total(f.x())});\n  var total = "s9";\n  while (null ? lst(true, true, null) : "s0" === "s2") {\n    var y = 89;\n    null;\n    const x = null;\n  }\n}\n\n// a b c\ny.total() ? fact(fact.g(acc), total, fact("s4", lst)) : g(h.h(84), f(null, acc), 4 ? "s2" : lst);\nmodule.exports = [devServerConfig, bundleConfig];\n\ny = x();\n// TODO\nfunction f(a, b) { return a * b; }\nf(1, 2);\nif (x) { f(1, 2); } else { g(); }\n// note\nmodule.exports = [devServerConfig, bundleConfig];\n\nlet g = "s4";\nfor (const h of null) {\n  h(73, h) ? y() : "s3" - g < h(fact, null) - h("s6", "s4", true);\n}\nvar h = null;\n\nvar h = x();\nif ("s6" ? n("s0", 61) : lst(11)) {\n  for (const f of h) {\n    let acc = "s0";\n    let f = 43;\n  }\n} else {\n  function n(n, acc) {\n    n((y) => 23);\n    62;\n  }\n}\nwhile ((g) => f) {\n  var y = h([] * fact(null, null));\n}\n\nfor (const fact of (total) => true) {\n  x = "s8";\n  var fact = acc ? true : [];\n  for (const f of f.lst()) {\n    const lst = f(acc.g(), 55);\n  }\n}\n// note\nif (total) {\n  while (y()) {\n    x ? lst : h() < fact(74, true);\n    "s7";\n  }\n  const lst = h((x) => h ? acc.n() : "s6", x(f(n), lst.fact("s5")), 18 === (y) => "s2");\n}\n[15, null];\n({a: x("s2" * h, 22, lst ? lst : "s9"), b: (x) => g(null, true)});\nfor (const lst of h(fact, true, total)) {\n  if (h(lst(true, null, 87))) {\n    let n = 77;\n    const fact = true;\n  }\n}\nlet x = "s1";\nif (y + total.y(null)) {\n  lst({a: null, b: lst(null)}, lst(x(true, 3, null)), f());\n} else {\n  true;\n  if (x(n.total(true, "s9"))) {\n    const g = (x) => [];\n    const fact = total;\n    (total) => y(41) < h();\n  }\n}\nacc = "s8";\nlet y = "s3";\n({a: g, b: {a: "s6", b: acc("s6")}});\n// note\nfunction h(g, g) {\n  fact(fact(x("s9", x, n)), h, {a: x.lst(acc), b: 0 ? null : null});\n}\ntrue;\nmodule.exports = function gen(lines) {\n  const out = [];\n  for (let i = 0; out.length < lines; i++) out.push(...form(i));\n  return out.join("\\n");\n};\n\ng();\n// a b c\nwhile (h(true, h)) {\n  function n(h, lst) {\n    return n(acc < null, lst("s0", true, lst), (n) => null);\n    const y = n.f(true - acc(null, 40, 45), true);\n  }\n  75 ? n() : f(n());\n}\n"s8";\nlet x = null;\n// TODO\n(g) => "s2";\n// note\nh(fact("s1" ? true : fact, y(53, lst), y()));\n\nvar fact = (g) => 11;\nacc = (g) => x.y();\nfact = 35;\nf(f() ? n(null, "s0", "s7") : [25, true, 24], "s9", total(null === "s0", (h) => true));\nf = true;\n\nwhile (n()) {\n  const n = [];\n}\nnull;\n// note\nif (null) {\n  let h = [acc({a: true, b: "s7"}, true)];\n} else {\n  true < null === null === fact;\n  f();\n  for (const lst of true ? true : 79) {\n    var acc = x(n());\n    const h = "s5";\n  }\n}\nvar fact = y([(h) => 20]);\ny((g) => 25) < h(true, []);\nlet y = acc(x("s6", x.n()), x("s5", n(null), total(acc, "s2")));\nacc("s0");\n\n// TODO\ntotal.h() ? total.f() : null * f ? [f] : "s6";\n[[], acc() * total(), "s0"];\n// TODO\nnull;\nif (f.f()) {\n  [];\n}\nvar y = null;\n({a: acc.n(), b: [acc(fact, "s6", null), 50]});\nfor (const lst of ["s7", 5]) {\n  for (const g of null === true) {\n    let n = f(n - [], total(), y() + true);\n  }\n}\nlet g = g;\n// note\nfunction n(lst, f) {\n  let h = lst(56);\n  const total = acc;\n  for (const n of n()) {\n    (g) => g;\n    return x() - {a: f, b: true};\n    total();\n  }\n}\nwhile (true) {\n  while (g(y(true, true, 92), f(), (fact) => 61)) {\n    true ? (lst) => true ? 75 : 12 : g;\n    "s1" ? h : true;\n    let g = 72;\n  }\n}\n\nfor (const y of true ? lst : fact) {\n  let fact = (y) => true ? y("s8", true, true) : total() ? null : true;\n  g("s5", true - "s3", {a: y(11), b: n.h("s3")});\n  while (["s3", "s2"] ? g(50, null) : "s7") {\n    f(h(acc(), acc(true, 22)), true, n(8 ? n : 75, n(true, null)));\n  }\n}\n// a b c\ntotal;\n\nclass A {\n  m() {\n    return 1;\n  }\n}\nnew A().m();\n// TODO\nfunction f(a, b) { return a * b; }\nf(1, 2);\nif (x) { f(1, 2); } else { g(); }\n// note\n8;\n// note\nnull;\n// a b c\nacc(true ? x - null : ["s1"]);\n\nwhile ((y) => h.x("s5", 67)) {\n  var lst = n.f(n(true * "s8", acc(lst)));\n}\n\nlst();\nf();\n\n// TODO\nx();\nconst total = g("s5", lst(x(56, true), y(53), [true, true]), h);\nwhile ({a: (x) => true, b: y(30, acc, null)}) {\n  "s3";\n}\n(acc) => fact(true);\nconst acc = [n("s6", x, 5) ? g() : {a: true, b: acc}, [null, x(null, 97, true), "s4"]];\n// note\nmodule.exports = require("../codemirror-blocks/.babelrc.js");\n\nif (f(x.g("s2"))) {\n  function n(lst, y) {\n    const n = null + lst() === n(true, null, 34);\n  }\n  const acc = n(acc("s5", lst), null, fact.total(null));\n  true;\n} else {\n  let total = lst() - (fact) => "s3";\n  var g = y();\n}\n// note\ng;\nif (y()) {\n  null;\n}\n67;\nacc = n;\n// TODO\nvar total = lst.f(g("s7", true) * 21 ? null : "s6");\nconst total = [[f], [], h] * (n) => g + acc;\nlet g = f.total();\nlet acc = n(y("s1" + true, "s2" * 55, acc("s2")));\nfunction g(n, y) {\n  if ({a: true, b: h} * h(null)) {\n    [21, h(total(2, h)), x < 82 === fact.f(34, "s9")];\n  } else {\n    return {a: null, b: true} ? null : f();\n  }\n}\nfor (const x of fact < 53) {\n  const n = null;\n}\nlet x = n.acc(f.lst(), null);\nacc(g(h), "s1", total) - true;\nconst REDUXFN =\n  /useSelector|useSyncExternalStore|selector|dispatch|subscribe|getSnapshot/i;\n\n/** Self time (ms) per bucket, plus inclusive time of some named functions. */\nif ([] * fact(null)) {\n  fact(y(), g(2 ? x : "s7", {a: true, b: "s7"}), x.acc());\n  true;\n  for (const acc of y.lst(84, n)) {\n    n = x({a: 91, b: true}, ["s5", "s7", 19]);\n  }\n}\nvar lst = "s4";\n\n58;\ntotal ? g.x("s4") : n(fact());\ntrue ? total(true, null, true) : total() - [];\n// note\ng([h.acc(true, 60)], fact.fact(42 ? lst : 14));\n({a: "s1", b: n});\n\nif ({a: h(true), b: fact}) {\n  const acc = f(total.g(), [g.x(10), h(acc, "s1", null)]);\n}\nacc(y(acc(true), true < true));\n// note\nfor (const f of fact(lst, true)) {\n  let total = fact.n(total, true + true * "s2");\n  let acc = g(fact + y(f));\n}\na.b(c);\n[1, 2, 3];\nlet y = 5;\nfunction parseJsdomFailure(title, message) {\n  const text = stripAnsi(message);\n  if (!text.includes("A randomized sequence of operations broke the editor")) {\n    return null;\n  }\n  const seed = /seed (\\d+)/.exec(title)?.[1];\n  const at = /failed at: (.*)/.exec(text)?.[1] ?? "?";\n  const problem = (\n    /problem:\\s+([^\\n]*(?:\\n {13}[^\\n]*)*)/.exec(text)?.[1] ?? "?"\n  )\n    .split(/\\n\\s+/)\n    .join(" | ")\n    .trim();\n  const shrunk = /Shrunk to (\\d+) of (\\d+) steps/.exec(text);\n  const replay = /CMB_RANDOM_REPLAY=\'(.*)\' npx jest/.exec(text)?.[1];\n  const ops = [...text.matchAll(/^\\s+\\d+\\. (.*)$/gm)].map((m) => m[1]);\n  return {\n    kind: "jsdom",\n    seed: seed === undefined ? undefined : Number(seed),\n    steps: Number(/\\((\\d+) steps\\)/.exec(title)?.[1]) || undefined,\n    failedAt: at,\n    problem,\n    shrunkTo: shrunk ? Number(shrunk[1]) : undefined,\n    trace: ops.slice(0, 40),\n    replay,\n  };\n}\n\n/** Failures of the same kind get the same signature, whatever the ids and numbers */\n// a b c\nfor (const fact of [true, "s2", 11]) {\n  const n = "s1" < 21 === (acc) => (total) => true;\n  let n = g(g(total(), 82));\n}\n\ng();\nfunction f(acc, f) {\n  let fact = 6;\n  [acc ? null : null ? acc.x() : {a: true, b: null}, {a: true, b: n()}];\n}\n\nlet y = {a: fact(null, "s6" * x, g("s2", 24)), b: "s7"};\n// TODO\nvar n = y();\ng(lst(total()));\nfor (const x of true ? true : 58) {\n  function g(x, acc) {\n    return true;\n    return (y) => "s0" ? fact : null;\n  }\n}\nlet x = 1 + 2;\nf(x, 3);\nwhile (x < 9) { x = x + 1; g(x); }\n"s2" < 58;\nconst lst = acc(y(null), ["s3" ? true : lst, acc(y, lst), true], [] + [f]);\nlet total = true;\nfunction h(total, n) {\n  (g) => y(null < 37, h("s2", f));\n}\n// note\nconst h = fact(y, h.f(40, 36));\n// TODO\nnull;\n// a b c\nfunction acc(h, h) {\n  g = [null, f(y, 69)];\n  const x = null;\n}\n// TODO\n// TODO\nvar h = true;\n({a: lst, b: []} + []);\n\n// TODO\nf;\n[];\nif (null) {\n  function y(h, lst) {\n    return [h(50, true), g(90), g(7, total)];\n  }\n  x(total());\n  var lst = lst(acc()) * null;\n} else {\n  var fact = lst;\n}\nn(f(fact(), true), g(fact(), "s3" * 0));\nlst;\n\n',
    steps: [
      {
        op: "pasteMulti",
        a: 0.8284541994798928,
        text: 'g(2)\n"s"\n1\n1',
        accept: false,
      },
      {
        op: "toggleMode",
        a: 0.6949956382159144,
      },
      {
        op: "toggleMode",
        a: 0.7699474038090557,
      },
      {
        op: "textEdit",
        a: 0.7873193523846567,
        len: 1,
        w: "",
      },
    ],
    motion: "reduced",
  })
);
it(
  "seed 150348: the check lets the editor's own parse differ from a fresh one after an unterminated comment (no error node, a comment that holds the blocks after it)",
  replay({
    engine: "jsdom",
    seed: 150348,
    language: "javascript",
    code: '// a comment\nfor (const x of [1, 2, 3]) {\n  total = total + x;\n}\nconsole.log(total, "done");\n// TODO\nx = {a: total("s7", h), b: [2, true, true]};\nlet lst = f(lst(true), x * (x) => 79, lst([], y("s4", true, 1)));\nlet y = y();\nconst g = 37;\n72;\n\nif (true) {\n  (total) => [[]];\n  if (lst.h() ? x * fact : [null]) {\n    let y = x({a: null * null, b: g()}, "s4");\n  }\n}\n\nvar g = total(true, "s2", 76) - [null, "s3"] ? total(null) ? f ? "s4" : true : lst(62, "s0") : null;\ntrue;\n({a: (total) => "s9", b: ["s5", total, null]} - 22 - 87 ? true : 69);\nconst y = 34 < null ? "s0" - null : y("s6") ? [fact] - 92 + 85 : [[null]];\n// TODO\ntrue;\nwhile (null ? "s7" : y ? y < true : true === null) {\n  let total = {a: g(g(true, null, 21), (fact) => g), b: true};\n}\nvar lst = fact;\nconst fact = fact(51);\n\nh(total(), fact((x) => null), (acc) => null);\ny(h(null, total, true ? y : 42), null, n(true, total.lst(32)));\n\nnull;\nlet fact = {a: total(null, 48, 3) ? "s0" * "s0" : h < total, b: {a: (lst) => "s5", b: []}};\n\nx = lst.y(true, 68);\n// a b c\nconst g = lst();\n// note\nh.y(f, n(null, "s4", total)) < null;\n\n// a b c\nwhile (x(94 ? true : null)) {\n  x = null;\n}\nfunction g(total, h) {\n  [];\n}\nconst f = "s4";\n\n// note\nfor (const acc of "s2") {\n  for (const fact of {a: true, b: 63}) {\n    let fact = "s4";\n    var lst = [[true, true], null, n.total()] * x("s6" + true, {a: true, b: true}, null === null);\n  }\n}\n// a b c\nlet x = lst;\nvar acc = 66;\nfor (const y of fact(null, 63)) {\n  y = 28;\n}\nfunction lst(h, f) {\n  function fact(f, fact) {\n    y = (g) => "s1" * true;\n    var g = "s7";\n    x();\n  }\n  for (const total of "s7") {\n    [y ? h() : 59, [] ? x(x, true, f) : true];\n    var lst = total(fact(17 ? n : g));\n    return (y) => h(48, null);\n  }\n  h();\n}\nfunction acc(lst, f) {\n  acc = total(null === g, null);\n  g();\n}\n// note\nh(total.acc(true, "s6") - acc(true, 28));\nvar f = g(total, g(true, null)) ? x() : true ? (h) => 99 : true ? null : true;\n// a comment\nfor (const x of [1, 2, 3]) {\n  total = total + x;\n}\nconsole.log(total, "done");\na.b(c);\n[1, 2, 3];\nlet y = 5;\nwhile (null ? true : "s1" ? fact() : g("s0")) {\n  while (lst("s7", total(null, true, "s1"), [])) {\n    var acc = {a: acc(lst(), acc(43, null), 24), b: null};\n  }\n  lst;\n  const y = lst(y);\n}\n// a b c\nif (y) {\n  "s7";\n} else {\n  [lst(null ? true : 53), acc < true];\n  while (x("s8") * 50 - 55) {\n    let lst = n([(fact) => null]);\n    let g = "s3";\n    let y = y(total(n(8, true), g), null ? "s8" : null ? y : h < null);\n  }\n}\n// TODO\nif (acc("s1" === "s2", null, {a: n, b: null})) {\n  let acc = x;\n  var g = "s4" - f(x) ? [{a: "s0", b: lst}] : [true, true] < true;\n} else {\n  true === 39 ? f : fact ? "s2" - null + (lst) => true : null;\n  total.h() ? y(n(true)) : acc(g(true, null, h));\n}\nif (98 ? "s7" ? "s6" : null : null) {\n  for (const x of null) {\n    let f = x;\n  }\n  total((total) => true);\n}\n"s6" < fact(true, n(85));\nif ((total) => true + acc) {\n  while (g(48, h, fact)) {\n    let lst = total;\n  }\n  lst = f(f) ? lst ? "s6" : null : "s2" + g;\n}\n// a b c\nx.x();\n// TODO\ny.x(true);\nfunction n(y, y) {\n  null;\n  f() ? true - true ? 7 - 2 : {a: "s1", b: "s8"} : f;\n}\nconst h = g;\n(y) => null;\nfor (const n of total.f(null, total)) {\n  const lst = total();\n  98;\n  while (acc("s9" ? 63 : null)) {\n    [f(n("s2", true), null ? acc : "s5"), 27];\n    true;\n    var g = 0 ? h.total(null, x) : h(true, true, g) + fact.h();\n  }\n}\n"s0";\ntrue;\nvar x = acc(true, total((x) => true), lst());\n// TODO\nh = y(true ? 86 : lst, null, h(36, "s7"));\ntrue;\n// TODO\nfunction x(g, f) {\n  return fact(f(28, acc, fact));\n}\n// a b c\nfact((f) => "s4", null) ? f("s6", true, h.g()) : y(true, fact - 83);\n\n// TODO\nfor (const n of "s2") {\n  [[true ? null : null, 55, (y) => acc]];\n}\nfor (const total of y(null, true)) {\n  ({a: fact("s6", g(y, 72)), b: 63 ? true : fact ? {a: "s2", b: 35} : fact("s4", true)});\n  let f = "s2";\n}\nnull + g();\ntrue;\nif (acc((acc) => lst, {a: true, b: 45}, lst(true, 38))) {\n  h = true;\n  function n(lst, g) {\n    return total();\n  }\n} else {\n  for (const n of "s9") {\n    let g = fact(y ? 36 ? "s6" : true : x(true));\n    let n = true ? fact ? 34 - true : fact : [];\n    ({a: (g) => x(null, 97, 45), b: g});\n  }\n}\nwhile (true + "s6" ? (acc) => "s7" : null) {\n  total = true;\n  let h = fact(61, 89 ? g(y) : 98 ? null : true);\n  function n(n, total) {\n    68;\n    return "s9";\n  }\n}\nacc();\nacc.y();\n// note\nvar y = true ? n.fact() : (y) => [h, "s9"];\nimport "codemirror/lib/codemirror.css";\nimport "../lib/css/codemirror-blocks.css";\nimport "@bootstrapworld/wescheme/css/wescheme.css";\nimport "@bootstrapworld/routine/css/routine.css";\n// TODO\n75;\n[true, total(true, "s2", f) ? fact() : acc(null, "s7", "s2")];\nconst fact = n("s9" < null, lst.f());\n\n// TODO\n({a: acc(55), b: null});\n// a b c\nvar x = "s5";\nif (fact(true, total("s2", "s1", 13), n)) {\n  true < true;\n}\n// note\n[true];\n(fact) => total - 41 ? true : acc(n.g(), h.lst("s0", null), (f) => true);\nconst fact = n(lst(37, "s1", "s1")) - true + true * f(99, null);\n"s9";\nfunction parseJsdomFailure(title, message) {\n  const text = stripAnsi(message);\n  if (!text.includes("A randomized sequence of operations broke the editor")) {\n    return null;\n  }\n  const seed = /seed (\\d+)/.exec(title)?.[1];\n  const at = /failed at: (.*)/.exec(text)?.[1] ?? "?";\n  const problem = (\n    /problem:\\s+([^\\n]*(?:\\n {13}[^\\n]*)*)/.exec(text)?.[1] ?? "?"\n  )\n    .split(/\\n\\s+/)\n    .join(" | ")\n    .trim();\n  const shrunk = /Shrunk to (\\d+) of (\\d+) steps/.exec(text);\n  const replay = /CMB_RANDOM_REPLAY=\'(.*)\' npx jest/.exec(text)?.[1];\n  const ops = [...text.matchAll(/^\\s+\\d+\\. (.*)$/gm)].map((m) => m[1]);\n  return {\n    kind: "jsdom",\n    seed: seed === undefined ? undefined : Number(seed),\n    steps: Number(/\\((\\d+) steps\\)/.exec(title)?.[1]) || undefined,\n    failedAt: at,\n    problem,\n    shrunkTo: shrunk ? Number(shrunk[1]) : undefined,\n    trace: ops.slice(0, 40),\n    replay,\n  };\n}\n\n/** Failures of the same kind get the same signature, whatever the ids and numbers */\nconst dir = path.join(__dirname, "..", "assets", "sounds");\nconst url = (name) =>\n  "data:audio/mpeg;base64," +\n  fs.readFileSync(path.join(dir, name)).toString("base64");\n\nvar total = fact({a: acc(), b: "s2" + true});\nfor (const y of 69 ? "s7" : 27) {\n  let x = [null];\n  total(f(x));\n  77;\n}\nfact(true, total ? null : "s5", fact ? {a: true, b: null} : total(null, null, null));\nvar acc = "s1" ? (acc) => null * 93 : x(y - true, x(n, 90, 78), "s2");\nfunction n(f, acc) {\n  if (acc(g ? null : null, y.n(), n(total))) {\n    return n();\n    (g) => 3;\n    return "s7";\n  }\n  let fact = (n) => null;\n  [{a: n(null), b: null < true}, [9 + g, true]];\n}\n[x, true, null];\n// TODO\nvar fact = {a: (total) => (total) => 95, b: h()};\nnull ? (acc) => n : y.total() - acc("s6", null);\n[n(), (x) => f("s6", "s1"), fact.g()];\n// note\nx = "s6" < null * 60 ? true : null;\nconst x = fact("s3" * {a: "s8", b: true}, {a: [true, g, 22], b: total(true, g)}, 30);\n// TODO\nif (79) {\n  const f = g ? {a: 3, b: h(28)} : lst();\n}\n// note\nfunction h(g, x) {\n  function n(x, x) {\n    84;\n  }\n  if (acc(null, x(x, 22, f))) {\n    fact([] === h, {a: 83 < 54, b: []});\n    var n = total(lst, "s0", h(true, x) - f());\n  }\n}\n// a b c\nwhile (h(f(true), ["s5", null, 11], x("s1", "s1"))) {\n  [lst ? [true, lst] : {a: h, b: "s4"}];\n}\n\n// TODO\nfunction total(h, h) {\n  fact = fact(true, true, "s2") ? [82] : "s0" < true;\n  if (g()) {\n    return {a: 51, b: "s5"} === total();\n    acc.acc() ? n() : x(72) ? true : true === null;\n    x(true, null, true) ? x : y(true, g) === g;\n  } else {\n    return acc(fact.g(true));\n    return 77;\n  }\n  if ({a: [true, 64, null], b: 58}) {\n    lst(total);\n    n;\n    return "s7";\n  }\n}\n// a b c\nfunction h(fact, lst) {\n  function h(x, fact) {\n    return g();\n    const h = total(g(fact(g, lst), null), (n) => [31], h());\n    return f(y, lst, 42) * null;\n  }\n  var lst = x(null, x(g(), acc(), f), 36);\n  (x) => true;\n}\nconst f = 80;\n// note\nlet g = {a: (lst) => total("s2", true, true), b: acc(null ? true : true, null, [])};\nfor (const total of fact.lst(null)) {\n  function g(f, g) {\n    var f = fact() < h();\n  }\n}\nlet total = [n(true, total), "s9", (f) => 44] ? 22 : null;\n\nvar acc = (y) => "s6" ? g : 77 ? "s4" < 60 : 39 + acc;\n\nvar f = "s5";\nif ([] ? g(true, null, null) : [true, null]) {\n  var y = null + total(f) ? total() : acc(41 ? g : n, f(null, true));\n} else {\n  while (75) {\n    x.y(33);\n    acc(21, g() ? [null, "s5", x] : true - true);\n  }\n  true;\n}\nif (y) {\n  const acc = "s3";\n  if ((x) => y(n, null)) {\n    let fact = x(n.n(), h.n(acc(true), []), {a: [], b: {a: 63, b: 31}});\n    const g = 68 === 61;\n    var y = (x) => 61;\n  }\n} else {\n  let fact = acc(f("s8") - null);\n}\nlet fact = [null];\ny();\nlet y = 59;\n\n\n// a comment\nfor (const x of [1, 2, 3]) {\n  total = total + x;\n}\nconsole.log(total, "done");\nlet g = f({a: f(), b: total("s4")}, acc);\n\n// TODO\n(lst) => n;\nn = x.total();\n\nif (acc("s5", ["s2"])) {\n  if (acc) {\n    [40];\n  }\n  while (f([], 70 === n)) {\n    acc(f(y(), true ? null : "s3"));\n    const acc = 77;\n    let h = 58;\n  }\n} else {\n  if (n) {\n    var n = ["s4"];\n    (total) => n("s0", null);\n  } else {\n    const lst = "s9";\n    y = [15 - "s1", lst()];\n    let lst = (lst) => true;\n  }\n}\n"s8";\nfact(f.x(), 38, true);\ny();\nconst opsOf = (rs) =>\n  rs[0]?.ops.map((o) => o.op).filter((o) => !o.startsWith("0.")) ?? [];\nconst pick = (rs, size, op, f) =>\n  rs\n    .filter((r) => r.size === size)\n    .map((r) => f(r.ops.find((o) => o.op === op)));\n\nvar y = n(lst(total - 13, "s9", null), n(true));\nfunction n(y, x) {\n  if (x("s3", 88 < lst, n.acc(81, 53))) {\n    return 21;\n    fact(true);\n    ({a: null, b: f});\n  } else {\n    lst.acc((h) => ({a: 27, b: 28}));\n  }\n  while (fact(true, "s3", 73) < "s1") {\n    return lst();\n    let h = g(10);\n    var h = [g([lst, "s3"], 72, true), "s1" ? true : g - null, null];\n  }\n}\nvar n = g(null);\nfunction g(f, x) {\n  function h(x, total) {\n    var x = "s8" + 86;\n    g(acc(true), 94, true);\n  }\n}\nlet fact = null;\n// TODO\nwhile (null === true ? fact(null) : {a: "s6", b: 6}) {\n  while (lst.lst("s2", (h) => null)) {\n    [{a: null ? true : null, b: [true, 9, true]}];\n    const acc = h;\n    var total = x(1, "s6", n(null, lst("s1", 47, true), "s3" + 93));\n  }\n  for (const y of "s4") {\n    const g = 94;\n    const y = (y) => null + x ? {a: true, b: g} : "s9";\n    let n = lst(x * g(), true < [], (lst) => "s0" === f(43, "s9", "s2"));\n  }\n}\nfunction h(h, total) {\n  g(46);\n}\n\nfunction y(f, h) {\n  fact = y(y.g(), null, null);\n}\n// note\nfunction parseJsdomFailure(title, message) {\n  const text = stripAnsi(message);\n  if (!text.includes("A randomized sequence of operations broke the editor")) {\n    return null;\n  }\n  const seed = /seed (\\d+)/.exec(title)?.[1];\n  const at = /failed at: (.*)/.exec(text)?.[1] ?? "?";\n  const problem = (\n    /problem:\\s+([^\\n]*(?:\\n {13}[^\\n]*)*)/.exec(text)?.[1] ?? "?"\n  )\n    .split(/\\n\\s+/)\n    .join(" | ")\n    .trim();\n  const shrunk = /Shrunk to (\\d+) of (\\d+) steps/.exec(text);\n  const replay = /CMB_RANDOM_REPLAY=\'(.*)\' npx jest/.exec(text)?.[1];\n  const ops = [...text.matchAll(/^\\s+\\d+\\. (.*)$/gm)].map((m) => m[1]);\n  return {\n    kind: "jsdom",\n    seed: seed === undefined ? undefined : Number(seed),\n    steps: Number(/\\((\\d+) steps\\)/.exec(title)?.[1]) || undefined,\n    failedAt: at,\n    problem,\n    shrunkTo: shrunk ? Number(shrunk[1]) : undefined,\n    trace: ops.slice(0, 40),\n    replay,\n  };\n}\n\n/** Failures of the same kind get the same signature, whatever the ids and numbers */\n// a b c\nlet total = null;\n66;\n\nwhile (g((g) => "s4", true)) {\n  function acc(n, acc) {\n    true;\n  }\n  let n = "s6";\n}\ntotal() + f;\n// note\nwhile (null) {\n  const acc = fact("s2", acc(n(null, fact), g(null, 58, 27), "s7" === true));\n}\nmodule.exports = getLanguageBundleConfig({\n  name: "routine",\n  global: "CMBRoutine",\n  entry: "./src/index.ts",\n});\n\n\nfact;\n// a b c\nfor (const n of g()) {\n  if (null) {\n    f = 43;\n    var acc = h(true ? 98 : 50) + true;\n    x.fact();\n  } else {\n    acc(n(null, true), 9 * 20) ? n("s1", null, true) ? y.acc(total, null) : total.acc(null, fact) : (x) => lst();\n  }\n  const lst = null === lst({a: "s0", b: x}, lst < "s4", true * "s0");\n  for (const x of acc) {\n    const lst = 75 - true;\n    let f = h({a: 72, b: null}, f("s3", "s9", f)) * [59, fact(true, 45, "s9"), g(true)];\n  }\n}\ny = lst();\n(total) => x("s0", g(null));\nfunction total(g, fact) {\n  let f = n.f(lst(y, fact), f) ? h(fact(44, "s6")) : null;\n  (y) => null;\n  fact = n(true) ? true : n("s8");\n}\nif (fact(acc(76, "s2", f))) {\n  lst("s5") ? lst(null, "s8") - fact === null : [{a: null, b: f}];\n} else {\n  let n = x([["s6", 86, f]], y(total ? "s0" : 17, f ? "s6" : 12), lst(true, null));\n}\ny = (h) => "s8" * true;\nwhile (n(64 ? true : null, n + null, h)) {\n  while ((n) => null) {\n    let total = (h) => ({a: [], b: true ? null : true});\n  }\n  g = [h.lst()];\n}\nlet f = "s3";\n// note\n[true, null, g];\n// note\nif (g(x())) {\n  function acc(lst, f) {\n    const acc = h(69) + h((n) => true, y, {a: true, b: null});\n    return (n) => ({a: n, b: 88});\n  }\n  if ("s5") {\n    [];\n  }\n} else {\n  g.h() < 1;\n  function y(y, g) {\n    g({a: g(49, true, "s4"), b: [null, f, lst]});\n    37;\n    null;\n  }\n}\nwhile ((lst) => x ? true : true) {\n  fact = h(true ? "s1" : true);\n  true;\n}\n(lst) => total();\nif (x() - "s2") {\n  const fact = [38];\n  ({a: (y) => n, b: g({a: h, b: x}, lst.g(), n())});\n  acc();\n}\nf(null);\ntrue;\nfor (const h of true) {\n  34;\n}\nif (n) {\n  while (f) {\n    true;\n    var acc = acc("s6" ? true : null) - "s9";\n  }\n  let n = {a: f.x(), b: y};\n}\nvar acc = {a: total.y(55), b: null * "s6"} === (acc) => 68 < null;\nfunction g(n, n) {\n  function g(acc, lst) {\n    [[(h) => h], 95];\n  }\n  [] ? y(true, null, null) ? n(lst, 20, h) : [true] : null;\n  y = true;\n}\n\nacc() === total("s8" + true);\ng = x.lst();\n\nacc;\n// TODO\nif (y) {\n  const h = "s7";\n  [x(), null, h.total()];\n}\n\n[h, null, lst((h) => "s0", true === "s4")];\nfunction h(f, g) {\n  let f = 39;\n  return g - acc(true, true);\n  function f(fact, fact) {\n    return h;\n    x(null, {a: 4 * 18, b: (y) => fact}, "s2");\n  }\n}\nvar total = null;\nfor (const lst of fact.acc(70, lst)) {\n  if (n("s5")) {\n    const n = 94;\n    let g = {a: y(fact(acc, true, null), (h) => acc), b: f()};\n    var y = {a: n("s0", null) === (fact) => "s0", b: null};\n  }\n  function acc(f, h) {\n    return lst.g(true);\n  }\n}\nvar f = ["s0" ? f(y, "s3") : true];\n\nimport * as compat from "preact/compat";\n\noptions.requestAnimationFrame = (callback) => queueMicrotask(callback);\n\n// TODO\n46;\nlst();\ny((total) => n, f) - 69 + (x) => null;\n\nconst {\n  getLanguageBundleConfig,\n} = require("@bootstrapworld/cmb-toolkit/lib/webpack");\n\n// dist/lambda-min.js: this language, for a page that loads it with a <script>\n// tag after the editor\'s (the global `CMBLambda` is the language, which is\n// also added to the editor, to be asked for by its id: "lambda")\nclass A {\n  m() {\n    return 1;\n  }\n}\nnew A().m();\ndescribe("results of a worker", () => {\n  const lines =\n    JSON.stringify({ seed: 1, ok: true }) +\n    "\\n" +\n    JSON.stringify({ seed: 2, invariant: "focus", steps: [{ op: "key" }] }) +\n    "\\n" +\n    \'{"seed": 3, "ok"\'; // (cut: the worker was killed in the middle of a line)\n  test("passed, failed, and what was done", () => {\n    const r = lib.readResults(lines);\n    expect(r.passed).toBe(1);\n    expect(r.failures.map((f) => f.seed)).toEqual([2]);\n    expect([...r.done]).toEqual([1, 2]);\n  });\n  test("the first seed that was not done is the one that was running", () => {\n    expect(lib.missingSeeds([1, 2, 3, 4], lib.readResults(lines).done)).toEqual(\n      [3, 4]\n    );\n    expect(lib.readResults("").done.size).toBe(0);\n  });\n});\n\nfunction x(n, f) {\n  fact.y();\n  return "s2";\n  if (true ? 26 : null - [58, lst]) {\n    var g = null;\n    fact;\n    var acc = lst(total(), true, {a: y, b: fact.total()});\n  } else {\n    "s6";\n    return "s0" - true ? f.h(lst) : n("s2", "s3");\n  }\n}\nfunction fact(y, y) {\n  "s4";\n}\n[(h) => 35, true ? true : true ? "s6" : "s1"];\nn();\n(lst) => (fact) => true;\n39 ? total(fact(), null) : 81;\n72;\nnull ? (x) => true : g(null) + (fact) => true;\nif (acc < h - "s5" * "s9") {\n  let f = lst(true);\n  f = f(total === "s1", {a: true, b: null}, true);\n}\n// TODO\nconst x = (h) => null ? fact : 80 ? f(true) : h;\nx(fact(fact(true, null, acc), "s7"), 42, acc);\n// TODO\n"s7";\n// TODO\nwhile ([]) {\n  y = total((total) => 22);\n}\nvar y = lst.acc(true, g < {a: true, b: true});\nconst lst = "s9";\n\n// TODO\nconst total = 8;\nfunction x(y, x) {\n  if ((n) => null) {\n    g = 24 ? [36] : true;\n    return true;\n  }\n  ({a: (fact) => n(75, 97), b: n(x(), lst(true, true, null))});\n  if (acc.g(null + "s9", n(n, h, "s4"))) {\n    h = lst(h("s3", 96, lst), fact(), fact("s7"));\n    acc() ? "s6" : {a: null, b: true} ? true : lst();\n  } else {\n    return true;\n    var f = y();\n  }\n}\nif (acc(x(47), g("s5", "s3"))) {\n  var x = {a: 41 ? {a: total, b: null} : g.total(), b: "s8"};\n  [{a: 94 === null, b: h("s1", null)}];\n}\n// note\n({a: n(null, true), b: y} - f(["s7"]));\n// note\nf(h(lst(), x));\n\n// note\nx(f(47) ? true ? h : n : y(), y());\n// TODO\nvar acc = "s6";\nlet f = n(y - n, lst(true), null + true) === 47;\n({a: [], b: [true]});\nfunction acc(total, lst) {\n  let lst = true;\n  lst = null;\n}\n\nvar f = 12;\nfor (const h of g(true, acc)) {\n  let total = x([null]) - acc(null ? "s6" : "s2", h("s9"));\n  while (true) {\n    let h = true;\n    let f = true;\n  }\n}\nvar y = g;\n// a b c\nlet h = g;\nfunction acc(total, n) {\n  while (null ? null : x(null, "s7", true)) {\n    return fact("s7") * null + 88;\n    return true;\n  }\n  for (const lst of "s7" < "s2") {\n    true;\n    let h = n;\n    y([h(g, true, true)], (lst) => ({a: "s3", b: acc}), (acc) => true);\n  }\n  h(x(true, "s6" * lst, true), n * null * x.n(null, 15), g);\n}\n\n// a b c\n"s9";\n\n({a: {a: true - 41, b: null === null}, b: 23});\nwhile (h(null, 60, true + "s2")) {\n  null;\n}\nfunction total(g, fact) {\n  function h(g, h) {\n    return [n ? y : 83];\n    return total({a: g, b: null}, n(n, null, true));\n  }\n}\nlet total = y;\nfunction total(total, lst) {\n  [h(null, true), (acc) => null];\n  ({a: null, b: null});\n}\nfor (const g of n(null, 43, y)) {\n  if (h(n(true, 60), "s1", [])) {\n    let x = "s6";\n    let x = true;\n  }\n}\ny(acc(), f(g ? true : acc, "s4"));\n({a: total, b: true});\nfor (const acc of lst()) {\n  if (y.fact("s0", n("s4", null))) {\n    var acc = [x(true, "s8"), "s0"] + "s2";\n    [];\n    const acc = [g() ? "s5" ? 26 : null : fact];\n  } else {\n    y(16);\n    lst("s3", null);\n  }\n}\n// note\nlet h = true;\nacc(null < (x) => total, lst);\nif (h()) {\n  f([acc ? lst : null, g(), lst], (f) => 16);\n  const f = (x) => acc(f * null);\n}\n// a comment\nfor (const x of [1, 2, 3]) {\n  total = total + x;\n}\nconsole.log(total, "done");\nfor (const acc of g(true)) {\n  function y(f, x) {\n    n.x();\n    null;\n    n(total(n, total, null) ? fact : f());\n  }\n  g(true, f ? [true, null, "s0"] : x(), lst());\n  fact = f();\n}\nwhile ([]) {\n  if (true ? "s3" : null - "s7" + lst) {\n    let h = x.total();\n    const y = null;\n  }\n  for (const fact of total + true) {\n    var total = h({a: g(g), b: 87 === true}, n({a: "s6", b: true}, null), y.x(true ? true : f, f()));\n    lst = f(null, f("s4"), null - 56);\n  }\n}\nlet fact = n ? {a: [], b: "s6" - "s1"} : y();\nlet f = 71;\n\n// note\nconst x = x();\n\n// TODO\nvar fact = h((fact) => (y) => 65, 40);\nfunction fact(n, h) {\n  function g(x, lst) {\n    return lst;\n  }\n  g = true ? g(acc, true, true) : 5;\n  while (lst("s5", n(), true + null)) {\n    return n(null, null) - true;\n  }\n}\nfor (const fact of h(47, true)) {\n  y = {a: lst(), b: null};\n  if (n) {\n    [g.g() * n(acc, 57)];\n  } else {\n    var h = null;\n  }\n}\na.b(c);\n[1, 2, 3];\nlet y = 5;\nwhile (lst(f(null, 17, true), acc("s2", lst, true))) {\n  function fact(h, lst) {\n    return [];\n  }\n  x(y);\n  23;\n}\n"s7";\nmodule.exports = getLanguageBundleConfig({\n  name: "example",\n  global: "CMBExample",\n  entry: "./src/index.ts",\n});\n\nvar n = n;\n\nconst y = null;\nif (true ? lst : acc("s2", "s1")) {\n  while (f(true, true + x)) {\n    true;\n    let y = total();\n    [total()];\n  }\n  const g = f;\n}\n\nwhile ("s0") {\n  function fact(y, n) {\n    let n = 45;\n    return {a: fact(58), b: total ? "s6" : true};\n  }\n  var g = total.x();\n  ({a: 67, b: y(96 === "s1", x === "s0")});\n}\nlet g = x;\ny = {a: [], b: "s1" ? g : "s8"};\nlst("s1", total) - total() ? lst() : "s9";\nconst f = g();\n// TODO\nn = "s9";\n// a comment\nfor (const x of [1, 2, 3]) {\n  total = total + x;\n}\nconsole.log(total, "done");\nvar h = "s8";\n\nconst total = (h) => n.lst();\n(total) => true ? fact(null < true, n()) : 79 ? null : acc(37);\nf((h) => fact(32, "s0"), []);\nfor (const x of acc) {\n  fact = h();\n}\n// TODO\nfor (const f of 49) {\n  total = x.y();\n  if ([true, g, "s5"] < (n) => null) {\n    lst.h(y, n.x("s8")) === lst(null, true, acc);\n    57 < true;\n    let y = "s0" + [[true, 84, null], true, null ? "s2" : "s3"];\n  }\n}\nfunction replayCommand(record, file) {\n  return `npm run soak -w @bootstrapworld/cm6-blocks -- --replay ${file ?? record.seed}`;\n}\n\n/** A readable summary: new failures first, most common first, then the known ones */\n',
    steps: [
      {
        op: "brokenText",
        a: 0.5587567030452192,
        w: "/* open",
        nl: false,
        back: true,
      },
      {
        op: "textEdit",
        a: 0.8414490597788244,
        len: 2,
        w: "",
      },
    ],
    motion: "reduced",
  })
);
it(
  "seed 118026: a block built alone inside a root that is not drawn (the hole of a template opened for editing) is built with the root, so its numbers follow the edits that come after (undo)",
  replay({
    engine: "jsdom",
    seed: 118026,
    language: "scheme",
    code: '(local [(define a 1) (define b 2)] (+ a b))\n(define (sq n) (* n n))\n(sq 4)\n\n(define (n fact) (f (if #t (cond [#f #f] [else g]) #f) "s3"))\n(define (g n) (h "s2" (y) (if #f \'(#f #t #t) (if 28 "s8" \'a))))\n#f\n(h (< #t \'((if \'a "s7" #f))) (g (x (let ([h 51]) "s6") \'a (g "s0" 46)) "s1" (lst)))\n(define (g h) (g (cond [(= n x) (g #t \'a)] [else #f]) f (n)))\n(define n \'a)\n(h (lst (n (let ([lst 95]) "s5") (n)) (total (lst 85 \'a) (lst #f #f)) (cond [(y 0 36) (lambda (h) #t)] [else total])))\n; TODO\n(define acc (g \'((acc "s9" 55) (fact))))\n; note\n(h (if 36 (let ([g (cond ["s1" f] [else #t])]) (y #f #f)) (- \'a (acc))) (let ([n "s5"]) (cond [(y) 60] [else (* 6 \'a)])) (- "s5" (n (+ \'a "s1") (let ([g 0]) total))))\n; note\n(if (g \'(#f (n "s7" #f)) (lambda (fact) (fact)) #f) (let ([y 13]) (< lst (- \'a 55))) (x "s8" (if (h) \'(49 #t \'a) (+ \'a fact))))\n(define (g total) (< x g))\n#f\n\'(\'a (n (let ([x (if "s4" "s4" #f)]) (if #t "s1" g))))\n(define (acc y) #t)\n(define n (total y #f (cond [\'(35 17) \'a] [else (< #f \'a)])))\n(define n (lambda (h) \'a))\n(if (acc (- (if lst #t \'a) (acc \'a)) (fact (g #t)) (lambda (lst) (f 71 \'a))) (let ([g #t]) (g)) (x \'a (x (= #t "s9") #f) #t))\n(define (h n) (x))\n(fact \'((acc (if g #t #f)) (* (lambda (y) "s6") (h #f))))\n(define x \'(44 (x #t) (- (= n \'a) (cond [29 #t] [else #t]))))\n(define h (fact (g (lst) (fact 99 #f)) (lambda (h) (< 46 x))))\n(define (x lst) (< (- (g "s9" 15 \'a) \'(18)) (+ (- "s4" #t) (if #t "s6" 89))))\n(define (total acc) #t)\nacc\n\n(define (y f) (cond [(< "s1" (g #t #t y)) (h)] [else (lambda (fact) (x))]))\n(define f fact)\n(define (h f) (= #t (< (n #t "s8") #f)))\n(f x)\n\n; apart\n\n(block (let a) (block (let b)))\n(if (> x 3) "big" "small")\n(define y (let ([lst (lst)]) #f))\n; note\n(define (lst acc) "s2")\n; TODO\n(x #f)\n; TODO\n(define g (x (if \'("s1") (fact "s4") (n 79 78)) "s0" #f))\n; TODO\n(define (y y) (total (let ([y (let ([g 71]) "s0")]) (- fact #t))))\n; a b c\n(define y (- (lambda (f) f) (n)))\n\n; TODO\n(f fact fact 68)\n(define lst (lst #t (total (cond [#t "s1"] [else #t]) (= #t \'a) n)))\n(define (y lst) (let ([y #f]) (lambda (lst) (lambda (h) \'a))))\n; TODO\n\'a\n; note\n(define (n h) (n (h) "s4" (lambda (h) (cond [10 #f] [else "s4"]))))\n(define (fact lst) (fact (acc) \'((total) (acc)) (total (if f 57 87) "s9" (x fact))))\n; note\n(h (h (y (lst x) (if g lst \'a)) (h (lambda (y) #f)) #f) #f (x (= x (acc #t))))\n(n (y #f (h 79 (y 13 #f) n) (cond [f (if #f \'a g)] [else 11])) (if (fact (n \'a) "s2") (y 48 (g #f "s0")) h) \'a)\n(define f (= (g 46 (y "s8") (lambda (total) n)) (if (let ([f #f]) "s3") (if #t \'a #t) (y #t "s8"))))\n(define g (= (fact (cond [#f 58] [else #t])) #f))\n(define acc (n (y)))\n; note\n4\n(define h #t)\n(define lst (if (- (g \'a) (h "s6" #f 92)) "s8" \'a))\n(define y (y (if \'(#f) (let ([x #t]) 55) "s8") 27 #t))\n\n; a b c\n(f x)\n#| the second one |#\n(g y)\n(define x 5)\n(f 1 2)\n(if (> x 1) 2 3)\n(define total (cond [(y) #f] [else (fact (g \'a) (= \'a 21) (h #f #f))]))\n(define f (let ([h (cond [(let ([acc \'a]) #t) (lambda (x) 38)] [else (h #f)])]) (lambda (n) (n 79 total))))\n(define n (* (* (if acc "s2" #t) (let ([h "s7"]) 60)) 90))\n(define lst (total #f))\n\n(let ([x (f)]) (x (n (fact "s8" 32)) (y (let ([acc 18]) \'a) (n)) (x (* "s6" "s6") (- g #t) (lambda (total) "s2"))))\n(define (h f) \'((* (if 93 #t #f) (n #t))))\n(define lst (if (if (n \'a #f #f) (lst x \'a) (y \'a #t)) (y fact (y \'a)) (let ([lst (n #f #f)]) (let ([n y]) "s4"))))\n; a b c\n(n (< (f (lambda (g) #t) #t \'(x \'a #t)) \'a) (h \'a g))\n; a b c\n28\n\'(\'((x 96 (* #f #t) (* "s3" #t)) (if (- #t #t) (fact #t "s8" "s1") #f) #f) "s2")\n(define (h g) (f (* \'a (n #f #t \'a)) (g (x #t #t) (lambda (n) \'a)) (if (acc #t 49) (if #f 4 f) (if \'a 23 46))))\n(define (acc acc) lst)\n(a b c)\n(d)\n(e (f g) (h i))\n\n(a b c)\n(d)\n(e (f g) (h i))\n(define (y g) \'a)\n(define acc (cond [77 "s9"] [else acc]))\n(define y (acc))\n; note\n(define x (acc))\n\n(define g total)\n(define x (f #t (if (g) (< #t #t) (f h)) 48))\n\n(define g (total \'a \'(73) (* #t (lst "s2"))))\n(define total #t)\n(block a (block b x c) d)\n(provide (struct-out p))\n(define (sq x) (* x x))\n(sq 3)\n(cond [(= x 2) 3] [else 4])\n42\n; TODO\n#t\n\n(define (x lst) (fact))\n13\n; a b c\n(define acc #f)\n; a b c\n(define acc (x \'a (y (if \'a 96 47) (x #f 14 #t))))\n; TODO\n(define fact #t)\n(define lst #t)\n(let ([x (if (total) (< (cond [\'a "s4"] [else "s6"]) (* \'a 2)) (if (x lst #t #f) (if \'a 12 #f) (cond [#f 33] [else #t])))]) \'((fact (cond [#t "s0"] [else 97]) (total)) \'a))\n(define (f n) (f (x (acc) (cond [#t 58] [else #t])) (if (fact) (lambda (y) #t) (lambda (acc) 67)) (g total)))\n(g \'((+ \'a (+ \'a 90)) (let ([x acc]) (h)) fact) \'((n \'a (x \'a "s1") "s5") (lambda (fact) (lst "s3"))) 3)\n; note\n(lambda (total) (let ([f (if \'a (total #f \'a 54) total)]) 99))\n(define fact (< (n (y #f) (lst 25 x) (+ "s1" 86)) (n (total) (cond ["s3" #f] [else 93]))))\n\n; note\n(let ([lst #t]) (cond [acc #t] [else fact]))\n(show (+ a 2))\n(define (h f) "s0")\n; note\n(define (h total) (total))\n\n(define f (if 29 (cond [(n total "s3" #f) (n)] [else \'a]) (= (y \'a 15 #t) #f)))\n; TODO\n(define total (total (< (f 14 17 fact) (lst #t)) (total (cond [\'a \'a] [else "s0"]) (if #f #t y))))\n\n(define (total total) (- (if (h #t) \'(#t) (let ([lst #f]) \'a)) (cond [y 13] [else (f #f #f lst)])))\n(define (fact n) \'((acc (if h \'a \'a) total) \'a))\n; TODO\n(f "say \\"hi\\" now" "a\\tb")\n(a b c)\n(d)\n(e (f g) (h i))\n(when ; note\n a b c)\n; a b c\n(define (y lst) (if (acc \'(acc #t #t)) (if (lambda (y) #f) (if \'a #t #t) (- \'a 7)) (n (g g "s9") "s9")))\n(define lst 39)\n(* #f (h (total (* #t 59)) (x (cond [\'a "s0"] [else #f]) (h h #t)) (fact)))\n(define g (let ([fact (x)]) (f (n #t))))\n; a b c\n(define f (x #t))\n(define (f x) (- (acc \'a) lst))\n#t\n(define f (h (y lst 6 (let ([y lst]) #t))))\n; note\n(define y (g))\nh\n(total \'(x #f (f (* #f #t))) n (fact \'a))\n(define lst (lst (x) (lambda (lst) (x "s4" "s8"))))\n(define (sq x) (* x x))\n(sq 3)\n(cond [(= x 2) 3] [else 4])\n42\n(f ... x)\n(cond [... 1] [else ...])\n(define x (- (= (y n) \'a) g))\n"s9"\n(define lst #t)\n(define x \'(#t h (h (acc))))\n(define (sq x) (* x x))\n(sq 3)\n(cond [(= x 2) 3] [else 4])\n42\n\n(fact #t #f (total (acc) (lambda (y) (lst #f h)) (if y (let ([lst x]) #t) (cond [fact \'a] [else #t]))))\n(define acc (y))\n(cond [(f) (y "s6")] [else \'a])\n(define (n y) 96)\n\n(define (fact g) (let ([acc "s6"]) #f))\n; note\n(< (g (f) (if (total \'a) (if 14 f 25) \'(g))) (f))\n(define (h h) #f)\n(cond [(cond [(y (f) (if #f #t \'a) (acc)) (* #f (n \'a g))] [else (h (f) (lambda (total) "s3") (h \'a #t))]) (h (n (total \'a x)) (n (lambda (f) total) (total "s9" x) 40) fact)] [else (let ([fact g]) (cond [(fact \'a #f) (cond [#t #f] [else "s0"])] [else (lst "s0")]))])\n\n; note\n(x \'a g)\n(define (fact n) "s8")\n(define y (lambda (g) n))\n(define y (lambda (y) (n \'(x) (lst) (+ "s5" x))))\n(define (y lst) \'a)\n(define (h n) (lambda (fact) (if total (cond [total 12] [else #t]) (lst))))\n(y total (let ([h y]) #t) #f)\n; a b c\n(acc (n x))\n(define lst (lst "s9" (g 73 (let ([x #f]) g)) "s1"))\n(define (n total) #f)\n\n(define (y y) "s3")\n(local [(define a 1) (define b 2)] (+ a b))\n\n(define (f g) (y))\n; note\n(define (total g) 88)\n(define h (lst))\n(define (total fact) (= (if (y "s9" 21 x) (- "s0" lst) (if \'a n 25)) (acc)))\n(define (lst y) \'(\'a))\n(define (total f) (f (lambda (g) (g #f #f \'a))))\n(define (h x) #f)\n\n\'a\n(doSomething (add 34 foo 5234) param2)\n(doOtherThing param3)\n\n\n(define fact (* (h "s2" \'a) (if (n \'a n "s5") \'a (g "s7" y \'a))))\n(define lst \'a)\n\n(define (lst g) #f)\n; note\n(< (if (cond [(h acc \'a #t) (if acc "s0" 56)] [else (- x "s8")]) (let ([h (lambda (f) "s8")]) (let ([h "s6"]) #t)) (x (fact h) (fact "s3") #f)) (h))\n\n(define (h y) (< (x) (acc (lambda (n) \'a) (= "s7" n))))\n; a b c\n(if (if (+ (acc) (cond [\'a #t] [else "s9"])) (acc \'(91 #f \'a) 99 (if \'a "s5" 1)) #t) (if \'a \'a (< x \'(fact #t))) (if (= (< 61 \'a) (x 54 11)) (if (f) #t (g "s8")) (if \'(\'a lst) "s6" (cond [#f #f] [else #t]))))\n"s2"\n(cond\n  [(positive? -5) (error "doesn\'t get here")]\n  [(zero? -5) (error "doesn\'t get here, either")]\n  [(positive? 5) #t])\n(define x 5)\n(f 1 2)\n(if (> x 1) 2 3)\n(g y)\n; a b c\n(cond\n  [(positive? -5) (error "doesn\'t get here")]\n  [(zero? -5) (error "doesn\'t get here, either")]\n  [(positive? 5) #t])\n(define (acc n) (cond [27 (h "s0" (let ([total #t]) total) (lambda (n) #f))] [else (+ (lst #t 0) (lst \'a \'a #f))]))\n(define (x total) #t)\n; note\n(define (n n) (= (let ([total (= 99 #f)]) (if 30 g 83)) (y)))\n(g (f (if (if "s9" \'a h) "s0" (let ([acc #t]) f))) (total) (fact))\n(if \'a total (fact))\n; a b c\n(define fact (x \'((g) (let ([g #t]) \'a) (g))))\n(define x 94)\n(define total (< (acc (= "s3" #f)) \'(y (total 19))))\n(define fact \'a)\n(* x (let ([f (fact "s6" (if f n "s7") "s8")]) (if (cond [#t fact] [else "s1"]) total #f)))\n(define (n g) (lambda (y) (let ([g (lst "s7" #t 67)]) (f))))\n; a b c\n(define (f lst) (* \'((let ([x 3]) y) (fact 27) y) (if #f y \'(f total "s2"))))\n(define total y)\n; TODO\n#f\n(define x (lambda (y) "s9"))\n\n(define n (f (cond [f \'a] [else #f]) (total (cond [70 y] [else \'a]) (- #f #t)) (let ([fact (cond [\'a fact] [else #f])]) (if 12 50 #f))))\n(define fact 58)\n(fact (if (+ (h #t #f) "s2") #t total) (lambda (acc) y) (* (lambda (acc) (n 20 \'a #f)) (acc (lst 66 \'a) fact (acc 94 #f))))\n(y 84)\n(define x 5)\n(f 1 2)\n(if (> x 1) 2 3)\n(define y (n (y (let ([lst \'a]) \'a))))\n(define (f n) (let ([n (< (lst) (+ 32 f))]) "s1"))\n(lambda (x y) (+ x y))\n(define (sq x) (* x x))\n(sq 3)\n(cond [(= x 2) 3] [else 4])\n42\n',
    steps: [
      {
        op: "insertTemplate",
        t: 0.9227902286220342,
        a: 0.9945187589619309,
      },
      {
        op: "undo",
      },
    ],
    motion: "full",
  })
);
it(
  "seed 158348: the undo of an edit that changed thousands of children of one block does not count the gaps of the block for each of them (jsdom took a minute: an HTMLCollection read by index is slow)",
  replay({
    engine: "jsdom",
    seed: 158348,
    language: "python",
    code: '# a comment\ntotal = 0\nfor x in [1, 2, 3]:\n    total = total + x\nprint(total, "done")\nif (lambda y: None):\n    while 29:\n        n = acc() < acc()\n        total = True\n        h.fact([acc(93, "s0", 5), y("s3", "s6")])\n\ntotal(lambda total: h("s1", "s1", y), y(y("s5", True), h()))\n# note\ntotal([g(), {None: True}], f.total() + "s9", {y(): {53: None}})\n# a b c\nf = acc(n(60)) * (lambda fact: True)\nfact = "s3"\n# TODO\nlst = {[lst(True)]: x() == True == "s5"}\n# TODO\nfact = True\ndef create_subprocess_exec(program, *args, stdin=None, stdout=None,\n                           stderr=None, loop=None,\n                           limit=streams._DEFAULT_LIMIT, **kwds):\n    if loop is None:\n        loop = events.get_event_loop()\n    protocol_factory = lambda: SubprocessStreamProtocol(limit=limit,\n                                                        loop=loop)\n    transport, protocol = yield from loop.subprocess_exec(\n                                            protocol_factory,\n                                            program, *args,\n                                            stdin=stdin, stdout=stdout,\n                                            stderr=stderr, **kwds)\n    return Process(transport, protocol, loop)\n\n\n# note\nx = {[17, fact] * 17: y(True)}\nwhile None:\n    n = "s9" < g\nlst = True\nfact = True\n\nif __name__ == "__main__":\n    mode("logo")\n    msg = main()\n    print(msg)\n    mainloop()\n\n# a comment\ntotal = 0\nfor x in [1, 2, 3]:\n    total = total + x\nprint(total, "done")\n# TODO\n# TODO\ndef lst(y, f):\n    lambda f: lambda g: acc.h()\n[[47, "s3"] - f]\ny.y([{None: g}])\nwhile "s7":\n    def n(y, g):\n        y = lst(40)\n        83\n        55\n    lst = lambda y: "s6"\n    for fact in None:\n        y = "s6" - {True + None: "s1"}\n\n# note\ng = "s7"\nif None * lst():\n    fact = {[] == [True]: total(None) + (lambda f: None)}\n    fact = lst(g)\n["s7"]\n\nx = n(None)\n# note\ntotal == [lst] * fact(56, "s0", h) - total.g(lst)\n\ndef h(n, x):\n    n()\n    return acc\n\ny = lambda n: True\nwhile acc.acc(82, True - x):\n    total(g())\n    h = True\nfact = {g(y(y, f, None), True < "s2", lst(True, True)): lambda y: "s7"}\ntotal = "s9"\nwhile n:\n    g()\nx = y()\ntotal(None, acc(lambda g: total, n()))\nTrue\nwhile x.total(lambda lst: "s7"):\n    x = h()\nfrom turtle import Shape, Turtle, mainloop, Vec2D as Vec\n\nG = 8\n\nlst(x(), True == True - n.x(None))\nx([True, {total: "s7"}, {"s6": 51}], [True, h("s9")])\nf = n([n(None, n, None), None - None], [total()])\n\n# note\nn = x.total(g)\ndef g(f, g):\n    return lst(lst(55), n(h, "s1"))\n    return acc(fact())\n    "s1"\nif None:\n    while lst.h() < g - y:\n        total\n        y = []\n        f = lambda g: total\nelse:\n    y()\n    g(None, f(h, x, lambda fact: 32))\n[lambda y: h(None), None]\nif h(f(58, None, None), True, h("s5", 53)):\n    g = acc.n({None: True} * "s6")\n    lambda lst: lambda g: [5, None]\nelse:\n    g\n    while (lambda f: n(None, "s6", None)):\n        total = lambda f: n(acc.x())\n        x = f\n    for f in True:\n        total = f() - y()\n        f = fact()\n"s3"\n\nf = True\n\ndef fact(n, fact):\n    for n in fact(True, None):\n        return x()\n    def total(f, n):\n        n = [x(lambda acc: h, []), True, total.total()]\n        return lst\n    x(f(None, 35, True), lst(None, True), lambda g: n) - 67\n\nif "s2":\n    def y(h, n):\n        [86]\n        return 91\n        return True\nelse:\n    n(lambda h: acc("s1", None), 88, True)\n    lst()\nNone\n# a b c\ndef f(y, lst):\n    lst(fact(), g(y), acc)\n    for g in 52 < "s2":\n        return {{True: "s9"}: None}\n    for x in "s1":\n        h = x({total + None: "s7" * None}, {(lambda acc: True): True})\n        {None: acc()}\ng(lambda acc: {x: 82}, h(True, y("s3", 43, total)), None)\nTrue\nn = n(lst(n()), [None < "s2"], None == "s0")\nacc = h(True, {total("s0"): "s8"})\nwhile (lambda acc: f("s8", True)):\n    "s7"\n    lst = "s4"\n    acc = True\n\n# note\nif n(None < True):\n    if [91, True] == fact:\n        [lambda y: None, n()] + True\n        y\n        n = True\n    else:\n        y = True\n        h = None\n        total(y)\n    for total in (lambda total: True):\n        f = x()\n        y = [17, x(None, "s9") == x(), h(n(), f(), True)]\nelse:\n    total = g(63, True + "s5" < n(None, True, "s7"))\n    acc = lambda y: {total(lst): fact(None)}\n    y = lst.f()\nTrue\nf = True\nTrue\ndef lst(fact, n):\n    for total in h(True, "s0"):\n        x = True\n    if 90:\n        lst = True\n        lst = y(fact(), 80, acc)\nf(h(y(68, 37, "s3"), "s1"))\nh = []\nh = y("s3", lambda g: [None, None])\nlambda total: lambda h: "s0"\n\nfor x in (lambda y: g):\n    y = y.g() + None\nwhile (lambda fact: True - x):\n    h(x, x(acc.x(None), True, lst))\n    lst = f(fact(50, total.lst("s9"), "s5" + n))\ng = {"s7": 31}\n\ndef y(lst, f):\n    if None < "s8" < "s9":\n        return {{13: None}: 58}\n        acc = f()\n        return y([1, "s1"], y("s1"), "s4")\ng([27, lst, 18], lambda h: None) == "s5"\nTrue\n# note\ndef f(y, n):\n    for f in 99:\n        []\n        return [True, x.h(33)]\n        lambda x: y()\n    g = []\nlambda g: True\n\nx()\n{"s4": f.total() + x}\n# note\ny = "s5"\ndef acc(y, total):\n    lst = fact(x, {x(True, True): [True, True, 73]})\nimport codecs\n\n### Codec APIs\n\nh = 96\ng = [True, "s3"]\nf.x("s4")\n{x({"s7": 65}): fact}\n\nn([71, lst], fact(g("s9", None)), 73)\ndef g(x, n):\n    x.h()\n    for acc in x < 78:\n        lambda lst: f * n(82, 1)\n        n.n(93 < True) - "s3"\n        x = h\nn.n([n.lst(), lambda total: "s1", lambda g: "s4"])\nfact = total([g.h(), None, acc])\n\n# note\n79\n\ndef g(h, y):\n    y = lambda fact: True\nn = h\n# note\nh(62)\nNone - None\nfor x in (lambda fact: None):\n    x = "s4"\n\nf(f) < y(y(x), True)\nif total(y(None)):\n    n = n(None)\n\nif __name__ == "__main__":\n    mode("logo")\n    msg = main()\n    print(msg)\n    mainloop()\n\nlst.fact()\nn()\n\ng = lst\nwhile g([73, "s5", "s2"], lst(True, "s7"), lambda acc: None):\n    def lst(total, total):\n        n = True\n    y.acc([{True: g}], x(True))\nacc = True\n# TODO\nif g + x.fact():\n    def f(acc, h):\n        x = lambda f: "s8"\n    x = g(60)\n    g = g()\n\ny = [[lambda x: 67], x(total - "s2", True)]\n# TODO\nwhile 83:\n    lst = g\n# note\nh = True\nif None:\n    for fact in g(acc):\n        "s3"\n        f = h + n({True: "s3"}, 75 + True)\n        x = {None + lst(None, "s0"): 88 * f()}\nh.n()\n5\n# TODO\nn = []\n[n(None, "s1", f.f(None)), [n(86, "s3", None), acc], lambda x: f.f(x, "s9")]\n# TODO\ndef total(f, acc):\n    while y({None: "s0"}, True):\n        x = y()\n        total(lambda f: None) < total()\n        fact = h(lambda acc: 24, total(g), h.lst(1, "s0")) == True - lst < fact.total()\nNone\nlambda y: {5: "s3"}\n# a b c\nh = 80\nfor y in {80: f}:\n    fact = y("s4", f(y(acc, True, acc)))\n    def g(fact, acc):\n        total(f(lambda x: total, "s6"))\n\n# TODO\nif True < acc.fact("s8"):\n    None\n\nfor n in acc():\n    for total in g + n:\n        acc([29, None, "s0"] + None, "s1")\n        lambda x: y(None + "s5", True - lst, lst(38))\n    lst = True\n    fact\n\nx\nwhile None:\n    [lambda n: 80 * True, 24, 36]\nfor x in {True: fact}:\n    y = x\n    h(5, g(lambda g: None, "s9" < fact), "s3")\nfor acc in x * "s0":\n    f = n()\n    total([acc, acc, None] * {"s1": True}, {acc: acc} + {"s4": "s8"})\n    if None:\n        x = lambda h: lst.x(True, "s7") < 10 * "s3"\n        n = g(lambda g: total.n(True))\n        lst.g()\n# note\ndef y(y, g):\n    return h - acc(None)\n    return "s2"\n# TODO\nif True:\n    h = "s6"\ndef f(n, n):\n    y = acc\n    acc.total()\n    lambda total: total\nif {fact(g, 34, True): total(y)}:\n    y = h(total.n(), fact + acc(17, 93))\n# TODO\nfact.n(None * True, lambda fact: True) * acc(g(True, g, None), x("s3", True, None))\nif {[]: "s0" - "s7"}:\n    for lst in True < True:\n        fact.x()\n        y([lambda f: True], lambda g: lambda g: True, "s0")\n        []\n    while (lambda lst: x.fact("s6", "s4")):\n        total = lambda fact: h("s7", 29, acc) == [None]\n\n# TODO\ndef tree(tlist, size, level, widthfactor, branchlists, angledist=10, sizedist=5):\n    # benutzt Liste von turtles und Liste von Zweiglisten,\n    # fuer jede turtle eine!\n    if level > 0:\n        lst = []\n        brs = []\n        for t, branchlist in list(zip(tlist,branchlists)):\n            t.pensize( size * widthfactor )\n            t.pencolor( 255 - (180 - 11 * level + symRandom(15)),\n                        180 - 11 * level + symRandom(15),\n                        0 )\n            t.pendown()\n            randomfd(t, size, level, angledist )\n            yield 1\n            for angle, sizefactor in branchlist:\n                t.left(angle)\n                lst.append(t.clone())\n                brs.append(randomize(branchlist, angledist, sizedist))\n                t.right(angle)\n        for x in tree(lst, size*sizefactor, level-1, widthfactor, brs,\n                      angledist, sizedist):\n            yield None\n\n\n# note\nif {h: "s0" * True}:\n    def lst(x, acc):\n        None\n\nclass MSVCCompiler(CCompiler) :\n    """Concrete class that implements an interface to Microsoft Visual C++,\n       as defined by the CCompiler abstract class."""\n\n    compiler_type = \'msvc\'\n\n    # Just set this so CCompiler\'s constructor doesn\'t barf.  We currently\n    # don\'t use the \'set_executables()\' bureaucracy provided by CCompiler,\n    # as it really isn\'t necessary for this sort of single-compiler class.\n    # Would be nice to have a consistent interface with UnixCCompiler,\n    # though, so it\'s worth thinking about.\n    executables = {}\n\n    # Private class data (need to distinguish C from C++ source for compiler)\n    _c_extensions = [\'.c\']\n    _cpp_extensions = [\'.cc\', \'.cpp\', \'.cxx\']\n    _rc_extensions = [\'.rc\']\n    _mc_extensions = [\'.mc\']\n\n    # Needed for the filename generation methods provided by the\n    # base class, CCompiler.\n    src_extensions = (_c_extensions + _cpp_extensions +\n                      _rc_extensions + _mc_extensions)\n    res_extension = \'.res\'\n    obj_extension = \'.obj\'\n    static_lib_extension = \'.lib\'\n    shared_lib_extension = \'.dll\'\n    static_lib_format = shared_lib_format = \'%s%s\'\n    exe_extension = \'.exe\'\n\n\n    def __init__(self, verbose=0, dry_run=0, force=0):\n        CCompiler.__init__ (self, verbose, dry_run, force)\n        # target platform (.plat_name is consistent with \'bdist\')\n        self.plat_name = None\n        self.initialized = False\n\n    def initialize(self, plat_name=None):\n        # multi-init means we would need to check platform same each time...\n        assert not self.initialized, "don\'t init multiple times"\n\nf = "s5"\ndef lst(g, fact):\n    while acc(lst("s7")):\n        return lambda n: g(fact, True)\n        return lst(x, None, "s8")\nwhile {n(45, None, total): {None: True}}:\n    while (lambda g: True) + acc(None):\n        n = lambda y: y()\n    f = f([])\n    total = x(total(None, None) < n(), h(fact("s9", "s2", None), 35 * True), y())\nTrue\nf = h(None)\ng = lambda f: lambda lst: 82\nNone\n\nlambda g: g.n()\nx(lambda total: total(), h, y.g())\n\n# a b c\ng(5, total(x.lst(total, f), y()), [])\nfact = y\n\nf = lst("s2", f({69: "s4"}, fact.n(24, None)), lst())\nacc = fact("s4", g(), 9)\nTrue * 0 + n(93 == 95, lst.g(), n(n, True))\n\n52\nfor f in y == True:\n    None\n    for acc in 79:\n        total = x(None, y(None, None, True) < {67: x})\n        f = {[f(None), {"s6": fact}]: lambda lst: y.lst(None, 75)}\n        x(True, None == total.g())\n    y()\n[]\nif (lambda acc: lambda total: 13):\n    lambda y: {h: lst("s5", True)}\n    f = lambda fact: None\n    y(g() * total(53, 99, fact), [])\nlambda lst: {[fact]: [h]}\ntotal.n(g, total < 17 == "s3")\n# TODO\nacc\nfor g in None:\n    f()\n\nlst = g(y({None: None}), True, None)\n[77, [], g(acc("s9", lst), x.n(acc), f())]\n\nif n(y(x)):\n    g()\n    f = None\n    fact.f(fact)\n# TODO\nif y("s1" < True, n.lst(x)):\n    if 80:\n        h = None\n        f()\n        ["s2", "s1", "s4" * (lambda h: 3)]\n    total = lambda n: None\n    {(lambda fact: True): acc(None, None)} < g()\nTrue\n# note\nwhile None:\n    for n in "s4" * f:\n        y = fact(1)\n        n = total.y(lambda x: lst.h(), "s1")\n        g = None\nif g.lst("s8", 14) + None:\n    def acc(g, acc):\n        return g(None)\n        return f("s9") + "s8"\n    n = lambda f: (lambda acc: x) * lst()\ng\nh = "s9"\nif lst() < [19]:\n    h.x("s0")\n\n# a b c\nn = acc\n\nfact = None\n# TODO\nNone\nlst = y(48)\ntotal(lst.total(), {70: acc}, "s8") - f(acc(), "s2")\n# TODO\nn(fact(x.f()), {lst(): lst(True, n)}, None * {"s1": "s9"})\n\n[fact(acc < 52, "s4")]\nif 51:\n    if None:\n        f = "s8"\n        total = f(acc(lambda total: True), lambda n: acc("s8", fact, None))\n    else:\n        total(lst(y(3, 46), f(), 5))\n        g(28, [total])\n    for x in g("s6", "s3"):\n        f = x(x, [fact, True] < 69 < True)\n    def f(f, fact):\n        return {63: h("s8", fact)}\n        y("s4", None)\ntotal = True\n# a b c\nTrue\nNone * None < True * [lst("s8")]\n# a comment\ntotal = 0\nfor x in [1, 2, 3]:\n    total = total + x\nprint(total, "done")\nfor acc in total():\n    for g in True - "s6":\n        n = None\n\n# note\ndef acc(lst, h):\n    def x(g, f):\n        f = lambda fact: y("s4", g(39), fact(None))\n        []\n        y = lambda h: acc(total(None, True, 63), True - n, {"s8": True})\n    while {63: x} * (lambda y: "s1"):\n        11\n        return lst < acc()\n    while x():\n        return 34\n        total(y())\n        return f(y(), h(None), acc(total))\n# note\nNone == None - "s6" - x == {f: []}\ndef x(x, h):\n    x({acc(): total()}, True, lambda lst: 29 == True)\n    g = total(None, lambda x: "s3")\n    for f in g(None, True):\n        f = lst\n        return "s7"\nf = {58 == lst(): y()}\nh = g(h() - None, fact(g, "s0", y) + f(88, None, None))\nx(acc([h, None], total.g("s6", True)), n(), None)\n# a b c\ndef h(fact, n):\n    def acc(lst, g):\n        acc = total(None, y.h(lambda fact: None, x(None)), None)\nn = fact.total("s0", None) * (lambda lst: True) - (lambda h: lambda total: acc)\n# a b c\nx.lst(lst.x(), [x, y(None, True, None), True])\n\nfact = lambda h: 24\n# note\nn = fact(h.fact())\ng(62)\nlst(lambda h: 14, total("s8", acc)) * [fact.fact(44, None)]\ndef x(lst, y):\n    total(True) + fact(total(total))\n    True\n    g()\n\ntotal = n(f(h.acc("s0", acc), lambda x: 64, lambda y: "s5"), True + h(True, fact, None), None)\nlambda acc: x(26 * "s1", lambda total: 78, x * acc)\n# TODO\ntry:\n    import threading\nexcept ImportError:\n    import dummy_threading as threading\nif None:\n    if acc():\n        total = acc()\n        h = "s5"\n    for acc in [33, "s4", "s4"]:\n        True == x(lambda fact: None)\n    if x:\n        y = {g: f()}\n        n = [fact()]\nelse:\n    if True:\n        55\n        f = 84\n        y = f.x()\n# TODO\nif y(x, True, 47):\n    acc = {(lambda g: acc(y, acc)): True == None + n}\n    lambda acc: h(g, acc, fact("s0"))\n# TODO\n{"s8": None}\n\nTrue\ndef acc(total, x):\n    while 8:\n        fact = {n([], f(True)): [n.n(lst, "s7"), "s2" - 48, 33]}\n        acc = fact(lst("s6", lambda f: "s0", None + None))\n    while True - f(None):\n        return 52\n        h = True\n    if 37:\n        [g, [], acc(None)]\ny = lambda g: []\n# a b c\ndef x(f, y):\n    return 33\n    39\ng = True\nx = 1 + 2\nf(x, 3)\nwhile x < 9:\n    x = x + 1\n    g(x)\ny = 2\n# note\nfrom turtle import Shape, Turtle, mainloop, Vec2D as Vec\n\nG = 8\n\n# a b c\nwhile {{"s3": None}: True < 44}:\n    while n(f, None):\n        fact(n(acc, f, "s1") * x("s2"))\n        26\n    lst = None + None\nif (lambda x: f()):\n    def h(g, n):\n        return 55\n        return lst(51) * n("s6", acc, "s0")\n        total\n    def acc(lst, n):\n        total = y()\n        return lambda fact: lst(19, lst, "s0")\n        h = [g([True, None, None], y("s3", 65, h), h(None)), "s3"]\nelse:\n    48 * 15\n    while lst.acc():\n        g = acc.x(32, n(None * "s2", lst, "s9" == None))\n        x = [g() + (lambda x: None)]\n    fact\nwhile acc.g(lst * None, acc(True)):\n    g()\n    def acc(h, g):\n        acc(25, {None: 94}, h(x.total(lst, 72), g))\n        g = f.g("s6")\n    lambda f: h\nx = 1 + 2\nf(x, 3)\nwhile x < 9:\n    x = x + 1\n    g(x)\ny = 2\n\n_implicit_encoding = \'ascii\'\n_implicit_errors = \'strict\'\n\ndef _noop(obj):\n    return obj\n\nclass A:\n    def m(self):\n        return 1\nA().m()\nclass StreamReader(Codec,codecs.StreamReader):\n    pass\n\n### encodings module API\n\ndef x(g, f):\n    def total(f, total):\n        return g("s6", "s4")\n        {lst.n([]): n}\n        x.acc()\n\ndef acc(acc, x):\n    h = 55\n["s0"]\n# TODO\nfor g in [True]:\n    f = y\n    total = lst(lambda x: total(None, None), None * True, f(True, lst) * f())\n# a b c\nh.acc(None, x(f))\n\nimport random\n\n\nclass Block(Turtle):\n\n    def __init__(self, size):\n        self.size = size\n        Turtle.__init__(self, shape="square", visible=False)\n        self.pu()\n        self.shapesize(size * 1.5, 1.5, 2) # square-->rectangle\n        self.fillcolor("black")\n        self.st()\n\n    def glow(self):\n        self.fillcolor("red")\n\n    def unglow(self):\n        self.fillcolor("black")\n\n    def __repr__(self):\n        return "Block size: {0}".format(self.size)\n\n\nn = y < "s6" * 46\n# a b c\nif n():\n    lst = [fact(None < "s1", lambda y: True, True)]\nelse:\n    n = n(lambda fact: 8 == g, f.n("s3", lst("s2")), acc.x(h()))\n    def f(f, acc):\n        n(True, None, x())\n        total == None * y()\n        return total.lst()\n    def g(x, lst):\n        g(h)\n        return True\nfor fact in {76: None}:\n    y\n    "s6"\nf = [acc(True, None) - "s3", h.total(), x(None, True) < 47]\nfact()\n\n# TODO\nlst(g(), [None, True, "s2"], True) + ["s5", "s5", True] + [g, True, g]\nif h("s7", "s1"):\n    f(lst.x() < x(), lambda g: total(), (lambda acc: "s1") == True == fact)\n    n = None\n# TODO\ng = lambda y: "s1" < x(True)\n\nlst.fact()\ng({acc.fact(x, None): g()}, fact(True) == y("s2", "s2", g), n(None))\ntotal([{"s8": "s6"}, [g, n], "s5"], None, lambda y: True * 89)\ny = {h(acc(None, "s9"), None): [lst - True]}\n\n# TODO\nwhile (lambda acc: h()):\n    acc = y - lst\n    acc = [g(), lambda g: lambda lst: "s5", (lambda x: 93) == [66, 85]]\nh = 69\nf = n(f(), acc(True < True, 8 - None))\n# a b c\nlst = lst(None)\n# a b c\ndef g(lst, acc):\n    h = total()\n# TODO\nfact = {(lambda total: None): acc(None, "s8")} * h("s9", g.total(y, True), y())\ntotal(71)\nclass A:\n    def m(self):\n        return 1\nA().m()\n# a b c\n# note\n"s3"\nh = "s6"\nlambda f: g\ng = {fact: 80 + True} < {None: 2} - {"s7": 65}\nn() == f\n# note\nh = h()\n\ndef h(y, total):\n    while n:\n        return 97\n        return g(True)\n        return n(lst("s5", "s3"))\n    return "s2"\ntotal = acc(True, "s5" == h(True))\n\nclass A:\n    def m(self):\n        return 1\nA().m()\n\n# a comment\ntotal = 0\nfor x in [1, 2, 3]:\n    total = total + x\nprint(total, "done")\n# a b c\nfor fact in "s1" * "s4":\n    lambda lst: acc.x()\nfor h in (lambda n: "s5"):\n    True\n    for h in True:\n        f = g(g([], 98, {None: None}), f({"s6": True}, None))\n        True\n        [13, "s4" * None, lambda y: None] + [["s9", f, True], "s3" * None]\n    def fact(total, n):\n        return f(f, fact(lst), g(True, 87, "s5"))\n        f = 0\n        return [total("s5", None, None), "s7" - fact]\n\ndef total(y, y):\n    def fact(total, x):\n        None\nif acc * "s8":\n    y = None\nelse:\n    lambda lst: lambda total: {n: True}\n    "s6"\n    g = n()\nx = acc()\n[x(y), "s5" < True, {17: 69}] < (lambda h: True)\n# a b c\nn = lambda fact: y\ny(44)\nfact = h()\nif (lambda fact: lambda h: 35):\n    fact * 90\n    while h():\n        n = {True: [None, fact(True, None)]}\n        f = acc(4, x(acc()))\n        [lst("s6", None, None) * 60, g(n(True), y(None, 97), {46: f})]\n# a b c\nfor g in acc():\n    h = f(lst)\n\ntotal()\n\ng(acc("s6", None, g("s8")), lambda y: h(), True)\ng = [[]]\ny = lambda y: True < f(None, True, "s3")\n\n# note\nf = "s2"\n# a b c\n[lambda g: {True: 20}, 51, ["s6" + None, "s3" < "s1", fact(True)]]\ntotal = {lst(lst(True, None, True), None, {True: None}): [21, lambda y: 24]}\ng = y(None, 96 < "s0") - 89\nwhile acc(lambda h: 96):\n    def lst(g, n):\n        return None\n        return x(fact(34, "s7", 31), n)\n        return y()\n    [True, x]\nfact = [True, lambda g: [72], lst()]\n\nclass A:\n    def m(self):\n        return 1\nA().m()\nf = lambda lst: g(None + None)\nn = True\nwhile 13:\n    acc = acc(acc(lst(None), lambda total: 64, lst(n)))\n    for fact in fact("s1", None, "s2"):\n        {h: True}\n        g = "s1"\nwhile (lambda n: fact.acc(n)):\n    for total in {g: True}:\n        52\n        lambda h: [g(), "s4"]\n        acc = total\n    while y(n()):\n        f = x\n        fact = 62\n        f = y()\nh = lambda f: y()\nNone == x.fact()\nif __name__ == "__main__":\n    mode("logo")\n    msg = main()\n    print(msg)\n    mainloop()\n\nif (lambda x: lambda acc: "s3"):\n    None\n    if y.fact(None):\n        n = x\n    else:\n        f\nelse:\n    while f:\n        y()\n    lst(["s3", h.h(21), lambda g: None], total(h(True), fact(True, True)))\nf = acc(None, total.fact(x * None, acc))\n# note\ny()\ng()\ndef f(acc, acc):\n    for lst in total(80, 83):\n        return "s6"\n        return lambda x: lambda g: "s7"\n    return y(lambda f: 27)\n# TODO\nNone\nif [n(True, "s0", "s9")]:\n    for n in [True]:\n        h.n(n, [lambda x: "s3", "s7", lambda y: None])\n        None - acc()\n        y = x(lambda acc: h("s5", 86))\n    g = None\n    fact("s5")\nelse:\n    y = lambda total: [lambda h: y, y()]\n    h = lst(y(True, total("s3", g, 53), True), {g: lambda x: "s1"})\nx = 88\nimport traceback\ntry:\n    import fcntl\nexcept ImportError:\n    fcntl = None\n\ndef __dict_replace(s, d):\n    """Replace substrings of a string using a dictionary."""\n    for key, value in d.items():\n        s = s.replace(key, value)\n    return s\n\n[]\ntotal = None\nacc\ndef f(a, b):\n    y = a\n    return y\nf(1, 2)\n\n# note\ny = True\nh = (lambda n: True) < [None, lst()]\n[lst.acc(acc(f), "s0"), (lambda n: 85) < total(g, 81, 9), g - ["s6"]]\nlambda lst: lst.h()\nNone\nif ["s1", lambda total: True]:\n    while y:\n        y(g(total("s9", fact, n), "s1" + 84))\n        lst = 63\n        y = [[lambda g: None, x.y(total, "s7")], True, ["s6", None]]\n    f = "s6"\n# a b c\ntotal = 32 * n\nlst({{n: 73}: 47 + fact}, [])\nfact(True, 11 < True == ["s0", n], "s7")\nif x:\n    f(1)\nelif y:\n    g()\nelse:\n    h()\n[1, 2]\n',
    steps: [
      {
        op: "brokenText",
        a: 0.006719700759276748,
        w: "    y = (",
        nl: false,
        back: true,
      },
      {
        op: "undo",
      },
    ],
    motion: "reduced",
  })
);
it(
  "soak seed 190100: an edit inside a long block comment that follows other statements does not leave the tree without the statements before it (Lezer's incremental parse loses them: the text is read again)",
  replay({
    engine: "jsdom",
    seed: 190100,
    language: "javascript",
    code: 'if ((x) => true) {\n  const total = n;\n  let h = true;\n  for (const fact of true * true) {\n    x = x;\n    let acc = "s3";\n  }\n}\n// a b c\nfor (const x of x()) {\n  while (h(true * 34, null, 88)) {\n    let lst = "s0";\n    let g = 2;\n    acc();\n  }\n}\nconst fact = 12;\n// a b c\ny;\nn = lst.acc(total(f, null, "s2"));\n// a b c\nwhile (f(acc, 59, 18)) {\n  if ({a: total, b: fact(f, 99, g)}) {\n    var y = {a: null, b: h};\n    x = g(fact, "s0") ? "s3" : total(27, null);\n  }\n}\n// note\nh.x(y.x(12), true);\n\ng(h(true - 39));\nvar fact = x(null, n(fact.acc(), 39));\nvar g = n.f({a: fact, b: (n) => "s2"});\n// note\nfact ? "s6" : true - n ? n : 21 ? [(x) => 16] : x();\nvar x = lst([(acc) => 66, null < null]);\n\n// note\nh();\nvar acc = y("s9", {a: 15, b: g}, null + []);\n// TODO\nif (x()) {\n  while (88) {\n    const n = f(true, {a: x(null, "s9", null), b: null ? f : 31}, 50 ? n() : y("s2", "s6"));\n    let x = "s5";\n    var acc = 34 + [y(null)];\n  }\n  x = y(lst) < null === n;\n}\nacc = g() < h("s5", "s4");\nacc;\nfunction f(a, b) { return a * b; }\nf(1, 2);\nif (x) { f(1, 2); } else { g(); }\nfunction f(a, b) { return a * b; }\nf(1, 2);\nif (x) { f(1, 2); } else { g(); }\ndescribe("results of a worker", () => {\n  const lines =\n    JSON.stringify({ seed: 1, ok: true }) +\n    "\\n" +\n    JSON.stringify({ seed: 2, invariant: "focus", steps: [{ op: "key" }] }) +\n    "\\n" +\n    \'{"seed": 3, "ok"\'; // (cut: the worker was killed in the middle of a line)\n  test("passed, failed, and what was done", () => {\n    const r = lib.readResults(lines);\n    expect(r.passed).toBe(1);\n    expect(r.failures.map((f) => f.seed)).toEqual([2]);\n    expect([...r.done]).toEqual([1, 2]);\n  });\n  test("the first seed that was not done is the one that was running", () => {\n    expect(lib.missingSeeds([1, 2, 3, 4], lib.readResults(lines).done)).toEqual(\n      [3, 4]\n    );\n    expect(lib.readResults("").done.size).toBe(0);\n  });\n});\n\nwhile (y(6 + true, g("s4", "s4"), acc("s2"))) {\n  while ([]) {\n    y = lst(true ? 40 : 77, true, null);\n    const h = true;\n  }\n  if (true) {\n    lst;\n    let n = 9 ? y(f(true, 25, null), true) : {a: (h) => "s7", b: lst.acc(78, true)};\n  }\n  function h(total, n) {\n    return "s8";\n    return h(fact(null), acc(true, h), g(86));\n  }\n}\nfor (const f of h) {\n  35;\n}\nconst lst = true;\nif (lst - true) {\n  let n = x;\n} else {\n  let f = g(x());\n  n(x(null, (acc) => "s3"), n.h({a: n, b: null}), x < "s1" ? {a: true, b: null} : "s4" ? true : true);\n}\nwhile (total(null < 23, [98, true, true], x(h, 75))) {\n  var h = {a: {a: "s3", b: "s9"}, b: [[null, true], true]};\n  (x) => h() === g("s2", true);\n}\nwhile (f()) {\n  fact = n();\n  var acc = 71 ? ["s8", 28, 51] - (h) => 99 : [{a: null, b: acc}, true ? null : "s8", [y, null]];\n}\n\n// note\nn([null] < true);\n// note\nfor (const f of "s9" + acc) {\n  function g(fact, total) {\n    acc = f(total.fact(lst), g(true, f, 38), acc());\n  }\n  for (const x of 5) {\n    var n = {a: h([], 88 ? true : null, "s8" < null), b: x};\n    true;\n  }\n}\n\n// note\nfor (const lst of [97, null]) {\n  total = [f, true];\n  if (null) {\n    g;\n    const y = acc.fact({a: h, b: true} ? true : "s8");\n    f.n([]);\n  }\n}\nconst g = (lst) => (g) => total();\nif (lst) {\n  while (true) {\n    var f = true;\n    const lst = (acc) => (acc) => null;\n    const x = n("s5");\n  }\n  h(g(lst, 62, x), true, {a: 59, b: null}) < y(null, "s0") < true;\n  ({a: [x(), {a: null, b: true}, fact(null, "s5", 64)], b: 7 ? null : 43});\n} else {\n  for (const x of 26 < "s0") {\n    var fact = {a: 81 ? null < true : 92, b: g((g) => null, {a: true, b: "s3"}, total(63, 77, g))};\n    g([[]]);\n    true;\n  }\n}\nif (total("s1", y, null) ? h.fact() : (acc) => "s5") {\n  g = g(x * "s6", true, 49 ? 78 : 13);\n} else {\n  function h(fact, total) {\n    y(true ? true : null + total(), null, y());\n    h();\n  }\n}\nfor (const g of "s7") {\n  y(acc((h) => true, (lst) => h), null);\n  h();\n  total(null, (x) => g - 18);\n}\n\nwhile (true) {\n  function fact(lst, lst) {\n    acc([y], g.n(true, "s7"), h(47, 2, null)) ? y() : 82 < [];\n  }\n}\n// note\nif ((y) => "s7" + "s7") {\n  var acc = acc(null, x) ? lst + "s5" : fact ? "s4" : fact - acc(x.lst(fact));\n  var total = h(true, null, true);\n}\n\n// note\nf({a: total, b: true}) === lst([66]);\n({a: 87, b: [10, 80]} ? [lst.fact()] : total);\n\nfunction lst(h, f) {\n  true;\n}\nlst = 86;\ntotal = h(null * "s5");\nconst base = require("../../../packages/codemirror-blocks/webpack/example.config.js");\n\nconst group = (name, test, priority = 20) => ({\n  name,\n  test,\n  chunks: "all",\n  priority,\n  enforce: true,\n});\n\n\nconst f = n(acc(67, true), fact(true * "s0"));\n\nnull ? n.lst(acc(lst, 83, x), true < 97) : "s0";\n\nclass A {\n  m() {\n    return 1;\n  }\n}\nnew A().m();\ndescribe("promoting a failure to a regression test", () => {\n  const replay = JSON.stringify({\n    code: "(f x)\\n(g)",\n    steps: [{ op: "cut", r: [1, 2, 3, 4] }],\n  });\n  const records = [\n    { seed: 7, signature: "cut :: bad", problem: "bad", shrunkTo: 3, replay },\n    { seed: 9, signature: "cut :: bad", problem: "bad", shrunkTo: 1, replay },\n    { type: "crash", seed: 7 },\n  ];\n\n  it("finds a failure by seed or by signature text (the smallest)", () => {\n    expect(lib.findForPromote(records, "7").shrunkTo).toBe(3);\n    expect(lib.findForPromote(records, "CUT").seed).toBe(9);\n    expect(lib.findForPromote(records, "nothing")).toBeNull();\n  });\n\n  it("prints an it() in the format of the once-broke block", () => {\n    expect(lib.promoteCase(records[0])).toBe(\n      [\n        \'  it("seed 7: bad", () => {\',\n        "    check({",\n        \'      code: "(f x)\\\\n(g)",\',\n        "      steps: [",\n        "        {",\n        \'          "op": "cut",\',\n        \'          "r": [\',\n        "            1,",\n        "            2,",\n        "            3,",\n        "            4",\n        "          ]",\n        "        }",\n        "      ],",\n        "    });",\n        "  }, 120_000);",\n      ].join("\\n")\n    );\n  });\n});\n// TODO\nconst url = (name) =>\n  "data:audio/mpeg;base64," +\n  fs.readFileSync(path.join(dir, name)).toString("base64");\n\n\nlet fact = "s7";\n\nconst x = n();\nif (g((acc) => true)) {\n  var h = {a: fact(), b: x};\n} else {\n  var h = (lst) => h() - h();\n  n(g, null, acc() - h());\n}\nfact = fact(1, g) * "s3" + true;\nvar g = fact.y();\n// a b c\nfunction n(x, total) {\n  let lst = true;\n  let h = lst({a: null, b: y}, fact(null, "s1")) - "s2";\n}\nfunction f(a, b) { return a * b; }\nf(1, 2);\nif (x) { f(1, 2); } else { g(); }\n\nmodule.exports = require("../codemirror-blocks/.babelrc.js");\n\n\nconst total = true * fact;\nconst lst = lst.lst();\n\nfunction n(f, g) {\n  g;\n  function f(g, g) {\n    return [lst];\n    return y([true, null], "s5" - "s3", [null, 24, null]);\n  }\n  while (x.h(total(true, 44, 2), x(null, fact))) {\n    return null;\n  }\n}\nwhile (total * 86) {\n  if (g.n(6)) {\n    const g = fact((acc) => fact(1, acc), (total) => (x) => 29, {a: null, b: "s6"} - total(y));\n    acc();\n    const h = true;\n  } else {\n    let total = null;\n  }\n}\nfunction total(y, x) {\n  const y = 57;\n}\n\n// note\nconst x = "s8";\nnull;\nconst fact = x(h) ? n(fact - "s5", "s0") : null;\n(lst) => (fact) => true;\nconst total = total;\nacc(null, [] ? 93 === x : (y) => null);\ntrue;\nfunction y(lst, acc) {\n  if (h([true, null, true], true * "s2")) {\n    return lst(y(), x, 94 < true);\n    var x = n({a: true ? true : null, b: h ? "s9" : true});\n  }\n}\n({a: null, b: "s3"});\n\nx.g(null, "s6") - true - n() - y("s1", true, 88);\n// TODO\nlet f = lst.y();\n// TODO\nfor (const acc of acc(null)) {\n  const acc = true;\n}\nfunction n(n, lst) {\n  while (true) {\n    let h = 81;\n  }\n}\n\n// a b c\n6;\n\nif (89) {\n  var acc = fact(x.total(), x.lst(h - "s6"), x(n(f, null, h), true, 32 ? true : 8));\n} else {\n  if ([true, 25] ? {a: 70, b: null} : null < null) {\n    var x = h() - "s0" ? "s2" : null + f(true);\n    const x = total({a: 35, b: n}, acc, true);\n  }\n}\n// a b c\nnull;\nfunction lst(g, h) {\n  x(null * null);\n  x(h(), true === 56, {a: null, b: null}) < {a: "s6", b: acc(3, true)};\n}\n\nimport "codemirror/lib/codemirror.css";\nimport "../lib/css/codemirror-blocks.css";\nimport "@bootstrapworld/wescheme/css/wescheme.css";\nimport "@bootstrapworld/routine/css/routine.css";\nvar x = null;\nfor (const f of n("s5")) {\n  acc = [true];\n  null;\n}\n\n\ny(lst, null, [x, null] ? true : f.acc());\n// TODO\nif (g(fact(), y, y())) {\n  1 + null;\n  var fact = null;\n  if (86) {\n    var total = (x) => y;\n    var n = y(null ? "s8" : true) ? (n) => true ? total : 53 : true ? null : (h) => true;\n  } else {\n    81;\n    let n = null + acc(true, 11) === n(true, fact);\n  }\n}\n// TODO\nfact();\ny();\n// note\nn = f(acc.h("s9", null));\ntrue;\n\n// TODO\nfor (const fact of (fact) => 87) {\n  g({a: (h) => total, b: "s2" ? null : 40}, 97, 18);\n}\nacc(x(), n(), 33);\nconst validAction = (a) =>\n  !!a && (Object.hasOwn(EVENTS, a.type) ? EVENTS[a.type](a) : validState(a));\n\nconst validState = (a) =>\n  ACTIONS.has(a.type) &&\n  (a.type !== "SET_AST" || typeof a.code === "string") &&\n  (a.type !== "SET_BLOCK_MODE" || typeof a.enabled === "boolean") &&\n  (!["COLLAPSE", "UNCOLLAPSE"].includes(a.type) || Number.isInteger(a.nid)) &&\n  (a.type !== "SET_FOCUS" || a.nid === null || Number.isInteger(a.nid));\n\n/**\n * The report in an issue body: `{ report, warnings }`, or `{ skip }` with the\n * reason when there is none we can use (an old-format issue, a block that\n * does not parse, the wrong shape).\n */\n\nif (true) {\n  function fact(f, acc) {\n    ({a: x.fact("s0"), b: []});\n    y = (x) => n === null;\n    let lst = 47;\n  }\n}\nif ("s9" - x.y()) {\n  n((x) => y("s3", "s3", null), true, true);\n  g;\n} else {\n  true;\n  g({a: n, b: 64}, lst(45, "s8", null), true) - lst ? n : "s7" ? f : h;\n  y.n(n() * g);\n}\ny - (n) => g(true, 24, true);\nx = [n] + y;\n// note\nvar lst = "s3";\n\nfunction fact(acc, fact) {\n  const f = null;\n  total;\n}\n\n// note\ntrue ? true : (x) => 7;\nx = y(g(null, lst), lst("s1"), true);\nif ((y) => y === y * null) {\n  var h = y(25, fact) ? g() : [] === {a: h(true, 93, lst), b: null};\n  function g(x, g) {\n    [];\n  }\n} else {\n  const f = (y) => "s9";\n}\n\nif (80) {\n  null;\n  n.h("s3", 50);\n  const n = "s3";\n} else {\n  while (null) {\n    total();\n  }\n}\nvar f = fact(true ? f : n(), true, lst("s9" === null, "s3"));\nconst h = y(null) < f(53) - [] < true === null;\nvar fact = (f) => g;\n',
    steps: [
      {
        op: "textEdit",
        a: 0.6268443816807121,
        len: 0,
        w: '"',
      },
      {
        op: "pasteText",
        a: 0.35469670267775655,
        text: "true",
        before: false,
      },
      {
        op: "key",
        key: "Shift+ArrowRight",
        a: 0.9802694618701935,
      },
      {
        op: "editBox",
        a: 0.9442341290414333,
        text: "",
        accept: true,
      },
      {
        op: "moveNode",
        a: 0.23414846695959568,
        b: 0.5315286284312606,
      },
      {
        op: "textEdit",
        a: 0.8761020463425666,
        len: 3,
        w: "12",
      },
      {
        op: "insertText",
        a: 0.8594940348993987,
        b: 0.19388199946843088,
        text: "[1, 2]",
      },
      {
        op: "pasteMulti",
        a: 0.8914717386942357,
        text: '"s"\n1',
        accept: true,
      },
      {
        op: "moveNode",
        a: 0.4231138832401484,
        b: 0.6861899769864976,
      },
      {
        op: "insertTemplate",
        t: 0.5317302881740034,
        a: 0.35939228697679937,
      },
      {
        op: "brokenText",
        a: 0.40154886641539633,
        w: "/* open",
        nl: true,
        back: true,
      },
      {
        op: "textEdit",
        a: 0.5825368252117187,
        len: 2,
        w: "12",
      },
      {
        op: "editBox",
        a: 0.7509843742009252,
        text: "x",
        accept: true,
      },
    ],
    motion: "reduced",
    editor: {
      lineNumbers: false,
      lineWrapping: false,
      collapseAll: false,
      reconcile: true,
      anchors: true,
      fastErrors: true,
      skipRoots: true,
      activityLimit: null,
    },
  })
);
it(
  "soak seed 197686: removing a stray `#` that touches a `|...|` token the grammar has no block for is no separator question (the removal oracle skips it)",
  replay({
    engine: "jsdom",
    seed: 197686,
    language: "scheme",
    code: '(f "say \\"hi\\" now" "a\\tb")\n',
    steps: [
      {
        op: "pasteMulti",
        a: 0.2659437854308635,
        text: "(g 1)\n(f)",
        accept: false,
      },
      {
        op: "brokenText",
        a: 0.9345934998709708,
        w: "#|",
        nl: true,
        back: true,
      },
      {
        op: "brokenText",
        a: 0.4619680840987712,
        w: "#|",
        nl: false,
        back: true,
      },
      {
        op: "removeNode",
        a: 0.6841320854146034,
        b: 0.5753326220437884,
      },
    ],
    motion: "reduced",
    editor: {
      lineNumbers: false,
      lineWrapping: false,
      collapseAll: false,
      reconcile: true,
      anchors: true,
      fastErrors: true,
      skipRoots: true,
      activityLimit: null,
    },
  })
);
it(
  "soak seed 202784: removing the element after a JavaScript elision leaves the elision's comma (`[, 2]` is `[,]`: the oracle does not count it as a stray comma)",
  replay({
    engine: "jsdom",
    seed: 202784,
    language: "javascript",
    code: 'const n = n.lst(total(true, null) ? "s7" ? null : "s2" : total * "s9", g(true ? true : true, total, [64, null]));\nvar fact = 93;\nlst = (g) => f;\nif (lst("s0" + y)) {\n  fact = f.n(lst);\n}\n"s8";',
    steps: [
      {
        op: "replaceDoc",
        text: "[1, 2]\ng(2)\n[1, 2]\n",
      },
      {
        op: "textEdit",
        a: 0.05530253006145358,
        len: 0,
        w: "`",
      },
      {
        op: "textEdit",
        a: 0.0701411368791014,
        len: 2,
        w: "",
      },
      {
        op: "removeNode",
        a: 0.2974080480635166,
        b: 0.3749263465870172,
      },
    ],
    motion: "full",
    editor: {
      lineNumbers: false,
      lineWrapping: false,
      collapseAll: false,
      reconcile: true,
      anchors: true,
      fastErrors: true,
      skipRoots: true,
      activityLimit: null,
    },
  })
);
it(
  "soak seed 220054: a removal far from a statement that took the comment after it (Lezer's incremental parse) is no change of the roots: the oracle compares only trees that are what a fresh parse gives",
  replay({
    engine: "jsdom",
    seed: 220054,
    language: "javascript",
    code: 'config.module.rules.push(\n  {\n    test: /\\.rkt$/,\n    type: "asset/source",\n  },\n  {\n    test: /\\.tsx?$/,\n    use: [\n      {\n        loader: "ts-loader",\n        options: {\n          // Point directly to your custom tsconfig that excludes tests\n          configFile: path.resolve(__dirname, "../tsconfig.build.json"),\n        },\n      },\n    ],\n    exclude: /node_modules/,\n  }\n);\n\nwhile (76 === 38) {\n  function total(acc, lst) {\n    lst(h(null, null * true, true + fact), lst(29, "s5", 54) < "s3");\n    return "s8";\n  }\n  "s3";\n}\nx = acc - true ? lst(y, null) : true;\n(f) => "s4" ? true : x * x(null, g, "s2");\n(y) => "s9" === y(true);\nn = [null];\nvar n = total;\n// TODO\nlst = true;\n// a b c\nfunction replayCommand(record, file) {\n  return `npm run soak -w @bootstrapworld/cm6-blocks -- --replay ${file ?? record.seed}`;\n}\n\n/** A readable summary: new failures first, most common first, then the known ones */\nlet x = 1 + 2;\nf(x, 3);\nwhile (x < 9) { x = x + 1; g(x); }\nconst at = process.argv.indexOf("--port");\nconst port = at >= 0 ? Number(process.argv[at + 1]) : 8080;\nconst types = {\n  ".html": "text/html",\n  ".js": "text/javascript",\n  ".css": "text/css",\n  ".json": "application/json",\n  ".map": "application/json",\n  ".rkt": "text/plain",\n};\n\n// a comment\nfor (const x of [1, 2, 3]) {\n  total = total + x;\n}\nconsole.log(total, "done");\n\nif (fact(true === true, "s2", 7)) {\n  null;\n  n;\n  for (const total of fact.g()) {\n    let f = f;\n    let y = fact.fact();\n  }\n}\nvar x = {a: n(), b: h};\n\n4;\nfunction g(y, y) {\n  const lst = {a: lst, b: "s3"} + 75;\n  while (true) {\n    return total;\n    const x = h(x.total((x) => "s6", total()), acc.h() * y());\n  }\n}\nx = true;\n// TODO\nlet g = fact();\nfor (const acc of x) {\n  const y = "s8" < total(null, 6) ? "s7" : null;\n  let f = acc();\n}\nn = true;\nf = true;\nx = h(true + 3);\n90;\nvar fact = {a: [true, null, 73], b: null} < null;\nif ("s9") {\n  function h(y, lst) {\n    return 34 ? 59 : (n) => "s8";\n    let f = (total) => total.lst();\n    var f = total((fact) => fact("s1", null, true), true);\n  }\n  function x(y, g) {\n    let f = null ? (g) => null < true : true;\n    var total = total(fact(n(), n(), []), []);\n    const fact = h("s8" === {a: y, b: "s6"});\n  }\n}\nfor (const n of fact()) {\n  let g = lst(h([55]), n(x.fact(), null === "s4", f), h(52 - 32, total));\n  fact < true ? lst(y(79, h)) : h(x(), x(62, lst));\n}\nconst f = h;\nh.total(x(acc("s7", null)));\nnull;\n\nlet acc = y();\nif (60 ? ["s9"] : acc(null)) {\n  if (g(lst, true, true) ? acc : 38) {\n    let f = null;\n    const f = {a: "s2", b: true} ? true - true : "s5" ? total(n.g()) : {a: y, b: "s1"};\n    const y = x(f((fact) => 84, [null, "s2", null], 35 + "s7"), g.f(null < 19, h.g()), (f) => lst(35, null));\n  }\n  x(["s2"], null === null, fact(f)) < n();\n}\na.b(c);\n[1, 2, 3];\nlet y = 5;\nfunction parseJsdomFailure(title, message) {\n  const text = stripAnsi(message);\n  if (!text.includes("A randomized sequence of operations broke the editor")) {\n    return null;\n  }\n  const seed = /seed (\\d+)/.exec(title)?.[1];\n  const at = /failed at: (.*)/.exec(text)?.[1] ?? "?";\n  const problem = (\n    /problem:\\s+([^\\n]*(?:\\n {13}[^\\n]*)*)/.exec(text)?.[1] ?? "?"\n  )\n    .split(/\\n\\s+/)\n    .join(" | ")\n    .trim();\n  const shrunk = /Shrunk to (\\d+) of (\\d+) steps/.exec(text);\n  const replay = /CMB_RANDOM_REPLAY=\'(.*)\' npx jest/.exec(text)?.[1];\n  const ops = [...text.matchAll(/^\\s+\\d+\\. (.*)$/gm)].map((m) => m[1]);\n  return {\n    kind: "jsdom",\n    seed: seed === undefined ? undefined : Number(seed),\n    steps: Number(/\\((\\d+) steps\\)/.exec(title)?.[1]) || undefined,\n    failedAt: at,\n    problem,\n    shrunkTo: shrunk ? Number(shrunk[1]) : undefined,\n    trace: ops.slice(0, 40),\n    replay,\n  };\n}\n\n/** Failures of the same kind get the same signature, whatever the ids and numbers */\nwhile (y.g(total(h, true), true)) {\n  true;\n  function h(total, lst) {\n    return "s5";\n    let acc = lst();\n    n = n - null ? true : 89;\n  }\n}\n\nfunction fact(total, lst) {\n  true;\n  if ("s8") {\n    return fact;\n  } else {\n    var h = f();\n    return 29;\n  }\n  const total = acc();\n}\nif (y(true) < "s5" - null) {\n  if (g(null ? "s7" : null)) {\n    var fact = [n(h(68, null, 18), n(true, null, true), null), (g) => null ? "s1" : true];\n    total([], h.acc(null, 66), fact(23, n()));\n    const g = total((y) => 79, "s6" ? fact : null) - g();\n  }\n  let g = [(n) => "s2", "s7"] === y ? g : fact ? null : acc;\n  h.f() ? {a: {a: null, b: "s6"}, b: f()} : lst("s3", "s4") + "s5";\n} else {\n  var y = true;\n  [acc("s9"), true, 6] ? [] : true + h();\n  function x(total, lst) {\n    47;\n    return [];\n    var total = null;\n  }\n}\n// TODO\nh = x(acc, null, null) ? "s8" : 47;\ntrue;\nif ([{a: null, b: null}]) {\n  const y = [79, fact(65)];\n  const fact = n(true);\n  fact.x(true, "s5");\n}\n\nlet y = null;\n// a b c\ntotal = h("s1" + true);\nx(15, g(["s5", total], acc(true, 22, 22)));\na.b(c);\n[1, 2, 3];\nlet y = 5;\n\na.b(c);\n[1, 2, 3];\nlet y = 5;\n// note\nif ((acc) => true) {\n  function h(h, lst) {\n    return acc.x(total ? 77 : "s3", null ? 41 : true);\n  }\n  46;\n  "s2" ? lst : [acc()];\n} else {\n  let fact = true;\n  n();\n}\n// TODO\ntotal = true;\n\n[[null], y(x(), h(), g)];\nlet total = x(68, null);\nlet fact = {a: {a: h(true), b: acc()}, b: true * null - lst()};\n\nwhile (lst(null, null) ? y : true) {\n  n = x;\n  function n(total, y) {\n    var y = null;\n    return fact.g(["s0", 63], h("s3", null));\n    return y();\n  }\n}\n"s3";\nwhile (lst) {\n  fact("s3") + h(h);\n}\n// note\nwhile (true) {\n  while (y()) {\n    var n = null;\n  }\n  var h = {a: total(y, f, true) ? (y) => true : "s1" ? true : 20, b: f({a: null, b: lst}, x, acc(x))};\n}\n[];\n\nfor (const y of [null, "s6", 35]) {\n  for (const n of f()) {\n    let total = y(null ? lst : 28 === lst, x("s6" ? true : g), total(79 ? 78 : 6, null ? true : "s8", acc(21)));\n    var n = (x) => 49 < x(n(total, 43, 75), true, fact.y());\n    const total = fact();\n  }\n  let fact = true;\n  let n = {a: {a: 57, b: total(41, f)}, b: (total) => ["s0"]};\n}\nh((lst) => true + 38, total(55 + true));\n// a b c\nfor (const x of lst(null)) {\n  var total = acc(x(null, true ? g : f));\n}\nif (true) {\n  null;\n  h;\n}\nvar acc = lst();\n\nif (true + null ? h("s3", "s9", 3) : acc("s4")) {\n  lst(73);\n}\n// note\n(lst) => x ? "s1" : true < n.n(x + null, f(true, null));\n// TODO\nconst acc = n(null, fact(), 73);\nn();\ntotal.h(["s3", []]);\nif (acc()) {\n  while ("s9") {\n    total.lst(n);\n    var g = (y) => 65;\n  }\n} else {\n  "s3";\n  h = acc();\n  ({a: 93, b: {a: g, b: f}} ? null ? null : (n) => null : n());\n}\n',
    steps: [
      {
        op: "topLevelType",
        a: 0.4792316050734371,
        text: "42",
        accept: false,
        how: "paste",
      },
      {
        op: "insertText",
        a: 0.6527477491181344,
        b: 0.4506497320253402,
        text: "[1, 2]",
      },
      {
        op: "removeNode",
        a: 0.4372370666824281,
        b: 0.24992513726465404,
      },
    ],
    motion: "full",
    editor: {
      lineNumbers: false,
      lineWrapping: false,
      collapseAll: true,
      reconcile: false,
      anchors: true,
      fastErrors: true,
      skipRoots: true,
      activityLimit: null,
    },
  })
);
it(
  "soak seed 6500875: an old root before the first change is not kept when the new tree has an error in it (an incremental parse makes one from text after it)",
  replay({
    engine: "jsdom",
    seed: 6500875,
    language: "python",
    code: '# a b c\nwhile (lambda acc: True):\n    lst = 81\n    x = None\n\nwhile True:\n    n(lambda f: "s8", x())\nacc = lst\nif y(lambda h: True):\n    if lst.n():\n        None\n        lst = [x(f(None, 1), h(True), {None: acc}), (lambda x: fact) == "s9" * 54, [acc, total()]]\n        f()\n\n{None: acc(36)}\nx = lambda total: h.acc()\nn = h\nfor g in total(True):\n    fact\nwhile True == h(True, n):\n    total = lst.total(lambda n: x.acc())\n\n# note\n"s9"\n\nif acc.g():\n    for lst in None + True:\n        n = {True: lambda g: x(fact, None)}\n        total = lst\n        g = x\n_invalid_codepoints = {\n    # 0x0001 to 0x0008\n    0x1, 0x2, 0x3, 0x4, 0x5, 0x6, 0x7, 0x8,\n    # 0x000E to 0x001F\n    0xe, 0xf, 0x10, 0x11, 0x12, 0x13, 0x14, 0x15, 0x16, 0x17, 0x18, 0x19,\n    0x1a, 0x1b, 0x1c, 0x1d, 0x1e, 0x1f,\n    # 0x007F to 0x009F\n    0x7f, 0x80, 0x81, 0x82, 0x83, 0x84, 0x85, 0x86, 0x87, 0x88, 0x89, 0x8a,\n    0x8b, 0x8c, 0x8d, 0x8e, 0x8f, 0x90, 0x91, 0x92, 0x93, 0x94, 0x95, 0x96,\n    0x97, 0x98, 0x99, 0x9a, 0x9b, 0x9c, 0x9d, 0x9e, 0x9f,\n    # 0xFDD0 to 0xFDEF\n    0xfdd0, 0xfdd1, 0xfdd2, 0xfdd3, 0xfdd4, 0xfdd5, 0xfdd6, 0xfdd7, 0xfdd8,\n    0xfdd9, 0xfdda, 0xfddb, 0xfddc, 0xfddd, 0xfdde, 0xfddf, 0xfde0, 0xfde1,\n    0xfde2, 0xfde3, 0xfde4, 0xfde5, 0xfde6, 0xfde7, 0xfde8, 0xfde9, 0xfdea,\n    0xfdeb, 0xfdec, 0xfded, 0xfdee, 0xfdef,\n    # others\n    0xb, 0xfffe, 0xffff, 0x1fffe, 0x1ffff, 0x2fffe, 0x2ffff, 0x3fffe, 0x3ffff,\n    0x4fffe, 0x4ffff, 0x5fffe, 0x5ffff, 0x6fffe, 0x6ffff, 0x7fffe, 0x7ffff,\n    0x8fffe, 0x8ffff, 0x9fffe, 0x9ffff, 0xafffe, 0xaffff, 0xbfffe, 0xbffff,\n    0xcfffe, 0xcffff, 0xdfffe, 0xdffff, 0xefffe, 0xeffff, 0xffffe, 0xfffff,\n    0x10fffe, 0x10ffff\n}\n\n\n# a b c\nn([], h.h())\nlambda h: 32\nwhile f([None, True], lambda h: None):\n    def x(acc, acc):\n        return acc()\n        return h\n        g = x(True, lambda x: lambda x: fact, None)\ntry:\n    import threading\nexcept ImportError:\n    import dummy_threading as threading\ntotal()\n\ng = acc(None, True, [1 == None])\ntotal("s0")\nif fact(None):\n    while x(total("s3"), 72, lambda acc: True):\n        lambda acc: acc(lambda g: 66, 94 * 75, [True, True])\n    if True:\n        {(lambda f: [lst, "s9", "s4"]): acc.total(lambda lst: None)}\n    acc = {h(): True < None} == total(n(True, f), x, total())\nelse:\n    while None:\n        fact = g(lst(), True + "s2") * lst(78 < "s1", [n, True], 54)\n        x()\n        "s4"\n    fact(x(total(True)))\nn = lambda g: fact() * []\nacc.y()\nif (lambda total: h) < 6:\n    True\nelse:\n    [g.total(n == True), lambda h: {True: None}]\n\ntry:\n    import threading\nexcept ImportError:\n    import dummy_threading as threading\n\n# a b c\nf = x() - h(n, [4, True])\nfor f in "s1":\n    def lst(fact, lst):\n        h.h([lambda fact: "s4", n(None, "s5", 87)])\n    total(lambda h: lambda lst: True)\n    x = 3\ntotal = None\n# a b c\ntotal\n# note\n39\n\n# TODO\nwhile x(lambda acc: 38, lambda total: 38):\n    if (lambda h: total(True, 22, None)):\n        h = fact()\n        n = n(total(lst(24, f, 12), True * None, total.x(None)), lambda total: True * None, y(acc(None, x, "s5"), True * lst, [True, True, None]))\nfact = total < total()\n\nif _day0.strftime(\'%Y\') == \'0001\':      # Mac OS X\n    def _iso8601_format(value):\n        return value.strftime("%Y%m%dT%H:%M:%S")\nelif _day0.strftime(\'%4Y\') == \'0001\':   # Linux\n    def _iso8601_format(value):\n        return value.strftime("%4Y%m%dT%H:%M:%S")\nif _day0.strftime(\'%Y\') == \'0001\':      # Mac OS X\n    def _iso8601_format(value):\n        return value.strftime("%Y%m%dT%H:%M:%S")\nelif _day0.strftime(\'%4Y\') == \'0001\':   # Linux\n    def _iso8601_format(value):\n        return value.strftime("%4Y%m%dT%H:%M:%S")\n{h(): None} - [f(None, True), {None: 31}]\n\ndef lst(total, lst):\n    fact = fact("s2")\n    return {True: lst(True, None)}\n    lambda x: total\n\nf = 16\n\n"s3"\ndef f(f, x):\n    def acc(h, f):\n        g\n        y = lst\n    n = lst(["s5", 64] + "s2", n() == "s8")\n# a b c\nlambda acc: f()\n\n# note\nacc\nif fact():\n    total = g() * x()\n    for n in None - None:\n        lst = lst({n + True: "s2" * "s8"})\n        total = g(h(fact), None + acc.f(32, "s3"), y - {"s2": 50})\n        n = lambda acc: None - [18, True]\n    lst(["s6" < None, y()], [{29: "s8"}], y)\nf = n()\n# note\nif {x(42): None * "s9"}:\n    total = total([17, [57, n, None], n(n)], lambda x: None, None)\n    "s4"\n    def acc(total, lst):\n        return acc(60, True, 11) + {"s1": n}\n        "s3"\n        return True\n[lambda y: total(None, "s5", "s9"), lambda total: y()]\nn.y(f)\n\nwhile 60:\n    if acc("s1", f, None) + "s6":\n        y.g(g("s4", y(True, None)))\n        n = x()\n    for g in 34:\n        h = None\n        h = f\n        acc = [x.h(f(g))]\n[]\n# note\ny = g\n# a b c\ny = h(n() + n(None, True), [])\ndef h(y, f):\n    "s4"\n    f()\nx\nif {True: 50} * x(None, True, 62):\n    None\n    for n in x():\n        n = lambda h: fact(h, f.total("s5"))\n        acc = None\n        lst = f\nwhile None:\n    total = n(total(), ["s9"] - f(2))\nif None:\n    g = h\n    if f(g, [22, 53, 55], "s7" < "s0"):\n        f = "s0"\n        h = 60\n        total = "s3" + (lambda total: lst.g("s0", True))\n    lambda h: h(93 * True)\nfact = h(y.h() == {"s4": True})\nclass MSVCCompiler(CCompiler) :\n    """Concrete class that implements an interface to Microsoft Visual C++,\n       as defined by the CCompiler abstract class."""\n\n    compiler_type = \'msvc\'\n\n    # Just set this so CCompiler\'s constructor doesn\'t barf.  We currently\n    # don\'t use the \'set_executables()\' bureaucracy provided by CCompiler,\n    # as it really isn\'t necessary for this sort of single-compiler class.\n    # Would be nice to have a consistent interface with UnixCCompiler,\n    # though, so it\'s worth thinking about.\n    executables = {}\n\n    # Private class data (need to distinguish C from C++ source for compiler)\n    _c_extensions = [\'.c\']\n    _cpp_extensions = [\'.cc\', \'.cpp\', \'.cxx\']\n    _rc_extensions = [\'.rc\']\n    _mc_extensions = [\'.mc\']\n\n    # Needed for the filename generation methods provided by the\n    # base class, CCompiler.\n    src_extensions = (_c_extensions + _cpp_extensions +\n                      _rc_extensions + _mc_extensions)\n    res_extension = \'.res\'\n    obj_extension = \'.obj\'\n    static_lib_extension = \'.lib\'\n    shared_lib_extension = \'.dll\'\n    static_lib_format = shared_lib_format = \'%s%s\'\n    exe_extension = \'.exe\'\n\n\n    def __init__(self, verbose=0, dry_run=0, force=0):\n        CCompiler.__init__ (self, verbose, dry_run, force)\n        # target platform (.plat_name is consistent with \'bdist\')\n        self.plat_name = None\n        self.initialized = False\n\n    def initialize(self, plat_name=None):\n        # multi-init means we would need to check platform same each time...\n        assert not self.initialized, "don\'t init multiple times"\n# a comment\ntotal = 0\nfor x in [1, 2, 3]:\n    total = total + x\nprint(total, "done")\n\nlst = n()\nx = 1 + 2\nf(x, 3)\nwhile x < 9:\n    x = x + 1\n    g(x)\ny = 2\nif x:\n    f(1)\nelif y:\n    g()\nelse:\n    h()\n[1, 2]\nif x:\n    f(1)\nelif y:\n    g()\nelse:\n    h()\n[1, 2]\n16\n# TODO\ng()\n# a b c\ntotal = lambda n: x * lst\nh = "s6" == (lambda lst: [])\nf = None\n# note\n{g(None + True): acc(True)}\nn = lambda n: True\nTrue == None\n# TODO\ndef acc(h, x):\n    f = 4\nwhile True:\n    while h.n([True, None, True]):\n        y()\n        h(None * "s7", acc, True == x == True)\n        True\n    while 53:\n        {81: n.lst(True)} < f - "s5" < None\n        g = x(x.n() == [f], x(), 57)\n# a b c\ntotal = ["s0", True + True - (lambda acc: x), True]\ndef acc(total, g):\n    92\n"s0"\ndef x(total, fact):\n    fact = None\n    lst()\nif y.lst(lst(True, True, "s1"), [None, 2, 91]):\n    if "s6":\n        h = acc([acc(), lst()])\n        y = "s8"\n    g = "s4"\n# TODO\nx(y(g(g)), {(lambda total: "s8"): acc()}, lst)\n{acc(): acc(fact == 93, None)}\n# TODO\ntotal = total(None, "s3", lambda y: 9 - 6)\nlst = 61\ntotal == (lambda acc: lst)\nlst = x()\nTrue\n"""distutils.command\n\nPackage containing implementation of all the standard Distutils\ncommands."""\n\nwhile {[total, 18]: total("s5")}:\n    n = {(lambda f: "s9"): f(h("s5", None))}\nfact = h("s4", True)\n\nif True:\n    if (lambda lst: None):\n        h(True, x(n(11, None)))\n        acc = 38\n    else:\n        x = 94\n        acc = "s6"\n        x = 22\n    lambda y: lambda g: {True: True}\n\n# a b c\nlambda total: "s9"\nif (lambda lst: "s7"):\n    while acc(x("s4")):\n        lst = lst("s1", n(n.lst(lst, f), n()))\n        fact([x(True)], 45, True)\n        f(fact(lambda f: "s8", h.f(), True), x.y(total(), h(None, None)), x)\n    "s3"\n    for acc in {None: "s4"}:\n        y = lambda n: lambda g: y()\nif y():\n    None\n    None\nelse:\n    while total(h(3, lst, y), lambda x: 75):\n        fact = {h(g(lst)): {30: n(x)}}\n        total = x({True: lst} == None - True, x({n: 26}, h(28, "s4"), []))\n        acc = fact()\nf(lambda n: lst(5, None, h), True, [])\n\n88\nfact.acc()\nn = lst(True, x() + 93 * True, True)\nif n.acc(None + "s2", "s9"):\n    y = [f(g(True, "s2"), [n, "s9", True]), lst, fact("s5" - n)]\n    for acc in "s0":\n        acc.h(x(acc("s8", 42, total), True))\n        h = lambda n: None\n        fact = [x]\nif h():\n    lambda total: 24\nNone\ny = "s6"\n\n[]\n\ndef fact(f, n):\n    n = lambda x: y.lst(h.f(h, 60), None)\n    [total()]\n    while 77:\n        True\n# a b c\ntotal = "s5"\nlambda total: lambda g: g(44, True, "s8")\n\nh = f()\nclass A:\n    def m(self):\n        return 1\nA().m()\n\n# a comment\ntotal = 0\nfor x in [1, 2, 3]:\n    total = total + x\nprint(total, "done")\n# note\ndef total(total, fact):\n    {total(): n(True, n)}\n    y(acc("s1", lambda n: None), True)\n    lst = lambda f: "s2"\nlambda lst: lambda total: [total, "s8"]\nacc = {[g(), 37]: None}\n{y.lst(): lambda x: [None, True]}\n# TODO\nfor n in [True, True]:\n    while total:\n        y = None\n    for fact in (lambda acc: None):\n        x = 59\n        h = lambda x: lst(None, "s1", g) < 6\n        lambda fact: h.total(lambda g: "s4")\n    g = x()\nh\nwhile h():\n    y = "s3"\n    if []:\n        n = lst(True - "s8", True, total())\n        h(x(lst(True)))\n    lambda g: {[]: [n, "s7"]}\n# TODO\nx = True < "s5" * g.total() + h(fact(n, True, 1), True, n.y("s4"))\nif n.f([]):\n    while 94 + g == 26:\n        True\nif None:\n    for acc in y(7, None, 84):\n        n = f\n        g = lambda lst: lst(lst.n("s7"))\n    for f in g(64, None, y):\n        y()\n\n# note\nif 14:\n    n(None == n, g() * 83)\n    None\n    total = None\nfor x in None:\n    44\ny\n\ntotal = n.n()\ng = []\n\n# note\ny = None\nn.x(n.g(n(True, "s8")))\n# note\ng = 35\ndef lst(lst, g):\n    def acc(y, h):\n        fact = x\n    x = True\nfor fact in x.y(True, 81):\n    None\n# a comment\ntotal = 0\nfor x in [1, 2, 3]:\n    total = total + x\nprint(total, "done")\nf = []\n# note\nlst()\n# TODO\nn = g({acc: "s6"}, g.total() + [None, lst], g())\n# TODO\nwhile lst(None):\n    True\n    if lst(None):\n        acc = {f(None, 88 < "s5", total.y("s5", None)): "s3"}\n        True\n    else:\n        n = "s0" < h(None) == None\n        fact = x(True, total == "s2") + y("s2")\n    None\n[True, f(), g()]\nif h(fact.y()):\n    for x in True:\n        f = g([lst(lst, 3, fact)], 11)\n        y = "s3"\n        lambda acc: None\n    fact = True\nif x():\n    for n in [19]:\n        total = lambda x: (lambda lst: 1) - f()\n        g = lst()\n',
    steps: [
      {
        op: "moveNode",
        a: 0.5651877433992922,
        b: 0.8731283082161099,
      },
      {
        op: "moveNode",
        a: 0.05417196801863611,
        b: 0.937162063550204,
      },
      {
        op: "removeNode",
        a: 0.6284251692704856,
        b: 0.3094338998198509,
      },
    ],
    motion: "reduced",
    editor: {
      lineNumbers: false,
      lineWrapping: false,
      collapseAll: false,
      reconcile: true,
      anchors: true,
      fastErrors: true,
      skipRoots: true,
      activityLimit: null,
    },
  })
);

it("seeds 9701702 and 9701538 (stage 1 of the immutable tree): a document with CR LF line breaks is drawn with its comments right at the start (the text before the view exists was the string that was passed in, not the document's own, whose offsets the nodes have)", () => {
  for (const [seed, code] of [
    [
      9701702,
      "var json = new needle.get(url, {parse: false})\r\n    // And now interpret the stream as JSON, returning only the\r\n    // title of all the posts.\r\n    .pipe(new JSONStream.parse('posts.*.title'));\r\n\r\n",
    ],
    [
      9701538,
      "var json = new needle.get(url, {parse: false})\r\n    // title of all the posts.\r\n    .pipe(new JSONStream.parse('posts.*.title'));\r",
    ],
  ] as const)
    expect({
      seed,
      v: runJsdom({
        engine: "jsdom",
        seed,
        language: "javascript",
        code,
        steps: [],
        motion: "reduced",
        editor: {
          lineNumbers: false,
          lineWrapping: false,
          collapseAll: false,
          reconcile: false,
          anchors: true,
          fastErrors: true,
          skipRoots: true,
          activityLimit: 20,
          freshParseBelow: 0,
        },
      } as Sequence),
    }).toEqual({ seed, v: null });
}, 120_000);

it(
  "seed 9700348: collapse all while a box is open: a root's focus change writes the box's text, and the roots after it are looked up again (a node of the old state is not read)",
  replay({
    engine: "jsdom",
    seed: 9700348,
    language: "scheme",
    code: '(y #f (let ([n (g "s4" (cond [#t acc] [else f]) (* 69 "s4"))]) #f) 62)\n12\n\n; TODO\n(define x (n #f))\n(define fact (- (h (let ([y y]) 5) \'a (let ([g #t]) 68)) \'a))\n; note\n(define (total fact) (f \'((fact) (fact 62 57 y) (total)) #t (x 35 (acc))))\n(define (g g) (* \'a (let ([acc (h 50 #t)]) (lst "s7"))))\nn\n(* (f) (lambda (x) (n #t (let ([n 55]) \'a))))',
    steps: [
      {
        op: "pasteMulti",
        a: 0.9298181275371462,
        text: "(define y 2)\n#t\n#t",
        accept: false,
      },
      {
        op: "multiSelect",
        a: 0.899828921072185,
        n: 5,
        then: "cutPaste",
        b: 0.7584227924235165,
      },
      {
        op: "collapseAllThen",
        on: true,
        a: 0.5808313654270023,
        text: "foo",
        accept: false,
      },
    ],
    motion: "reduced",
    editor: {
      lineNumbers: true,
      lineWrapping: false,
      collapseAll: false,
      reconcile: true,
      anchors: true,
      fastErrors: true,
      skipRoots: true,
      activityLimit: null,
      freshParseBelow: 0,
    },
  })
);

it(
  "seed 9724451: the same CR LF cause, in a 10 KB JavaScript program (a comment attached to the wrong block at the first drawing)",
  replay({
    engine: "jsdom",
    seed: 9724451,
    language: "javascript",
    code: '// a b c\nlet g = x.lst();\n\n"use strict";\n\nObject.defineProperty(exports, "__esModule", {\n  value: true\n});\nh = null;\njson.on(\'data\', function (obj) {\r\n  console.log(\'got title: \\\'\' + obj + \'\\\'\');\r\n})\r\n\nlst();\nwhile (fact) {\n  [total, ["s1" + true, fact, {a: null, b: f}], acc(34)];\n  const y = fact(y ? "s0" + true : f("s2"), true + true < 10 * "s4");\n}\ny(55 ? n() : lst, acc(), {a: 21, b: n(true, null)});\nfunction g(n, acc) {\n  f();\n  const f = {a: (y) => ({a: true, b: true}), b: y.y()};\n}\n\n\na.b(c);\n[1, 2, 3];\nlet y = 5;\n// TODO\nfor (const acc of g()) {\n  let y = null;\n  function y(x, total) {\n    return "s5";\n  }\n}\nx();\nvar h = fact;\nif (10) {\n  const fact = 58 ? lst : {a: acc(86), b: 26 - null};\n  fact = "s7";\n}\nwhile (x.lst()) {\n  function acc(total, h) {\n    (f) => n(88, true, 27) + g();\n    let fact = total("s4" ? lst : 67 ? (f) => h : null, ["s2", f, "s8"] === (lst) => 81);\n  }\n  for (const f of x - x) {\n    let y = (n) => acc(null, true);\n    let acc = lst(true);\n  }\n}\nlet n = fact(true, true ? h("s9", true) : true, y(33));\nconst h = total(y, {a: h.h("s8"), b: (total) => 95}, [n(true, true), 67, true]);\nfact = [(y) => "s2", n, acc ? 86 : 16];\nif ((acc) => n(n, y)) {\n  y;\n  let h = null;\n  function y(x, acc) {\n    return y(total(f), (y) => null, "s4" - null);\n    return null === null ? lst : 11;\n    return h();\n  }\n}\nfunction x(total, x) {\n  17;\n}\n\ntotal(acc(), f({a: true, b: null}), 50);\n\ntrue;\nwhile (true) {\n  for (const acc of total(f, true, null)) {\n    var acc = total(fact(null, true, true)) < total(y(), [], "s1");\n    const acc = h(acc(), x("s2"));\n    var y = 97;\n  }\n  93;\n  for (const y of acc(null, null)) {\n    h(null, "s1");\n    let y = true;\n  }\n}\nif (22 < 47 === true) {\n  g = [];\n  var x = x(acc(lst, true, true) === (f) => "s7", x.f(lst) ? f() : acc.total());\n  x;\n}\nf = null ? {a: null, b: 16} : n();\nif ("s5" < "s7" < true ? "s9" : "s8") {\n  for (const x of f()) {\n    const h = h.x(true);\n  }\n  if (lst(f(), (y) => 78)) {\n    const total = y(g(n(94, h, "s2"), lst(true), fact(0, true)), x(), h(true, null) - "s4" ? null : 10);\n  } else {\n    let g = g() < "s9" + null < null;\n    let n = [(acc) => f(17, fact, true)];\n  }\n  [h ? true : 52 ? total() : {a: null, b: true}, acc === null];\n}\nfunction y(x, f) {\n  h((f) => (n) => 64);\n}\n// a b c\nif (true + "s2") {\n  let y = "s9";\n}\nlet h = n();\ntotal(acc.h("s1", null), g({a: "s1", b: "s6"}, {a: null, b: h}, {a: "s8", b: null}));\nlet acc = n(g, (h) => ["s1", "s7"]);\n// note\nfunction lst(y, acc) {\n  while ("s9") {\n    y;\n  }\n  f * "s8" ? null : h() * g(14);\n  while (fact()) {\n    let n = g(x, null, "s2") ? 79 === "s7" : n() + null;\n    g = g(null, 4, true) - n;\n    return acc([null]);\n  }\n}\n\nexport * from \'./value.mjs\';\n\nif (fact ? true : true - []) {\n  ({a: {a: null, b: true}, b: null} ? g : {a: g(), b: fact(40, "s1", h)});\n}\ny = "s8";\n({a: n(), b: fact(null - true, fact(x))});\n\n// note\nh("s2");\n// a b c\nif (true) {\n  if ([n(true, 66)]) {\n    lst = 70;\n    "s8";\n    "s4";\n  }\n}\nif (acc) {\n  function total(x, y) {\n    h = y();\n    return true;\n    (n) => x;\n  }\n  n(total(lst()), {a: "s8", b: true} - n(null, null, null), [[], null, n(90, true)]);\n} else {\n  y = null;\n  let acc = h(n(), 35 + 77, true) === acc(acc.fact(null), h.x());\n  [true];\n}\ntrue;\nif (y()) {\n  var lst = x(acc(null, n));\n}\n// note\nconst n = (h) => n;\n\n({a: true ? true : y, b: {a: lst, b: 81}} + fact(true, null === "s5", lst(null)));\nfunction h(acc, g) {\n  ["s1", true];\n  h(true ? 89 : lst ? (fact) => null : null, 48, true);\n  for (const y of y.h("s6")) {\n    let h = {a: total.f(null, g), b: x.x(n, true)} < x.y(null < true);\n    return fact(true - null, h(total), (h) => true);\n    h.n(y(25 ? null : true, 93));\n  }\n}\nfunction n(y, x) {\n  h(y(true), null * total) - lst(g(46, "s5", 82), h(null, "s0", h));\n}\nif (total()) {\n  for (const acc of h) {\n    let g = fact(x((n) => true));\n    var lst = fact();\n  }\n  lst.fact({a: x, b: "s9"} < ["s5", null, true]);\n  fact;\n}\nwhile (h(null < 83, acc * null)) {\n  let lst = [[(fact) => f, true + "s6"], acc() * 88 - null];\n}\n// a b c\nh(85);\nlet g = acc(48 === 26 * {a: total, b: null});\nfunction lst(fact, f) {\n  for (const fact of y(71, "s1")) {\n    var lst = x();\n    "s2";\n    return y([true, null]);\n  }\n}\nh(y ? null : "s9" ? acc : y ? "s0" : null, {a: 59, b: n()}, 69);\n// TODO\n"s5";\n\nvar y = h("s9", h(), acc());\nif (21) {\n  ({a: x(h, true), b: 93 + n} ? null : h);\n  lst(lst, g, []);\n  function n(h, x) {\n    return true;\n    x = (n) => acc(91);\n    return x((y) => null, true ? "s9" : true, y(null));\n  }\n}\n\na.b(c);\n[1, 2, 3];\nlet y = 5;\nwhile (lst) {\n  let h = 63;\n  let acc = y(y({a: total, b: 3}, f(true), h()), fact);\n}\nlet x = y(null - 51) === null;\nf(total, "s3");\nlst();\nif (true) {\n  function x(acc, acc) {\n    lst();\n    x.y(n()) - f.lst();\n  }\n}\n// note\nvar n = lst(39);\nfunction g(fact, fact) {\n  const y = x(g(null, null, "s3") + g(fact, "s2", y), 36);\n}\nlet lst = 71;\nlet acc = {a: null, b: 92} < y("s1", g, "s6") - x(acc);\n({a: h.g(acc, true - true), b: acc()});\nif ([lst("s1"), null ? true : n, true]) {\n  var n = null ? h : {a: null, b: acc.acc(acc)};\n  "s8" ? 94 : lst(true, null, "s3") === h();\n  var acc = "s1" < y([], null);\n}\n\n// TODO\nconst lst = n();\nfor (const lst of null + "s5") {\n  const x = [acc(), [{a: 40, b: null}], x];\n  acc(x(true, "s0") ? "s4" : lst("s6", true), h({a: true, b: "s1"}, null === lst, lst(1)));\n  for (const total of x(true, n, h)) {\n    f = x.acc(g("s9", 77, null));\n  }\n}\nif (null - (acc) => null) {\n  for (const g of {a: null, b: null}) {\n    const n = acc(27);\n    var h = total(x.total() ? acc : 41 * "s8", f(h(68, x, "s0"), n.total()), "s6" - fact("s3"));\n  }\n} else {\n  n(lst(n(13), n(null)), f(true, null, null) * {a: y, b: null});\n  ({a: null, b: x(null, null, [null])});\n  n = "s7";\n}\nfor (const acc of (total) => "s1") {\n  const y = x({a: (fact) => acc, b: true * "s6"});\n  33;\n}\n(acc) => null - "s0" + {a: "s4", b: 68};\nvar f = {a: acc.acc(fact === 30, true), b: 84};\n"s6" ? true : fact;\nfunction y(acc, h) {\n  fact = "s6" + (n) => total;\n}\nif ("s7") {\n  g(g(), n(35, null ? "s8" : n, (total) => null));\n}\nvar fact = "s1";\n// TODO\nconst g = total.acc(n(x(40, null), ["s1"], true), "s8" ? 40 : h.fact(true, "s4"));\n\nfunction y(g, fact) {\n  fact(lst(null, null, 66)) ? [true ? "s0" : true, y.acc()] : null ? true : 96 === 53;\n}\nfor (const x of (n) => 29) {\n  for (const y of n(48)) {\n    let total = h.n(fact ? acc : 34 ? y() : (lst) => 7);\n    var y = x(x(true), null, null) - {a: 85, b: lst} ? true : h ? "s9" : "s1";\n  }\n  var n = g();\n  function total(x, n) {\n    const n = lst();\n    [0] - 73 ? [] * [acc, lst] : "s2";\n    h = n(true, null, 97) * n ? 56 : true;\n  }\n}\n\nconst g = total(true, true, null) ? total("s2", null, true) : true ? null : true - g((lst) => 9);\n// note\n96;\n// TODO\nconst acc = g.n(59, fact.y());\n\n// TODO\nvar y = (x) => y * 74 ? 28 ? y : "s0" : 70 ? "s3" : null;\nn(lst({a: true, b: "s6"}, total, (f) => null));\nlst;\n// TODO\n({a: f ? "s1" : true, b: []});\n\ny(x());\n(n) => null;\nfact();\nif (acc((total) => x, 74 ? "s2" : f, null ? "s8" : "s2")) {\n  fact = y;\n  (acc) => f();\n  let total = {a: g("s6", y(h), h(y, "s6")), b: lst({a: "s5", b: true}, {a: 10, b: null}, "s0")};\n}\n\nn.total() * {a: lst + true, b: [60, lst]};\n// note\nh(true);\nn(n(f("s2"), true), (g) => true - true, []);\nconst h = (y) => acc() < "s3";\n\nfor (const total of null ? 2 : true) {\n  total.acc(null) ? true + 54 : {a: "s9", b: null} ? true - 15 * true : null;\n}\nlst() < fact((total) => y, (f) => f);\nfact - fact();\n// a b c\nfunction g(fact, lst) {\n  let fact = {a: g(null, true, 81), b: [x, 13]} - 85;\n  function x(fact, lst) {\n    (h) => x < [g("s5", null, null), null];\n    return f(y(null, f, total));\n  }\n}\n\nwhile (total(x(), true, n())) {\n  if ([g(y), [98, true, true]]) {\n    93;\n    var f = acc(fact(n(), true ? 33 : 40), acc(), acc.n());\n    13;\n  } else {\n    let h = lst();\n    let h = g(y(), true);\n  }\n  const f = [];\n  if ((y) => null < lst(50, true, null)) {\n    var acc = h((total) => f * lst(69, null, null), "s7", lst.acc({a: null, b: acc}, f(null)));\n    h.f(y);\n  }\n}\nacc();\n({a: {a: true, b: g.f()}, b: fact.total()});\n(y) => x.h();\n\nwhile (g) {\n  function acc(total, f) {\n    return fact();\n    return lst.acc(n.y(13), lst(57, true, lst));\n  }\n}\nfunction jsonValues(text) {\n  const values = [];\n  let depth = 0;\n  let inString = false;\n  let escaped = false;\n  let start = 0;\n  for (let i = 0; i < text.length; i++) {\n    const c = text[i];\n    if (inString) {\n      if (escaped) escaped = false;\n      else if (c === "\\\\") escaped = true;\n      else if (c === \'"\') inString = false;\n    } else if (c === \'"\') {\n      inString = true;\n    } else if (c === "[" || c === "{") {\n      if (depth++ === 0) start = i;\n    } else if (c === "]" || c === "}") {\n      if (--depth === 0) values.push(JSON.parse(text.slice(start, i + 1)));\n    }\n  }\n  return values;\n}\n\n// TODO\nacc.f(acc, "s0") + total(null) * fact(fact(y, null, "s0"));\n// note\nlet fact = {a: g(null === 60, acc(23, true, acc)), b: fact()};\nconst f = null;\n\nconst x = lst("s5", h(), y(fact));\nfor (const fact of true) {\n  if (null) {\n    acc(n ? y - fact : n());\n    total(fact(g < 56));\n  }\n  g(null - f, lst()) - total(f(19, "s8"));\n  if (acc()) {\n    let x = fact(acc(x("s2"), g(true, fact, "s3"), (acc) => true), [y, x.acc(acc, null)], "s5");\n    var h = f(true, (x) => [null, true, acc], y((h) => "s4", acc(), y()));\n  } else {\n    null;\n    var y = y();\n  }\n}\nfact(x(n(), 49, 17 ? 86 : "s4"), null, n(null));\ng;\nacc(h(x(20, "s5", "s5"), f(null, 2), g.f("s7", true)), {a: true + "s7", b: (g) => "s6"}, h({a: "s5", b: h}, "s2", acc(g, 57, y)));\nwhile (f()) {\n  function x(x, g) {\n    f = null;\n    return "s9";\n    var fact = "s4";\n  }\n  y() === [[true], null];\n  const acc = 70;\n}\n// note\n(y) => ({a: "s0", b: total.f(y)});\n// a b c\nlst = n(95, (lst) => true, {a: "s4", b: true});\nwhile (null === 81 * fact("s1")) {\n  if (y()) {\n    n();\n    const lst = null;\n    "s5";\n  }\n}\nvar y = 30;\ny = lst.total();\n// note\nvar y = true;\nlst = y("s1" + "s6");\n\nfact = n(n, 23 < "s7", x.y(y, true));\nvar n = fact(y, 29, true) < "s6" + acc.x("s2" * true, {a: y, b: 32});\nfor (const h of 67 * "s7") {\n  acc(acc * "s4" === 17, y ? "s6" : true < "s8", null);\n}\nfunction fact(lst, f) {\n  var x = h(acc.g(n(true, 87, f), 43 ? 16 : 75), f);\n}\nfunction f(x, total) {\n  for (const total of ["s6", null]) {\n    return {a: h, b: acc(true, null)};\n  }\n  var x = true;\n}\nconst g = n.g();\ntrue;\nvar acc = null;\ny;\nx = null;\n// TODO\nfunction f(fact, x) {\n  function lst(y, h) {\n    acc.g();\n  }\n  const y = n.h() - y("s2", null) === f();\n}\n// a b c\nlet fact = lst(y(y(y, true, true), true * x), x - "s2", null);\n23;\n',
    steps: [{ op: "collapseAll", on: true }],
    motion: "full",
    editor: {
      lineNumbers: false,
      lineWrapping: false,
      collapseAll: false,
      reconcile: true,
      anchors: true,
      fastErrors: true,
      skipRoots: true,
      activityLimit: null,
    },
  })
);

it(
  "seed 9716810: collapse (burst) with an open box: moving the focus writes the box, and what the collapse goes on with is looked up again, not read from the nodes of the state before",
  replay({
    engine: "jsdom",
    seed: 9716810,
    language: "python",
    code: "class Codec(codecs.Codec):\n\n    def encode(self,input,errors='strict'):\n        return codecs.charmap_encode(input,errors,encoding_table)\n\n    def decode(self,input,errors='strict'):\n        return codecs.charmap_decode(input,errors,decoding_table)\n\n",
    steps: [
      {
        op: "topLevelType",
        a: 0.8675499218516052,
        text: "42",
        accept: true,
        how: "type",
      },
      {
        op: "multiSelect",
        a: 0.0572652209084481,
        n: 3,
        then: "cut",
        b: 0.910106006776914,
      },
      { op: "collapseBurst", a: 0.6413472564890981, n: 7, on: true },
    ],
    motion: "reduced",
    editor: {
      lineNumbers: false,
      lineWrapping: false,
      collapseAll: false,
      reconcile: true,
      anchors: true,
      fastErrors: true,
      skipRoots: true,
      activityLimit: null,
    },
  })
);

it(
  "seed 9719473: collapse (burst) with an open box: moving the focus writes the box, and what the collapse goes on with is looked up again, not read from the nodes of the state before",
  replay({
    engine: "jsdom",
    seed: 9719473,
    language: "javascript",
    code: 'if (x(n(true, true, 90))) {\n  if (g([null, null], ["s6", true, x])) {\n    let n = true;\n    y;\n    21;\n  } else {\n    var x = "s3";\n    89;\n    var acc = {a: ["s3" ? null : "s6", lst("s6"), fact()], b: (x) => "s7"};\n  }\n} else {\n  x = total(lst);\n  while (acc) {\n    var x = [g("s4", "s6" ? 78 : true, []), [null, lst]];\n    let acc = [lst([g, null])];\n    fact * (total) => g();\n  }\n}\n16;\n// TODO\n"s3";\n// TODO\nconst n = "s5";\ng(x - true ? "s7" : true);\n\n// TODO\nwhile ([]) {\n  if (true === [true, null, true]) {\n    ({a: null, b: true});\n  }\n}\n\nlet n = n("s4", y ? 84 : true + y("s0", null, "s0"));',
    steps: [
      { op: "textEdit", a: 0.037887012818828225, len: 3, w: "/*" },
      {
        op: "multiSelect",
        a: 0.6900910884141922,
        n: 3,
        then: "cutPaste",
        b: 0.6954067519400269,
      },
      { op: "collapse", a: 0.10675168759189546, on: true },
    ],
    motion: "reduced",
    editor: {
      lineNumbers: false,
      lineWrapping: false,
      collapseAll: false,
      reconcile: true,
      anchors: true,
      fastErrors: true,
      skipRoots: true,
      activityLimit: null,
    },
  })
);

it(
  "seed 9727446: collapse (burst) with an open box: moving the focus writes the box, and what the collapse goes on with is looked up again, not read from the nodes of the state before",
  replay({
    engine: "jsdom",
    seed: 9727446,
    language: "scheme",
    code: "(cond\n  [a 1]\n\n  #| apart |#\n\n  [b 2])\n",
    steps: [
      { op: "toggleMode", a: 0.9746753636281937 },
      { op: "toggleMode", a: 0.9072253631893545 },
      {
        op: "insertTemplateAt",
        t: 0.31253760517574847,
        a: 0.4415703951381147,
        b: 0.4747415822930634,
      },
      { op: "comment", a: 0.834624832496047, text: "x; y", accept: true },
      {
        op: "multiSelect",
        a: 0.5718540393281728,
        n: 4,
        then: "copyPaste",
        b: 0.9802476614713669,
      },
      { op: "collapseBurst", a: 0.050087261479347944, n: 7, on: true },
    ],
    motion: "reduced",
    editor: {
      lineNumbers: false,
      lineWrapping: false,
      collapseAll: false,
      reconcile: true,
      anchors: true,
      fastErrors: true,
      skipRoots: true,
      activityLimit: null,
    },
  })
);
it(
  "seed 9980365: the soak harness read only text mode as the one whose edits make going back to blocks start the history over: typed text in structured mode is the same plain editing (a harness bug; jsdom runs the switch through its own helper)",
  replay({
    engine: "jsdom",
    seed: 9980365,
    language: "python",
    code: 'from idlelib import debugobj_r  # remote_object_tree_item\nfrom idlelib import iomenu  # encoding\nfrom idlelib import rpc  # multiple objects\nfrom idlelib import stackviewer  # StackTreeItem\nif 11 == g.total(None):\n    g = lambda lst: x(y, f(None), 28)\n\nwhile {total: "s2"} + []:\n    acc = y(f(), n([52, None, True]))\n    lst = 3\n    y = f()\ndef lst(n, n):\n    f = lambda f: n\n    for x in fact.n():\n        return True\n    x = lambda f: acc\nfor x in None:\n    y()\n    fact = lambda x: {(lambda n: True): x + "s9"}\n    g\n# a b c\nn()\ntotal = total()\nf()\n\nx = "s0"\nTrue\ny = "s3"\n\n93 + 77 * 61 + 18\ndef f(h, h):\n    f = lambda fact: "s4"\n    for lst in acc(None, acc, None):\n        n = {{["s9", 80, True]: {24: lst}}: y()}\n        return acc()\n        h(True, x(lambda h: True), acc(True < True))\n    fact(fact.f(acc), 17, f)\n# TODO\nwhile [total, f, lst] - [True]:\n    def f(h, x):\n        return acc(36 == None)\n        return h\n    acc(True, 68 + None, None < "s3" * {27: f})\n# note\nf()\n\nfact = True\n# TODO\nacc({fact: [82, acc, None]}, True, f(True * fact, 16 == True, "s8" - 36))\n__all__ = [\'Mailbox\', \'Maildir\', \'mbox\', \'MH\', \'Babyl\', \'MMDF\',\n           \'Message\', \'MaildirMessage\', \'mboxMessage\', \'MHMessage\',\n           \'BabylMessage\', \'MMDFMessage\', \'Error\', \'NoSuchMailboxError\',\n           \'NotEmptyError\', \'ExternalClashError\', \'FormatError\']\n\n# note\nif (lambda fact: x(g)):\n    lst = []\n    acc(lst, "s8", fact)\n    total = "s7" + h(g.g())\nacc\nx = 11\nf(None, 67)\nlst = True * fact(h, h + True, lst)\nacc = x\n# TODO\nx = total()\n\nif (lambda total: lambda f: True):\n    fact - n()\n    n = f\n    lambda f: True\nif x:\n    f(1)\nelif y:\n    g()\nelse:\n    h()\n[1, 2]\nNone\n# a b c\nwhile x.fact(lst(True, None, "s9"), lambda n: True):\n    h()\n    True\n    True\nwhile y(True, None - f):\n    True\n    def h(y, acc):\n        fact(True, f, 29)\nwhile (lambda fact: None == 90):\n    n(n.y(fact))\nn = [13, fact.x(), fact()]\n\n# TODO\ndef compress(data, compresslevel=9):\n    """Compress data in one shot and return the compressed string.\n    Optional argument is the compression level, in range of 0-9.\n    """\n    buf = io.BytesIO()\n    with GzipFile(fileobj=buf, mode=\'wb\', compresslevel=compresslevel) as f:\n        f.write(data)\n    return buf.getvalue()\n\n\nh(acc.h(None == None, f(88, True, True)))\n[]\n# TODO\nTrue\n"s6"\nwhile True:\n    fact = x(total(23)) - g(total(), lst(18, "s0"))\n    h = f - True - 48 < y(total.x())\n    if f:\n        f = [lambda n: [fact], y(lst(), f, [x]), None]\n    else:\n        y(f(total(), "s1" - True), "s6" * True < y(13, True), 45)\n        f = [fact.f(), True]\nacc = [[[True], {fact: f}, g(lst, h)], {None: fact(g)}]\ndef y(lst, lst):\n    51 * None - "s5" < [True, True, None] + "s0" < "s1"\n    y = {[]: [y(True, h), acc(fact, "s4", True)]}\n    True\nfact = None\n# TODO\nTrue\nwhile y(lst < True):\n    x([None]) < y.fact()\n# note\nNone\n# a b c\nfor acc in (lambda h: True):\n    x(None, [x, 85, None] + fact - "s1", (lambda f: None) - "s2" < None)\n    if [True < "s4"]:\n        lambda lst: lambda n: {f: 86}\n        lambda x: n()\n    else:\n        acc(x.lst(87 * "s1", acc), x(None) == None, total - 82 + None)\n\n# note\n# note\nx\nif None:\n    n = "s8"\n    n(g(), True < None) * f\nelse:\n    x()\nlst.g()\n# note\nlambda y: lambda x: lambda x: "s8"\n\ndef crypt(word, salt=None):\n    """Return a string representing the one-way hash of a password, with a salt\n    prepended.\n\n    If ``salt`` is not specified or is ``None``, the strongest\n    available method will be selected and a salt generated.  Otherwise,\n    ``salt`` may be one of the ``crypt.METHOD_*`` values, or a string as\n    returned by ``crypt.mksalt()``.\n\n    """\n    if salt is None or isinstance(salt, _Method):\n        salt = mksalt(salt)\n    return _crypt.crypt(word, salt)\n\n\n#  available salting/crypto methods\nn = fact(h.n())\nlambda fact: {[x]: n("s2", True)}\n# a b c\nx()\ndef x(n, fact):\n    if ["s3", lambda x: 39]:\n        acc()\n    total = n(acc - 37, [acc("s2"), fact, lambda lst: "s6"], fact(47 == lst, acc("s8", None, lst)))\n"s4" < acc * total(lambda n: None)\ng = lst({(lambda f: True): lambda f: "s0"})\ny = 61\n\nif (lambda n: True) * True:\n    while None:\n        h = n.fact(g, [])\n        g = "s5"\n    x = n(acc.x(75), g * total) - (lambda h: f(None, True, True))\nelse:\n    f.n()\n# TODO\nwhile [h.total(87), 52, h("s1", x, 28)]:\n    g = lambda total: lambda y: lambda fact: True\n    f = True\n\n# note\nwhile None + y(None, "s5", True):\n    for f in (lambda fact: x):\n        fact = "s4"\n"s1"\nif n(True):\n    def total(fact, x):\n        total = True\n        n = lst(15 - 6 == g)\n        return 5\nelse:\n    lst = acc(total())\n    "s7"\n    total = None\n[{"s7": fact}]\nacc.h(lambda y: acc, 52)\nif 10:\n    True\n    if acc():\n        fact = n(lst)\n        g = None\n    else:\n        g()\n    lst = lst\n# a b c\ng = None\n# note\nif x < h.n(lst, True):\n    while y(69, h(None, 8, "s3"), 48):\n        total = h({"s9": 42} == (lambda lst: "s7"), "s9")\n        lst(89)\nelse:\n    g = f\n    if "s5":\n        g = acc(lambda x: 44 + 26)\n        y = {f({None: True}, lst(), h(54, None)): (lambda fact: True) == fact.h()}\n        total = g(n())\n    else:\n        h = None - total()\n    total(40, 50 * x)\nwhile n(g(20)):\n    def f(n, lst):\n        fact = fact()\n        lst.f(n(True < "s9"), n(None))\n        [{y - f: fact()}, lst(), x]\nfor lst in f():\n    g(85)\n    acc = {n: {n(37, x): "s4"}}\n    while lst(f, None):\n        n = [h(True, f), h(True, None, 7)] < "s8"\n        acc([h(True, True), f(h, total), None], fact(total("s9", True, x), lst(None, None, "s5")))\n\nif g.y(True, None) < f(lst):\n    while x(78, {y: 72}):\n        lst = lambda n: lambda n: y("s5", None)\n        lambda n: True\n    y = "s1"\n    n(lambda g: "s4") == acc([77, x, "s5"], x.lst(39), acc())\nelse:\n    h() < total(None)\n    while 68:\n        "s2"\n        None\n    y = "s8" + acc(True, "s3", 3)\nif g(lambda h: None, None - "s4", True + "s5"):\n    if h:\n        lambda fact: lambda f: acc(None, True)\n        y = acc\n        total = lambda acc: "s2" == "s1" < True\nelse:\n    total = []\n    True\nfor y in fact(None):\n    for n in {32: None}:\n        n(99, y(55), 54 + None == x())\n    h.x()\nh = {60: x(["s2", "s8", "s8"], lambda h: g)}\ng = 61\n# note\nfor g in (lambda acc: True):\n    h(total(n(True, None, "s8")), fact.lst())\n    f = g(lambda y: True, total(10, "s7"), lambda total: lst) * g\nif "s3":\n    g = y(x)\n    if lst(fact(True, x), True, 97):\n        x = f\n    while y():\n        x = lambda total: None\nelse:\n    while True:\n        lst = [25, 82, acc(True)]\n        g\n        x = 91\n    for total in n():\n        None\n# a comment\ntotal = 0\nfor x in [1, 2, 3]:\n    total = total + x\nprint(total, "done")\nclass A:\n    def m(self):\n        return 1\nA().m()\n',
    steps: [
      {
        op: "structuredType",
        a: 0.34213240817189217,
        len: 8,
        how: "backspace",
        w: "))",
      },
      {
        op: "brokenText",
        a: 0.008173086680471897,
        w: '"""abc',
        nl: false,
        back: true,
      },
    ],
    motion: "reduced",
  })
);
it(
  "seed 9984299: the block readers (focusedNode) are not called in structured mode by the deferred focus retries and the pending box closing (they guarded on text mode only)",
  replay({
    engine: "jsdom",
    seed: 9984299,
    language: "javascript",
    code: '// TODO\n[] * h();\n// a b c\nn = [x(total, "s2"), "s2" ? 15 : 12, acc(true, "s6")];\n\nif (f ? 68 < "s3" : total ? null : null) {\n  while (acc(total(), null)) {\n    const h = h.fact();\n    var total = null;\n  }\n  for (const x of lst(null)) {\n    const f = x();\n    let fact = null;\n    ({a: f((acc) => null, (acc) => "s4"), b: [{a: null, b: "s9"}, "s6" ? true : acc]});\n  }\n  let n = f(h.total(null, "s3") - "s2" - true, g());\n} else {\n  for (const total of total("s9", 56, "s0")) {\n    true;\n    const h = 51;\n    h();\n  }\n}\n(acc) => total(n());\n// a b c\n"s9";\nif (acc.f()) {\n  while (null * null * 52) {\n    h = f;\n    lst(["s4" - h, y ? "s2" : true], acc(x.acc(lst)));\n    var h = "s0";\n  }\n  let n = total((x) => [27, null], g({a: true, b: null}, lst(75, "s9", 32)));\n} else {\n  while ([(h) => "s7", lst(x, "s0")]) {\n    const n = total();\n  }\n}\ny = total(14, "s2");\n[] ? null : fact(58, true) ? null : "s1";\nwhile (h(true < "s3", 49)) {\n  for (const acc of true) {\n    acc.acc(true, x + null ? 71 : null);\n  }\n}\nif (59) {\n  h;\n} else {\n  f = (f) => null - lst < null;\n}\nfact = {a: "s4" + null, b: acc()};\n// note\nvar lst = "s5";\n\n// note\nif (y.fact(null, "s2")) {\n  let lst = h("s9");\n} else {\n  null;\n}\nfunction g(n, acc) {\n  y(f("s2", n(), "s6" ? true : lst), true);\n}\n// note\nwhile ([null ? "s3" : null, "s7", fact.g("s4")]) {\n  (n) => n.y(null, 19) ? g("s4") : "s0";\n}\nwhile (null < (lst) => "s3") {\n  lst(acc ? acc(n, x, "s1") : (total) => true);\n}\nh;\n\n// note\nconst acc = 1;\n// TODO\nconst h = null - total();\nwhile (h(17, true, null) ? "s1" ? true : null : g + lst) {\n  total.lst();\n  var total = "s4";\n}\nlet lst = lst(g.y(n(total), {a: 83, b: y}), (lst) => null ? 50 : "s8", null);\n// note\nvar acc = lst.g();\nfunction y(acc, x) {\n  var f = total(x, (lst) => null * "s7", f(true * null));\n  g(n(null, "s3") ? total(69) : f, lst());\n  true - acc.lst("s0" ? true : true, {a: true, b: null});\n}\nfor (const n of 52 + fact) {\n  while (f) {\n    var h = y((n) => h());\n  }\n  let y = total((lst) => true, lst(13, true, true), "s8" ? 0 : null) ? h() : null - f < 56;\n}\nvar h = acc();\n(n) => "s8";\n// TODO\nif (true) {\n  function f(h, f) {\n    "s6";\n    true + true;\n  }\n  (y) => x;\n  const total = (fact) => acc(93, y(76), n("s7"));\n}\nif ([]) {\n  function x(g, h) {\n    const x = y.n(g(true) ? f(x, null) : (g) => 96, n());\n  }\n  const y = x.h(null, n());\n  function y(g, f) {\n    ({a: lst("s0", "s1", null) * true, b: true});\n  }\n} else {\n  const h = g.f();\n  while (fact(null, 10) < true) {\n    ({a: y(lst(93, 86, "s4"), h(true, null, "s3"), acc()), b: lst()});\n  }\n}\n// a b c\nwhile (h()) {\n  const n = (total) => total(32, n) + f ? 84 : 98;\n}\ntrue;\nconst y = {a: 72, b: 31};\nlet h = true;\nfunction h(h, lst) {\n  function lst(acc, n) {\n    h;\n    lst("s7", fact() + null === true);\n    return g.fact([true, true, true]);\n  }\n  while ("s0") {\n    [lst.n(total(), "s2"), y()];\n    let f = g(x("s7"), total, ["s0", null]) ? "s8" : [41 ? g : true];\n    const lst = total(acc(34 ? "s0" : true), y(), g("s3", 23, "s4") ? total(acc) : true);\n  }\n}\n\nlet lst = total(true);\nwhile (g(y(true, null, 76), n(acc, true, true))) {\n  null;\n  let f = 89;\n}\nvar n = g(null + null, true ? null : 99, n("s7", "s3", fact)) ? [] : "s6";\n// a b c\n"s1";\n\n// TODO\nh;\n// TODO\nconst x = null ? true : {a: null - "s2", b: 1};\nfunction x(y, total) {\n  var y = y(total());\n  x(y) < fact < h * fact;\n}\ntrue;\n\n// TODO\nmodule.exports = require("./data/native-modules.json");\n\ny(null + "s2") ? 13 : {a: lst.g(), b: n("s4", y, "s4")};\nvar f = (h) => x - true === h();\nvar total = "s6";\n"s1";\n\nnull;\n\nif (acc(["s9", "s1"])) {\n  while (fact.h(74) * g(31, true)) {\n    let acc = null < null ? x : {a: total, b: 3} + lst((lst) => "s7", 87 ? 18 : 65, total(x, true, 2));\n    (fact) => fact();\n    let lst = null;\n  }\n  acc(true);\n}\nconst total = fact;\nconst y = acc("s4", x.lst(g()));\n92;\nif (y(null, h, null) * 35) {\n  total = total(null, 50 ? "s0" : null);\n}\nwhile ((x) => "s2") {\n  66 ? lst(true, y, y) : n + 34 < {a: [true, true, null], b: n};\n  null;\n}\n\nconst total = y(fact, g(fact, 89, y)) ? {a: null, b: null} - x : 68;\n// TODO\nlet fact = acc(f(g, "s5")) - [] ? {a: n, b: "s9"} : (acc) => 25;\nvar n = true;\nconst f = [[], true, g.h(total(10, true))];\n// note\nfor (const x of "s2" ? "s4" : "s6") {\n  true;\n  for (const acc of 65) {\n    f(lst()) ? true : true;\n    const x = fact("s5");\n    let g = n(f(), 51);\n  }\n}\n\nif (fact()) {\n  for (const x of []) {\n    let g = y(g());\n  }\n  92 ? (f) => true : x("s7", n(true, "s8", null));\n}\nwhile ([true, "s8" * null, lst(lst, "s9", 90)]) {\n  if (acc()) {\n    var h = fact();\n    const n = x();\n    h("s7" - 83) ? h(x(true, 69)) : x;\n  } else {\n    var acc = 31 === null;\n    var fact = g(g(null, null, true));\n    69;\n  }\n  let acc = acc();\n}\ng(lst, (fact) => "s5");\nif ((n) => 80 * 78) {\n  function fact(total, g) {\n    return (total) => f("s8", true, null);\n    lst = h(y, 54 + 58, acc(null));\n  }\n  while (n) {\n    const fact = n("s1", null);\n    (g) => 28;\n  }\n} else {\n  while ((acc) => 19 * "s1") {\n    let fact = null < "s0" ? total : null ? null : 53 * acc.acc(52, total());\n    var h = lst(null === null, f(), "s1") * true ? (f) => 42 : (h) => true;\n    var total = g(g(g()));\n  }\n  if (null === 69 < f(94, "s9", null)) {\n    const y = null;\n    let h = null;\n    var total = n.y();\n  } else {\n    "s6";\n    const fact = g(null, {a: null ? true : true, b: total.h(fact, 22)}, h(true, "s7" ? null : 15));\n  }\n}\nfor (const f of total.g()) {\n  while ([62]) {\n    const f = lst;\n  }\n  h(true - f("s4", "s2", n));\n}\n// TODO\ng(lst);\nlet fact = x;\nfunction lst(acc, f) {\n  g = true;\n}\nwhile (x()) {\n  64 + "s6";\n  if (y(71, h(0))) {\n    var fact = (x) => null;\n    g(null * f, true) + "s1";\n    var f = true;\n  }\n}\n\nfunction fact(n, fact) {\n  [];\n  ({a: acc(), b: 55});\n  var total = total((g) => null ? "s5" : 61, null, [37 ? true : null, fact(), true]);\n}\n// note\nfunction acc(f, fact) {\n  var n = g(fact, (total) => acc, x(true));\n  f;\n  while ([null, 41 ? "s7" : null, h("s4", "s2", 58)]) {\n    ({a: [], b: true});\n    return acc({a: true, b: "s1"}, [null], "s1" < "s7");\n    let x = 63;\n  }\n}\n// note\nacc = (fact) => total - null;\n"s1" === "s5" + "s3" ? [] : "s5";\nlet y = h();\n// note\ntotal;\nvar g = 47;\nif (n(null * true)) {\n  if ({a: null, b: fact.n(g)}) {\n    x = acc;\n  }\n}\n\nnull;\nvar fact = acc < g(true - f, true);\n\nfact();\nfunction g(g, y) {\n  h(h + "s6", null, f(g()));\n}\n\nfunction y(y, total) {\n  return (fact) => true < g;\n  for (const lst of [f, 32, true]) {\n    var n = [{a: "s1", b: n}, {a: x(true, null), b: h(true)}];\n    fact = 90;\n  }\n  var lst = x(lst("s0"), 42 === null) - fact(n, "s6", true) < n(fact);\n}\nif (g(fact(true, true))) {\n  let x = total(fact("s6"), 63);\n  f(x());\n}\nfunction lst(n, n) {\n  x = x([null, "s7", h]);\n}\ny.x();\n// note\nfor (const fact of ["s9", 24, fact]) {\n  true;\n}\n\nfunction h(total, g) {\n  var f = {a: [y(null, 19), null - 7, true ? null : "s2"], b: lst() * null};\n}\n// TODO\ntotal = fact([], x.x("s5"));\ny(null - [null, 14], 71, "s6");\n\'use strict\';\n\nrequire(\'../utils/dataTransfer/Clipboard.js\');\nvar cssPointerEvents = require(\'../utils/pointer/cssPointerEvents.js\');\n\n// TODO\ntotal;\n// note\nnull;\nlet h = {a: y("s8"), b: acc(null * true, n(), f(76, null, true))};\n// TODO\nfunction g(f, acc) {\n  n();\n}\nvar needle = require(\'./../\');\n\nvar url  = \'http://posttestserver.com/post.php?dir=needle\';\n\nn(h(y) ? (h) => null : fact(86, x, null), true === "s0" + total(null, total, 75));\n// a b c\ntotal();\n// a b c\n({a: null === g, b: f} ? true : (y) => null);\nif (g() === lst(y)) {\n  ({a: lst(), b: acc(f(), true)});\n  let total = lst;\n}\nvar x = {a: total("s5", 74), b: y};\nif (null) {\n  ({a: 89, b: "s1"} ? lst : fact(true, true, total) + n.lst({a: true, b: 81}, 92 + null));\n  g();\n}\n\n// a b c\nfunction acc(x, lst) {\n  35;\n  var g = fact(83);\n  var f = f() ? true ? {a: "s5", b: "s1"} : "s5" : true;\n}\nfor (const y of h + null) {\n  [fact(g, true ? null : 98), lst("s5")];\n  if ((h) => x(true)) {\n    let y = acc([g, true, f] + null);\n    let h = "s8" ? x([]) : total([]);\n  }\n  x = fact(79, true);\n}\ntrue === 0;\n\n// a b c\nf(y);\nvar lst = 24;\nconst g = acc("s1" < null ? lst() : g(true, 88), n(null ? 29 : "s5"));\nvar needle = require(\'./..\');\n\nvar resp   = needle.get(\'google.com\', { follow_max: 10, timeout: 5000 });\n\n\nvar url    = process.argv[2] || \'http://www.google.com/images/errors/robot.png\';\nvar file   = path.basename(url);\n\nconsole.log(\'Downloading \' + file + \'...\');\ntrue;\n\nfor (const y of {a: null, b: true}) {\n  const n = lst.f() ? (fact) => f(null, "s5") : n(0, fact("s9", "s1", 27));\n  const n = null;\n}\nvar h = null;\nconst x = acc.lst((g) => 62);\n// TODO\n(g) => "s5";\n// note\nif (g(null, n, true) ? "s0" * "s3" : null - x) {\n  let lst = {a: true, b: lst(total("s0", "s1"), [], g("s4", 30))};\n  (fact) => x;\n  (h) => true;\n}\nvar total = "s3" ? {a: total, b: f ? 0 : x} : fact(5, acc ? x : 43, x(f, null));\n\n// note\nif (true * "s4" * null) {\n  [];\n  f();\n  lst.f(total(true, 74, null) * h(), true);\n} else {\n  if ("s8") {\n    x.y(true, true);\n  }\n  function fact(fact, x) {\n    null;\n    const f = lst();\n  }\n}\n// TODO\nif ([["s1", null, 21]]) {\n  var y = h();\n}\n\'use strict\';\n\n/* eslint-env browser */\nvar inspect = require(\'../\');\n\nwhile (93 === "s1") {\n  for (const n of (acc) => true) {\n    n(["s9", null]) ? acc(null, "s5" ? "s8" : true) : h([true, "s8"], f(32, "s5", 20), f.x(f));\n    const h = true;\n  }\n  lst(true, "s3", ["s8" + g, 42 - total]);\n  let fact = 99;\n}\nconst h = (total) => f({a: true, b: null}, true ? null : null);\ny;\nif (null) {\n  36 ? true : lst(x(y, null), "s7", 71);\n  const lst = null;\n}\n// a b c\nfor (const fact of true) {\n  (f) => total() ? (x) => x(true, "s9", true) : true;\n  var total = "s2";\n}\nvar lst = null;\nif (lst.total(null) ? y(3, true) : true) {\n  while ((h) => 0 < y) {\n    const h = lst(x, n());\n  }\n} else {\n  if (null ? 23 : fact) {\n    const n = "s8";\n    var n = (y) => lst;\n  } else {\n    let lst = y(83, (x) => true, x);\n    38;\n    fact(n(true ? null : 79, true), lst, true);\n  }\n}\n// a b c\nf = lst(true);\nvar n = [null === true ? total : h, g([x, 24, 96], y.f())];\nn(y, fact([null, 53, null], (f) => "s8"));\n\nwhile (true < h < "s8") {\n  while (y({a: null, b: 76}, null, ["s1", "s8"])) {\n    const acc = total ? true : h("s4");\n    let g = total();\n    let x = (g) => 18 === f.acc(n, lst);\n  }\n}\nfunction f(x, h) {\n  if ("s6" + 11 ? {a: null, b: true} : null) {\n    f(f, lst());\n  } else {\n    return null < null;\n  }\n  n();\n  [lst(h), []];\n}\n// a b c\nfor (const x of x()) {\n  var total = "s7";\n}\nh;\nconst { values, tokens } = parseArgs({ options, tokens: true });\n\n// Reprocess the option tokens and overwrite the returned values.\ntokens\n  .filter((token) => token.kind === \'option\')\n  .forEach((token) => {\n    if (token.name.startsWith(\'no-\')) {\n      // Store foo:false for --no-foo\n      const positiveName = token.name.slice(3);\n      values[positiveName] = false;\n      delete values[token.name];\n    } else {\n      // Resave value so last one wins if both --foo and --no-foo.\n      values[token.name] = token.value ?? true;\n    }\n  });\n\n// note\nif ([] - {a: acc, b: "s4"}) {\n  fact(h(acc(y)), acc((lst) => "s6"), true + 35 ? y(true, 41) : null);\n  if (g()) {\n    const n = n.acc(x) ? x() : "s1" === true;\n  }\n  function n(n, h) {\n    return lst();\n    acc = "s3";\n  }\n} else {\n  var h = f(true, 9) * g === total();\n  acc(fact(), fact.x(true, null)) === acc;\n  for (const g of null) {\n    const h = "s1";\n  }\n}\nfor (const x of true) {\n  if (x ? lst.fact(null, lst) : n.n()) {\n    const acc = y((x) => fact(), true, g(lst, null) ? x("s8", true, acc) : true);\n    const lst = y(f(null * "s8", (total) => h));\n    const lst = null;\n  }\n}\nh.x();\nexports.default = addComment;\nvar _addComments = require("./addComments.js");\nfunction addComment(node, type, content, line) {\n  return (0, _addComments.default)(node, type, [{\n    type: line ? "CommentLine" : "CommentBlock",\n    value: content\n  }]);\n}\n\n//# sourceMappingURL=addComment.js.map\n\nexports.default = (buf, start, length) => {\n    let offset = start;\n    const end = offset + length;\n    const points = [];\n    while (offset < end) {\n        let code = buf[offset++];\n        if ((code & 0x80) !== 0) {\n            const octet2 = buf[offset++] & 0x3f;\n            if ((code & 0xe0) === 0xc0) {\n                code = ((code & 0x1f) << 6) | octet2;\n            }\n            else {\n                const octet3 = buf[offset++] & 0x3f;\n                if ((code & 0xf0) === 0xe0) {\n                    code = ((code & 0x1f) << 12) | (octet2 << 6) | octet3;\n                }\n                else {\n                    if ((code & 0xf8) === 0xf0) {\n                        const octet4 = buf[offset++] & 0x3f;\n                        let unit = ((code & 0x07) << 0x12) | (octet2 << 0x0c) | (octet3 << 0x06) | octet4;\n                        if (unit > 0xffff) {\n                            unit -= 0x10000;\n                            const unit0 = ((unit >>> 10) & 0x3ff) | 0xd800;\n                            code = 0xdc00 | (unit & 0x3ff);\n                            points.push(unit0);\n                        }\n                        else {\n                            code = unit;\n                        }\n                    }\n                }\n            }\n        }\n        points.push(code);\n    }\n    return fromCharCode.apply(String, points);\n};\n//# sourceMappingURL=v18.js.map\nconst limit = () => Math.min(target, ceiling());\n/** Pause the workers beyond the limit, Chromium batches last of all */\nconst pauseSurplus = () => {\n  const running = [...jobs]\n    .filter((j) => !j.paused)\n    .sort((a, b) => (a.mode === "e2e") - (b.mode === "e2e"));\n  for (const job of running.slice(limit())) pause(job);\n};\nvar g = 28 ? 5 : lst ? [] : [] - h("s6", "s2");\nconst f = [true, 94, fact(null === "s0", acc(g))];\nvar g = y(null, h({a: h, b: null}, f.y(80), "s6"), null);\nfunction h(acc, x) {\n  if (lst.f(true)) {\n    return {a: x, b: lst()};\n    return [];\n  } else {\n    const y = total();\n    return 43;\n    let n = n("s1" < "s8", lst(true, 45), (h) => 35) ? "s1" : lst((x) => true, f, lst);\n  }\n}\nn(x.fact((total) => "s8"), {a: x(), b: x("s8", true, "s8")});\nfunction createConfigChainOptions(opts) {\n  const options = Object.assign({}, opts);\n  delete options.extends;\n  delete options.env;\n  delete options.overrides;\n  delete options.plugins;\n  delete options.presets;\n  delete options.passPerPreset;\n  delete options.ignore;\n  delete options.only;\n  delete options.test;\n  delete options.include;\n  delete options.exclude;\n  if (hasOwnProperty.call(options, "sourceMap")) {\n    options.sourceMaps = options.sourceMap;\n    delete options.sourceMap;\n  }\n  return options;\n}\n// a comment\nfor (const x of [1, 2, 3]) {\n  total = total + x;\n}\nconsole.log(total, "done");\nlet x = 1 + 2;\nf(x, 3);\nwhile (x < 9) { x = x + 1; g(x); }\n\n',
    steps: [
      {
        op: "topLevelType",
        a: 0.8980663542170078,
        text: "(",
        accept: true,
        how: "type",
      },
      {
        op: "structuredType",
        a: 0.3544641877524555,
        len: 0,
        how: "backspace",
        w: "'a",
      },
    ],
    motion: "reduced",
  })
);
it(
  'soak seed 10600873: keys after keys: structured mode on "…", moveDown Alt-PageDown (plain values): the move changed the nodes\' texts, from characte',
  replay({
    engine: "jsdom",
    seed: 10600873,
    language: "python",
    code: "import argparse\nimport collections\nimport json\nimport sys\n\n\n",
    steps: [
      {
        op: "insertText",
        a: 0.523494120920077,
        b: 0.8760985478293151,
        text: "1",
      },
      {
        op: "keys",
        a: 0.5728783069644123,
        mode: "structured",
        presses: [
          {
            c: "moveDown",
            o: false,
            p: true,
          },
        ],
      },
    ],
    motion: "full",
    editor: {
      lineNumbers: false,
      lineWrapping: false,
      collapseAll: false,
      reconcile: true,
      anchors: true,
      fastErrors: true,
      skipRoots: true,
      activityLimit: null,
    },
  })
);
it(
  'soak seed 10600374: keys after keys: structured mode on "…", moveDown Alt-PageDown (Option values): the move changed the nodes\' texts, from charact',
  replay({
    engine: "jsdom",
    seed: 10600374,
    language: "python",
    code: 'CHECK_DELAY = 100 # milliseconds\n\nclass ParenMatch:\n    """Highlight matching openers and closers, (), [], and {}.\n\n    There are three supported styles of paren matching.  When a right\n    paren (opener) is typed:\n\n    opener -- highlight the matching left paren (closer);\n    parens -- highlight the left and right parens (opener and closer);\n    expression -- highlight the entire expression from opener to closer.\n    (For back compatibility, \'default\' is a synonym for \'opener\').\n\n    Flash-delay is the maximum milliseconds the highlighting remains.\n    Any cursor movement (key press or click) before that removes the\n    highlight.  If flash-delay is 0, there is no maximum.\n\n    TODO:\n    - Augment bell() with mismatch warning in status window.\n    - Highlight when cursor is moved to the right of a closer.\n      This might be too expensive to check.\n    """\n\n    RESTORE_VIRTUAL_EVENT_NAME = "<<parenmatch-check-restore>>"\n    # We want the restore event be called before the usual return and\n    # backspace events.\n    RESTORE_SEQUENCES = ("<KeyPress>", "<ButtonPress>",\n                         "<Key-Return>", "<Key-BackSpace>")\n\n    def __init__(self, editwin):\n        self.editwin = editwin\n        self.text = editwin.text\n        # Bind the check-restore event to the function restore_event,\n        # so that we can then use activate_restore (which calls event_add)\n        # and deactivate_restore (which calls event_delete).\n        editwin.text.bind(self.RESTORE_VIRTUAL_EVENT_NAME,\n                          self.restore_event)\n        self.counter = 0\n        self.is_restore_active = 0\n\n',
    steps: [
      {
        op: "keys",
        a: 0.3298524764832109,
        mode: "structured",
        presses: [
          {
            c: "grow",
            o: true,
            p: true,
          },
          {
            c: "moveDown",
            o: true,
            p: false,
          },
        ],
      },
    ],
    motion: "full",
    editor: {
      lineNumbers: true,
      lineWrapping: true,
      collapseAll: false,
      reconcile: false,
      anchors: true,
      fastErrors: true,
      skipRoots: true,
      activityLimit: null,
      freshParseBelow: 0,
    },
  })
);
it(
  'soak seed 10601291: keys after keys: structured mode on "…", moveUp Alt-PageUp (plain values): the move changed the nodes\' texts, from character #:',
  replay({
    engine: "jsdom",
    seed: 10601291,
    language: "python",
    code: 'fact = lst(h(), "s7") == None\ndef g(f, g):\n    if None * total("s9", h):\n        lst.g()\n    x = "s6"\n    def h(n, fact):\n        return lambda f: h("s5", "s9", 27)\n43 + 92 + []\n\ng = True\n61\n# note\nh\ny() * fact\nif acc(total("s5"), y(n, "s3"), f.n(75, True)):\n    for f in (lambda total: x):\n        acc = lambda acc: True\n        f.total(total())\n    if None:\n        h = lambda acc: lambda h: "s8"\n',
    steps: [
      {
        op: "brokenText",
        a: 0.6250182860530913,
        w: '"""abc',
        nl: false,
        back: true,
      },
      {
        op: "keys",
        a: 0.8391924377065152,
        mode: "structured",
        presses: [
          {
            c: "moveUp",
            o: false,
            p: true,
          },
        ],
      },
    ],
    motion: "reduced",
    editor: {
      lineNumbers: false,
      lineWrapping: false,
      collapseAll: false,
      reconcile: true,
      anchors: true,
      fastErrors: true,
      skipRoots: true,
      activityLimit: null,
    },
  })
);
it(
  "soak seed 10600102: keys after keys: block mode on literal with # selected, moveDown Alt-PageDown (Option values): the move changed the nodes' text",
  replay({
    engine: "jsdom",
    seed: 10600102,
    language: "javascript",
    code: '// note\n(lst) => [null, "s2", acc] ? null - true ? true : null : "s7";\nif (fact.lst(total())) {\n  if (y()) {\n    ({a: total("s1", "s7" ? "s8" : null), b: [] + total.y(0)});\n  } else {\n    var x = null;\n    let total = true;\n  }\n  x = [null, f("s5", "s1"), x("s0", 30, true)];\n  y(x((h) => true, true === 19));\n}\n// note\nif (true) {\n  var total = fact;\n}\n// TODO\nlst(g((acc) => 34, 36, true), null);\n// TODO\nfor (const acc of total) {\n  function fact(y, h) {\n    const acc = null * total() ? true : y(g());\n    const x = "s6";\n  }\n  if (null) {\n    h({a: x(), b: "s1" - 25});\n    let acc = fact();\n  }\n}\n',
    steps: [
      {
        op: "keys",
        a: 0.4260576367378235,
        mode: "blocks",
        presses: [
          {
            c: "unfoldAll",
            o: false,
            p: true,
          },
          {
            c: "extendNext",
            o: true,
            p: true,
          },
        ],
      },
      {
        op: "keys",
        a: 0.9156411204021424,
        mode: "blocks",
        presses: [
          {
            c: "moveDown",
            o: true,
            p: true,
          },
        ],
      },
    ],
    motion: "reduced",
    editor: {
      lineNumbers: true,
      lineWrapping: true,
      collapseAll: false,
      reconcile: true,
      anchors: true,
      fastErrors: true,
      skipRoots: true,
      activityLimit: null,
      freshParseBelow: 0,
    },
  })
);
it(
  "soak seed 10600176: keys after keys: block mode on statement with # selected, moveDown Alt-PageDown (Option values): the move changed the nodes' te",
  replay({
    engine: "jsdom",
    seed: 10600176,
    language: "python",
    code: 'if g():\n    for fact in []:\n        acc = None\n[acc(total(), None - 42, total(None))]\n# a b c\nNone\n\n# note\n[[x()]]\nwhile True:\n    True\nfor y in 45:\n    g(n(True, acc("s1", None), total), x(20, [True], [True, 57]), total(total(85, 88, 94)))',
    steps: [
      {
        op: "keys",
        a: 0.31088913045823574,
        mode: "blocks",
        presses: [
          {
            c: "foldAll",
            o: false,
            p: false,
          },
          {
            c: "extendNext",
            o: true,
            p: true,
          },
        ],
      },
      {
        op: "keys",
        a: 0.42217330378480256,
        mode: "blocks",
        presses: [
          {
            c: "moveDown",
            o: true,
            p: false,
          },
        ],
      },
    ],
    motion: "full",
    editor: {
      lineNumbers: false,
      lineWrapping: false,
      collapseAll: false,
      reconcile: true,
      anchors: true,
      fastErrors: true,
      skipRoots: true,
      activityLimit: null,
    },
  })
);
it(
  "soak seed 10600433: keys after keys: block mode on call with # selected, moveDown Alt-PageDown (plain values): the move changed the nodes' texts, f",
  replay({
    engine: "jsdom",
    seed: 10600433,
    language: "scheme",
    code: '(define fact (g (h (lst #t #t) "s9" (let ([y \'a]) total))))\n; note\n(cond [(* (lst) (lambda (lst) (total #t))) (if (h (= "s1" #f)) (lst) (h \'(86 #t #f) (g #t) #t))] [else (cond [#t (+ (+ #t "s3") (h))] [else (if (h) #f (x))])])\n; TODO\n(define y #t)\n(define acc 26)\n(define (total n) total)\n(define (x n) "s8")',
    steps: [
      {
        op: "keys",
        a: 0.8491725441999733,
        mode: "blocks",
        presses: [
          {
            c: "select",
            o: true,
            p: true,
          },
        ],
      },
      {
        op: "keys",
        a: 0.8656131157185882,
        mode: "blocks",
        presses: [
          {
            c: "grow",
            o: false,
            p: false,
          },
          {
            c: "extendPrevious",
            o: true,
            p: true,
          },
        ],
      },
      {
        op: "keys",
        a: 0.02833256172016263,
        mode: "blocks",
        presses: [
          {
            c: "moveDown",
            o: false,
            p: false,
          },
        ],
      },
    ],
    motion: "full",
    editor: {
      lineNumbers: false,
      lineWrapping: false,
      collapseAll: false,
      reconcile: true,
      anchors: true,
      fastErrors: true,
      skipRoots: true,
      activityLimit: null,
    },
  })
);
it(
  "soak seed 10600709: keys after keys: block mode on call with # selected, moveDown Alt-PageDown (Option values): the move changed the nodes' texts, ",
  replay({
    engine: "jsdom",
    seed: 10600709,
    language: "scheme",
    code: "'a\n; a b c\n(define (x lst) (if (total 'a (if acc h 'a)) (< (cond [#f 57] [else \"s0\"]) \"s5\") (let ([g (< f 41)]) #f)))\n(h 16)\n(define (f y) #t)\n(define n (+ (acc (x) (h #t)) (f (< 19 y) h)))\n\n; TODO\n(define y (if (n) #t #t))\n\n(define y (if (h (acc) (if x h 'a) (total)) (n \"s0\" (lambda (g) 'a) 'a) (f 'a #f (acc #t #f))))\n",
    steps: [
      {
        op: "keys",
        a: 0.4494776036590338,
        mode: "blocks",
        presses: [
          {
            c: "foldAt",
            o: false,
            p: false,
          },
          {
            c: "extendNext",
            o: false,
            p: true,
          },
        ],
      },
      {
        op: "keys",
        a: 0.3636290547437966,
        mode: "blocks",
        presses: [
          {
            c: "shrink",
            o: true,
            p: true,
          },
          {
            c: "moveDown",
            o: true,
            p: false,
          },
        ],
      },
    ],
    motion: "reduced",
    editor: {
      lineNumbers: false,
      lineWrapping: false,
      collapseAll: false,
      reconcile: true,
      anchors: true,
      fastErrors: true,
      skipRoots: true,
      activityLimit: null,
    },
  })
);
it(
  "soak seed 10600979: keys after keys: block mode on operator with # selected, moveUp Alt-PageUp (plain values): the move changed the nodes' texts, f",
  replay({
    engine: "jsdom",
    seed: 10600979,
    language: "javascript",
    code: 'while (x.h()) {\n  var lst = total();\n  90;\n  lst = fact(total(), true * null);\n}\n64 < "s0";\n// note\ny("s1", [], lst());\n\n',
    steps: [
      {
        op: "keys",
        a: 0.10453647328540683,
        mode: "structured",
        presses: [
          {
            c: "moveDown",
            o: true,
            p: true,
          },
        ],
      },
      {
        op: "keys",
        a: 0.16307701542973518,
        mode: "blocks",
        presses: [
          {
            c: "extendNext",
            o: true,
            p: false,
          },
        ],
      },
      {
        op: "keys",
        a: 0.0968673531897366,
        mode: "blocks",
        presses: [
          {
            c: "moveUp",
            o: false,
            p: true,
          },
        ],
      },
    ],
    motion: "reduced",
    editor: {
      lineNumbers: false,
      lineWrapping: false,
      collapseAll: false,
      reconcile: true,
      anchors: true,
      fastErrors: true,
      skipRoots: true,
      activityLimit: null,
    },
  })
);
it(
  'soak seed 10601360: keys after keys: structured mode on "…", moveUp Alt-PageUp (Option values): the selection #-# "…" is not whole nodes',
  replay({
    engine: "jsdom",
    seed: 10601360,
    language: "python",
    code: 'while h(h.n()):\n    if (lambda h: 70) * True * True:\n        f = None\n        y = "s5"\n        x.acc()\n    else:\n        lst\nlst\nh = None\nwhile None * "s1":\n    for acc in [True]:\n        lst = n()\n        lambda total: n(85, "s3") + (lambda lst: "s9")\n        x = x(acc, g.y(60))\n    n = total(lambda acc: acc(61, 76, True), acc.total(lambda f: "s8"))\n    f\n\nn = True',
    steps: [
      {
        op: "brokenText",
        a: 0.4021642168518156,
        w: '"""abc',
        nl: true,
        back: true,
      },
      {
        op: "keys",
        a: 0.5037288444582373,
        mode: "structured",
        presses: [
          {
            c: "moveUp",
            o: true,
            p: false,
          },
        ],
      },
    ],
    motion: "full",
    editor: {
      lineNumbers: false,
      lineWrapping: false,
      collapseAll: false,
      reconcile: true,
      anchors: true,
      fastErrors: true,
      skipRoots: true,
      activityLimit: null,
    },
  })
);
it(
  "soak seed 10600930: keys after keys: block mode on no focus with # selected, shrink Alt-- (plain values): nothing changed and nothing was announced",
  replay({
    engine: "jsdom",
    seed: 10600930,
    language: "scheme",
    code: '(define (total y) #t)\n(define (x n) fact)\ny\n; note\nh\n(define total f)\n(define (g acc) #t)\n(define g (cond [acc (total (n #t g #f) \'(\'a 25))] [else (fact (lst #t) 33)]))\n[aria-expanded="false"]\n(define (lst total) (lambda (fact) 88))\n; a comment\n(define (fact n)\n  (if (<= n 1)\n      1\n      (* n (fact (- n 1)))))\n(fact 5)\n\n(define (n total) \'a)\n(define h (if (y) g (f (= #t 23) (+ "s5" total) (x))))\n(a b c)\n(d)\n(e (f g) (h i))\n\n(define f #f)\n(n)\n\n(define (n fact) (lambda (fact) (cond [(f "s1" \'a "s4") (let ([x "s1"]) \'a)] [else (if 88 "s8" fact)])))\n(define f (total))\n(< (cond [(if (g \'a) #t (total 27)) (let ([x (acc #t 83)]) (y \'a \'a \'a))] [else (g #f "s3")]) "s9")\n(define (f x) (fact))\n\n(define (fact lst) (- (f "s2") (lambda (lst) (lambda (total) #f))))\n\ny\n; note\n(define (g n) (lambda (f) 36))\n\n(define (acc fact) (= #t "s9"))\n; TODO\n(define f (lambda (lst) (let ([n (y)]) y)))\n\n(define acc (acc (acc \'a (h #t #f 50)) (h)))\n; TODO\n(h (total) g)\n(+ (fact #f (total) \'(#t (+ #f #f) "s7")) (y (y (let ([total #t]) 81) (fact) (let ([n \'a]) #f)) (acc (lambda (h) "s3") 30) (- 79 (fact 36 y))))\n(define x 5)\n(f 1 2)\n(if (> x 1) 2 3)\n\n; note\n(= (if (+ (fact) (y \'a x)) \'a (= #f 62)) \'a)\n(define x #t)\n(define (f n) (* (total (g "s5" 13 24) (lambda (h) \'a)) (lambda (acc) (lambda (total) \'a))))\n\n(define acc (total (acc (total #t #t) (acc)) fact))\n\n(define (h total) (lst \'(#t (+ #t #t)) (h #f (total "s5") \'(#t \'a)) (if (= #t #f) (let ([n "s7"]) #f) (acc 24 "s9"))))\n\n(define (y y) (if (let ([f (if n x g)]) #t) (n) (lambda (x) (< #t #t))))\n(f x)\n#| the second one |#\n(g y)\n(define (h fact) (lst "s1"))\n(define f f)\n\n(let ([n \'((lst (lambda (acc) #f)) #f "s0")]) #t)\n(define (g fact) (if (h (let ([total #t]) 8) (cond [92 lst] [else "s8"]) (lambda (fact) "s3")) (acc \'a) (- f (- #f \'a))))\n(y)\n(define (f lst) \'a)\n(define fact (cond [\'a "s9"] [else (y (lambda (total) "s1") (cond ["s6" #f] [else 91]) (x \'a))]))\n\n(define h (let ([n #f]) (x 47)))\n(define f (= #f \'((g 95))))\n; note\n(define (x lst) \'a)\n\'(#f (f total (h (y 62)) (cond [(let ([g #t]) lst) "s7"] [else (- "s7" #f)])))\n(define (lst g) #f)\n(lambda (fact) g)\n(define y (f (lambda (h) (h 93 \'a acc))))\n\n(define (total lst) (fact n))\n(define h (h (n) #f (if "s7" (lambda (h) "s7") #t)))\n; TODO\n(define (f lst) (x (h (lambda (fact) #t))))\n(define (y h) (= #f (= (y g) (if 85 #f 39))))\n\n(define (fact g) (total (n \'a (- #t \'a) (lambda (f) 11))))\n(define (n g) (if (lambda (h) (let ([total #t]) 48)) total (total (lst #t total) (lambda (fact) "s3"))))\n"s6"\n(x (if \'(g) (lst (h)) (= (y \'a #f #t) (lambda (f) #t))))\n(let ([x (g)]) (cond [14 (* (let ([h #f]) 99) (if \'a y "s5"))] [else (if (if #f h \'a) (+ "s2" #f) (let ([total "s6"]) \'a))]))\n\n(define y #f)\n(define (g fact) (fact (let ([lst (y "s9" "s9" #t)]) (lambda (total) "s8"))))\n(show (+ a 2))\n(define (y y) "s7")\n; TODO\n(if (if (if y \'("s5" 16 "s6") (x)) (* 73 (cond [98 f] [else \'a])) (fact)) (cond [\'(#f) (n (if 30 #f "s6") (f g) (* #t #t))] [else (if (lst \'a) 44 (cond [f "s5"] [else #f]))]) (cond [(y #f (= 50 #t)) \'(#t)] [else 7]))\n(define WIDTH 600)\n(define HEIGHT 400)\n(define ALIEN-SIZE 20)\n(define CHANCE-OF-ALIEN 3)  ;as a percentage\n; TODO\n(define (f acc) (h (n \'(#t x 13)) \'a))\n#f\n(define total (if (n (y 91 \'a #f)) (lambda (y) (lst \'a)) "s5"))\n; a b c\n(define acc \'a)\n; a b c\n(define fact (fact (n) (acc 6 (- "s3" 91)) (total (if \'a \'a "s6") \'a)))\n(if (lambda (y) (lambda (fact) 48)) 83 h)\n(define (total n) (if (let ([y 28]) (lambda (n) "s6")) (g) (acc #t)))\n(define (moveDRAGON3 time enemy)\n  (cond\n    [(> time 550)\n     (make-enemy\n      (enemy-image enemy)\n      (cond\n        [(> (enemy-eX enemy) 1050) -50]\n        [else (+ (enemy-eX enemy) 10)])\n      (+ (* 390 (cos (/ time 20))) 410)\n      (enemy-move enemy))]\n    [else enemy]))\n\n(define (y n) #f)\n(define n (h))\n(define total (y (h "s2")))\n; a b c\n(cond [(y \'a) (f \'((h "s0")) #f)] [else (g (n (* 11 \'a) \'("s0" 51)) (< "s6" "s8"))])\n; a b c\n\'a\n\n(define (acc h) (lambda (fact) \'((n #t) (if #f #t #f) (h))))\n(define h 73)\n(x (lambda (n) (lst (total #f) (if f \'a #f))) "s9" (let ([fact (cond [\'("s4" "s0" \'a) #t] [else (cond ["s4" "s5"] [else \'a])])]) (f)))\n(define n "s9")\n\n(define (y h) (lambda (total) \'a))\n\n(define h "s4")\n\'(\'a (if (< n \'("s5")) acc (< (< #f "s0") (fact y h #f))) (h))\n; note\n#t\n(define total (total \'a #f (y (h 68 75) (x \'a \'a "s0") (if f lst #t))))\n; TODO\n(define (f acc) (cond [(h (acc #t \'a "s4") (y \'a)) (if 39 (lambda (n) #t) #t)] [else (= (- #t 73) (lst))]))\n(define (fact fact) #f)\n(define n (- (fact (if g "s0" \'a) x) "s3"))\n; a b c\n(define-struct p (x y))\n(define h (x #f (if #f (cond [\'a f] [else 65]) (acc))))\n\n; a b c\n#t\n; note\n(define f \'((acc \'(\'a 46) \'a #t) (fact (n 5 lst #f) (total) (g g #f)) (cond [(= \'a \'a) (if \'a "s7" #t)] [else (if "s2" 15 #t)])))\n(define (f lst) (g 49))\n; TODO\n(define y "s0")\n\n\'((h) 59)\n(define n acc)\n(define h (lambda (h) 67))\n\n(define (acc lst) (acc 23 41))\n#t\n(define (total fact) \'((f (if #t "s5" n) (g #f)) (total "s1") (if (= #f f) (cond [\'a total] [else \'a]) #t)))\n(define (acc acc) #f)\n(define (acc g) #f)\n\n(cond [(x) (fact (y (x) (f "s5" #f #f) (fact \'a "s8" #f)) 62)] [else (lst)])\n(define fact (if #t (n (let ([y "s6"]) \'a) (* \'a h) #f) (acc)))\n(define g #f)\n\n(define y (lambda (h) #f))\n(lst (x) (lst (* (fact 98 "s5" #t) (if #t 84 g))) #f)\n(define (f n) (if (cond [(lambda (acc) #f) "s4"] [else (< #t total)]) (= (acc) (if lst n "s7")) (< (lambda (x) "s4") (let ([n g]) 85))))\n(define y g)\n(f (fact (f (= #t 93) (let ([lst 85]) \'a)) \'(total (lambda (acc) h) total)) \'a)\n(define y #t)\n(define (h n) (if (cond [#f 99] [else (f #t "s3" #f)]) (acc (total) #f (cond [23 61] [else \'a])) 44))\n\n(let ([g (lambda (lst) 53)]) \'((x g (fact \'a))))\n(define (f n) (if (cond [(if h #f #t) (let ([h n]) #t)] [else (y 0)]) "s5" (cond [\'a #t] [else (x #t)])))\n(define y (g))\n; TODO\n(define lst "s6")\n(define y (lambda (f) (lst \'a)))\n\'a\n(let ([lst (lambda (y) \'a)]) (if (let ([n 80]) (* \'a 94)) (cond [(- #t \'a) (acc)] [else \'(\'a #t 3)]) total))\n(define g \'((g) (lst "s5")))\n(define g "s6")\n(define fact \'a)\n\n(define (n f) (* (if (n \'a) x (lst)) fact))\n; TODO\n(define total (cond [(x (if #f \'a "s9") (f \'a)) #f] [else (h #t #t (lst))]))\n; a comment\n(define (fact n)\n  (if (<= n 1)\n      1\n      (* n (fact (- n 1)))))\n(fact 5)\n(define WIDTH 600)\n(define HEIGHT 400)\n(define ALIEN-SIZE 20)\n(define CHANCE-OF-ALIEN 3)  ;as a percentage\n(a b c)\n(d)\n(e (f g) (h i))\n(a b c)\n(d)\n(e (f g) (h i))\n(* 3 4)\n\n(comment free)\n1 #| comment1 |#\n1 #| comment1 |#\n#| comment2 |#\n\n(define y (lambda (h) (let ([y (cond [total #f] [else #f])]) (acc #f))))\n\n(define total (acc 56 \'(#t) (cond [(y) (g \'a)] [else \'(f #f)])))\n(define y (if #t (y) #f))\n(define (lst f) x)\n; a b c\n(define (x lst) (* (n) (- (total #t h) \'a)))\n\n; a b c\n(if \'((+ (lambda (g) "s9") n) (cond [(f g acc 63) #t] [else "s6"]) (acc (acc "s9" 54 56) (f total \'a))) (cond [(h (* acc "s3") (lambda (acc) #f)) (n)] [else \'a]) (+ (g (let ([n "s6"]) #f)) (y fact fact)))\n(repeat 2\n  (show "a")\n  (show "b")\n  (show "x"))\n(let ([total \'((total) #f)]) #t)\n\n(provide (struct-out p))\n(define x 5)\n(f 1 2)\n(if (> x 1) 2 3)\n(define (y lst) #t)\n; TODO\n(define (total x) (lst (g (let ([x "s2"]) #f) (lambda (lst) #f) (y)) n))\n(acc)\n; a b c\n(define g 52)\n; TODO\n(define fact (total 90 (cond [(if #t "s1" #f) fact] [else n])))\n(define f (y #f #t (lst)))\n(define f (let ([h (cond [(lst 35 #t) (lst 92 66 \'a)] [else (if h "s0" f)])]) "s8"))\n; a b c\n(define h (lambda (lst) (n)))\n(fact #f (if \'a #f (total)) (g))\n; note\n(define (h h) (if "s3" (if (let ([x #f]) f) (y) (fact)) (f (cond [\'a "s9"] [else "s7"]) 23)))\n; TODO\n\'a\n\n(define (acc y) (lambda (x) (let ([h (cond [7 48] [else y])]) (fact))))\n(define (f g) (lambda (fact) (y (< 33 y))))\n\n; a b c\n(block a (block b x c) d)\n[contenteditable=true]\n(h (total))\n\n(define g f)\n(define n \'("s5" (f) fact))\n(cond [35 \'a] [else (< (lambda (x) 55) (h))])\n\n; note\n(cond [(if (x) (fact) (cond [(fact x 15) (let ([total \'a]) g)] [else \'(total "s2" \'a)])) "s0"] [else (lst)])\n(define (y x) (f #t))\n; note\n(define (y x) (* (if (h) (= x #f) (lst #f)) 31))\n(define (h h) (lst (n (+ g 0) #f)))\n(define (lst h) "s1")\n\n(define lst #t)\n(if (fact) #t (h))\n(define (lst fact) h)\n(define f \'a)\n(total (cond [(cond [(lambda (acc) #t) (let ([f #t]) #t)] [else (cond [\'a \'a] [else \'a])]) (f (+ \'a #f) (cond [20 acc] [else "s7"]) (if f "s8" "s7"))] [else (if (< g \'a) (if #f \'a #t) (lambda (fact) #f))]) \'a (let ([n (- (= \'a 2) y)]) #f))\n\n(let ([a 1] [b 2]) (+ a b))\n(lambda (x) x)\n\'(1 2 3)\n(check-expect (anything-touching-cow? (make-posn (/ SCREEN-WIDTH 2) (- SCREEN-HEIGHT HALF-COW-HEIGHT)) \n                                      HALF-UFO-WIDTH \n                                      HALF-UFO-HEIGHT \n                                      (list cow0))\n              true)\n\n;remove-cow-from-list : cow list-of-cows -> list-of-cows\n;remove-cow-from-list consumes a cow and a list-of-cows and returns a list-of-cows with cow removed\n(h (cond [#f (lambda (fact) (x fact))] [else (f)]))\n(define fact (if 13 (+ (cond [y "s5"] [else "s4"]) (* #f #f)) (lst)))\n#f\n(define f (lambda (f) (y (cond [#t #f] [else #f]))))\n(define acc (let ([fact (if (fact 21 h) (let ([h #t]) "s5") (+ \'a \'a))]) (y)))\n(define x 41)\n(define (y x) fact)\n; TODO\n(f (acc (+ (if 14 #t #t) (g 43))) (x \'((n) \'(#t) (- 15 "s8")) #f))\n\n(define ; above\n(; note\n; after\nf)\n  (g ...))\n; note\n(define (total g) #t)\n(define y 15)\n(define (x h) \'a)\nh\n(if 98 (y (f 29 (acc h x "s1")) (let ([total (if acc \'a \'a)]) 30)) (if (cond ["s4" 19] [else (= #t \'a)]) #t (h (fact 5 \'a \'a))))\n; TODO\n(g)\n64\n(define (n y) #f)\n\n(lambda (lst) (f \'a h))\n(define acc (g \'(#f)))\n\n(define fact (acc #f (* (h) #f) (let ([acc #t]) 57)))\n(define f (cond [\'a (f)] [else (lst)]))\n\n(define (h h) (y (fact (if #f "s4" \'a) #f)))\n(define acc \'((let ([lst #t]) (< \'a #f)) (total (if #f #t g) (cond [#f "s1"] [else 53])) \'((if "s3" 38 fact) (h) (if \'a #t 52))))\n(+ (lst (- (if "s7" \'a #f) (* x \'a))) fact)\n(define total (y (cond [(n total "s5" #f) (x)] [else lst]) (lambda (lst) (fact \'a "s6" #t)) 46))\n(define (acc acc) #t)\n; a b c\n(define f (x lst))\n#f\n\n(let ([n \'(g (h))]) (total (lst)))\n(lst \'(\'a (- (n y "s1" #f) (- "s4" \'a)) #f))\n(* (lambda (lst) (total (* 1 49) (cond [38 \'a] [else n]))) #f)\nacc\n; note\n(if (fact) (lambda (y) \'((fact \'a) "s1")) (cond [(f #f) (g (if x h #f) #t (cond [y total] [else \'a]))] [else (lambda (g) (n #f 35))]))\n(define (x y) (< (< #f #t) (let ([x f]) "s7")))\n(+ "s4" #t)\n(define (h n) h)\n(define fact lst)\nh\n(- (x (< (total "s2" \'a y) 7)) 19)\n(define acc (fact (total (let ([y #f]) #t) #t) \'a (< (let ([acc \'a]) #f) (let ([total 12]) 56))))\n(define g (g (- (lst) (f 7 #t))))\n(cond [89 (if (fact (n "s5" #t \'a) (< \'a \'a) (lst)) (n (x 0 "s9") (acc 80 #t #f) (y f #f)) (fact #t (total "s3")))] [else (f)])\n(h h (h \'((n #f "s9" 78)) (cond [(n) (total)] [else lst])))\n(define y #t)\n\n#f\n(define (acc x) (x (- (cond [#f #t] [else "s2"]) (fact #f #t)) (- (h #t #t) (acc "s0" 19 #f))))\n(g (+ \'a 0) (if (if \'(92 69 #t) (acc \'a 65 "s7") (- 52 \'a)) (n "s8") (+ g (fact 47))))\n(define f "s2")\n(define total (x (x (fact \'a #f) (h 17)) "s2"))\n\n; a b c\n(define total (f))\n; TODO\n(* (cond [(h #f) (+ (g \'a 54 62) (lst))] [else (lambda (lst) (total #f "s5"))]) (lambda (h) (g #f (lambda (fact) total) (* \'a f))))\n; a b c\n(define (lst g) (lst \'a (x 45 (cond [f "s9"] [else f]) f) (f 88)))\n(define h (x (* "s4" (- #f 74)) (n (* 44 f) lst)))\n(define (fact fact) 13)\n(define y (n "s8" 32))\n(= (lambda (y) (fact)) (if 12 61 (if #f (lambda (fact) \'a) #f)))\n(define g (acc (g #f \'a) (if (total) #t (total 8)) (= \'(lst) \'a)))\n; TODO\n(y (* "s9" (n (let ([y 92]) #f))) (let ([lst #f]) (= #t (= #t y))))\n(define h (lambda (f) (y (n "s4" "s6") (if \'a y \'a))))\n; note\n(define (lst f) (let ([lst (lambda (acc) (let ([lst #f]) #f))]) (* (* lst lst) #t)))\n(define (y n) #f)\n\n(define x (if (f (total) (if \'a #f "s3") (f 13)) (lambda (g) \'(\'a total #t)) (if \'(#f \'a) (h #t "s4" total) (f))))\n; TODO\n(if (if (acc (let ([acc 67]) #f) (total)) (f (h #f #f)) (h "s6")) (cond [(total \'a (f #f g)) (total)] [else (lambda (acc) (let ([y #f]) acc))]) (total \'(\'a) #t (if "s7" \'a (n))))\n(define (y n) (x #f (* \'(#f) #f) (if (= "s8" "s3") 86 #t)))\n(define f (total (if (f) #f (h n #f #f)) #f))\n\n(= (- (n (if #t #f 41) (+ lst "s5") (acc acc "s5" #f)) (lst \'(\'a \'a) (y x 62) (let ([total \'a]) \'a))) (total #t #f))\n(define (lst acc) (acc (x "s0" #f (g lst)) \'a))\n; note\n(define (acc acc) (lst (acc (cond [\'a h] [else 29]))))\n\n(define (y lst) 77)\n"s4"\n#f\n(define (f h) (y (total) (f (h) \'a) (+ (f #t #f "s2") "s7")))\n(define (acc x) \'a)\ng\n\n"s2"\n(define (y f) #f)\n; a b c\n(define y (h))\n\'a\n(define acc (let ([f (g 17)]) (let ([fact \'(g y y)]) (* #t total))))\n; TODO\n(define (y acc) (h (h (lst))))\n\n(define h (cond [(- #f (n \'a 41)) (cond [(f) #t] [else (+ #f 74)])] [else (+ \'("s5" #t \'a) n)]))\n(define (g total) (if (f) (if (y 47) "s4" (+ #t #t)) (< #t f)))\n(define f (* #f (lambda (total) \'a)))\n(define fact (g "s1"))\n\n(define (x lst) (cond [30 (acc x (cond [#t 95] [else #t]) (+ acc 37))] [else #t]))\n(define x (lst))\n; TODO\n(define (total x) (if (+ (acc x \'a) (acc #t \'a)) (lambda (h) (if f "s8" g)) lst))\n(define (lst h) (lambda (fact) 57))\n\n; note\n(define n (if (fact (total \'a)) "s0" (acc (lambda (g) "s0"))))\n; TODO\n(define h #t)\n(define n (fact (= (cond ["s2" 95] [else "s9"]) (h \'a "s8" #t)) h (= \'(#f #t n) (lst))))\n#t\n\n(define n "s7")\n88\n\n(f x)\n\n#| apart |#\n\n; note\n(define h \'a)\n(define f (h))\n(< (total) (cond [y (g (n 44 75 #f))] [else #f]))\n(let ([acc #f]) (y (let ([n (f #f)]) (acc "s4" #f 64)) (cond [\'("s2") (if lst f "s6")] [else (y)]) #f))\n(let ([g 41]) (cond [\'((lst "s0" #f \'a) (y \'a) (n "s1" \'a \'a)) #f] [else (+ 62 (< f #t))]))\n(define y #f)\n; note\n\'(#f)\n; note\n(define h \'a)\n\n(define (y g) (cond [\'a (if (g) (lst lst) (if #f "s6" #f))] [else "s2"]))\n; a comment\n(define (fact n)\n  (if (<= n 1)\n      1\n      (* n (fact (- n 1)))))\n(fact 5)\n(define (n x) (f (lambda (f) (f #f #t)) (f (x 75 #t) total)))\n(define fact (lambda (y) (lst "s3")))\n(define (x g) (n (g) h (lambda (x) acc)))\n\n(define x h)\n(define lst #t)\n(define (g acc) #t)\n\n(= (x (if (if #f fact \'a) 11 (f 32 #t "s8")) 68) #f)\n; TODO\n(define (f g) (f))\n; note\n(define y 91)\n(y "s1" (* (let ([lst (fact)]) (cond ["s7" #t] [else 23])) (lambda (total) (cond ["s7" 63] [else 97]))))\n\n; note\ny\n(let ([acc (if g #t (cond [(- f \'a) (y #f x)] [else #t]))]) f)\n; note\n(define (h fact) (if (lambda (x) (lambda (n) #t)) (let ([n \'a]) \'a) (fact 77)))\n(define lst (g (= \'a (if #f #t x)) "s8" #f))\n\n(define (acc y) 55)\n(g (n))\n(define (x y) "s3")\n(define g (cond [(g #t #t) g] [else (acc (if 57 "s3" f) #t (- #t \'a))]))\n#t\n\n; note\n(define (total y) (x))\n\n; a b c\n\'a\n(define f (y))\n; a b c\n(define lst \'(#f))\n(define (f acc) (lambda (n) (y (acc \'a \'a) (fact \'a 0) (< "s8" "s2"))))\n(define (h f) fact)\n(define lst (if fact (lst) (h 95 #f)))\n(define acc (acc "s6" 40 (cond [(lambda (f) 81) (if 0 #t "s2")] [else (= \'a "s2")])))\n(total)\n(define fact (f (= n (= acc \'a)) (if (let ([h #t]) h) #f (if y \'a fact)) (if (h g) (h) "s1")))\n(define h (f 53 "s6" (lambda (n) (f "s4"))))\n(define (x x) (n f))\n(define h \'a)\n(define (x acc) (cond [(fact) (n)] [else "s3"]))\nacc\n(define (lst x) (let ([fact (lst (y 62 #f) #f \'(x #f))]) (+ \'a (let ([x 68]) 53))))\n; a b c\n(define total (if (y (g "s3")) #t (+ (h) (+ \'a x))))\n(define fact (- (let ([lst (h #f #f y)]) \'a) (* (let ([f #t]) \'a) (g #f 78))))\n\n(define (h lst) h)\n(define g (h (+ (total) (let ([h 72]) 8))))\n',
    steps: [
      {
        op: "select",
        a: 0.04070063470862806,
      },
      {
        op: "keys",
        a: 0.04124135058373213,
        mode: "blocks",
        presses: [
          {
            c: "last",
            o: false,
            p: true,
          },
          {
            c: "shrink",
            o: false,
            p: false,
          },
        ],
      },
    ],
    motion: "full",
    editor: {
      lineNumbers: false,
      lineWrapping: false,
      collapseAll: false,
      reconcile: true,
      anchors: true,
      fastErrors: true,
      skipRoots: true,
      activityLimit: null,
    },
  })
);
it(
  'soak seed 10610463: keys after keys: structured mode on "…", moveDown Alt-PageDown (plain values): the move changed the nodes\' texts, from characte',
  replay({
    engine: "jsdom",
    seed: 10610463,
    language: "python",
    code: 'acc = True\n\n# note\ndef x(total, lst):\n    lst = acc(acc - (lambda f: None), lst(h.fact(None, h)), total(lambda fact: True))\n    y = total.n(total.acc(), "s3")\nlambda total: 72\n# note\ndef total(n, lst):\n    acc = "s0"\n    return 70\nwhile [x(None), y]:\n    if None:\n        total = lambda y: 86\n        acc = {(lambda lst: 12): lst}\ndef h(f, n):\n    n = acc(lst)\n',
    steps: [
      {
        op: "insertText",
        a: 0.05329127470031381,
        b: 0.09531518607400358,
        text: "f()",
      },
      {
        op: "keys",
        a: 0.9359763360116631,
        mode: "structured",
        presses: [
          {
            c: "first",
            o: false,
            p: false,
          },
          {
            c: "moveDown",
            o: false,
            p: false,
          },
        ],
      },
    ],
    motion: "reduced",
    editor: {
      lineNumbers: false,
      lineWrapping: false,
      collapseAll: false,
      reconcile: true,
      anchors: true,
      fastErrors: true,
      skipRoots: true,
      activityLimit: null,
    },
  })
);
it(
  'soak seed 10610471: keys after keys: structured mode on "…", moveUp Alt-PageUp (plain values): the selection #-# "…" is not whole nodes',
  replay({
    engine: "jsdom",
    seed: 10610471,
    language: "scheme",
    code: '(cond\n  [(< x 0) "a"]\n  #| about the else |#\n  [else "b"])\n',
    steps: [
      {
        op: "replaceDoc",
        text: "7\n(define y 2)\n(g 1)\n'(1 2)\n",
      },
      {
        op: "keys",
        a: 0.688165029976517,
        mode: "structured",
        presses: [
          {
            c: "moveDown",
            o: false,
            p: true,
          },
        ],
      },
      {
        op: "brokenText",
        a: 0.40824164962396026,
        w: "(define (f x",
        nl: false,
        back: false,
      },
      {
        op: "keys",
        a: 0.4521227525547147,
        mode: "structured",
        presses: [
          {
            c: "previous",
            o: false,
            p: false,
          },
          {
            c: "moveUp",
            o: false,
            p: true,
          },
        ],
      },
    ],
    motion: "reduced",
    editor: {
      lineNumbers: false,
      lineWrapping: false,
      collapseAll: false,
      reconcile: true,
      anchors: true,
      fastErrors: true,
      skipRoots: true,
      activityLimit: null,
    },
  })
);
it(
  'soak seed 10612526: keys after keys: structured mode on "…", moveUp Alt-PageUp (Option values): the move changed the nodes\' texts, from character #',
  replay({
    engine: "jsdom",
    seed: 10612526,
    language: "javascript",
    code: 'var needle = require(\'./..\');\n\nvar resp   = needle.get(\'google.com\', { follow_max: 10, timeout: 5000 });\n\n\nexports.BitString = void 0;\nconst tslib_1 = require("tslib");\nconst asn1js = tslib_1.__importStar(require("asn1js"));\nconst utils_1 = require("@peculiar/utils");\n\n// a b c\nwhile ([(lst) => "s1"]) {\n  var n = 54;\n}\n// a b c\nif (true) {\n  var total = [["s3", g()], "s2"];\n  null;\n}\nacc = "s1";\nx();\n90 ? 94 : x(true, y) ? (n) => y() : {a: y, b: total} === null;\n34;\nif ("s6") {\n  var fact = (total) => ({a: [80], b: h(f, "s3", "s8")});\n  x(f(60, 4) ? (n) => true : (total) => null, 21, y([acc, 16, null], total(true)));\n} else {\n  function lst(acc, x) {\n    ({a: [], b: acc(acc, "s4" - 87, null * "s5")});\n    lst = [62, {a: "s6", b: null}, null];\n    let h = {a: h(), b: {a: y(26), b: n(42)}};\n  }\n  var x = total(fact(60), 16);\n}\nx.g(26);\n\nif (lst(true, "s1", null) ? 89 : null) {\n  function acc(fact, lst) {\n    (n) => f() - 38;\n    [null];\n  }\n  57;\n} else {\n  null;\n  (total) => ({a: fact.y(), b: [84, "s8"]});\n}\nx();\n// a b c\nfunction g(x, lst) {\n  "s0" === fact.lst();\n  while ([50, "s5", true] ? "s3" : "s3") {\n    "s6";\n    x;\n    y = n(h - 2, {a: "s3", b: "s7"}, lst);\n  }\n  return 95 < null;\n}\nfunction acc(y, h) {\n  let f = lst;\n  [];\n  95;\n}\n// TODO\ntrue;\n// note\nconst h = n;\nif (x(fact(null, x), "s8")) {\n  (g) => [["s6", 73, null]];\n  ({a: x(null, null) - [true], b: [61] < "s0" ? null : "s5"});\n} else {\n  while ((fact) => [71]) {\n    let f = lst("s2", acc(lst.total(5), acc.n(y, y)), {a: y.lst(), b: null});\n  }\n  62;\n  if ("s2" ? 70 : true * {a: 99, b: y}) {\n    let lst = (fact) => "s0";\n  } else {\n    let fact = fact;\n    const y = x((lst) => y);\n  }\n}\n\ny = true;\n\nacc();\n\n// TODO\nif ("s2") {\n  if (true) {\n    const f = lst(f() ? ["s9"] : [], g(y(null), y(null, null, f)), acc.total(n("s4", g), total(null, y)));\n  }\n  const x = {a: 39, b: total("s7" ? total : y)};\n} else {\n  "s3";\n}\n// a b c\nconst {\n  getLanguageBundleConfig,\n} = require("@bootstrapworld/cmb-toolkit/lib/webpack");\n\n// dist/example-min.js: this language, for a page that loads it with a <script>\n// tag after the editor\'s (the global `CMBExample` is the language, which is\n// also added to the editor, to be asked for by its id: "example")\nneedle\n  .get(url)\n  .pipe(fs.createWriteStream(file))\n  .on(\'done\', function() {\n    console.log(\'Done!\')\n  })\n\n\nn = fact(null ? 94 : 56, n(true, fact, "s4"));\nf({a: null < true, b: f < true}, null - (y) => lst, (total) => "s4" ? 70 : lst(30));\n\nlet acc = x(y.acc(fact(null, total, f), [53, "s4", "s9"]));\n\n// a b c\nh(null);\n[];\n\nfor (const acc of "s3" < "s8") {\n  while (9) {\n    y((f) => "s5");\n  }\n  if ("s5") {\n    [true, g(), n.h()];\n    n(17, g(g(g, 98, 76), x("s9", "s8"), fact(null)), lst());\n  }\n}\nclass A {\n  m() {\n    return 1;\n  }\n}\nnew A().m();\nfunction n(g, g) {\n  while ({a: null, b: 81} ? {a: true, b: "s2"} : null) {\n    (g) => total();\n    return null;\n    [];\n  }\n  for (const acc of n(17)) {\n    47 ? "s9" : n(null ? g : "s5", h.acc(), []);\n    return 13;\n    return "s8" ? x : x();\n  }\n  if (null) {\n    lst;\n    (g) => 39;\n    acc([y] - g(fact, fact), 84);\n  }\n}\n// note\nconst n = (g) => "s3" + fact();\nconst f = true;\n\n// TODO\nif (null * "s4" ? true : f(null, n, null)) {\n  for (const total of x(true, null)) {\n    n(lst, x(g(), true, true));\n    let y = {a: f, b: null};\n  }\n  lst;\n  var total = lst(total < true + null, y(true ? 19 : null, {a: n, b: total}, "s7"), x() ? true : null * null);\n}\n\nfor (const h of total()) {\n  if ("s1") {\n    total({a: true ? "s6" : true, b: total("s3")});\n  }\n  for (const x of [true]) {\n    let n = 79;\n    const x = 24;\n  }\n  const acc = true;\n}\nconst n = g.f(lst(null, g, y()), g(true ? h : 20));\n// a b c\nconst h = g();\n73 - n();\nnull;\n\nfunction g(x, f) {\n  lst();\n  if ((f) => g(total)) {\n    acc.n(n, "s2") ? y() : ["s8"] ? n : [true];\n  }\n}\nlst();\nclass A {\n  m() {\n    return 1;\n  }\n}\nnew A().m();\nwhile (x) {\n  const h = true;\n}\n({a: fact(true ? true : null, total(acc)), b: y()});\nvar g = total(null ? (n) => null : lst("s2", "s3", true), total);\n[[y.g(18, true), true, (f) => true], (lst) => lst];\n// note\nmodule.exports = {\n    _urls: [\n        "https://images.unsplash.com/photo-1619410283995-43d9134e7656?ixlib=rb-4.0.3&ixid=MnwxMjA3fDB8MHxwaG90by1wYWdlfHx8fGVufDB8fHx8&auto=format&fit=crop&w=1170&q=80",\n        "https://images.unsplash.com/photo-1555949963-aa79dcee981c?ixlib=rb-4.0.3&ixid=MnwxMjA3fDB8MHxwaG90by1wYWdlfHx8fGVufDB8fHx8&auto=format&fit=crop&w=1170&q=80",\n        "https://images.unsplash.com/photo-1511376777868-611b54f68947?ixlib=rb-4.0.3&ixid=MnwxMjA3fDB8MHxwaG90by1wYWdlfHx8fGVufDB8fHx8&auto=format&fit=crop&w=1170&q=80"\n    ],\n    _url: "https://images.unsplash.com/photo-1511376777868-611b54f68947?ixlib=rb-4.0.3&ixid=MnwxMjA3fDB8MHxwaG90by1wYWdlfHx8fGVufDB8fHx8&auto=format&fit=crop&w=1170&q=80",\n    stream_dir: `public/`\n}\n// a comment\nfor (const x of [1, 2, 3]) {\n  total = total + x;\n}\nconsole.log(total, "done");\nvar stringify = require(\'../\');\nvar obj = { c: 6, b: [4,5], a: 3 };\nconsole.log(stringify(obj));\n\n// a comment\nfor (const x of [1, 2, 3]) {\n  total = total + x;\n}\nconsole.log(total, "done");\nexports.default = validation;\n//# sourceMappingURL=index.js.map\n\nfunction total(g, g) {\n  while (h(f(), null, fact.n())) {\n    return x(14, (x) => g);\n  }\n  let acc = (fact) => "s5" - 71 === 43;\n}\nfor (const x of "s8") {\n  (h) => null ? [41] : x.x(25, fact);\n  let f = acc(fact(x.h(72, true), fact(g)), h(), acc);\n}\nif ([21, "s5", true] + h(true)) {\n  function g(fact, g) {\n    acc.x((total) => "s1");\n    fact() - fact("s1");\n    var n = fact(42 ? true : 28) === lst();\n  }\n  for (const h of null) {\n    let g = 85;\n  }\n  for (const total of h.y(null)) {\n    var n = [(total) => ({a: true, b: null}), {a: ["s6"], b: null}];\n  }\n} else {\n  let total = y();\n  let n = (f) => (lst) => [null, true, 88];\n  "s3";\n}\nfor (const f of fact(23)) {\n  25;\n  for (const fact of h(true, true, "s4")) {\n    var total = h((total) => "s6" - []);\n    "s2";\n    const h = n({a: ["s9", 31, 5], b: (g) => null});\n  }\n}\n// note\ng = ["s0", g < null, (f) => "s3"];\nexport class UserNotice {\n    noticeRef;\n    explicitText;\n    constructor(params = {}) {\n        Object.assign(this, params);\n    }\n}\nwhile (null) {\n  while (total.x(13 === 71)) {\n    let total = fact.y() + true === acc();\n    var y = {a: (g) => h(18, 64), b: g()};\n    const fact = "s9";\n  }\n  for (const h of true) {\n    var g = g(h, x([null, null]), {a: [true, 84], b: "s1" < "s0"});\n    var fact = fact;\n  }\n}\nconst n = [];\nf;\nif (fact()) {\n  while (n(n())) {\n    total = x();\n  }\n  total = y();\n  4;\n}\n// a b c\nconst total = 19;\nif ("s7") {\n  function y(h, total) {\n    return (x) => true;\n  }\n}\nif (lst) {\n  while ("s1") {\n    var n = h();\n  }\n  n = total.fact(total(true, null, h), f());\n  const f = null;\n} else {\n  while (47 ? null : null ? h(47, "s2") : acc(acc, true, true)) {\n    var total = total;\n    var acc = acc(45, null) + true === 10 === n(f, 53, (f) => "s1");\n    const g = y("s7");\n  }\n  function lst(g, x) {\n    return [{a: "s9", b: "s9"}];\n    return fact(g);\n  }\n}\n// note\nif (true) {\n  if (true) {\n    let y = total < ["s3" ? true : null];\n    let h = y;\n  } else {\n    y(n({a: "s4", b: true}), 28);\n    lst;\n    const total = [x(g, null), y(fact(), null, ["s9"])];\n  }\n}\nfunction f(y, h) {\n  f();\n  var h = "s6" === 63;\n  if ({a: "s2", b: f("s2")}) {\n    return g;\n    return g;\n  }\n}\nvar fact = f(true);\nnull;\n\n\nconst extension_1 = require("./extension");\nconst types_1 = require("./types");\nclass TBSCertificate {\n    version = types_1.Version.v1;\n    serialNumber = new ArrayBuffer(0);\n    signature = new algorithm_identifier_1.AlgorithmIdentifier();\n    issuer = new name_1.Name();\n    validity = new validity_1.Validity();\n    subject = new name_1.Name();\n    subjectPublicKeyInfo = new subject_public_key_info_1.SubjectPublicKeyInfo();\n    issuerUniqueID;\n    subjectUniqueID;\n    extensions;\n    constructor(params = {}) {\n        Object.assign(this, params);\n    }\n}\n// a b c\nfact(f(), g(total(77, 34), {a: true, b: 94}), x);\nfor (const f of acc()) {\n  let n = [acc(true), (n) => y(acc, null)];\n  var n = (y) => acc ? "s6" : null + 40 ? null : fact;\n  function h(f, f) {\n    acc(x.g(true, y.x(true)), y(f(86), g()));\n    return "s1";\n  }\n}\n"s1";\nfor (const g of {a: null, b: true}) {\n  lst.fact(h([y, 3], h(fact, null, 87)));\n}\nconst lst = fact ? null : null < [null, true, 1] === g(g ? true : true, f("s7"));\n\nacc([] * f, {a: "s7", b: null} ? x : null);\n\n(f) => fact([y, 82], null ? null : "s4", y(null, "s3"));\n33;\nf.x(43, {a: true ? true : "s1", b: (g) => total});\n// TODO\nfunction h(fact, acc) {\n  var x = {a: g(true ? 98 : "s6", n(true, f, 37), true), b: acc()};\n}\nlst.fact(fact(x ? "s3" : null));\nvar g = g();\nif (y(f(h), g("s5", null), n(lst, "s2"))) {\n  x = (total) => h + 68;\n  total;\n}\n45 + y(true, null);\nif (total({a: null, b: "s8"}, total(59, 97, fact), h())) {\n  var h = total(96, total(), acc()) - "s8" - 61;\n  [];\n  [];\n}\n\nfact("s1" < ["s8", null, true]);\nfor (const g of x()) {\n  function total(f, total) {\n    return [f(true, true, 74), x(), []];\n    var y = f(f(), true, true);\n    fact = fact(y ? 91 : "s0", {a: 54, b: f});\n  }\n  var h = 58;\n  total({a: null, b: null}, f.g(), null + 10) * true * acc;\n}\nlet x = 1 + 2;\nf(x, 3);\nwhile (x < 9) { x = x + 1; g(x); }\nfunction jsonValues(text) {\n  const values = [];\n  let depth = 0;\n  let inString = false;\n  let escaped = false;\n  let start = 0;\n  for (let i = 0; i < text.length; i++) {\n    const c = text[i];\n    if (inString) {\n      if (escaped) escaped = false;\n      else if (c === "\\\\") escaped = true;\n      else if (c === \'"\') inString = false;\n    } else if (c === \'"\') {\n      inString = true;\n    } else if (c === "[" || c === "{") {\n      if (depth++ === 0) start = i;\n    } else if (c === "]" || c === "}") {\n      if (--depth === 0) values.push(JSON.parse(text.slice(start, i + 1)));\n    }\n  }\n  return values;\n}\n\n// a b c\n93;\ntrue * acc - {a: true, b: 69};\nn(y(null, "s6", true), lst("s5")) * h;\nwhile (null < [true]) {\n  acc(y(h(f, h), null, true));\n}\nfunction fact(acc, lst) {\n  ({a: [], b: h(true ? 28 : n, [], [null, "s5", true])});\n  function lst(g, f) {\n    (fact) => [f(true, null)];\n    return (g) => null;\n  }\n  function f(fact, f) {\n    return (h) => total("s8");\n  }\n}\nfor (const fact of fact) {\n  if ((h) => [g, null, y]) {\n    const acc = f(y(true === 70, true * null, "s6" ? y : 98), "s9" ? 63 : g(true, null, y), y(fact(null, 14, 4)));\n  } else {\n    let y = true ? "s5" : "s7" * f(true, "s1") ? null : n(f.h(), f, x(total));\n  }\n}\n\n// note\nwhile ([f]) {\n  while (h(true, 64, 88) ? (fact) => 75 : null) {\n    total.g();\n    true;\n    (n) => [63 * 20];\n  }\n  ({a: lst(13 - true), b: 13 * h ? 42 : {a: "s7", b: "s9"}});\n  for (const h of "s3" + true) {\n    const g = x({a: "s2", b: 0 ? "s7" : null}, "s6");\n    var acc = [];\n    x < x({a: null, b: 39});\n  }\n}\nfor (const lst of true < 44) {\n  while (null - []) {\n    lst = lst() === 53 < 35;\n    let x = [];\n    let lst = [(acc) => 32, lst("s4") ? 66 : ["s4", acc, true]];\n  }\n  "s1";\n}\nexports.id_ce_freshestCRL = `${object_identifiers_1.id_ce}.46`;\nlet FreshestCRL = FreshestCRL_1 = class FreshestCRL extends crl_distribution_points_1.CRLDistributionPoints {\n    constructor(items) {\n        super(items);\n        Object.setPrototypeOf(this, FreshestCRL_1.prototype);\n    }\n};\nif (true - 46) {\n  if (null ? true : 6 - fact.lst()) {\n    const y = total.f(x - 54) * x;\n  } else {\n    var n = "s5" ? fact(null === true, "s4") : lst(y(true));\n  }\n} else {\n  h;\n}\n\n// a b c\nif (n(f ? f : "s7", true < 33)) {\n  for (const acc of true) {\n    const y = g(null, {a: true + 47, b: fact}, lst(null) + acc);\n    var h = f(g(null), total());\n    const fact = {a: f.g(), b: fact([x, 6], 62 === 24)};\n  }\n  function f(n, y) {\n    g(96 + true, (x) => "s7") - y(null, true) === [acc, true, null];\n  }\n  if (true ? 55 : true ? n : acc(true)) {\n    const n = f;\n    let n = total(acc(n("s7"), null, null - "s8"), (g) => [f, true], {a: "s3", b: null});\n  }\n}\n// note\nvar f = [lst, n(n ? null : true)];\n28;\n({a: null, b: acc(true, null, true) === {a: true, b: null}});\n// a b c\nfor (const n of true) {\n  "s0" ? g(total(0), "s7", true) : g;\n  fact = total ? true : "s7" ? "s7" : null;\n}\nvar total = (h) => 86;\nif (total(true === "s6", lst(), 84)) {\n  const h = g.f(lst.total((fact) => "s0"), null);\n  ({a: acc - "s0" < x, b: h.h(acc)});\n  40;\n} else {\n  var x = 46;\n  for (const g of (total) => "s7") {\n    const g = "s5";\n  }\n}\nvar x = true;\nwhile ("s0" ? 33 : lst < 19) {\n  while (null) {\n    let g = n("s2");\n    x(true) < null - true === "s0";\n    const n = (n) => total.acc(lst("s9", true, "s7"), (total) => true);\n  }\n  let acc = (y) => [true ? g : 27];\n  if ({a: 36 === null, b: y("s5", y, "s1")}) {\n    let y = null;\n    const g = acc((g) => 74, [x(lst, null, 26)], "s3");\n    var y = acc((acc) => x("s1", true), null);\n  } else {\n    [];\n    acc(y(y("s6", "s3", null), total, n()), h(total < "s5", f));\n    acc("s6", h());\n  }\n}\nh([y(), n(true)], 11 + null ? "s4" : x, lst);\nwhile (g((y) => "s3", true === h, (total) => null)) {\n  let fact = {a: lst, b: x("s4") + g.f(x)};\n}\nObject.defineProperty(exports, "__esModule", { value: true });\nconst tslib_1 = require("tslib");\ntslib_1.__exportStar(require("./RmRecordDecoder"), exports);\ntslib_1.__exportStar(require("./RmRecordEncoder"), exports);\n//# sourceMappingURL=index.js.map\n\nlet lastReport = "";\nconst report = (extra = "") => {\n  const { running: r, paused } = counts();\n  const line = `workers: ${r} running, ${paused} paused (target ${target}${extra})`;\n  if (line.replace(/\\(.*/, "") !== lastReport) {\n    lastReport = line.replace(/\\(.*/, "");\n    log(line);\n  }\n};\nfor (const fact of "s3") {\n  acc(79 ? fact(true, null) : total);\n  while ((n) => ["s0", y, null]) {\n    const acc = acc();\n  }\n  function h(x, lst) {\n    ({a: total(total(y, null), 26), b: "s9"});\n    g = x;\n    return "s6";\n  }\n}\nconst lst = "s4" - ["s8", null] ? lst(x) : (n) => true;\n// TODO\nwhile (n) {\n  for (const n of {a: true, b: 25}) {\n    const g = 78;\n  }\n  function total(acc, lst) {\n    51;\n    return null ? f : "s3" + true ? null : 19;\n  }\n}\n[(g) => true];\nfunction f(n, x) {\n  null;\n  let y = [[fact(), true ? 17 : "s6", 5 ? null : lst]];\n  while (h.y(x) + total("s5", null, null)) {\n    return lst([], total(), g ? null : null);\n    var total = x(true, total(), h(45));\n    return x([h], n - 83);\n  }\n}\nx(y(fact.h()), 53, g(true ? null : null));\nlet fact = true;\nvar lst = true;\nfunction h(acc, lst) {\n  const y = 15;\n  x;\n}\ntotal.y();\n\nfunction h(n, acc) {\n  while (total(f(), {a: f, b: total})) {\n    return 86;\n  }\n  for (const n of f()) {\n    return f.acc(x.x(null, total));\n    g;\n  }\n}\nvar h = 31;\nvar n = x(null);\nfunction x(x, h) {\n  return (x) => "s8" + total(h);\n}\nwhile ("s9" < "s6" < {a: true, b: "s7"}) {\n  x(x(x()), "s5");\n}\nconst h = f({a: true, b: y(41, "s6")}, total({a: x, b: true}));\n// note\nlst("s7");\nexports.default = void 0;\nvar _helperCreateRegexpFeaturesPlugin = require("@babel/helper-create-regexp-features-plugin");\nvar _helperPluginUtils = require("@babel/helper-plugin-utils");\nvar _default = exports.default = (0, _helperPluginUtils.declare)(api => {\n  api.assertVersion("^7.0.0-0 || ^8.0.0-0 || >8.0.0-alpha <8.0.0-beta");\n  return (0, _helperCreateRegexpFeaturesPlugin.createRegExpFeaturePlugin)({\n    name: "transform-dotall-regex",\n    feature: "dotAllFlag"\n  });\n});\n\n//# sourceMappingURL=index.js.map\n\nclass A {\n  m() {\n    return 1;\n  }\n}\nnew A().m();\nif ((y) => "s4" - null) {\n  null + true;\n} else {\n  lst.fact(x(total(null, n), [59, "s7", null]), y({a: "s7", b: "s7"}));\n  let acc = 4;\n  var fact = (x) => [(n) => null];\n}\nfunction y(lst, x) {\n  y.g(true, f.x()) - acc() ? true ? f : null : acc(h, 54);\n  ({a: [null, (x) => "s0"], b: y("s4", (x) => "s1", f(true, 3))});\n  function g(x, acc) {\n    var h = h(true, 26) < true < f((f) => n);\n    g(null, null, true);\n    return true;\n  }\n}\nacc(acc.acc(true) ? true : null * "s8");\n\nfunction h(fact, g) {\n  return total(19, lst);\n  function fact(n, g) {\n    return (lst) => [42, y, "s4"];\n    var g = (f) => lst("s6") * {a: 63, b: true};\n  }\n}\n\nmodule.exports = {\n    _urls: [\n        "https://images.unsplash.com/photo-1619410283995-43d9134e7656?ixlib=rb-4.0.3&ixid=MnwxMjA3fDB8MHxwaG90by1wYWdlfHx8fGVufDB8fHx8&auto=format&fit=crop&w=1170&q=80",\n        "https://images.unsplash.com/photo-1555949963-aa79dcee981c?ixlib=rb-4.0.3&ixid=MnwxMjA3fDB8MHxwaG90by1wYWdlfHx8fGVufDB8fHx8&auto=format&fit=crop&w=1170&q=80",\n        "https://images.unsplash.com/photo-1511376777868-611b54f68947?ixlib=rb-4.0.3&ixid=MnwxMjA3fDB8MHxwaG90by1wYWdlfHx8fGVufDB8fHx8&auto=format&fit=crop&w=1170&q=80"\n    ],\n    _url: "https://images.unsplash.com/photo-1511376777868-611b54f68947?ixlib=rb-4.0.3&ixid=MnwxMjA3fDB8MHxwaG90by1wYWdlfHx8fGVufDB8fHx8&auto=format&fit=crop&w=1170&q=80",\n    stream_dir: `public/`\n}\n// TODO\nfunction f(a, b) { return a * b; }\nf(1, 2);\nif (x) { f(1, 2); } else { g(); }\nclass A {\n  m() {\n    return 1;\n  }\n}\nnew A().m();\n// note\n(h) => ({a: {a: true, b: "s5"}, b: ["s7", "s6", "s7"]});\nif (n("s1" ? null : "s9")) {\n  h({a: null, b: null});\n}\n// note\nconst total = ["s1", null, f(59, x, 56) < 10];\ntotal();\nif ((lst) => f(f, "s9", null)) {\n  var f = [x(0, true, lst)] ? true : null;\n  if ((g) => true) {\n    lst < [82 - true, (n) => 10, total("s1")];\n    var x = h(x(10), []);\n  }\n} else {\n  var h = g();\n  "s7";\n}\nfunction f(acc, g) {\n  var fact = null;\n}\nx();\nconsole.log(s);\n\nn();\n// note\nlet lst = 54 === "s5" ? 73 : acc < {a: null, b: "s0"} === true;\nconst n = acc(acc.g(), "s3");\nif (x((fact) => null)) {\n  "s2";\n  const lst = (n) => true < lst;\n}\n"s8";\n// a comment\nfor (const x of [1, 2, 3]) {\n  total = total + x;\n}\nconsole.log(total, "done");\n\nfor (const lst of "s6") {\n  let n = g(true);\n  y;\n  if (null) {\n    const f = f(true, 1, lst(fact()));\n    ["s4" * true, [null, 92, true], true ? null : h] * (acc) => null - true;\n  }\n}\ng = y();\n\n// note\ng(54, [(lst) => null, h], h);\nfunction h(g, fact) {\n  return lst(null);\n  let fact = {a: y.fact("s6" < true, (y) => 64), b: true};\n}\nlet h = "s4";\nexports.default = ensureBlock;\nvar _toBlock = require("./toBlock.js");\nfunction ensureBlock(node, key = "body") {\n  const result = (0, _toBlock.default)(node[key], node);\n  node[key] = result;\n  return result;\n}\n\n//# sourceMappingURL=ensureBlock.js.map\n\nvar f = {a: true, b: {a: [83], b: null === g}};\nfor (const f of (x) => true) {\n  fact(y(true ? "s8" : 23, "s0", 64 === true), {a: "s1" + true, b: null ? "s1" : 27});\n  var f = x;\n  acc = 37 - null + {a: "s2", b: total};\n}\n// TODO\nlet y = y([], fact([true, "s3", null], [true, null, null], {a: 2, b: "s8"}));\nlet y = lst;\n// TODO\nif ("s4") {\n  acc;\n  const f = y(["s2", g]);\n  "s3";\n} else {\n  null;\n  total = x.h();\n}\nlst = "s6";\n\n// TODO\nlet n = h(g(acc ? null : "s7", total(true)), lst(), h("s7") - h(true));\n\nvar fact = lst(total - y, "s2") - "s7";\nfor (const h of (g) => 26) {\n  while (true) {\n    let y = true;\n    const total = true;\n  }\n  for (const g of "s6") {\n    var total = total;\n    const h = x;\n    const g = "s3";\n  }\n}\n\nresp.on(\'done\', function(err) {\n  console.log(\'Finished. No more data to receive.\');\n  if (err) console.log(\'With error\', err)\n})\n\n\nx(true, fact.n());\nvar y = [true, fact, acc] ? (x) => acc : [true, 36, 1] * h();\n"s3";\n// note\nconst g = "s1";\n// note\ntrue;\n\nlet lst = {a: 0, b: [80 ? y : true, null]};\n// note\nlet x = 1 + 2;\nf(x, 3);\nwhile (x < 9) { x = x + 1; g(x); }\n// a b c\n// a comment\nfor (const x of [1, 2, 3]) {\n  total = total + x;\n}\nconsole.log(total, "done");\n\nwhile ({a: {a: true, b: 20}, b: g(y, true)}) {\n  let total = [[true, "s4"], f("s4")] < true ? 37 : n ? null : true;\n  lst({a: true ? true : "s9", b: null}, y(71));\n  if (null) {\n    var lst = x;\n    let h = null;\n    (n) => ({a: ["s5"], b: 51});\n  } else {\n    const total = true;\n    var x = [lst(), f(y, true), null] - x(acc(), (fact) => "s8");\n  }\n}\nwhile (f(true - true, n(null, total, "s3"), 26)) {\n  if ("s8" ? x : h === g()) {\n    const n = null;\n  } else {\n    f({a: (h) => true, b: n.g()}, (y) => null);\n    acc;\n  }\n  var total = lst.n(lst("s9", lst(true, 33, y), 70), h((x) => null, "s1" ? "s6" : "s5", null ? 29 : true));\n  while (72) {\n    const g = 35;\n  }\n}\n// a b c\nfunction acc(total, y) {\n  return null;\n  for (const acc of total.acc()) {\n    return h(0, true ? y : null, n());\n    let y = "s2";\n    return x(y);\n  }\n}\nh = acc([f], 76);\nlet fact = [(g) => x.n(), g(n(), 21 + true), g(97)];\n\ny();\n\nlet y = y("s2");\n"s6";\ntotal.g(true * "s3" ? x("s5", 79) : acc, true);\n\nf = total(0 ? "s4" : total);\nh();\n// TODO\n({a: lst, b: null});\nfunction fact(h, g) {\n  if (lst.f(y.n(), (n) => "s8")) {\n    var total = total([n("s5"), fact + true], "s8");\n    return g;\n  }\n  let fact = "s7" < acc(true, "s2", y + "s7");\n}\nf(fact, 4 ? true : "s9" ? null : acc(null, 98, true));\nwhile ({a: lst(null, "s4"), b: null}) {\n  [total(), (h) => true === null, x()];\n}\n(h) => true;\nvar h = (x) => true - (n) => 92 ? y(26) : {a: lst(true, y), b: (x) => 31};\n// a b c\ntrue;\nconst total = true;\nwhile (true) {\n  acc = (f) => null;\n  const lst = [acc([h, true], f - "s6", n ? "s6" : 27)];\n  if (19) {\n    let h = (total) => fact;\n    g(true, [fact(10, true)]);\n    var lst = true;\n  }\n}\n({a: h.fact({a: true, b: null}), b: true});\n// note\nlet h = fact() - n(null, null, acc) ? g.y("s6") : y(true, "s0" ? fact : "s7", n());\nwhile (h([n, "s4"])) {\n  const lst = n();\n}\nfunction lst(h, x) {\n  return "s2";\n}\n\nvar acc = true;\nvar n = g;\nvar x = (total) => true;\n\n\nn(n(n), "s7");\nmodule.exports = {\n    _urls: [\n        "https://images.unsplash.com/photo-1619410283995-43d9134e7656?ixlib=rb-4.0.3&ixid=MnwxMjA3fDB8MHxwaG90by1wYWdlfHx8fGVufDB8fHx8&auto=format&fit=crop&w=1170&q=80",\n        "https://images.unsplash.com/photo-1555949963-aa79dcee981c?ixlib=rb-4.0.3&ixid=MnwxMjA3fDB8MHxwaG90by1wYWdlfHx8fGVufDB8fHx8&auto=format&fit=crop&w=1170&q=80",\n        "https://images.unsplash.com/photo-1511376777868-611b54f68947?ixlib=rb-4.0.3&ixid=MnwxMjA3fDB8MHxwaG90by1wYWdlfHx8fGVufDB8fHx8&auto=format&fit=crop&w=1170&q=80"\n    ],\n    _url: "https://images.unsplash.com/photo-1511376777868-611b54f68947?ixlib=rb-4.0.3&ixid=MnwxMjA3fDB8MHxwaG90by1wYWdlfHx8fGVufDB8fHx8&auto=format&fit=crop&w=1170&q=80",\n    stream_dir: `public/`\n}\nfunction y(f, lst) {\n  const y = total.g() ? total(x, true * "s0", null) : g.n();\n}\nfunction y(acc, total) {\n  y.n(f() < 82 ? "s4" : true, h(61));\n}\n\n// TODO\nvar n = null;\nif (true * {a: 93, b: "s9"}) {\n  var total = (h) => fact(42);\n} else {\n  for (const g of h(null, "s7", f)) {\n    n(true, [40, null ? fact : f, x], n(20, lst, n.fact()));\n    "s8";\n    let acc = [] * "s0";\n  }\n}\nn = {a: true, b: lst.acc(63)};\nnull;\nfunction acc(n, x) {\n  if (y) {\n    const y = null;\n    true;\n  } else {\n    y = total(x());\n  }\n  const g = true;\n  let f = 1;\n}\nlet fact = (fact) => y;\n// a b c\nfunction fact(h, x) {\n  94;\n}\n\nfunction n(x, y) {\n  x();\n  function x(h, acc) {\n    y = n(f(null, true), fact(79), total(x, 5, null));\n    return ["s1", "s7"];\n    return 58;\n  }\n}\n\n61;\n\'use strict\';\n\nrequire(\'../utils/dataTransfer/Clipboard.js\');\nvar cssPointerEvents = require(\'../utils/pointer/cssPointerEvents.js\');\n\n// TODO\nnull;\n\nmodule.exports = require("../codemirror-blocks/.babelrc.js");\n\n// a comment\nfor (const x of [1, 2, 3]) {\n  total = total + x;\n}\nconsole.log(total, "done");\n// a b c\nclass Chip extends WidgetType {\n  toDOM() {\n    const el = document.createElement("span");\n    el.id = "chip";\n    el.textContent = "[atom]";\n    el.style.cssText = "background:#fc6;padding:0 4px;border:1px solid #c80";\n    return el;\n  }\n  // let the editor handle mouse events on the widget\n  ignoreEvent() {\n    return false;\n  }\n}\n\n\nn = 12;\nconst g = x ? total : true + g.y() - lst([55], x(acc, 85, true), 55);\n({a: 92, b: x()});\nfor (const h of acc()) {\n  var lst = g(80, g(total, [null, "s6"], "s5"));\n}\nlet x = y("s9", [{a: "s9", b: n}, {a: n, b: acc}]);\n\nif (f(g(true, lst, null))) {\n  total.x(y(fact.total(), true + null));\n} else {\n  var h = lst.g(y("s7"), 27) ? [n.n(null, "s6"), acc("s2")] : null;\n}\nwhile ("s6") {\n  for (const fact of y()) {\n    const n = total(null) < "s1" ? "s5" ? null : g : "s9";\n  }\n  lst = y(y(n));\n}\n// note\nfact = g("s7");\nfor (const g of acc(1, f, "s7")) {\n  76 ? true : 44;\n}\nconst x = null;\nvar y = total(null, fact(), h ? 39 : x) + true ? g.fact(7) : null ? null : true;\nvar f = h();\n\n// a b c\n// a comment\nfor (const x of [1, 2, 3]) {\n  total = total + x;\n}\nconsole.log(total, "done");\nnull < y(true, 72 < true, g.g(null, true));\nfor (const acc of {a: "s3", b: g}) {\n  function acc(lst, total) {\n    (x) => null;\n    total = n.fact(37);\n  }\n}\nif (g(5, true + true, {a: null, b: null})) {\n  [(n) => true - 34, fact(["s8", true, "s6"], true)];\n  null;\n}\nlst = y(h, "s3", null) ? true + acc : 14;\nif (fact(94)) {\n  for (const total of (g) => 50) {\n    "s5";\n    total = null;\n    var lst = true;\n  }\n} else {\n  while (99) {\n    g = null;\n    38;\n  }\n  function acc(n, x) {\n    return lst([], true, total(85));\n    g();\n  }\n  null;\n}\n// note\nfunction fact(y, y) {\n  g();\n}\n\nif (x(n())) {\n  f() < n({a: 6, b: g}, true);\n  f(total() < ["s2"]);\n  ({a: total(), b: "s0"});\n}\nvar acc = fact(true, null, n(total.n(g), h(null), y.total(null)));\ng = f;\nfact;\n// TODO\nfunction f(f, total) {\n  ({a: f(10, 62, acc), b: fact(true, 74, 29)} < null);\n}\n"s5";\n\nfor (const n of h - null) {\n  [f];\n}\n// TODO\ntotal(null, (lst) => "s9") ? [] : fact(f.y(n), null ? 39 : null, null < total);\n// note\nvar fact = f;\n\n// TODO\n({a: lst(true ? true : x), b: x()});\nnull;\n\nif (total) {\n  let f = y(fact({a: h, b: true}, lst < 17, f()));\n} else {\n  function fact(g, acc) {\n    var acc = 43;\n    y.h(h(), 65);\n  }\n  const acc = g;\n}\ny(h ? x : total) + (acc) => null === null;\n[null];\n"s3";\n\nlet fact = acc(23);\nf = [y.h(0)];\nfunction h(acc, g) {\n  return f(g(true, y, 67), n(54, "s3", g));\n  return f(h(), {a: true, b: null});\n}\nif (24) {\n  var f = {a: lst.g(), b: y.x(fact())};\n  f;\n}\n\nfunction y(lst, x) {\n  return "s7" ? x : "s2" ? {a: "s8", b: fact} : null - total;\n  x = h(lst(true, true));\n  if ([true ? null : null, g(33, true), fact(80, true, "s3")]) {\n    let n = f(acc(), "s8", y(null, 40)) === null;\n    var f = f("s7", "s2", [[31, h, "s2"], acc, "s6" ? true : true]);\n    let x = {a: null - n.h(), b: 67 + null < lst()};\n  } else {\n    g.lst();\n    return total;\n    x.f((lst) => total(true), g({a: 52, b: true}, []));\n  }\n}\n\n// a b c\nn = x(true, 86) ? {a: true, b: true} : true - f;\n// a b c\n"s0";\n// a b c\nfunction g(fact, fact) {\n  h();\n}\n// a comment\nfor (const x of [1, 2, 3]) {\n  total = total + x;\n}\nconsole.log(total, "done");\nmodule.exports = {\n  plugins: ["@babel/plugin-transform-modules-commonjs"],\n  exclude: ["/\\bcore-js\\b/"],\n  presets: [\n    [\n      "@babel/preset-env",\n      {\n        targets: {\n          browsers: [\n            "Firefox >= 76",\n            "Safari >= 13",\n            "Chrome >= 85",\n            "Edge >= 85",\n          ],\n        },\n        useBuiltIns: "entry",\n        corejs: {\n          version: "3",\n        },\n      },\n    ],\n    "@babel/preset-react",\n    [\n      "@babel/preset-typescript",\n      {\n        allowDeclareFields: true,\n      },\n    ],\n  ],\n  sourceMaps: true,\n};\n\na.b(c);\n[1, 2, 3];\nlet y = 5;\nconst url = (name) =>\n  "data:audio/mpeg;base64," +\n  fs.readFileSync(path.join(dir, name)).toString("base64");\n\n// a b c\nconfig.resolve.alias = {\n  ...config.resolve.alias,\n  "@testing-library/react": false,\n  "@testing-library/dom": false,\n  "@testing-library/jest-dom": false,\n  "@testing-library/user-event": false,\n};\n\n// EXPERIMENT: CMB_PREACT=1 builds the page with Preact in place of React (see\n// webpack/umd-lite.config.js), to run the browser tests on it\na.b(c);\n[1, 2, 3];\nlet y = 5;\nfact(true, true, "s4") < g ? {a: null, b: 44} * x ? "s1" : 87 : "s6";\n74 - "s2";\nh(total, total, null) === [h, null, n()];\nwhile (n()) {\n  while (x) {\n    const x = g;\n  }\n  f(h.g());\n  while (fact(fact(71))) {\n    const x = h.fact(g(21)) ? true : [true] ? total(true, "s0", y) : fact(18, 7, null);\n    let f = [[] + fact("s1", fact, true), acc(96) ? "s6" : g(), y([81, null, "s5"])];\n  }\n}\nfunction lst(x, acc) {\n  const fact = 56;\n  let acc = true;\n  var fact = ["s0", y(total(), n(null)), {a: "s0", b: "s9"} * n];\n}\nconst x = 74;\ntotal = null + null < acc(null, 61, acc);\nlet x = 1 + 2;\nf(x, 3);\nwhile (x < 9) { x = x + 1; g(x); }\nfor (const total of total(true, "s0", null)) {\n  for (const acc of [null, null, null]) {\n    var x = y;\n    f.x(acc(true, true)) * fact(true, true) - "s3";\n    let lst = null < lst(lst ? h : null, "s3");\n  }\n  if (true) {\n    n();\n    y = f();\n    let acc = (acc) => fact("s2", true) ? h([], [65, "s2", 13]) : lst;\n  }\n}\nnull;\nif (fact.total(null, g(f))) {\n  const y = (total) => fact.y() < g(x("s5", "s6"), total("s0", null));\n  if (total(89 ? true : total)) {\n    var g = h();\n    var fact = g();\n    var lst = y((g) => true, (h) => true === true, total.x());\n  } else {\n    var h = 67;\n    var n = [acc(null, "s7", true) ? y() : "s6" ? lst : true, g.x((lst) => h)];\n    21;\n  }\n  fact([y, null]);\n}\nif (36 === "s7" ? null : acc) {\n  fact;\n  let g = (g) => true + f * "s7";\n  function g(h, y) {\n    f(f);\n  }\n} else {\n  var acc = [];\n}\n66;\ng({a: (g) => true, b: null + true}, 17 === 87 < acc());\n',
    steps: [
      {
        op: "replaceDoc",
        text: "true\nf()\ntrue\n",
      },
      {
        op: "brokenText",
        a: 0.41759933647699654,
        w: "`tpl ${",
        nl: true,
        back: true,
      },
      {
        op: "keys",
        a: 0.3828681667800993,
        mode: "structured",
        presses: [
          {
            c: "moveUp",
            o: true,
            p: true,
          },
        ],
      },
    ],
    motion: "reduced",
    editor: {
      lineNumbers: false,
      lineWrapping: false,
      collapseAll: false,
      reconcile: true,
      anchors: true,
      fastErrors: true,
      skipRoots: true,
      activityLimit: null,
      freshParseBelow: 0,
    },
  })
);

it(
  "seed 12415: a Rust `if x {}` that a broken text before it made a struct value is read again when the text is mended",
  replay({
    engine: "jsdom",
    seed: 12415,
    language: "rust",
    code: 'fn g() {\n    loop {\n        break;\n    }\n}\n\nfn step(a: (i32, bool), b: u8) {\n    while x < 3 {\n        for a in 0..4 {\n            // note\n            // note\n            println!("{}", Vec::new());\n        }\n        match a {\n            0 => \'c\' as i64,\n            _ => 40,\n        }\n        "s0"\n    }\n    step(vec![b, 2]);\n    x += Vec::new();\n}\n// TODO\nstruct P {\n    x: i32,\n    y: i32,\n}\n',
    steps: [
      {
        op: "insertTemplate",
        t: 0.2871934699360281,
        a: 0.11702319723553956,
      },
      {
        op: "brokenText",
        a: 0.6228325827978551,
        w: "struct { x }",
        nl: true,
        back: true,
      },
      {
        op: "undo",
      },
      {
        op: "toggleMode",
        a: 0.620539320865646,
      },
    ],
    motion: "full",
    editor: {
      lineNumbers: false,
      lineWrapping: false,
      collapseAll: false,
      reconcile: true,
      anchors: true,
      fastErrors: true,
      skipRoots: false,
      activityLimit: null,
      freshParseBelow: 0,
    },
  })
);
it(
  'soak seed 12673: keys after keys: structured mode on "…", moveUp Alt-PageUp (plain values): the move changed the nodes\' texts, from character #:',
  replay({
    engine: "jsdom",
    seed: 12673,
    language: "xml",
    code: '<name class="x y" n=\'3\'>a b c</name>\n<name id="a"><list/></name>\n<x></x>\n<x v="t &lt; u" n=\'3\'></x>\n',
    steps: [
      {
        op: "replaceDoc",
        text: "word\n<x>1</x>\nword\n<x>1</x>\n",
      },
      {
        op: "structuredEdit",
        a: 0.6972699933685362,
        b: 0.6137285933364183,
        n: 3,
        what: "wrap",
      },
      {
        op: "keys",
        a: 0.4367537316866219,
        mode: "structured",
        presses: [
          {
            c: "moveUp",
            o: false,
            p: false,
          },
        ],
      },
    ],
    motion: "full",
    editor: {
      lineNumbers: false,
      lineWrapping: false,
      collapseAll: false,
      reconcile: true,
      anchors: true,
      fastErrors: true,
      skipRoots: false,
      activityLimit: null,
      freshParseBelow: 0,
    },
  })
);

it(
  "soak seed 10204: an undo that mends one error while another stays: the blocks after it are read again (a Rust `if x {}` kept as the struct value `x {}`)",
  replay({
    engine: "jsdom",
    seed: 10204,
    language: "rust",
    code: 'fn f(a: Vec<i32>) {\n    let item = P { x: run(true, "s3", "s5"), y: 39 };\n    for total in 0..3 {\n        if 1.5 {\n            let mut total = &b;\n            // note\n        }\n        total += 18;\n        match a {\n            0 => &a,\n            1 | 2 => {\n                f(a);\n                a += (Vec::new(), true);\n            }\n            _ => self.n,\n        }\n    }\n    self.n - total\n}\n',
    steps: [
      {
        op: "insertTemplate",
        t: 0.30233597196638584,
        a: 0.051004413049668074,
      },
      {
        op: "pasteMulti",
        a: 0.7856612014584243,
        text: "42\nfn g() {}",
        accept: true,
      },
      {
        op: "replaceWithTexts",
        a: 0.21488650143146515,
        texts: ["let y = 1;", "if a { b() }"],
      },
      {
        op: "replaceWithTexts",
        a: 0.5241387425921857,
        texts: ["a + b"],
      },
      {
        op: "insertTemplate",
        t: 0.31278412137180567,
        a: 0.9090291624888778,
      },
      {
        op: "insertText",
        a: 0.5503476886078715,
        b: 0.293099399888888,
        text: "f(1)",
      },
      {
        op: "undoRun",
        n: 4,
        redo: false,
      },
    ],
    motion: "full",
    editor: {
      lineNumbers: false,
      lineWrapping: false,
      collapseAll: false,
      reconcile: true,
      anchors: true,
      fastErrors: true,
      skipRoots: true,
      activityLimit: null,
    },
  })
);

it(
  "soak seed 15272: text inserted into the empty parameters of a `(` that is never closed (Java lambda)",
  replay({
    engine: "jsdom",
    seed: 15272,
    language: "java",
    code: "",
    steps: [
      {
        op: "textEdit",
        a: 0.4631477103102952,
        len: 1,
        w: "(",
      },
      {
        op: "insertText",
        a: 0.9746578282210976,
        b: 0.11090132337994874,
        text: '"s"\n42',
      },
    ],
    motion: "reduced",
    editor: {
      lineNumbers: false,
      lineWrapping: false,
      collapseAll: false,
      reconcile: true,
      anchors: true,
      fastErrors: true,
      skipRoots: false,
      activityLimit: null,
    },
  })
);
it(
  "seed 8101899: the bracket after a line comment stays on the line below it when the block between them is removed (no fault: the soak's rule took the blank before the comment for one before the bracket)",
  replay({
    engine: "jsdom",
    seed: 8101899,
    language: "python",
    code: "f(22, lst, # c\n  h)\n",
    steps: [{ op: "removeNode", a: 0.9, b: 0.9 }],
    motion: "reduced",
  })
);
it(
  "seed 30026481: a CSS comment with no end is a parse error: no block is moved before it, where it would comment out what follows",
  replay({
    engine: "jsdom",
    seed: 30026481,
    language: "css",
    code: 'a { color: red; &:hover { color: blue } b: c }\n@font-face { font-family: "A"; src: url(a.woff) }\n',
    steps: [
      {
        op: "brokenText",
        a: 0.4833809162955731,
        w: "/* abc",
        nl: true,
        back: false,
      },
      {
        op: "keys",
        a: 0.7027026996947825,
        mode: "structured",
        presses: [
          {
            c: "moveUp",
            o: false,
            p: false,
          },
        ],
      },
    ],
    motion: "reduced",
    editor: {
      lineNumbers: false,
      lineWrapping: false,
      collapseAll: true,
      reconcile: true,
      anchors: true,
      fastErrors: true,
      skipRoots: true,
      activityLimit: null,
      freshParseBelow: 0,
    },
  })
);
it(
  "seed 30115018: a move leaves a line that is indented less than its block as it is, in a comment inside the block",
  replay({
    engine: "jsdom",
    seed: 30115018,
    language: "xml",
    code: '<a:b n=\'3\'>\n  <x xml:lang="en" id="a">\n    <!-- a b -->\n  </x>\n  <x class="x y"/>\n</a:b>\n<a:b/>\n<a:b><x>x</x> a b c</a:b>\n',
    steps: [
      {
        op: "structuredType",
        a: 0.5910403430461884,
        len: 0,
        how: "cut",
        w: "(",
      },
      {
        op: "structuredEdit",
        a: 0.12010888755321503,
        b: 0.23214009799994528,
        n: 3,
        what: "cut",
      },
      {
        op: "structuredType",
        a: 0.5420048928353935,
        len: 8,
        how: "paste",
        w: "(",
      },
      {
        op: "brokenText",
        a: 0.41932458453811705,
        w: "<x",
        nl: true,
        back: true,
      },
      {
        op: "structuredEdit",
        a: 0.3366753803566098,
        b: 0.5146440125536174,
        n: 2,
        what: "delete",
      },
      {
        op: "keys",
        a: 0.19411976332776248,
        mode: "structured",
        presses: [
          {
            c: "moveDown",
            o: false,
            p: true,
          },
        ],
      },
    ],
    motion: "reduced",
    editor: {
      lineNumbers: false,
      lineWrapping: false,
      collapseAll: false,
      reconcile: true,
      anchors: true,
      fastErrors: true,
      skipRoots: true,
      activityLimit: null,
      folding: true,
      locks: 174859100,
    },
  })
);
it(
  "seed 30052842: the comment after the last name of a `const` is still there after a move (no fault: the soak's rule read only the comments that are blocks)",
  replay({
    engine: "jsdom",
    seed: 30052842,
    language: "javascript",
    code: '(g) => y - g();\nconst f = "s3";\n\n(lst) => lst(acc());\nwhile (true) {\n  function fact(total, lst) {\n    h();\n  }\n}\n\nfunction h(f, n) {\n  function g(f, lst) {\n    return f.n(y(lst /* c */, true));\n  }\n  (lst) => true - null;\n}\n\n// note\nconst g = lst(y(true, 88 - h), true),\n  x = total(null, fact.n("s3", h));\n',
    steps: [
      {
        op: "replaceDoc",
        text: 'function lst(g, ...acc) {\n  var x = lst(y < 92, true);\n}\ntrue;\nx = (lst) => 6 ? total("s9", null) : {a: true, b: null};\nconst acc = y, total = "s4" /* c */, lst = [];\n',
      },
      {
        op: "keys",
        a: 0.8236710967030376,
        mode: "structured",
        presses: [
          {
            c: "out",
            o: true,
            p: true,
          },
          {
            c: "moveDown",
            o: true,
            p: false,
          },
        ],
      },
    ],
    motion: "full",
    editor: {
      lineNumbers: true,
      lineWrapping: false,
      collapseAll: false,
      reconcile: true,
      anchors: true,
      fastErrors: true,
      skipRoots: true,
      activityLimit: null,
      freshParseBelow: 0,
    },
  })
);
it(
  "seed 30089839: the bracket on a line of its own stays there when the comments before it are removed (no fault: the soak's rule took it for a new blank before the bracket)",
  replay({
    engine: "jsdom",
    seed: 30089839,
    language: "python",
    code: "__all__ = ['build',\n           'build_py',\n           'build_ext',\n           'build_clib',\n           'build_scripts',\n           'clean',\n           'install',\n           'install_lib',\n           'install_headers',\n           'install_scripts',\n           'install_data',\n           'sdist',\n           'register',\n           'bdist',\n           'bdist_dumb',\n           'bdist_rpm',\n           'bdist_wininst',\n           'check',\n           'upload',\n           # These two are reserved for future use:\n           #'bdist_sdux',\n           #'bdist_pkgtool',\n           # Note:\n           # bdist_packager is not included because it only provides\n           # an abstract base class\n          ]\n\n",
    steps: [
      {
        op: "keys",
        a: 0.7718260211404413,
        mode: "blocks",
        presses: [
          {
            c: "siblings",
            o: false,
            p: true,
          },
          {
            c: "select",
            o: true,
            p: true,
          },
        ],
      },
      {
        op: "removeSelection",
      },
    ],
    motion: "full",
    editor: {
      lineNumbers: false,
      lineWrapping: false,
      collapseAll: false,
      reconcile: true,
      anchors: true,
      fastErrors: true,
      skipRoots: true,
      activityLimit: null,
    },
  })
);
it(
  "seed 474101: a comment inside a part of a CSS list is in that part's block: removing the part takes its comma",
  replay({
    engine: "jsdom",
    seed: 474101,
    language: "css",
    code: 'a { font-family: translate(var(--gap) 82%) }\nnav, #box:hover {\n  display: translate(calc(91px + var(--gap)));\n}\nmain { font-family: rgb(21, 171, 0) }\n/* a b c */\nnav {\n  /* note */\n  font-family: rgb(69, 183, 0), auto;\n  display: calc("s6" + translate(red)) !important;\n  margin: rgb(127, 245, 0) red var(--gap);\n  color: 7;\n}\n',
    steps: [
      {
        op: "multiSelect",
        a: 0.9385007347445935,
        n: 5,
        then: "cutPaste",
        b: 0.44296542345546186,
      },
      {
        op: "pasteMulti",
        a: 0.8743528560735285,
        text: "#fff\n#fff\n#fff\na { color: red }",
        accept: false,
      },
      {
        op: "pasteMulti",
        a: 0.1101644926238805,
        text: "a { color: red }\n#fff",
        accept: true,
      },
      {
        op: "structuredType",
        a: 0.06637134309858084,
        len: 1,
        how: "cut",
        w: ";",
      },
      {
        op: "toggleMode",
        a: 0.7367146420292556,
      },
      {
        op: "keys",
        a: 0.5290987975895405,
        mode: "blocks",
        presses: [
          {
            c: "previous",
            o: true,
            p: true,
          },
          {
            c: "moveUp",
            o: false,
            p: true,
          },
          {
            c: "extendNext",
            o: false,
            p: true,
          },
        ],
      },
      {
        op: "removeSelection",
      },
    ],
    motion: "reduced",
    editor: {
      lineNumbers: false,
      lineWrapping: false,
      collapseAll: false,
      reconcile: true,
      anchors: true,
      fastErrors: true,
      skipRoots: true,
      activityLimit: null,
      locks: 840867287,
    },
  })
);
it(
  "seed 479541: a list written one block to a line stays so when a block is moved in it",
  replay({
    engine: "jsdom",
    seed: 479541,
    language: "scheme",
    code: "[]\n",
    steps: [
      {
        op: "key",
        key: "Shift+<",
        a: 0.9847428798675537,
      },
      {
        op: "clearSelection",
      },
      {
        op: "replaceDoc",
        text: "; a comment\n(define (fact n)\n  (if (<= n 1)\n      1\n      (* n (fact (- n 1)))))\n(fact 5)\n",
      },
      {
        op: "pasteMulti",
        a: 0.3250934900715947,
        text: "(g 1)\n(g 1)\n(f)\n#t",
        accept: true,
      },
      {
        op: "typeIntoBlock",
        a: 0.46289351931773126,
        text: "7",
        accept: true,
      },
      {
        op: "keys",
        a: 0.38439636770635843,
        mode: "blocks",
        presses: [
          {
            c: "noise",
            o: true,
            p: false,
            k: "Meta",
          },
        ],
      },
      {
        op: "keys",
        a: 0.33782376907765865,
        mode: "blocks",
        presses: [
          {
            c: "last",
            o: false,
            p: false,
          },
          {
            c: "extendNext",
            o: true,
            p: true,
          },
          {
            c: "noise",
            o: false,
            p: false,
            k: "Meta",
          },
          {
            c: "last",
            o: true,
            p: false,
          },
          {
            c: "select",
            o: false,
            p: true,
          },
          {
            c: "noise",
            o: false,
            p: false,
            k: "Dead",
          },
        ],
      },
      {
        op: "structuredEdit",
        a: 0.48704848671332,
        b: 0.018672529375180602,
        n: 1,
        what: "moveDown",
      },
      {
        op: "select",
        a: 0.6537930741906166,
      },
      {
        op: "insertText",
        a: 0.629440451040864,
        b: 0.0915933286305517,
        text: "x\n(define y 2)",
      },
      {
        op: "textEdit",
        a: 0.9598857101518661,
        len: 1,
        w: '"',
      },
      {
        op: "editBox",
        a: 0.7574877154547721,
        text: "42",
        accept: true,
      },
      {
        op: "editBox",
        a: 0.6506387556437403,
        text: "a b c",
        accept: true,
      },
      {
        op: "undoRun",
        n: 2,
        redo: false,
      },
      {
        op: "clearSelection",
      },
      {
        op: "insertTemplateAt",
        t: 0.49344385298900306,
        a: 0.7968399017117918,
        b: 0.8483296318445355,
      },
      {
        op: "toggleMode",
        a: 0.9660710250027478,
      },
      {
        op: "multiSelect",
        a: 0.926873384276405,
        n: 3,
        then: "delete",
        b: 0.3595660929568112,
      },
      {
        op: "moveNode",
        a: 0.3500394211150706,
        b: 0.5656375735998154,
      },
      {
        op: "collapse",
        a: 0.20404837606474757,
        on: false,
      },
      {
        op: "key",
        key: "ArrowDown",
        a: 0.2186185298487544,
      },
      {
        op: "removeNode",
        a: 0.1640467825345695,
        b: 0.027710448252037168,
      },
      {
        op: "pasteText",
        a: 0.3504719550255686,
        text: "7\n(f)\n(g 1)\nx",
        before: false,
      },
      {
        op: "removeNode",
        a: 0.8018245161511004,
        b: 0.011736931512132287,
      },
      {
        op: "structuredEdit",
        a: 0.7614110363647342,
        b: 0.5577912807930261,
        n: 2,
        what: "copyPaste",
      },
      {
        op: "keys",
        a: 0.3439127067103982,
        mode: "structured",
        presses: [
          {
            c: "moveUp",
            o: false,
            p: true,
          },
          {
            c: "next",
            o: true,
            p: false,
          },
          {
            c: "moveDown",
            o: false,
            p: false,
          },
          {
            c: "moveDown",
            o: false,
            p: true,
          },
          {
            c: "moveUp",
            o: false,
            p: true,
          },
          {
            c: "foldAt",
            o: true,
            p: false,
          },
        ],
      },
    ],
    motion: "full",
    editor: {
      lineNumbers: false,
      lineWrapping: false,
      collapseAll: false,
      reconcile: true,
      anchors: true,
      fastErrors: true,
      skipRoots: true,
      activityLimit: null,
    },
  })
);
it(
  "seed 37000526: a move may leave the first parse error: the return type of a function after its body keeps every word",
  replay({
    engine: "jsdom",
    seed: 37000526,
    language: "rust",
    code: "trait Named {\n    fn name(&self) -> String;\n}\n\nmod util {\n    pub fn clamp<T: Ord>(v: T, lo: T, hi: T) -> T {\n        if v < lo {\n            lo\n        } else if v > hi {\n            hi\n        } else {\n            v\n        }\n    }\n}\n",
    steps: [
      {
        op: "keys",
        a: 0.6096152800600976,
        mode: "blocks",
        presses: [
          { c: "previous", o: true, p: false },
          { c: "moveUp", o: false, p: true },
        ],
      },
    ],
    motion: "reduced",
    editor: {
      lineNumbers: false,
      lineWrapping: false,
      collapseAll: false,
      reconcile: true,
      anchors: true,
      fastErrors: true,
      skipRoots: true,
      activityLimit: null,
    },
  })
);
it(
  "seed 37002428: a cut node pasted at a caret after text that does not parse is ordinary text, as if typed (no rule for blocks)",
  replay({
    engine: "jsdom",
    seed: 37002428,
    language: "pyret",
    code: 'if total():\n  y(n.y())\nelse:\n  import acc as acc\n  t = table: a, b :: Number\n    row: f, false\n    row: false, true\n  end\n  x = lam(h): lam(x): total end end\nend\n# note\n"s2"\n',
    steps: [
      {
        op: "insertText",
        a: 0.3278973668348044,
        b: 0.09574301657266915,
        text: "x",
      },
      {
        op: "structuredEdit",
        a: 0.8229784304276109,
        b: 0.4131373199634254,
        n: 1,
        what: "cutPaste",
      },
    ],
    motion: "full",
    editor: {
      lineNumbers: true,
      lineWrapping: false,
      collapseAll: false,
      reconcile: true,
      anchors: true,
      fastErrors: true,
      skipRoots: true,
      activityLimit: null,
      freshParseBelow: 0,
      folding: true,
    },
  })
);
it(
  "seed 40002534: a rule that starts in the middle of a word that does not parse (`10px`) moves with the whole word",
  replay({
    engine: "jsdom",
    seed: 40002534,
    language: "css",
    code: '#box { margin: red var(--gap) }\nmain {\n  &:hover {\n    --gap: rgb(24, 156, 0);\n    /* note */\n    width: #0af;\n    margin: red;\n  }\n}\n.main, #card {\n  color: translate(13%) "s1";\n  width: auto\n}\n.main, card {\n}\n',
    steps: [
      {
        op: "keys",
        a: 0.09347529173828661,
        mode: "structured",
        presses: [{ c: "last", o: false, p: true }],
      },
      { op: "replaceText", a: 0.8599246994126588, text: '10px\n"s"\n"s"' },
      { op: "key", key: "Backspace", a: 0.025114809395745397 },
      {
        op: "pasteMulti",
        a: 0.6515556562226266,
        text: "#fff\nauto\nvar(--gap)\ncolor: red",
        accept: false,
      },
      {
        op: "keys",
        a: 0.9061155647505075,
        mode: "structured",
        presses: [
          { c: "next", o: false, p: false },
          { c: "moveUp", o: true, p: false },
        ],
      },
    ],
    motion: "reduced",
    editor: {
      lineNumbers: true,
      lineWrapping: true,
      collapseAll: false,
      reconcile: true,
      anchors: true,
      fastErrors: true,
      skipRoots: true,
      activityLimit: null,
      freshParseBelow: 0,
    },
  })
);
it(
  "seed 38001649: an element moves past the whole of a comment that is not one (`<!-a`), not into it",
  replay({
    engine: "jsdom",
    seed: 38001649,
    language: "xml",
    code: '<name id="a">\n  <item>\n  </item>\n</name>\n<x xml:lang="en"><a:b><name class="x y">a b c</name></a:b> a b c</x>\n\n<list v="t &lt; u">\n</list>\n',
    steps: [
      {
        op: "commentNear",
        a: 0.3798193682450801,
        dir: -1,
        text: "a b c",
        accept: true,
      },
      { op: "textEdit", a: 0.5710681318305433, len: 2, w: "" },
      {
        op: "brokenText",
        a: 0.2932340460829437,
        w: "a < b",
        nl: false,
        back: true,
      },
      {
        op: "keys",
        a: 0.03464575810357928,
        mode: "structured",
        presses: [{ c: "moveDown", o: false, p: true }],
      },
    ],
    motion: "reduced",
    editor: {
      lineNumbers: false,
      lineWrapping: false,
      collapseAll: false,
      reconcile: true,
      anchors: true,
      fastErrors: true,
      skipRoots: true,
      activityLimit: null,
      locks: 592292459,
    },
  })
);

it(
  "soak seed 47001376: a PHP statement moved below the page text at the end stays a statement",
  replay({
    engine: "jsdom",
    seed: 47001376,
    language: "php",
    code: '<?php\n$y = $x[0];\nif (null) {\n    if ([]) {\n        echo $this->n . $this->n;\n        return true - true;\n    } else {\n        $item++;\n        $total++;\n        return [];\n    }\n} elseif ($item) {\n    # x\n    for ($i = 0; $i < 3; $i++) {\n    }\n}\nfunction is_ok($p0 = 1, $p1): int {\n    foreach ($item as $item) {\n        switch ($y) {\n            case 2:\n                return [] . \'k7\';\n                $total = "s2 $x";\n                run($x->is_ok("s9 $x"));\n                break;\n            default:\n                return new Player($name);\n                # x\n                return "s9 $x" ?? $item;\n                echo new Player(true);\n        }\n    }\n    ?>\n    <p>text 8</p>\n    <?php\n    try {\n        try {\n            $x = $name;\n        } catch (E $e) {\n        }\n        return true;\n        return "s4 $x";\n    } catch (E $e) {\n        echo 86;\n        if ($item): ?>\n          <b>a b</b> <?= \'k8\' ?>\n        <?php endif;\n        if (true - A::B) {\n            return \'k2\';\n            $name = null && true - [];\n            $y = f(A::B, $name);\n        } elseif ($this->n) {\n            $x++;\n            $item = [(true), "a" => $this->n];\n        }\n    }\n}',
    steps: [
      {
        op: "replaceDoc",
        text: '<?php\n$x = 1;\nif ($x > 0) {\n    echo $x, "a";\n} else {\n    f($x);\n}\n',
      },
      {
        op: "setComment",
        a: 0.7852218104526401,
        text: "a b c",
      },
      {
        op: "textEdit",
        a: 0.36706910468637943,
        len: 0,
        w: "->",
      },
      {
        op: "pasteMulti",
        a: 0.759832434123382,
        text: "?><b>hi</b><?php\nf(1)",
        accept: false,
      },
      {
        op: "structuredEdit",
        a: 0.30994038726203144,
        b: 0.18510236777365208,
        n: 1,
        what: "pasteOver",
      },
      {
        op: "structuredType",
        a: 0.5439286013133824,
        len: 8,
        how: "cut",
        w: ";",
      },
      {
        op: "keys",
        a: 0.5351426205597818,
        mode: "blocks",
        presses: [
          {
            c: "moveDown",
            o: true,
            p: true,
          },
        ],
      },
    ],
    motion: "reduced",
    editor: {
      lineNumbers: false,
      lineWrapping: false,
      collapseAll: false,
      reconcile: true,
      anchors: true,
      fastErrors: true,
      skipRoots: true,
      activityLimit: null,
      folding: true,
    },
  })
);

it(
  "soak seed 47002082: a paste that is repaired, in a program longer than the parse goes at once",
  replay({
    engine: "jsdom",
    seed: 47002082,
    language: "pyret",
    code: '# TODO\ndata Tree:\n  | a with:\n    m(self): true end\nsharing:\n  n(self): h end\nend\nwhen x() == true:\n  acc(total())\n  lst()\n  if 81:\n    g = [list: true, lam(x): lam(g): true end end, fact]\n  end\nend\n# note\nimport n as acc\nt = table: a, b :: Number\n  row: 5, y\n  row: "s2", 77\nend\n# TODO\nif fact():\n  reactor:\n    init: n,\n    on-tick: total\n  end\n  data Tree:\n    | a with:\n      m(self): lst end\n  sharing:\n    n(self): 31 end\n  end\n  if n:\n    lam(fact): true end is false\n    y([list: true, false], [list: "s1", "s3", n], true) is false\n  end\nend\n# a b c\nlam(n): fact(f.n(19), 64, acc()) end\nwhen {a: [list: ], b: 78}:\n  false\nend\n\ncheck:\n  x = fact()\nend\nif lam(total): total() end:\n  check:\n    y(lam(y): false end, "s9", total()) is true\n  end\n  if 32:\n    [list: true * 25, total < "s3"] is n\n  end\n  lam(n): 75 end == true\nend\n90\n\n"s8"\nn = x(fact() < "s5")\n\nx = 1 + 2\nf(x, 3)\nwhen x < 9:\n  g(x)\nend\ny = 2\nfun f(a, b):\n  y = a\n  y + b\nwhere:\n  f(1, 2) is 3\nend\nf(1, 2)\nfun total(y, fact):\n  lam(total): acc([list: false, true, f], f, {a: lst, b: true}) end\nend\nwhen "s9":\n  data Opt:\n    | a with:\n      m(self): false end\n  sharing:\n    n(self): "s9" end\n  end\n  {a: h(g()), b: "s2"}\nend\n"s8"\n\ncheck:\n  if n(n(89), {a: true, b: x}, [list: y, fact, false]):\n    h = y()\n    n = x([list: ] * 19)\n  else:\n    acc(27)\n    h.fact(lam(total): true end) is false\n  end\nend\ndata Opt:\n  | a with:\n    m(self): "s8" end\nsharing:\n  n(self): true end\nend\nf(false)\n\nacc()\nwhen true:\n  order t: lst ascending, fact descending end\n  data Shape:\n    | a\n    | b(g :: Number)\n  end\n  false is h\nend\nif x:\n  f(1)\nelse if y:\n  g()\nelse:\n  h()\nend\n[list: 1, 2]\n# TODO\ndata Shape:\n  | a\n  | b(fact :: Number)\nend\n# note\nlam(x): y(true) end\nf(g(true, "s2"), lst(false)) is false\nf() - false\n49\nacc.acc(f(true, x), {a: x, b: n}) == acc\nfun n(g, y):\n  f\nend\n\nif false * true == lst:\n  lam(lst): [list: false] end\n  fun f(fact, lst):\n    g = {a: lam(g): 78 * "s6" end, b: "s9"}\n    lst + 35\n    total = n\n  end\n  88\nelse:\n  check:\n    f(false, false, total.n(lam(y): true end, f(21, true, fact)))\n  end\nend\n# note\nfun f(h, y):\n  y = 12\n  select n, g from t end\nend\nlam(n): 86 end\ntrue\nfun h(n, h):\n  f.lst(acc(false, h, false)) == true\n  n = acc()\nend\norder t: n ascending, h descending end\nfact([list: lst + 16, 52 < "s5"])\nlst\nif lam(fact): n.acc() end:\n  false\n  "s0"\nend\n# a b c\ntotal(lam(f): false end, y.lst(), g("s5", false)) is 70\ncheck:\n  1 + 1 is 2\n  f(2) is 3\nend\nlam(x): x + 1 end\nfun f(a, b):\n  y = a\n  y + b\nwhere:\n  f(1, 2) is 3\nend\nf(1, 2)\n\nlst(x, 33 * 40) - "s3"\ndata Tree:\n  | a\n  | b(x :: Number)\nend\nacc(fact(lam(h): false end))\nwhen g([list: ], 93):\n  x = total(fact.n("s0" == true, {a: false, b: lst}), false, true)\n  fun h(acc, x):\n    x() is "s0"\n    lst = f(lam(h): lam(lst): true end end, y(y("s2", true, true)))\n    n(false)\n  end\n  data Shape:\n    | a with:\n      m(self): "s7" end\n  sharing:\n    n(self): 8 end\n  end\nend\n\n',
    steps: [
      {
        op: "structuredType",
        a: 0.5955630482640117,
        len: 0,
        how: "paste",
        w: "(",
      },
    ],
    motion: "full",
    editor: {
      lineNumbers: false,
      lineWrapping: false,
      collapseAll: false,
      reconcile: true,
      anchors: true,
      fastErrors: true,
      skipRoots: true,
      activityLimit: null,
      freshParseBelow: 0,
      locks: 569073005,
    },
  })
);

it(
  "soak seed 48002285: the else of a PHP if is not moved before the block it follows",
  replay({
    engine: "jsdom",
    seed: 48002285,
    language: "php",
    code: '<?php\n$x = 1;\nif ($x > 0) {\n    echo $x, "a";\n} else {\n    f($x);\n}\n',
    steps: [
      {
        op: "keys",
        a: 0.7334383884444833,
        mode: "blocks",
        presses: [
          {
            c: "moveUp",
            o: true,
            p: false,
          },
        ],
      },
    ],
    motion: "full",
    editor: {
      lineNumbers: false,
      lineWrapping: false,
      collapseAll: false,
      reconcile: true,
      anchors: false,
      fastErrors: true,
      skipRoots: true,
      activityLimit: null,
    },
  })
);
it(
  "soak seed 50026698: a move of a text past a closing tag that closes nothing parts the two, which is no change of the words",
  replay({
    engine: "jsdom",
    seed: 50026698,
    language: "html",
    code: "<ul>\n  <li>apples</li>\n  <li>pears &amp; plums</li>\n</ul>\n<p>done</p>\n",
    steps: [
      {
        op: "multiSelect",
        a: 0.7632530839182436,
        n: 5,
        then: "cutPaste",
        b: 0.7935443758033216,
      },
      {
        op: "structuredType",
        a: 0.6559654125012457,
        len: 7,
        how: "type",
        w: " ",
      },
      {
        op: "keys",
        a: 0.8217983373906463,
        mode: "structured",
        presses: [
          {
            c: "moveDown",
            o: true,
            p: true,
          },
        ],
      },
    ],
    motion: "reduced",
    editor: {
      lineNumbers: false,
      lineWrapping: false,
      collapseAll: false,
      reconcile: true,
      anchors: true,
      fastErrors: true,
      skipRoots: true,
      activityLimit: null,
      locks: 678976789,
    },
  })
);
it(
  "soak seed 50036154: the only parameter of a C++ macro taken out leaves the brackets, `#define SQ()`",
  replay({
    engine: "jsdom",
    seed: 50036154,
    language: "cpp",
    code: "#define SQ(x) ((x) * (x))\n",
    steps: [
      {
        op: "removeNode",
        a: 0.29433312453329563,
        b: 0.8698937518056482,
      },
    ],
    motion: "reduced",
    editor: {
      lineNumbers: false,
      lineWrapping: false,
      collapseAll: false,
      reconcile: true,
      anchors: true,
      fastErrors: true,
      skipRoots: true,
      activityLimit: 20,
      freshParseBelow: 0,
    },
  })
);
it(
  "soak seed 50044586: a pair that a Python `for` cannot do without leaves a hole, `f(___ for a in c)`",
  replay({
    engine: "jsdom",
    seed: 50044586,
    language: "python",
    code: "globals().update((name, getattr(context._default_context, name))\n                 for name in context._default_context.__all__)\n__all__ = context._default_context.__all__\n\n#\n# XXX These should not really be documented or public.\n#\n\n",
    steps: [
      {
        op: "removeNode",
        a: 0.19116432312875986,
        b: 0.30445514479652047,
      },
    ],
    motion: "reduced",
    editor: {
      lineNumbers: false,
      lineWrapping: false,
      collapseAll: false,
      reconcile: true,
      anchors: true,
      fastErrors: true,
      skipRoots: true,
      activityLimit: null,
    },
  })
);
it(
  "soak seed 50045045: a CSS declaration that moves leaves a comment before its `;` in the text",
  replay({
    engine: "jsdom",
    seed: 50045045,
    language: "css",
    code: 'a {\n}\n.box {\n  width: "s7"\n}\nbox {\n}\n.a > main {\n}\n/* a b c */\n.a > main {\n  width: 78px;\n}\n.a {\n  display: translate(7) red;\n}\n',
    steps: [
      {
        op: "textEdit",
        a: 0.5131827113218606,
        len: 1,
        w: ")",
      },
      {
        op: "multiSelect",
        a: 0.35053649987094104,
        n: 3,
        then: "cut",
        b: 0.7228813380934298,
      },
      {
        op: "keys",
        a: 0.8962160421069711,
        mode: "structured",
        presses: [
          {
            c: "moveUp",
            o: false,
            p: true,
          },
          {
            c: "moveUp",
            o: false,
            p: true,
          },
          {
            c: "moveUp",
            o: false,
            p: false,
          },
        ],
      },
    ],
    motion: "reduced",
    editor: {
      lineNumbers: false,
      lineWrapping: false,
      collapseAll: false,
      reconcile: true,
      anchors: true,
      fastErrors: true,
      skipRoots: true,
      activityLimit: null,
    },
  })
);
it(
  "soak seed 50050741: a move of the page's text past PHP code writes the `<?php` and `?>` that the code needs",
  replay({
    engine: "jsdom",
    seed: 50050741,
    language: "php",
    code: '<h1>Title</h1>\n<?php\nforeach ($name as $item) {\n    echo is_ok(A::B, 73);\n    if ([$item, "a" => 89]) {\n        $total = !$x[0];\n        echo [97, "a" => A::B];\n        $item = $name - $x[0] && $name;\n    } elseif ("s1 $x") {\n        // note\n        return $y == null;\n    }\n    try {\n    } catch (E $e) {\n        total("s4 $x");\n        echo $x[0];\n        return $x[0];\n    }\n}\nclass Player extends A {\n    public $n = 4;\n    public function total($p0 = 1) {\n        if ($item && true) {\n            $name++;\n        }\n    }\n}\n\n',
    steps: [
      {
        op: "replaceDoc",
        text: "<h1><?= $title ?></h1>\n<ul>\n<?php foreach ($items as $k => $item): ?>\n  <li><?= $item ?></li>\n<?php endforeach; ?>\n</ul>\n",
      },
      {
        op: "replaceWithTexts",
        a: 0.5975140379741788,
        texts: ["42"],
      },
      {
        op: "keys",
        a: 0.9472790816798806,
        mode: "structured",
        presses: [
          {
            c: "out",
            o: false,
            p: false,
          },
          {
            c: "moveUp",
            o: false,
            p: false,
          },
        ],
      },
    ],
    motion: "reduced",
    editor: {
      lineNumbers: false,
      lineWrapping: false,
      collapseAll: false,
      reconcile: true,
      anchors: true,
      fastErrors: true,
      skipRoots: true,
      activityLimit: null,
    },
  })
);
it(
  "soak seed 50056299: a move of the page's text past a PHP loop writes tags, and what follows them is a text of its own",
  replay({
    engine: "jsdom",
    seed: 50056299,
    language: "php",
    code: "<h1><?= $title ?></h1>\n<ul>\n<?php foreach ($items as $k => $item): ?>\n  <li><?= $item ?></li>\n<?php endforeach; ?>\n</ul>\n",
    steps: [
      {
        op: "keys",
        a: 0.9788641701452434,
        mode: "blocks",
        presses: [
          {
            c: "previous",
            o: true,
            p: false,
          },
          {
            c: "moveUp",
            o: false,
            p: true,
          },
        ],
      },
    ],
    motion: "full",
    editor: {
      lineNumbers: false,
      lineWrapping: false,
      collapseAll: false,
      reconcile: true,
      anchors: true,
      fastErrors: true,
      skipRoots: true,
      activityLimit: null,
      locks: 606559949,
    },
  })
);
it(
  "soak seed 50086052: structured mode, a moved block that a comment never closed runs over is no block there: the caret goes to it, no stale selection stays",
  replay({
    engine: "jsdom",
    seed: 50086052,
    language: "css",
    code: "nav { width: translate(auto) }\n",
    steps: [
      {
        op: "brokenText",
        a: 0.390025521395728,
        w: "a { b: 'x }",
        nl: true,
        back: false,
      },
      {
        op: "textEdit",
        a: 0.5290651719551533,
        len: 0,
        w: "}",
      },
      {
        op: "brokenText",
        a: 0.8961130641400814,
        w: "/* abc",
        nl: true,
        back: false,
      },
      {
        op: "keys",
        a: 0.5550978223327547,
        mode: "structured",
        presses: [
          {
            c: "next",
            o: true,
            p: true,
          },
          {
            c: "moveUp",
            o: false,
            p: false,
          },
        ],
      },
    ],
    motion: "reduced",
    editor: {
      lineNumbers: true,
      lineWrapping: true,
      collapseAll: true,
      reconcile: true,
      anchors: true,
      fastErrors: true,
      skipRoots: true,
      activityLimit: 2,
      freshParseBelow: 0,
      folding: true,
      locks: 973803946,
    },
  })
);
it(
  "soak seed 50086293: text cut in structured mode and pasted back as ordinary text keeps its brackets, in a program that did not parse",
  replay({
    engine: "jsdom",
    seed: 50086293,
    language: "pyret",
    code: '# note\nimport f as g\nt = table: a, b :: Number\n  row: "s8", fact\n  row: false, h\nend\ny = lst\ntrue\nload-table: a, b\n  source: csv-table(true)\n  sanitize b using y\nend\n',
    steps: [
      {
        op: "replaceDoc",
        text: '# a b c\nx = "s6"\n',
      },
      {
        op: "pasteText",
        a: 0.6523949659895152,
        text: "x\n{a: 1}",
        before: false,
      },
      {
        op: "toggleMode",
        a: 0.5597802805714309,
      },
      {
        op: "structuredEdit",
        a: 0.6862581581808627,
        b: 0.9437680866103619,
        n: 2,
        what: "cutPaste",
      },
    ],
    motion: "reduced",
    editor: {
      lineNumbers: false,
      lineWrapping: false,
      collapseAll: false,
      reconcile: true,
      anchors: true,
      fastErrors: true,
      skipRoots: true,
      activityLimit: null,
    },
  })
);
it("soak seed 50120886: a root that an edit leaves with nothing in it gives its widget up, and gets one again when the text is back (YAML that does not parse)", () => {
  const code =
    'name:\n  x-y:\n      - "it\'s"\n   - "a#b"\n    x-y: |\n        b\n      x-y: \'s\'\n---\n- 39\n- "two words"';
  const at = code.indexOf("      b\n");
  const host = document.createElement("div");
  document.body.append(host);
  const ed = createBlockEditor(host, code, {
    ...LANGS.yaml.opts,
    freshParseBelow: 0,
  });
  ed.view.dispatch({ changes: { from: at, to: at + 2, insert: "- " } });
  expect(checkBlockEditor(ed)).toEqual([]);
  ed.view.dispatch({ changes: { from: at, to: at + 2, insert: "  " } });
  expect(checkBlockEditor(ed)).toEqual([]);
  ed.destroy();
  host.remove();
});
it(
  'soak seed 50127515: keys after keys: structured mode on "…", moveUp Alt-PageUp (plain values): the move changed the nodes\' texts, from character #:',
  replay({
    engine: "jsdom",
    seed: 50127515,
    language: "cpp",
    code: "T g() {\n    switch (a) {\n    case 1: {\n        int* many = new int[LIMIT];\n        cout << item << x << endl;\n        break;\n    }\n    default:\n        break;\n    }\n    while (total < 3) {\n        int* many = new int[LIMIT];\n    }\n}\nvoid run() {\n    cout << a << x << endl;\n    // note\n    a = item.size();\n}\nint* g(T a) {\n    // note\n}\nint* run(int a) {\n    const int item = x[this->n];\n}\nint* step(const string& a, int b) {\n}",
    steps: [
      {
        op: "insertText",
        a: 0.40674073435366154,
        b: 0.6357700841035694,
        text: 'f(1)\n"s"',
      },
      {
        op: "brokenText",
        a: 0.2276896343100816,
        w: "/* abc",
        nl: true,
        back: true,
      },
      {
        op: "keys",
        a: 0.36392613546922803,
        mode: "structured",
        presses: [
          {
            c: "moveUp",
            o: false,
            p: true,
          },
        ],
      },
    ],
    motion: "reduced",
    editor: {
      lineNumbers: true,
      lineWrapping: false,
      collapseAll: false,
      reconcile: true,
      anchors: true,
      fastErrors: true,
      skipRoots: true,
      activityLimit: null,
      freshParseBelow: 0,
      folding: true,
      locks: 344152638,
    },
  })
);
it(
  'soak seed 50133894: keys after keys: structured mode on "…", moveDown Alt-PageDown (Option values): the move changed the nodes\' texts, from charact',
  replay({
    engine: "jsdom",
    seed: 50133894,
    language: "html",
    code: '<p class="x y">(see) [1] x</p>\n<h1 href="#" hidden>hello 5 &amp; 6 x</h1>\n<span class="x y"></span>\n<h1></h1>\n',
    steps: [
      {
        op: "moveNode",
        a: 0.6630446405615658,
        b: 0.6506968608591706,
      },
      {
        op: "insertTemplate",
        t: 0.5858209908474237,
        a: 0.25025266455486417,
      },
      {
        op: "textEdit",
        a: 0.914058590773493,
        len: 2,
        w: "\n",
      },
      {
        op: "pasteMulti",
        a: 0.5113637379836291,
        text: "<img src=x alt>\n<br>",
        accept: false,
      },
      {
        op: "commentNear",
        a: 0.4462899165228009,
        dir: -1,
        text: "x; y",
        accept: true,
      },
      {
        op: "pasteText",
        a: 0.9351603372488171,
        text: "<!-- c -->",
        before: false,
      },
      {
        op: "comment",
        a: 0.5092637636698782,
        text: "",
        accept: false,
      },
      {
        op: "removeSelection",
      },
      {
        op: "topLevelType",
        a: 0.6404636937659234,
        text: "foo bar",
        accept: true,
        how: "paste",
      },
      {
        op: "editBox",
        a: 0.7139999596402049,
        text: "x",
        accept: false,
      },
      {
        op: "insertText",
        a: 0.013969669584184885,
        b: 0.24696674733422697,
        text: "<ul><li>1</li></ul>",
      },
      {
        op: "brokenText",
        a: 0.605273274006322,
        w: "<br></br>",
        nl: true,
        back: true,
      },
      {
        op: "keys",
        a: 0.4444115380756557,
        mode: "structured",
        presses: [
          {
            c: "siblings",
            o: true,
            p: false,
          },
        ],
      },
      {
        op: "brokenText",
        a: 0.7272760029882193,
        w: "<!-- open",
        nl: true,
        back: true,
      },
      {
        op: "editBox",
        a: 0.24008951126597822,
        text: "1 2",
        accept: true,
      },
      {
        op: "focus",
        a: 0.351878252113238,
      },
      {
        op: "keys",
        a: 0.9031081406865269,
        mode: "structured",
        presses: [
          {
            c: "next",
            o: true,
            p: false,
          },
          {
            c: "moveDown",
            o: true,
            p: true,
          },
          {
            c: "moveUp",
            o: false,
            p: false,
          },
          {
            c: "into",
            o: true,
            p: true,
          },
        ],
      },
    ],
    motion: "full",
    editor: {
      lineNumbers: false,
      lineWrapping: true,
      collapseAll: false,
      reconcile: true,
      anchors: true,
      fastErrors: false,
      skipRoots: true,
      activityLimit: 2,
      freshParseBelow: 0,
      folding: true,
    },
  })
);
it(
  "soak seed 50147833: a cut of a selection that runs across text that does not parse is ordinary text editing (a mistake of the check)",
  replay({
    engine: "jsdom",
    seed: 50147833,
    language: "sql",
    code: "INSERT INTO t VALUES (age, name);\nUPDATE pets SET name = u.name WHERE id IS NULL;\nSELECT 'a b' FROM pets;",
    steps: [
      {
        op: "replaceWithTexts",
        a: 0.16820312105119228,
        texts: ["DELETE FROM t", "COUNT(*)"],
      },
      { op: "textEdit", a: 0.36089030001312494, len: 1, w: "" },
      {
        op: "structuredEdit",
        a: 0.3419698972720653,
        b: 0.767959255957976,
        n: 2,
        what: "cutPaste",
      },
    ],
    motion: "reduced",
    editor: {
      lineNumbers: false,
      lineWrapping: false,
      collapseAll: false,
      reconcile: true,
      anchors: true,
      fastErrors: true,
      skipRoots: true,
      activityLimit: null,
      locks: 565413541,
    },
  })
);
