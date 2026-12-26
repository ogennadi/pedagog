// Reproducible match runner for cutechess-cli. See README.md for setup and examples.
import { createHash } from "node:crypto";
import { createReadStream, existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { availableParallelism } from "node:os";
import { isAbsolute, join, resolve } from "node:path";
import { defaultConcurrency, exitOnError, parseCli, repoRoot as root, toolsDir as here, usageError } from "./cli.js";

exitOnError("match.js");
const defaultEngine = resolve(root, "engine.ts");
const defaultBook = resolve(here, "8moves_v3.epd");
const help = `Usage: bun extra/tools/match.js <A> <B> <even-games> [options]

Players: L1..L10 (Pedagog, aggressive style), R1..R10 (Pedagog, plain reference style,
         Aggressive=false), L10@<depth>, prev:L1..L10, maia-1100|maia-1500|maia-1900,
         gaia1..gaia20 (Gaia at that Skill Level, Skill Seed 1, no book),
         sf<elo> (Stockfish with UCI_LimitStrength and UCI_Elo=<elo>, at the depth its Skill picks at)
Options:
  --engine PATH             Current Pedagog source (default: PEDAGOG_ENGINE or repo engine)
  --previous-engine PATH    Source for prev:<level> (default: PEDAGOG_PREVIOUS_ENGINE)
  --option NAME=VALUE       UCI option for current-engine Pedagog players (repeatable)
  --skill-seeds A,B         Skill_Seed for the first and the second player, if Pedagog (e.g. 1,49):
                            two levels with one seed share their blind spots, which widens their gap
  --time SECONDS            Fixed per-move time for Pedagog (cutechess st=N)
  --seed INTEGER            cutechess opening RNG seed (default: 1)
  --book none|FILE          none: start every game from the initial position; FILE: an EPD
                            book played in order (default: the 8-move book, in random order)
  --variant standard|960    960: Chess960 (cutechess fischerandom); needs --book FILE of 960 starts
  --concurrency N           Parallel games (default: half the logical cores)
  --tag NAME                Output basename (must be new unless --force)
  --out DIR                 Output directory (default: extra/tools/out)
  --force                   Replace only this run's PGN and metadata files
  --help                    Show this help

Environment: CUTECHESS_CLI, LC0, MAIA_DIR, GAIA, STOCKFISH, PEDAGOG_ENGINE,
PEDAGOG_PREVIOUS_ENGINE, PEDAGOG_OUTPUT_DIR, PEDAGOG_CONCURRENCY.`;

const cli = parseCli(process.argv.slice(2), {
  valued: ["--engine", "--previous-engine", "--skill-seeds", "--time", "--seed", "--book", "--variant", "--concurrency", "--tag", "--out"],
  flags: ["--force"],
  repeated: ["--option"],
});
if (cli.help) {
  console.log(help);
  process.exit(0);
}
const values = new Map(Object.entries(cli.values));
const positional = cli.positional;
const force = cli.values["--force"] === true;
const engineOptions = cli.lists["--option"];
if (engineOptions.some((value) => !/^[^=]+=.*$/.test(value))) throw usageError("--option expects NAME=VALUE");

const skillSeedsValue = values.get("--skill-seeds");
const skillSeeds = skillSeedsValue === undefined ? [] : skillSeedsValue.split(",").map(Number);
if (skillSeedsValue !== undefined && (skillSeeds.length !== 2 || !skillSeeds.every((n) => Number.isSafeInteger(n) && n >= 1))) {
  throw usageError("--skill-seeds expects two positive integers, A,B");
}

const [a, b, gamesArg] = positional;
if (!a || !b || !gamesArg || positional.length !== 3) throw usageError("expected two players and an even game count");
const games = Number(gamesArg);
if (!Number.isSafeInteger(games) || games < 2 || games % 2 !== 0) throw usageError("game count must be a positive even integer");
const seed = Number(values.get("--seed") ?? 1);
if (!Number.isSafeInteger(seed) || seed < 0) throw usageError("--seed must be a non-negative integer");
const bookValue = values.get("--book");
const useBook = bookValue !== "none";
const book = bookValue === undefined ? defaultBook : resolve(bookValue);
const bookOrder = bookValue === undefined ? "random" : "sequential";
const variant = values.get("--variant") ?? "standard";
if (!["standard", "960"].includes(variant)) throw usageError("--variant must be standard or 960");
if (variant === "960" && (bookValue === undefined || !useBook)) throw usageError("--variant 960 needs --book FILE of Chess960 starts");
const concurrency = Number(values.get("--concurrency") ?? defaultConcurrency());
if (!Number.isSafeInteger(concurrency) || concurrency < 1) throw usageError("--concurrency must be a positive integer");
const fixedTime = values.get("--time") === undefined ? undefined : Number(values.get("--time"));
if (fixedTime !== undefined && (!Number.isFinite(fixedTime) || fixedTime <= 0)) throw usageError("--time must be a positive number of seconds");

const enginePath = resolve(values.get("--engine") ?? process.env.PEDAGOG_ENGINE ?? defaultEngine);
const previousEngineValue = values.get("--previous-engine") ?? process.env.PEDAGOG_PREVIOUS_ENGINE;
const previousEnginePath = previousEngineValue ? resolve(previousEngineValue) : undefined;
const maiaDir = resolve(process.env.MAIA_DIR ?? join(here, "models"));
const lc0 = process.env.LC0 ?? "lc0";
const cutechessSetting = process.env.CUTECHESS_CLI ?? "cutechess-cli";
function executablePath(command) {
  const path = isAbsolute(command) || command.includes("/") || command.includes("\\")
    ? resolve(command)
    : Bun.which(command);
  return path && existsSync(path) ? path : undefined;
}
const cutechess = executablePath(cutechessSetting);
if (!cutechess) throw new Error(`cutechess-cli not found: ${cutechessSetting} (set CUTECHESS_CLI or add it to PATH)`);
const tag = (values.get("--tag") ?? `${a}-vs-${b}`).replace(/[:,]/g, "-");
if (!/^[A-Za-z0-9_.-]+$/.test(tag)) throw usageError("--tag may contain only letters, numbers, dots, underscores, and hyphens");
const outDir = resolve(values.get("--out") ?? process.env.PEDAGOG_OUTPUT_DIR ?? join(here, "out"));
const pgn = resolve(outDir, `${tag}.pgn`);
const metadataPath = resolve(outDir, `${tag}.json`);
const outputExists = existsSync(pgn) || existsSync(metadataPath);
if (outputExists && !force) throw new Error(`refusing to overwrite ${tag}; choose a new --tag or pass --force`);
if (!existsSync(enginePath)) throw new Error(`Pedagog engine not found: ${enginePath}`);
if (useBook && !existsSync(book)) throw new Error(`opening book not found: ${book}`);

const players = [];
const usedArtifacts = new Map();
usedArtifacts.set(cutechess, { kind: "cutechess-cli executable", path: cutechess });
usedArtifacts.set(process.execPath, { kind: "Bun runtime", path: process.execPath });
function engineArgs(spec, side) {
  const previous = spec.startsWith("prev:");
  const playerSpec = previous ? spec.slice(5) : spec;
  const levelMatch = /^([LR])(\d+)(?:@(\d+))?$/.exec(playerSpec);
  if (levelMatch) {
    const plain = levelMatch[1] === "R";
    const level = Number(levelMatch[2]);
    const depth = levelMatch[3] === undefined ? undefined : Number(levelMatch[3]);
    if (level < 1 || level > 10 || (depth !== undefined && (!Number.isSafeInteger(depth) || depth < 1))) {
      throw new Error(`invalid Pedagog level or depth: ${spec}`);
    }
    if (previous && !previousEnginePath) throw new Error("prev:<level> requires --previous-engine or PEDAGOG_PREVIOUS_ENGINE");
    const source = previous ? previousEnginePath : enginePath;
    if (!existsSync(source)) throw new Error(`Pedagog engine not found: ${source}`);
    if (fixedTime !== undefined && depth !== undefined) throw new Error("--time cannot be combined with a fixed-depth player such as L10@6");
    const name = `${previous ? "prev-" : ""}${playerSpec}`;
    usedArtifacts.set(source, { kind: "Pedagog source", path: source });
    const limit = depth !== undefined ? ["tc=inf", `depth=${depth}`]
      : fixedTime !== undefined ? [`st=${fixedTime}`]
        : ["tc=inf"]; // every level is depth-limited
    const style = plain ? ["option.Aggressive=false"] : [];
    const extra = previous ? [] : engineOptions.map((option) => `option.${option}`);
    if (skillSeeds.length) extra.push(`option.Skill_Seed=${skillSeeds[side]}`);
    return ["-engine", `name=${name}`, `cmd=${process.execPath}`, `arg=${source}`, "proto=uci", ...limit,
      `option.Skill_Level=${level}`, ...style, ...extra];
  }
  if (/^maia-(1100|1500|1900)$/.test(spec)) {
    const weights = resolve(maiaDir, `${spec}.pb.gz`);
    if (!existsSync(weights)) throw new Error(`Maia weights not found: ${weights} (set MAIA_DIR)`);
    const lc0Executable = executablePath(lc0);
    if (!lc0Executable) throw new Error(`lc0 not found: ${lc0} (set LC0 or add it to PATH)`);
    usedArtifacts.set(lc0Executable, { kind: "Lc0 executable", path: lc0Executable });
    usedArtifacts.set(weights, { kind: "Maia network weights", path: weights });
    return ["-engine", `name=${spec}`, `cmd=${lc0Executable}`, `arg=--weights=${weights}`, "arg=--backend=blas",
      "proto=uci", "tc=inf", "nodes=1", "option.Threads=1"];
  }
  const gaiaMatch = /^gaia(\d+)$/.exec(spec);
  if (gaiaMatch) {
    const level = Number(gaiaMatch[1]);
    if (level < 1 || level > 20) throw new Error(`invalid Gaia skill level: ${spec}`);
    const gaia = executablePath(process.env.GAIA ?? "gaiachess");
    if (!gaia) throw new Error("Gaia not found (set GAIA or add gaiachess to PATH)");
    usedArtifacts.set(gaia, { kind: "Gaia executable", path: gaia });
    // A Skill Level below 20 caps Gaia's own depth, so tc=inf ("go infinite") still ends.
    return ["-engine", `name=${spec}`, `cmd=${gaia}`, "proto=uci", "tc=inf",
      `option.Skill Level=${level}`, "option.Skill Seed=1", "option.OwnBook=false",
      "option.Ponder=false", "option.Threads=1"];
  }
  const stockfishMatch = /^sf(\d+)$/.exec(spec);
  if (stockfishMatch) {
    const elo = Number(stockfishMatch[1]);
    if (elo < 1320 || elo > 3190) throw new Error(`Stockfish UCI_Elo must be 1320..3190: ${spec}`);
    const stockfish = executablePath(process.env.STOCKFISH ?? "stockfish");
    if (!stockfish) throw new Error("Stockfish not found (set STOCKFISH or add it to PATH)");
    usedArtifacts.set(stockfish, { kind: "Stockfish executable", path: stockfish });
    // Stockfish's Skill picks its move when iterative deepening reaches depth 1 + int(level)
    // (search.h, Skill), so searching exactly that deep plays the same moves as any longer
    // search, without a clock to lose on when the machine is busy.
    const e = (elo - 1320) / (3190 - 1320);
    const level = Math.min(19, Math.max(0, (((37.2473 * e - 40.8525) * e + 22.2943) * e - 0.311438)));
    return ["-engine", `name=${spec}`, `cmd=${stockfish}`, "proto=uci", "tc=inf", `depth=${1 + Math.trunc(level)}`,
      "option.UCI_LimitStrength=true", `option.UCI_Elo=${elo}`, "option.Threads=1", "option.Hash=16"];
  }
  throw new Error(`unknown player spec: ${spec}`);
}

players.push(...engineArgs(a, 0), ...engineArgs(b, 1));
mkdirSync(outDir, { recursive: true });
if (outputExists) {
  if (existsSync(pgn)) rmSync(pgn);
  if (existsSync(metadataPath)) rmSync(metadataPath);
}
const cmd = [cutechess, ...players,
  "-each", "timemargin=200",
  ...(variant === "960" ? ["-variant", "fischerandom"] : []),
  ...(useBook ? ["-openings", `file=${book}`, "format=epd", `order=${bookOrder}`, "plies=16", "-repeat"] : []),
  "-games", "2", "-rounds", String(games / 2), "-concurrency", String(concurrency), "-srand", String(seed),
  "-draw", "movenumber=40", "movecount=8", "score=10",
  "-resign", "movecount=3", "score=600", "twosided=true",
  "-maxmoves", "250", "-recover", "-ratinginterval", "0", "-pgnout", pgn];

// Keep Windows from sleeping mid-match; the OS drops the request when this process exits.
if (process.platform === "win32") {
  const { dlopen, FFIType } = await import("bun:ffi");
  const ES_CONTINUOUS = 0x80000000, ES_SYSTEM_REQUIRED = 0x00000001;
  dlopen("kernel32.dll", { SetThreadExecutionState: { args: [FFIType.u32], returns: FFIType.u32 } })
    .symbols.SetThreadExecutionState((ES_CONTINUOUS | ES_SYSTEM_REQUIRED) >>> 0);
}

const started = Date.now();
const proc = Bun.spawn(cmd, { stdout: "pipe", stderr: "pipe" });
const [text, err] = await Promise.all([new Response(proc.stdout).text(), new Response(proc.stderr).text()]);
const exitCode = await proc.exited;
const score = [...text.matchAll(/Score of (\S+) vs (\S+): (\d+) - (\d+) - (\d+)/g)].pop();
if (exitCode !== 0 || !score) {
  console.error(text);
  console.error(err);
  throw new Error(`cutechess failed (exit ${exitCode})${score ? "" : " or did not report a match score"}`);
}

async function sha256(path) {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  return hash.digest("hex");
}
const artifacts = await Promise.all([...usedArtifacts.values()].map(async (artifact) => ({
  ...artifact, sha256: await sha256(artifact.path),
})));
const git = Bun.spawnSync(["git", "rev-parse", "HEAD"], { cwd: root });
const revision = git.exitCode === 0 ? git.stdout.toString().trim() : null;
const status = Bun.spawnSync(["git", "status", "--porcelain"], { cwd: root });
const metadata = {
  schema: 1,
  invocation: process.argv,
  command: cmd,
  players: [a, b],
  result: {
    firstPlayer: score[1], secondPlayer: score[2],
    // cutechess reports "Score of A vs B: wins - losses - draws", from A's side.
    firstWins: Number(score[3]), secondWins: Number(score[4]), draws: Number(score[5]),
    eloDifference: /Elo difference: (\S+) \+\/- (\S+)/.exec(text)?.slice(1) ?? null,
  },
  seed,
  variant,
  openingBook: useBook ? { path: book, sha256: await sha256(book) } : null,
  artifacts,
  git: { revision, dirty: status.exitCode !== 0 || status.stdout.toString().trim().length > 0 },
  runtime: { bun: Bun.version, platform: process.platform, architecture: process.arch, hardwareConcurrency: availableParallelism() },
  configuration: { games, concurrency, fixedMoveTimeSeconds: fixedTime ?? null, engineOptions,
    ...(skillSeeds.length ? { skillSeeds } : {}) },
  durationSeconds: Math.round((Date.now() - started) / 1000),
};
writeFileSync(metadataPath, JSON.stringify(metadata, null, 2) + "\n", { flag: "wx" });
const elo = metadata.result.eloDifference;
console.log(`${tag}\t${score[1]} ${score[3]}-${score[4]}-${score[5]} ${score[2]}\tElo ${elo ? `${elo[0]} +/- ${elo[1]}` : "?"}\t${metadata.durationSeconds}s`);
console.log(`PGN: ${pgn}\nMetadata: ${metadataPath}`);
