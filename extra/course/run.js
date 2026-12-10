// Run the course's tests.
//   bun extra/course/run.js N [engine.ts]   steps 1..N against your engine
//                                           (default extra/course/work/engine.ts)
//   bun extra/course/run.js --key [N]       the answer key: each step k (or
//                                           only N) against tests 1..k
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { STEPS } from "./steps.js";
import { keyPath } from "./key.js";

const HERE = import.meta.dir;
const LAST = STEPS.length;
const pad = (n) => String(n).padStart(2, "0");

/* Run the tests of steps 1..step against `engine`; did they pass? */
function runTests(step, engine, quiet) {
  const files = STEPS.slice(0, step)
    .map(({ n }) => resolve(HERE, "tests", `step-${pad(n)}.test.js`));
  const result = spawnSync("bun", ["test", "--timeout", "60000", ...files], {
    env: { ...process.env, COURSE_ENGINE: engine, COURSE_STEP: String(step) },
    stdio: quiet ? "pipe" : "inherit",
    encoding: "utf8",
  });
  if (quiet && result.status !== 0)
    process.stderr.write(result.stdout + result.stderr);
  return result.status === 0;
}

/* The step number in `text`, which must be 1..LAST. */
function stepNumber(text) {
  const n = Number(text);
  if (!Number.isInteger(n) || n < 1 || n > LAST) {
    console.error(`course: a step is 1 to ${LAST}, not "${text}"`);
    process.exit(2);
  }
  return n;
}

const args = process.argv.slice(2);
if (args[0] === "--key") {
  const steps = args[1] ? [stepNumber(args[1])] : STEPS.map(({ n }) => n);
  const failed = steps.filter((n) => {
    const ok = runTests(n, keyPath(n), true);
    console.log(`key step ${pad(n)}: ${ok ? "pass" : "FAIL"}`);
    return !ok;
  });
  process.exit(failed.length > 0 ? 1 : 0);
} else if (args[0] !== undefined) {
  const n = stepNumber(args[0]);
  const engine = resolve(args[1] ?? resolve(HERE, "work", "engine.ts"));
  if (!existsSync(engine)) {
    console.error(`course: no engine at ${engine}`);
    process.exit(2);
  }
  const { title } = STEPS[n - 1];
  console.log(`Steps 1-${n} (${title}) against ${engine}`);
  process.exit(runTests(n, engine, false) ? 0 : 1);
} else {
  console.log("usage: bun extra/course/run.js N [engine.ts] | --key [N]");
  process.exit(2);
}
