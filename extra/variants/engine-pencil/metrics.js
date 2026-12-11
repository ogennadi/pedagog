// Pencil's design metrics, for STABILITY.md: what a learner reads and
// copies. Run after any change to Pencil or the course:
//
//   bun extra/variants/engine-pencil/metrics.js
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import ts from "typescript";
import { STEPS } from "../../course/steps.js";

const here = import.meta.dir;
const root = resolve(here, "..", "..", "..");
const read = (path) => readFileSync(path, "utf8").replace(/\r\n/g, "\n");
const parse = (name, text) => ts.createSourceFile(name, text, ts.ScriptTarget.ES2022, true);
const lineCount = (text) => text.split("\n").length - 1;

const pencil = read(resolve(here, "engine-pencil.ts"));
const file = parse("engine-pencil.ts", pencil);
let constants = 0, numbers = 0;
for (const statement of file.statements)
  if (ts.isVariableStatement(statement) && statement.declarationList.flags & ts.NodeFlags.Const)
    constants += statement.declarationList.declarations
      .filter((d) => /^[A-Z][A-Z0-9_]*$/.test(d.name.getText())).length;
const walk = (node) => {
  if (ts.isNumericLiteral(node) && node.text !== "0" && node.text !== "1") numbers++;
  ts.forEachChild(node, walk);
};
walk(file);

const dir = resolve(root, "extra", "course", "overrides");
let overrideLines = 0, versions = 0;
const overrideFiles = readdirSync(dir);
for (const name of overrideFiles) {
  const text = read(resolve(dir, name));
  overrideLines += lineCount(text);
  versions += parse(name, text).statements.length;
}

const pencilLines = lineCount(pencil);
console.log(`pencil lines         ${pencilLines}`);
console.log(`declarations         ${file.statements.length}`);
console.log(`named constants      ${constants}`);
console.log(`numbers (not 0, 1)   ${numbers}`);
console.log(`course steps         ${STEPS.length}`);
console.log(`override files       ${overrideFiles.length}`);
console.log(`earlier versions     ${versions}`);
console.log(`override lines       ${overrideLines}`);
console.log(`learner lines        ${pencilLines + overrideLines}`);
