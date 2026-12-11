// Shared by the course's step tests. Each step-NN.test.js tests the
// learner's engine (COURSE_ENGINE, default extra/course/work/engine.ts)
// as it should be after step COURSE_STEP or any later step: run.js
// runs the tests of steps 1..N, so earlier steps keep being checked.
// A test that only holds until a later step changes the behaviour is
// marked test.if(until(n)).
import { resolve } from "node:path";
import { createContext, runInContext } from "node:vm";
import { engineJs } from "../../tools/engine-js.js";

const ROOT = resolve(import.meta.dir, "..", "..", "..");
export const ENGINE = resolve(ROOT,
  process.env.COURSE_ENGINE ?? "extra/course/work/engine.ts");
export const STEP = Number(process.env.COURSE_STEP ?? 25);

/* Does the engine stand at step n or earlier? */
export const until = (n) => STEP <= n;

export const START =
  "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
export const KIWIPETE =
  "r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1";

let source;

/* A fresh copy of the engine in its own sandbox, with no Bun, a clock
   that only moves when told (clock(ms)), and console.log collected
   in `output`. */
export function engine() {
  source ??= engineJs(ENGINE);
  let time = 0;
  const output = [];
  const context = createContext({
    performance: { now: () => time },
    console: { log: (line) => output.push(String(line)) },
  });
  runInContext(source, context, { filename: ENGINE });
  const read = (expression) => runInContext(expression, context);
  return {
    output,
    read,
    run: read,
    // A value of the sandbox as plain JSON, for toEqual().
    json: (expression) => JSON.parse(read(`JSON.stringify(${expression})`)),
    clock: (ms) => { time = ms; },
    // Send UCI commands; the lines they printed.
    uci: (...lines) => {
      const from = output.length;
      for (const line of lines) context.Engine.uci(line);
      return output.slice(from);
    },
  };
}

/* The moves `expression` (a Move[] in the sandbox) as sorted UCI. */
export function ucis(e, expression, chess960 = false) {
  return e.json(`${expression}.map((m) => moveToUci(m, ${chess960}))`).sort();
}

/* Set the sandbox's `pos` to `fen` after the UCI `moves`. */
export function load(e, fen, ...moves) {
  e.run(`globalThis.pos = ${JSON.stringify(moves)}.reduce((p, s) =>
    makeLegalMove(p, legalMoves(p).find((m) => moveToUci(m, false) === s)),
    parseFen(${JSON.stringify(fen)}))`);
}

/* Parse the output of "go": its info lines and best move. */
export function searched(lines) {
  const infos = lines.filter((line) => line.startsWith("info depth"))
    .map((line) => {
      const field = (name) => line.match(new RegExp(` ${name} (\\S+)`))?.[1];
      const score = line.match(/ score (cp|mate) (-?\d+)/);
      return {
        depth: Number(field("depth")),
        nodes: Number(field("nodes")),
        time: Number(field("time")),
        score: score ? `${score[1]} ${score[2]}` : undefined,
        pv: (line.split(" pv ")[1] ?? "").split(" ").filter(Boolean),
      };
    });
  const best = lines.findLast((line) => line.startsWith("bestmove"));
  return { infos, last: infos.at(-1), bestmove: best?.split(" ")[1] };
}
