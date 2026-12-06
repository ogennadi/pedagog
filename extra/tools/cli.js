// Command-line conventions shared by the engine tools (match.js, tune.js, elo.js, uci-diff.js):
//   -h / --help prints the tool's help and exits 0;
//   a usage mistake prints one line and a pointer to --help, and exits 2;
//   any other failure prints its message (no stack trace) and exits 1;
//   matches play PEDAGOG_CONCURRENCY games at once, else half the logical cores.
import { availableParallelism } from "node:os";
import { resolve } from "node:path";

export const toolsDir = import.meta.dir;
export const repoRoot = resolve(toolsDir, "..", "..");

export function defaultConcurrency() {
  return Number(process.env.PEDAGOG_CONCURRENCY ?? Math.max(1, Math.floor(availableParallelism() / 2)));
}

/* An error that is the caller's mistake: exit status 2. */
export function usageError(message) {
  return Object.assign(new Error(message), { exitCode: 2 });
}

/* Report thrown errors as described above. Call once, first thing, in a tool run from the command line. */
export function exitOnError(tool) {
  const report = (error) => {
    const message = error instanceof Error ? error.message : String(error);
    const code = error?.exitCode ?? 1;
    console.error(code === 2 ? `${tool}: ${message}\nRun 'bun extra/tools/${tool} --help' for usage.` : `${tool}: ${message}`);
    process.exit(code);
  };
  process.on("uncaughtException", report);
  process.on("unhandledRejection", report);
}

/* A command line as { help, values, lists, positional }. `valued` options take one value, `flags` none,
   `repeated` a value each time (collected in lists). -h means --help. Any other unknown option is a usage
   error; a word that doesn't start with "-" (or is a negative number) is positional. */
export function parseCli(argv, { valued = [], flags = [], repeated = [] } = {}) {
  const step = (acc, arg) => {
    if (acc.pending) {
      if (arg.startsWith("--")) throw usageError(`missing value for ${acc.pending}`);
      const name = acc.pending;
      return repeated.includes(name)
        ? { ...acc, pending: null, lists: { ...acc.lists, [name]: [...acc.lists[name], arg] } }
        : { ...acc, pending: null, values: { ...acc.values, [name]: arg } };
    }
    const option = arg === "-h" ? "--help" : arg;
    if (option === "--help" || flags.includes(option)) return { ...acc, values: { ...acc.values, [option]: true } };
    if (valued.includes(option) || repeated.includes(option)) return { ...acc, pending: option };
    if (option.startsWith("-") && !/^-\d/.test(option)) throw usageError(`unknown option: ${option}`);
    return { ...acc, positional: [...acc.positional, arg] };
  };
  const start = { pending: null, values: {}, lists: Object.fromEntries(repeated.map((name) => [name, []])), positional: [] };
  const { pending, values, lists, positional } = argv.reduce(step, start);
  if (pending) throw usageError(`missing value for ${pending}`);
  return { help: values["--help"] === true, values, lists, positional };
}
