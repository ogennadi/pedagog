// Appendix D: every JavaScript and TypeScript feature the engine uses, once, with the line of its first use, for a
// programmer refreshing on the language. Lines are found in the engine's syntax tree, so the sheet follows the code:
// an entry whose feature is no longer used, or a feature (a kind of syntax node) that no entry explains, stops the build.
import ts from "typescript";

const K = ts.SyntaxKind;

// Syntax every entry takes for granted: names, blocks, calls, brackets.
const BASIC = ["SourceFile", "EndOfFileToken", "ExpressionStatement", "Identifier", "VariableDeclarationList",
  "VariableDeclaration", "CallExpression", "BinaryExpression", "Block", "ParenthesizedExpression", "PrefixUnaryExpression", "TypeReference",
  "CaseBlock", "Parameter", "ReturnStatement"];

// Each entry: [example, meaning, { kinds: syntax it explains, line: what marks its first use (default: kinds) }].
// A `line` is a test on a syntax node; call(".map") is a call of a method map, call("Math.imul") of that function.
const GROUPS = ({ call, made, is }) => [
  ["Values", [
    ['"use strict";', `Strict mode: assigning to a name never declared is an error, not a new global.`,
      { kinds: [], line: (n) => ts.isStringLiteral(n) && n.text === "use strict" }],
    ["const n = 8;\nlet i = 0;", "<code>const</code> is never reassigned, <code>let</code> may be; each lives in its <code>{ }</code> block.",
      { kinds: ["VariableStatement"] }],
    ["64   0x88   1.5", `Every number is a 64-bit double; whole numbers are exact up to 2<sup>53</sup>. <code>0x</code>: hexadecimal.`,
      { kinds: ["NumericLiteral"] }],
    ["2 ** 31", "Power.", { kinds: ["AsteriskAsteriskToken"] }],
    ['"e2e4"\n`depth ${d}`', "Strings. Between backquotes, <code>${&nbsp;}</code> puts a value into the text.",
      { kinds: ["StringLiteral", "TemplateExpression", "TemplateHead", "TemplateMiddle", "TemplateTail", "TemplateSpan"],
        line: is("TemplateExpression") }],
    ["true  false\nnull  undefined", `<code>null</code>: no value, on purpose. <code>undefined</code>: none given (a missing
      property, element or argument).`, { kinds: ["TrueKeyword", "FalseKeyword", "NullKeyword", "UndefinedKeyword"],
      line: is("NullKeyword") }],
    ["/^[+-]?\\d+$/.test(s)", `A regular expression, and whether <code>s</code> matches it. <code>^ $</code>: start and end;
      <code>\\d+</code>: digits; <code>\\s+</code>: a run of spaces.`, { kinds: ["RegularExpressionLiteral"] }],
    ["Number(s)\nNumber.isNaN(x)", `Text to a number, <code>NaN</code> if it is not one. <code>NaN</code> equals nothing,
      itself included, so it is tested for with <code>Number.isNaN</code>.`, { kinds: [], line: call("Number", "Number.isNaN") }],
  ]],
  ["Operators", [
    ["a === b   a !== b\n<  <=  >  >=", `Equal and not equal, without converting: <code>1 === "1"</code> is false. (<code>==</code>
      converts; the code never uses it.)`, { kinds: ["EqualsEqualsEqualsToken", "ExclamationEqualsEqualsToken",
      "LessThanToken", "LessThanEqualsToken", "GreaterThanToken", "GreaterThanEqualsToken"] }],
    ["+  -  *  /  %", `<code>/</code> does not round: <code>7 / 2</code> is 3.5. <code>%</code> keeps the left side&rsquo;s sign:
      <code>-1 % 8</code> is &#8722;1. <code>+</code> also joins strings.`, { kinds: ["PlusToken", "MinusToken", "AsteriskToken",
      "SlashToken", "PercentToken"], line: is("PercentToken") }],
    ["Math.floor(x)\nMath.trunc(x)", `Round down; round toward 0. With <code>Math.round</code>, <code>min</code>, <code>max</code>,
      <code>abs</code>.`, { kinds: [], line: call("Math.floor", "Math.trunc") }],
    ["x = 1   n += 2\ni++   x |= y   x &= y", "Assign; change in place: <code>n = n + 2</code>, <code>i = i + 1</code>, <code>x = x | y</code>.",
      { kinds: ["EqualsToken", "PlusEqualsToken", "MinusEqualsToken", "PostfixUnaryExpression", "BarEqualsToken",
        "AmpersandEqualsToken"] }],
    ["a && b   a || b   !a", `And, or, not. <code>&amp;&amp;</code> and <code>||</code> stop once the answer is known, and give
      one of their operands, not just <code>true</code> or <code>false</code>.`, { kinds: ["AmpersandAmpersandToken", "BarBarToken"] }],
    ["a ?? b", `<code>a</code>, unless it is <code>null</code> or <code>undefined</code>; then <code>b</code>. Unlike
      <code>||</code>, it keeps 0 and <code>""</code>.`, { kinds: ["QuestionQuestionToken"] }],
    ["c ? a : b", "<code>a</code> if <code>c</code>, else <code>b</code>.", { kinds: ["ConditionalExpression", "QuestionToken",
      "ColonToken"], line: is("ConditionalExpression") }],
    ['typeof x === "string"', `A value&rsquo;s type, as a string. Of a name never declared it gives <code>"undefined"</code>,
      not an error: how the code asks which host it is in.`, { kinds: ["TypeOfExpression"] }],
    ["x instanceof C", "Whether <code>x</code> was made by class <code>C</code>.", { kinds: ["InstanceOfKeyword"] }],
    ['"key" in o', "Whether object <code>o</code> has that property.", { kinds: ["InKeyword"] }],
  ]],
  ["Bits", [
    ["a & b   a | b\na ^ b   ~a", `And, or, xor and not, bit by bit, on the number as a 32-bit signed integer.`,
      { kinds: ["AmpersandToken", "BarToken", "CaretToken"] }],
    ["x << 4   x >> 4\nx >>> 4   x >>> 0", `Shifts. <code>&gt;&gt;</code> copies the sign bit in from the left; <code>&gt;&gt;&gt;</code>
      brings in 0s, so its result is never negative: <code>x &gt;&gt;&gt; 0</code> is <code>x</code> unsigned.`,
      { kinds: ["LessThanLessThanToken", "GreaterThanGreaterThanToken", "GreaterThanGreaterThanGreaterThanToken"] }],
    ["Math.imul(a, b)", `Multiply as 32-bit integers, keeping the low 32 bits. <code>a * b</code>, in doubles, would lose
      them once the product passes 2<sup>53</sup>.`, { kinds: [], line: call("Math.imul") }],
    ['n.toString(16)\n .padStart(8, "0")', "A number in hex, padded with 0s to 8 digits.", { kinds: [], line: call(".toString") }],
  ]],
  ["Functions", [
    ["function f(a, b) {\n  return a + b;\n}", "A function. It can be called from anywhere in the file, even above it.",
      { kinds: ["FunctionDeclaration"] }],
    ["(a, b) => a + b\n(x) => { ... }", `A function as a value, to pass to <code>map</code> and the like. Without braces it
      returns its expression. It has no <code>this</code> of its own.`, { kinds: ["ArrowFunction", "EqualsGreaterThanToken"] }],
    ["(async () => {\n  for await (const\n    line of console)\n})();", `An <code>async</code> function can wait at
      <code>await</code> without holding up the program; <code>for await</code> takes values as they arrive, here lines
      of input. <code>(...)()</code> calls it at once.`, { kinds: ["AsyncKeyword", "AwaitKeyword"] }],
  ]],
  ["Objects", [
    ["{ depth: 3, vision }\no.depth", `An object, and a property of it. <code>vision</code> alone is short for
      <code>vision: vision</code>.`, { kinds: ["ObjectLiteralExpression", "PropertyAssignment", "PropertyAccessExpression",
      "ShorthandPropertyAssignment"], line: is("ObjectLiteralExpression") }],
    ["{ ...o, depth: 4 }\n[...a, ...b]", "A copy of <code>o</code> with a change; two arrays as one. The originals are unchanged.",
      { kinds: ["SpreadAssignment", "SpreadElement"] }],
    ["{ [name]: value }", "A property whose name is computed.", { kinds: ["ComputedPropertyName"] }],
    ["const { depth } = s;\nconst [mg, eg] = t;", "Destructuring: properties or elements into variables of their own.",
      { kinds: ["ObjectBindingPattern", "ArrayBindingPattern", "BindingElement"] }],
    ["a[i]   o[key]", "An element, or a property named by a value. Out of range: <code>undefined</code>, not an error.",
      { kinds: ["ElementAccessExpression"] }],
    ["Object.freeze(o)", "Makes <code>o</code>&rsquo;s properties read-only, as the program runs (one level deep).",
      { kinds: [], line: call("Object.freeze") }],
  ]],
  ["Arrays and strings", [
    ["[1, 2, 3]\nArray.from({ length: 64 },\n  (_, i) => i)", "An array; one made from a length and a function of each index.",
      { kinds: ["ArrayLiteralExpression"], line: call("Array.from") }],
    ["xs.map(f)   xs.filter(f)\nxs.find(f)\nxs.reduce(f, 0)", `A new array or value, from a function of each element;
      <code>xs</code> is unchanged. <code>find</code> gives the first match, or <code>undefined</code>.`,
      { kinds: [], line: call(".map", ".filter", ".find", ".reduce") }],
    ["xs.includes(x)\nxs.indexOf(x)\nxs.slice(a, b)\nxs.join(\" \")", `Whether <code>xs</code> holds <code>x</code>; where
      (&#8722;1 if not); a copy of elements <code>a</code> to <code>b</code>&nbsp;&#8722;&nbsp;1; the elements as one string.`,
      { kinds: [], line: call(".includes", ".indexOf", ".slice", ".join") }],
    ["xs.push(x)   xs.fill(0)", "Change the array itself: add at the end; set every element.",
      { kinds: [], line: call(".push", ".fill") }],
    ["new Int8Array(n)\nnew Int16Array(n)\nnew Int32Array(n)", `Typed arrays: a fixed length, all 0 at first, each element a whole
      number of that many bits. Storing 200 in an <code>Int8Array</code> gives &#8722;56.`,
      { kinds: [], line: made("Int8Array", "Int16Array", "Int32Array") }],
    ['s.split(/\\s+/)   s.trim()\ns.startsWith("go")\ns.toLowerCase()', `Strings: split at a pattern; cut spaces from both
      ends; whether it begins so; lower case (<code>toUpperCase</code>: upper).`,
      { kinds: [], line: call(".split", ".trim", ".startsWith", ".toLowerCase", ".toUpperCase") }],
  ]],
  ["Control", [
    ["if (c) ... else ...", "Do one thing or another.", { kinds: ["IfStatement"] }],
    ["for (let i = 0; i < n; i++)", "Count.", { kinds: ["ForStatement"] }],
    ["for (const x of xs)", "Each element in turn. (<code>for ... in</code>, not used, gives the keys.)", { kinds: ["ForOfStatement"] }],
    ["break   continue", "Leave the loop; go on to its next turn.", { kinds: ["BreakStatement", "ContinueStatement"] }],
    ["switch (x) {\n  case 1: ...; break;\n  default: ...\n}", `The <code>case</code> that is <code>===</code> to <code>x</code>,
      else <code>default</code>. A case runs on into the next unless it ends with <code>break</code> or <code>return</code>.`,
      { kinds: ["SwitchStatement", "CaseClause", "DefaultClause"] }],
    ['throw new Error("bad FEN")', "Stop with an error, up to whatever catches it; nothing in the engine does.",
      { kinds: ["ThrowStatement"] }],
  ]],
  ["Classes", [
    ["class Search {\n  nodes = 0;\n  constructor(x) { ... }\n  count() { this.nodes++; }\n}\nnew Search(x)", `A class:
      fields, a constructor run by <code>new</code>, and methods. In a method, <code>this</code> is the object it was
      called on.`, { kinds: ["ClassDeclaration", "PropertyDeclaration", "Constructor", "MethodDeclaration", "ThisKeyword",
      "NewExpression"], line: is("ClassDeclaration") }],
  ]],
  ["The host", [
    ["performance.now()", "Milliseconds since the program started, with fractions.", { kinds: [], line: call("performance.now") }],
    ["console.log(s)\nprocess.exit(0)", "Print a line; end the program.", { kinds: [], line: call("console.log", "process.exit") }],
    ["new Worker(file)\nw.postMessage(x)\nw.onmessage = (e) => ...", `A second thread, running a script; the two talk only by
      messages. The search runs in one, so the main thread can still read <code>stop</code>.`, { kinds: [], line: made("Worker") }],
    ["new SharedArrayBuffer(4)\nAtomics.store(a, 0, 1)\nAtomics.load(a, 0)", `Memory both threads see, and reads and writes of
      it that each sees whole. Here, the stop flag.`, { kinds: [], line: made("SharedArrayBuffer") }],
    ["globalThis.Engine = ...", "The global object: this makes a global named <code>Engine</code>, for a web page.",
      { kinds: [], line: (n) => ts.isIdentifier(n) && n.text === "globalThis" }],
  ]],
  ["TypeScript", [
    ["x: number\nf(s: string): boolean", `A type: of a variable, a parameter, what a function returns. The checker
      (<code>tsc</code>) rejects code that breaks one.`, { kinds: ["NumberKeyword", "StringKeyword", "BooleanKeyword"], line: (n) => ts.isParameter(n) && !!n.type }],
    ["void   never\nunknown   object", `Returns nothing; never returns (it exits or throws); anything, to be checked
      before use; anything not a number, string or boolean.`, { kinds: ["VoidKeyword", "NeverKeyword", "UnknownKeyword",
      "ObjectKeyword"] }],
    ["type Score = number;", "A name for a type. <code>Score</code> and <code>number</code> are interchangeable; the name says what the number means.",
      { kinds: ["TypeAliasDeclaration"] }],
    ["interface Skill\n  extends Settings {\n  readonly level: number;\n  f(x: number): void;\n}", `The shape of an object: its
      properties and methods. <code>extends</code> adds to another&rsquo;s; <code>{ ... }</code> in a type is a shape with
      no name.`, { kinds: ["InterfaceDeclaration", "PropertySignature", "MethodSignature", "HeritageClause",
      "ExpressionWithTypeArguments", "TypeLiteral"] }],
    ["readonly Move[]", "An array, not to be changed through this name. On a property: not to be reassigned.",
      { kinds: ["ArrayType", "TypeOperator", "ReadonlyKeyword"], line: is("TypeOperator") }],
    ["[mg: Score, eg: Score]", "A tuple: an array of fixed length, each place with its own type. The names are labels only.",
      { kinds: ["TupleType", "NamedTupleMember"], line: is("NamedTupleMember") }],
    ['T | null\n"go" | "stop"', `One of these types. A literal type is one value; a union of them, a list of the values
      allowed.`, { kinds: ["UnionType", "LiteralType", "ParenthesizedType"] }],
    ["A & B", "Both: everything of <code>A</code> and of <code>B</code>.", { kinds: ["IntersectionType"] }],
    ["typeof WHITE", "In a type: the type of a value.", { kinds: ["TypeQuery"] }],
    ['["depth", "nodes"]\n  as const\n(typeof X)[number]', `<code>as const</code>: keep the exact values, read-only.
      <code>T[number]</code>: the type of an element, here the union of the words.`,
      { kinds: ["IndexedAccessType"], line: (n) => ts.isAsExpression(n) && n.type.getText() === "const" }],
    ["{ [K in GoNumber]?:\n  number }", `An object type with a property for each member of a union; <code>?</code>: each
      may be missing.`, { kinds: ["MappedType", "TypeParameter"] }],
    ["(w: string):\n  w is GoNumber", `A test that, when it returns <code>true</code>, tells the checker the type of
      <code>w</code>.`, { kinds: ["TypePredicate"] }],
    ["x as Int32Array\nx!", `Tell the checker a type; tell it <code>x</code> is not <code>null</code> or
      <code>undefined</code>. Neither is checked as the program runs.`, { kinds: ["AsExpression", "NonNullExpression"],
      line: (n) => ts.isAsExpression(n) && n.type.getText() !== "const" }],
    ["declare const Bun: {\n  readonly main: string;\n}", `A name the host provides, and its type, for the checker only:
      it makes no code.`, { kinds: ["DeclareKeyword"] }],
    ["(line: string) => void\nabstract new () => object", `The type of a function; of a class, which
      <code>instanceof</code> can test against.`, { kinds: ["FunctionType", "ConstructorType", "AbstractKeyword"] }],
    ["AsyncIterable<string>", "A generic type, given its type parameter: something <code>for await</code> can take strings from.",
      { kinds: [], line: (n) => ts.isTypeReferenceNode(n) && !!n.typeArguments }],
  ]],
];

