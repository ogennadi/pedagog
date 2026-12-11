// Watch pedagog's own search() and think() work, call by call (see trace-core.js), on a chess position:
//   bun extra/variants/search-think/trace.js "4k2K/8/2p5/8/8/8/8/8 w - - 0 1"
//   bun extra/variants/search-think/trace.js "startpos moves e2e4 e7e5" --depth 1
//   bun extra/variants/search-think/trace.js examples
// The position: a FEN, or a UCI position ("startpos ...", "fen ..."). Options: --depth N (default 2), --think
// (iterative deepening through think(), not one search), --level L [--seed S] (a skill level 1-10; levels 3-9
// overlook some moves at random, seeded; default: sees every move), --step (one line per Enter, to predict each
// before you see it), --max-lines N (default 3000), --eval (no search: evaluate() on the position, piece by piece).
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createContext, runInContext, Script } from "node:vm";
import ts from "typescript";
import { engineLines, root } from "./common.js";

const KOTH = resolve(root, "extra", "variants", "engine-book", "variants", "king-of-the-hill.ts");
const DUCK = resolve(root, "extra", "variants", "engine-book", "variants", "duck.ts");

const strip = (text, fileName) => ts.transpileModule(text, {
  fileName, compilerOptions: { target: ts.ScriptTarget.ES2022, removeComments: true },
}).outputText;

// An engine (engine.ts's text) with King of the Hill and Duck loaded, then `extra` (plain JS run in the same
// scope): a function that evaluates an expression in it.
function load(engineText, extra = "") {
  const source = [strip(engineText, "engine.ts"), strip(readFileSync(KOTH, "utf8"), "king-of-the-hill.ts"),
    strip(readFileSync(DUCK, "utf8"), "duck.ts"), "addVariants([KING_OF_THE_HILL, DUCK]);", extra].join("\n");
  const script = new Script(source);
  const context = createContext({ performance: { now: () => 0 }, console: { log: () => {} } });
  script.runInContext(context);
  return (expression) => runInContext(expression, context);
}

// [FEN, options, what it shows]: small endgames, found by tracing thousands of random few-piece positions and
// keeping short traces that show each idea.
export const EXAMPLES = [
  ["4k2K/8/2p5/8/8/8/8/8 w - - 0 1", "",
    "Kings and a black pawn. White's best move, h8g7, is searched first; then Black's first reply to each other "
    + "king move refutes it, and the rest are cut off."],
  ["K2k4/8/5p2/8/8/8/8/8 w - - 0 1", "",
    "The first example mirrored: the same game, but the best move is generated second. Same answer, more calls: "
    + "move order is all alpha-beta's speed."],
  ["5k2/6pK/8/8/1p6/8/8/8 w - - 0 1", "--depth 3",
    "Three plies: the window flips sign and side at each ply. Cutoffs deep (under h7g6) and shallow (h7h8), and a "
    + "node where no move beats alpha."],
  ["7K/8/5k2/8/3p4/8/8/B7 w - - 0 1", "--think",
    "think(): depth 1 likes Bc3; depth 2 sees the pawn take the bishop, and plays Bb2."],
  ["7K/8/5k2/8/3p4/8/8/B7 w - - 0 1", "--level 3 --seed 32",
    "A level-3 player overlooks some moves (Step 4): here the pawn's capture d4c3, so it plays Bc3 and loses the "
    + "bishop."],
  ["8/8/8/8/8/2k5/2P5/2K5 w - - 0 1", "",
    "A king and pawn ending, small enough to check by hand: White has 2 moves, Black 4 replies to each."],
  ["6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1", "",
    "A back-rank mate in one, Ra8 (longer: 69 calls). A mate score is MATE minus the ply it happens at."],
];

export const LEGEND = [
  "How to read it. Each search() call is indented under its parent and shows the window alpha..beta it was given.",
  "In negamax every score is for the side to move, so a parent negates its child's score, and a child's window is",
  "the parent's flipped: -beta .. -max(alpha, best so far). \"returns\" lines say which Step returned and whether",
  "the score is exact or only a bound; the line after a child is the parent's Step 5: is it the best so far, does",
  "it beat alpha (keep its line), does it reach beta (cut off: the parent's opponent will avoid this position).",
];

export function options(argv) {
  const value = (flag, fallback) => {
    const at = argv.indexOf(flag);
    return at >= 0 ? Number(argv[at + 1]) : fallback;
  };
  return {
    spec: argv[0], depth: value("--depth", 0), useThink: argv.includes("--think"),
    level: value("--level", 0), seed: value("--seed", 0), maxLines: value("--max-lines", 3000),
    step: argv.includes("--step"), evaluate: argv.includes("--eval"),
  };
}

let evaluator;
// The engine with trace-core.js, loaded once; runs `code` there and returns its JSON result.
function inEngine(code) {
  evaluator ??= load(engineLines().join("\n"), readFileSync(resolve(import.meta.dir, "trace-core.js"), "utf8"));
  return JSON.parse(evaluator(`JSON.stringify(${code})`));
}

// evaluate() on `spec` taken apart (TRACE.evaluation in trace-core.js).
export const evaluation = (spec) => inEngine(`TRACE.evaluation(${JSON.stringify(spec)})`);

