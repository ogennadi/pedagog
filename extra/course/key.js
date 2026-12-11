// Builds the course's answer key, extra/course/key/step-NN.ts, and the
// starters, extra/course/starter/step-NN.ts, from
// engine-pencil.ts, the step manifest (steps.js) and the earlier versions
// of declarations (overrides/step-NN.ts).
//
//   bun extra/course/key.js           build the key and starters, then check
//   bun extra/course/key.js --check   check only: they are up to date
//   bun extra/course/key.js --accept  after reviewing overrides whose pencil
//                                     original changed, record them as reviewed
//   bun extra/course/key.js --ids     list pencil's declaration ids
//
// A declaration (top-level statement) is known by its id: its name, or
// its names joined by "," for `const a = 1, b = 2;`. Its text runs from
// the end of the statement before it, so it carries its leading comments.
// Step N's key is every declaration added at step N or earlier, in
// pencil's order, each as the latest override at or before step N, unless
// a later step up to N completes it (switches it to pencil's text).
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { resolve, dirname } from "node:path";
import ts from "typescript";
import { STEPS, TITLE } from "./steps.js";

const here = dirname(import.meta.path);
export const PENCIL = resolve(here, "..", "variants", "engine-pencil", "engine-pencil.ts");
const OVERRIDES = resolve(here, "overrides");
const KEY = resolve(here, "key");
const STARTER = resolve(here, "starter");
const LOCK = resolve(here, "overrides.lock.json");
const DOC = resolve(here, "..", "..", "docs", "course", "README.md");

const pad = (n) => String(n).padStart(2, "0");
export const keyPath = (step) => resolve(KEY, `step-${pad(step)}.ts`);
export const starterPath = (step) => resolve(STARTER, `step-${pad(step)}.ts`);
const sha = (text) => createHash("sha256").update(text).digest("hex").slice(0, 12);

function idOf(statement) {
  if (ts.isVariableStatement(statement))
    return statement.declarationList.declarations
      .flatMap((d) => ts.isIdentifier(d.name) ? [d.name.text]
        : d.name.elements.map((e) => e.name.text))
      .join(",");
  if (ts.isExpressionStatement(statement) && ts.isStringLiteral(statement.expression))
    return JSON.stringify(statement.expression.text);
  if (ts.isIfStatement(statement)) return "startup";
  if (statement.name) return statement.name.text;
  throw new Error(`unnamed statement: ${statement.getText().slice(0, 60)}`);
}

// The declarations of a file, in order: [{ id, text }], plus the text after the last.
function declarations(path) {
  const text = readFileSync(path, "utf8").replace(/\r\n/g, "\n");
  const file = ts.createSourceFile(path, text, ts.ScriptTarget.ES2022, true);
  const list = file.statements.map((s) => ({ id: idOf(s), text: text.slice(s.getFullStart(), s.getEnd()) }));
  const ids = new Set();
  for (const { id } of list) {
    if (ids.has(id)) throw new Error(`${path}: ${id} declared twice`);
    ids.add(id);
  }
  const tail = text.slice(file.statements.at(-1)?.getEnd() ?? 0);
  return { list, tail, text };
}

// overrides[step] = Map(id -> text), from overrides/step-NN.ts.
function loadOverrides() {
  const overrides = {};
  for (const name of readdirSync(OVERRIDES)) {
    const match = /^step-(\d+)\.ts$/.exec(name);
    if (!match) continue;
    const { list } = declarations(resolve(OVERRIDES, name));
    overrides[Number(match[1])] = new Map(list.map(({ id, text }) => [id, text]));
  }
  return overrides;
}

export function build() {
  const pencil = declarations(PENCIL);
  const overrides = loadOverrides();
  const problems = [];
  const addedAt = new Map(), completedAt = new Map();
  STEPS.forEach((step, i) => {
    if (step.n !== i + 1) problems.push(`step ${step.n} is listed ${i + 1}th`);
    for (const id of step.adds ?? []) {
      if (addedAt.has(id)) problems.push(`${id} added at steps ${addedAt.get(id)} and ${step.n}`);
      addedAt.set(id, step.n);
    }
    for (const id of step.completes ?? []) completedAt.set(id, step.n);
  });
  const pencilIds = new Set(pencil.list.map(({ id }) => id));
  for (const { id } of pencil.list)
    if (!addedAt.has(id)) problems.push(`pencil's ${id} is in no step: add it to a step's adds in steps.js`);
  for (const id of addedAt.keys())
    if (!pencilIds.has(id)) problems.push(`steps.js adds ${id}, which pencil no longer declares`);
  for (const [step, map] of Object.entries(overrides)) {
    for (const id of map.keys()) {
      if (!pencilIds.has(id)) problems.push(`overrides/step-${pad(step)}.ts: ${id} is not in pencil`);
      else if (addedAt.get(id) > step) problems.push(`overrides/step-${pad(step)}.ts: ${id} is not added until step ${addedAt.get(id)}`);
      else if (!completedAt.has(id)) problems.push(`${id} is overridden but no step completes it`);
      else if (completedAt.get(id) <= step) problems.push(`overrides/step-${pad(step)}.ts: ${id} was completed at step ${completedAt.get(id)}`);
    }
  }

  const texts = STEPS.map(({ n }) => pencil.list
    .filter(({ id }) => addedAt.get(id) <= n)
    .map(({ id, text }) => textAt(id, text, n))
    .join("") + (n === STEPS.length ? pencil.tail : "\n"));
  if (texts.at(-1) !== pencil.text) problems.push(`step ${STEPS.length} is not identical to engine-pencil.ts`);

  const starters = new Map();
  for (const { n, adds = [], fills } of STEPS) {
    if (!fills) continue;
    for (const id of fills)
      if (!adds.includes(id)) problems.push(`step ${n} fills ${id}, which it does not add`);
    starters.set(n, pencil.list
      .filter(({ id }) => addedAt.get(id) === n)
      .map(({ id, text }) => {
        const given = textAt(id, text, n);
        return fills.includes(id) ? stub(id, given) : given;
      })
      .join("") + "\n");
  }

  function textAt(id, text, n) {
    if ((completedAt.get(id) ?? Infinity) <= n) return text;
    for (let s = n; s >= addedAt.get(id); s--) {
      const override = overrides[s]?.get(id);
      if (override !== undefined) return override;
    }
    return text;
  }

  // Overrides derive from pencil's text: flag those whose original changed.
  const lock = existsSync(LOCK) ? JSON.parse(readFileSync(LOCK, "utf8")) : {};
  const current = {};
  const stale = new Set();
  for (const map of Object.values(overrides))
    for (const id of map.keys()) {
      const original = pencil.list.find((d) => d.id === id);
      if (!original) continue;
      current[id] = sha(original.text);
      if (lock[id] !== current[id]) stale.add(id);
    }
  return { texts, starters, problems, stale: [...stale], current };
}

