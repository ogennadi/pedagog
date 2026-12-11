// The call tree at the start of each section of the book, made from the code so it cannot go stale. The trees are
// not in engine.ts: build-pdf.js has print-engine.js add each to its section's banner (treeBlocks), so the
// book's line numbers are the file's.
//   bun extra/variants/engine-book/call-trees.js   print engine.ts with its trees
// A tree holds every function and method of its section. Its roots, in alphabetical order, are those nothing else
// in the section calls (a callee stays in the order it is first called);
// "<-" names their callers in other sections. A function already shown is listed again without its calls; recursion is marked (recursive).
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import ts from "typescript";

const HEADING = "   Calls within this section, in alphabetical order:";
const WIDTH = 80;

export function callTrees(text) {
  const lines = text.split(/\r?\n/);
  const FILE = "/engine.ts";
  const options = { target: ts.ScriptTarget.ES2022, lib: ["lib.es2022.d.ts"], noEmit: true };
  const host = ts.createCompilerHost(options);
  const fallback = host.getSourceFile;
  host.getSourceFile = (name, ...rest) => name === FILE
    ? ts.createSourceFile(FILE, text, ts.ScriptTarget.ES2022, true) : fallback.call(host, name, ...rest);
  const program = ts.createProgram([FILE], options, host);
  const checker = program.getTypeChecker();
  const source = program.getSourceFile(FILE);
  const lineOf = (node) => source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1;
  const sections = lines.flatMap((line, i) => {
    const m = /^ {3}(S\d)\s{2}/.exec(line);
    return m && lines[i - 1]?.startsWith("/* =====") ? [{ id: m[1], banner: i }] : [];
  });
  const sectionOf = (line) => [...sections].reverse().find((s) => s.banner < line).id;
  const ambient = (node) => (ts.getCombinedModifierFlags(node) & ts.ModifierFlags.Ambient) !== 0;

  // Every top-level function and every method, with the node of its body; the top-level code that runs when the
  // file loads (start-up: statements, and the initializers of top-level constants) counts as one more per section.
  const runs = source.statements.filter((st) => ts.isIfStatement(st) || (ts.isVariableStatement(st) && !ambient(st))
    || (ts.isExpressionStatement(st) && !ts.isStringLiteral(st.expression)));
  const startUps = Object.entries(Object.groupBy(runs, (st) => sectionOf(lineOf(st))))
    .map(([id, nodes]) => ({ key: `(start-up ${id})`, label: "start-up", nodes }));
  const isStartUp = (key) => key.startsWith("(start-up");
  const entities = [...source.statements.flatMap((st) => {
    if (ts.isFunctionDeclaration(st) && st.name) return [{ key: st.name.text, label: `${st.name.text}()`, nodes: [st] }];
    if (!ts.isClassDeclaration(st) || !st.name || ambient(st)) return [];
    const cls = st.name.text;
    return st.members.filter((m) => ts.isMethodDeclaration(m) || ts.isConstructorDeclaration(m)).map((m) =>
      ts.isConstructorDeclaration(m)
        ? { key: `${cls}.constructor`, label: `new ${cls}()`, nodes: [m] }
        : { key: `${cls}.${m.name.getText(source)}`, label: `${cls}.${m.name.getText(source)}()`, nodes: [m] });
  }), ...startUps]
    .map((e) => ({ ...e, line: lineOf(e.nodes[0]), section: sectionOf(lineOf(e.nodes[0])) }));
  const byKey = new Map(entities.map((e) => [e.key, e]));
  const byDeclaration = new Map(entities.filter((e) => !isStartUp(e.key)).map((e) => [e.nodes[0], e.key]));

  // The entity a name refers to, by the type checker, so a local `go` is not the function go().
  const target = (id) => {
    const symbol = ts.isShorthandPropertyAssignment(id.parent)
      ? checker.getShorthandAssignmentValueSymbol(id.parent) : checker.getSymbolAtLocation(id);
    const declaration = symbol?.declarations?.[0];
    if (!declaration) return undefined;
    if (ts.isClassDeclaration(declaration))
      return ts.isNewExpression(id.parent) && id.parent.expression === id ? `${declaration.name.text}.constructor` : undefined;
    // rules.evaluate(pos) calls whichever Rules the position has; in chess, the function of that name.
    if (ts.isMethodSignature(declaration) && ts.isInterfaceDeclaration(declaration.parent)
      && declaration.parent.name.text === "Rules") {
      const name = declaration.name.getText(source);
      return byKey.has(name) ? name : undefined;
    }
    return byDeclaration.get(declaration);
  };
  // What each entity calls or passes as a value, in order of first use.
  const calls = new Map(entities.map((e) => {
    const found = [];
    const visit = (node) => {
      if (ts.isIdentifier(node) && !(byDeclaration.has(node.parent) && node.parent.name === node)) {
        const key = target(node);
        if (key && byKey.has(key) && !found.includes(key)) found.push(key);
      }
      ts.forEachChild(node, visit);
    };
    e.nodes.forEach((n) => ts.forEachChild(n, visit));
    return [e.key, found];
  }));

  return sections.map(({ id, banner }) => {
    const own = entities.filter((e) => e.section === id);
    const inside = (key) => byKey.get(key)?.section === id;
    const callers = (key) => entities.filter((e) => e.key !== key && calls.get(e.key).includes(key));
    const roots = own.filter((e) => !callers(e.key).some((c) => c.section === id)
      && !(isStartUp(e.key) && !calls.get(e.key).some(inside)))
      .toSorted((a, b) => a.label.localeCompare(b.label, "en", { sensitivity: "base" }));
    const shown = new Set();
    const out = [];
    const draw = (key, prefix, branch, path) => {
      const e = byKey.get(key);
      const recursive = path.includes(key);
      const above = !recursive && shown.has(key);
      const note = recursive ? "  (recursive)" : "";
      out.push(`${prefix}${branch}${e.label}${note}`);
      if (recursive || above) return;
      shown.add(key);
      const kids = calls.get(key).filter(inside);
      const childPrefix = prefix + (branch === "" ? "" : branch === "`-- " ? "    " : "|   ");
      kids.forEach((k, i) => draw(k, childPrefix, i === kids.length - 1 ? "`-- " : "|-- ", [...path, key]));
    };
    const groups = roots.map((r) => {
      const start = out.length;
      draw(r.key, "", "", []);
      const outside = [...new Set(callers(r.key).filter((c) => c.section !== id).map((c) => `${c.label.replace(/^new /, "")}`))];
      if (outside.length) {
        // All callers, wrapped under the first after "<-" to keep within the width.
        const head = `${out[start]}  <- `;
        const indent = " ".repeat(head.length);
        const wrapped = outside.reduce((ls, name, i) => {
          const item = name + (i < outside.length - 1 ? "," : "");
          const last = ls[ls.length - 1];
          return last.length + 1 + item.length <= WIDTH - 5 || last === head
            ? [...ls.slice(0, -1), last === head ? last + item : `${last} ${item}`]
            : [...ls, indent + item];
        }, [head]);
        out.splice(start, 1, ...wrapped);
      }
      return out.slice(start);
    });
    // A blank line around each root that has callees, so the printed book can break a long tree between them.
    const tree = groups.flatMap((g, i) => i > 0 && (g.length > 1 || groups[i - 1].length > 1) ? ["", ...g] : g);
    return { id, banner, tree };
  });
}

// The trees as the lines that follow each section's title, by section id: { S1: ["", HEADING, "", ...], ... }.
export function treeBlocks(text) {
  return Object.fromEntries(callTrees(text).map(({ id, tree }) =>
    [id, tree.length === 0 ? [] : ["", HEADING, "", ...tree.map((l) => l && `     ${l}`)]]));
}

// The banner with its tree: "/* ====", "   Sn  TITLE", then the tree, then "*/".
export function withTrees(text) {
  const nl = text.includes("\r\n") ? "\r\n" : "\n";
  const lines = text.split(/\r?\n/);
  const blocks = treeBlocks(text);
  return [...callTrees(text)].reverse().reduce((ls, { id, banner }) => {
    const close = ls.findIndex((l, i) => i > banner && l.trim() === "*/");
    return [...ls.slice(0, banner + 1), ...blocks[id], ...ls.slice(close)];
  }, lines).join(nl);
}

if (import.meta.main)
  process.stdout.write(withTrees(readFileSync(resolve(dirname(import.meta.path), "..", "engine-two-knob", "engine-two-knob.ts"), "utf8")));