const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export const JS_SHEET_CSS = `<style>
.manual table.js { border-collapse: collapse; width: 100%; margin: 0.2em 0 0.6em; }
.manual table.js td { padding: 0.25em 0.6em 0.25em 0; vertical-align: top; border-bottom: 0.4pt solid #ddd; }
.manual table.js td.ex { font: 8.2pt/1.3 Consolas, monospace; white-space: pre; width: 13.5em; padding-top: 5.6pt; }
.manual table.js td.ln { width: 4.2em; font-size: 8pt; color: #777; text-align: right; padding: 5.4pt 0 0; }
.manual table.js sup { line-height: 0; }
.manual table.js td.ln span.srcln { white-space: nowrap; }
.manual h3.js { margin: 0.8em 0 0.1em; }
</style>`;

// The sheet's groups as [{ title, rows: [{ example, meaning, line }] }], for the engine's lines.
export function jsFeatures(lines) {
  const sf = ts.createSourceFile("engine.ts", lines.join("\n"), ts.ScriptTarget.Latest, true);
  const nodes = [];
  const walk = (n) => { nodes.push(n); n.forEachChild(walk); };
  walk(sf);
  const kindOf = (name) => {
    if (typeof K[name] !== "number") throw new Error(`js-sheet: no syntax kind ${name}`);
    return K[name];
  };
  const is = (name) => (n) => n.kind === kindOf(name);
  const callee = (n) => ts.isPropertyAccessExpression(n.expression) && !/^[A-Z]|^(performance|console|process)$/.test(n.expression.expression.getText(sf))
    ? `.${n.expression.name.text}` : n.expression.getText(sf);
  const call = (...names) => (n) => ts.isCallExpression(n) && names.includes(callee(n));
  const made = (...names) => (n) => ts.isNewExpression(n) && names.includes(n.expression.getText(sf));
  const lineOf = (test, what) => {
    const node = nodes.find(test);
    if (!node) throw new Error(`js-sheet: the engine no longer uses ${what}`);
    return sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1;
  };
  const groups = GROUPS({ call, made, is }).map(([title, entries]) => ({
    title,
    rows: entries.map(([example, meaning, { kinds, line }]) => ({
      example, meaning,
      line: lineOf(line ?? ((n) => kinds.map(kindOf).includes(n.kind)), example.split("\n")[0]),
    })),
  }));
  const explained = new Set([...BASIC, ...GROUPS({ call, made, is }).flatMap(([, es]) => es.flatMap(([, , e]) => e.kinds))].map(kindOf));
  const unexplained = [...new Set(nodes.map((n) => n.kind))].filter((k) => !explained.has(k));
  if (unexplained.length) throw new Error(`js-sheet: no entry explains ${unexplained.map((k) => K[k]).join(", ")}`);
  return groups;
}

// The appendix's pages' HTML: JavaScript, then TypeScript.
export function jsSheetPages(lines) {
  const groups = jsFeatures(lines);
  const table = (g) => `<h3 class="js">${g.title}</h3><table class="js">${g.rows.map((r) =>
    `<tr><td class="ex">${esc(r.example)}</td><td>${r.meaning}</td><td class="ln"><span class="srcln">line ${r.line}</span></td></tr>`)
    .join("\n")}</table>`;
  const ts_ = groups.find((g) => g.title === "TypeScript");
  return [
    `${JS_SHEET_CSS}<h2>JavaScript</h2>
<p>Each feature the engine uses, once, with an example and the line where the code first uses it. The examples are
plain JavaScript; the TypeScript added to it comes after.</p>
${groups.filter((g) => g !== ts_).map(table).join("\n")}`,
    `${JS_SHEET_CSS}<h2>TypeScript</h2>
<p>TypeScript is JavaScript with types. The types are for the checker and the reader: Bun deletes them before it runs
the file, so a program means the same with them or without.</p>
${table({ ...ts_, title: "Types" })}`,
  ];
}