// `text` (the declaration `id`) for the learner to fill in: a function's
// body throws, a const's value is undefined!.
function stub(id, text) {
  const file = ts.createSourceFile("stub.ts", text, ts.ScriptTarget.ES2022, true);
  const [statement] = file.statements;
  if (ts.isFunctionDeclaration(statement) && statement.body)
    return text.slice(0, statement.body.getStart()) +
      `{\n  throw new Error("TODO: ${id}");\n}` + text.slice(statement.body.getEnd());
  if (ts.isVariableStatement(statement) && statement.declarationList.declarations.length === 1) {
    const init = statement.declarationList.declarations[0].initializer;
    return text.slice(0, init.getStart()) + "undefined!; // TODO" +
      text.slice(init.getEnd()).replace(/^;/, "");
  }
  throw new Error(`cannot stub ${id}: not a function or a single const`);
}

function checkDoc() {
  if (!existsSync(DOC)) return [`${DOC} is missing`];
  const doc = readFileSync(DOC, "utf8");
  const problems = [];
  if (!doc.includes(`${TITLE} in ${STEPS.length} steps`))
    problems.push(`docs/course/README.md should say "${TITLE} in ${STEPS.length} steps"`);
  const headings = [...doc.matchAll(/^### Step (\d+)\. (.+)$/gm)].map((m) => [Number(m[1]), m[2].trim()]);
  STEPS.forEach(({ n, title }) => {
    const heading = headings.find(([h]) => h === n);
    if (!heading) problems.push(`docs/course/README.md has no "### Step ${n}. ${title}"`);
    else if (heading[1] !== title) problems.push(`step ${n} is "${heading[1]}" in the doc, "${title}" in steps.js`);
  });
  for (const [h] of headings)
    if (h > STEPS.length) problems.push(`docs/course/README.md has a step ${h}; steps.js ends at ${STEPS.length}`);
  return problems;
}

function overrideIdsByStep() {
  const overrides = loadOverrides();
  return (id) => Object.entries(overrides).filter(([, m]) => m.has(id)).map(([s]) => s);
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  if (args.includes("--ids")) {
    for (const { id } of declarations(PENCIL).list) console.log(id);
    process.exit(0);
  }
  const { texts, starters, problems, stale, current } = build();
  if (args.includes("--accept")) {
    writeFileSync(LOCK, JSON.stringify(current, null, 2) + "\n");
    console.log(`recorded ${Object.keys(current).length} overridden declarations as reviewed`);
  } else if (stale.length > 0) {
    const where = overrideIdsByStep();
    for (const id of stale)
      problems.push(`pencil's ${id} changed since its overrides were reviewed (steps ${where(id).join(", ")}): ` +
        "update them, then run with --accept");
  }
  let outdated = 0;
  const files = [...texts.map((text, i) => [keyPath(i + 1), text]),
    ...[...starters].map(([n, text]) => [starterPath(n), text])];
  mkdirSync(STARTER, { recursive: true });
  for (const [path, text] of files) {
    const old = existsSync(path) ? readFileSync(path, "utf8") : null;
    if (old === text) continue;
    outdated++;
    if (!args.includes("--check")) writeFileSync(path, text);
  }
  if (args.includes("--check") && outdated > 0)
    problems.push(`${outdated} key or starter files are out of date: run bun extra/course/key.js`);
  else if (outdated > 0) console.log(`wrote ${outdated} key or starter files`);
  for (const name of readdirSync(KEY))
    if (!/^step-(\d+)\.ts$/.test(name) || Number(name.slice(5, 7)) > STEPS.length)
      problems.push(`extra/course/key/${name} is not a step of the course: delete it`);
  for (const name of readdirSync(STARTER))
    if (!starters.has(Number(/^step-(\d+)\.ts$/.exec(name)?.[1])))
      problems.push(`extra/course/starter/${name} is not a step with fills: delete it`);
  problems.push(...checkDoc());
  for (const p of problems) console.error("course: " + p);
  process.exit(problems.length > 0 ? 1 : 0);
}