// The breakdown as printed by --eval.
export function evaluationText(e) {
  const pair = ([value, bonus]) => `${value} ${bonus < 0 ? "-" : "+"} ${Math.abs(bonus)}`.padEnd(14);
  const side = e.whiteToMove ? "White" : "Black";
  return [
    "evaluate(), piece by piece: value + square bonus, white minus black (Black's pieces count negative).",
    "  piece square  middlegame    endgame       phase",
    ...e.pieces.map((p) => `  ${p.name.padEnd(5)} ${p.square.padEnd(7)} ${pair(p.mg)}${pair(p.eg)}${p.phase}`
      + (p.mirror ? `     cancels ${p.white ? p.name.toLowerCase() : p.name.toUpperCase()}${p.mirror}` : "")),
    `  sums          mg ${String(e.mg).padEnd(11)}eg ${String(e.eg).padEnd(11)}${e.phase}`
      + (e.phase > e.phaseMax ? ` (capped at ${e.phaseMax})` : ""),
    `Blend: ${blendText(e, String, (x) => x.toFixed(2))}, for White.`,
    `${side} to move: evaluate() returns ${e.score}.`,
  ];
}

const gcd = (a, b) => b ? gcd(b, a % b) : a;

/* evaluate()'s blend, (mg * t + eg * (24 - t)) / 24, written the way that is easier by hand: eg + (mg - eg) * t/24,
   one multiplication, with t/24 in lowest terms. The same number, so it truncates the same. `num` and `dec` format
   whole and decimal numbers. */
export function blendText(e, num, dec) {
  const t = e.tapered, max = e.phaseMax;
  if (t === 0) return `phase 0, so the endgame sum alone: ${num(e.white)}`;
  if (t === max) return `phase ${max} or more, so the middlegame sum alone: ${num(e.white)}`;
  const g = gcd(t, max), diff = e.mg - e.eg, part = diff * t / max, exact = e.eg + part;
  if (Math.trunc(exact) !== e.white) throw new Error("blendText() disagrees with evaluate()");
  return `eg + (mg - eg) * ${t}/${max} = ${num(e.eg)} + (${num(diff)}) * ${t / g}/${max / g}`
    + ` = ${num(e.eg)} ${part < 0 ? "-" : "+"} ${dec(Math.abs(part))} = ${dec(exact)}, truncated toward 0: ${num(e.white)}`;
}

// A traced run (TRACE.run in trace-core.js) with its lines as printed, `text`, and the node counts, `tail`.
// Throws on a bad position.
export function traceRun(opts) {
  const traced = inEngine(`TRACE.run(${JSON.stringify(opts)})`);
  const count = (n) => `${n} node${n === 1 ? "" : "s"}`;
  return {
    ...traced,
    text: traced.lines.map(({ indent, text: t }) => "|  ".repeat(indent) + t),
    tail: traced.iterations.map(({ depth: d, nodes, minimax }) =>
      `Depth ${d}: search() visited ${count(nodes)}; a plain minimax would visit ${count(minimax)}.`),
  };
}

async function show(opts) {
  const { step, evaluate, ...runOpts } = opts;
  let traced;
  try {
    if (evaluate) {
      console.log(`Position ${runOpts.spec}.\n${evaluationText(evaluation(runOpts.spec)).join("\n")}`);
      return;
    }
    traced = traceRun(runOpts);
  } catch (error) {
    console.error(`error: ${error.message}`);
    process.exitCode = 1;
    return;
  }
  const { header, depth, text, tail } = traced;
  console.log(`${header}. Depth ${depth}.\n${LEGEND.join("\n")}\n`);
  if (!step) {
    console.log([...text, "", ...tail].join("\n"));
    return;
  }
  console.log("Step mode: predict the next line, then press Enter to see it (a Enter: show the rest, q Enter: quit).\n");
  // In a terminal the echoed Enter ends each line; piped input has no echo, so end it ourselves.
  const end = process.stdin.isTTY ? "" : "\n";
  const input = console[Symbol.asyncIterator]();
  for (let i = 0; i < text.length; i++) {
    process.stdout.write(text[i] + end);
    const { value, done } = await input.next();
    const answer = done ? "q" : value.trim().toLowerCase();
    if (answer === "q") {
      if (done) console.log();
      return;
    }
    if (answer === "a") {
      console.log(text.slice(i + 1).join("\n"));
      break;
    }
  }
  console.log(`\n${tail.join("\n")}`);
}

async function main(argv) {
  if (argv[0] === "examples" || !argv.length) {
    console.log("Examples (add --step to predict each line before you see it):\n");
    for (const [fen, extra, why] of EXAMPLES)
      console.log(`  bun extra/variants/search-think/trace.js "${fen}"${extra ? ` ${extra}` : ""}\n      ${why}\n`);
  } else if (argv[0].startsWith("--")) {
    console.log("usage: trace.js \"<FEN>\" | examples   [--depth N] [--think] [--level L --seed S] [--step] [--eval]");
    process.exitCode = 1;
  } else {
    await show(options(argv));
  }
}

if (import.meta.main) await main(process.argv.slice(2));
