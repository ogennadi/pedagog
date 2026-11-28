// Version stamp for the game page: index.html's %GUI_VERSION% and %ENGINE_VERSION% become the
// short Git SHA of the last commit to extra/web/ and to the engine source, with "-dirty" if
// either has uncommitted changes. Used by extra/tools/serve.js and extra/tools/build.js.
import { resolve, dirname, basename, relative } from "node:path";

const root = resolve(dirname(import.meta.path), "..", "..");
const git = (...args) => {
  const run = Bun.spawnSync(["git", ...args], { cwd: root });
  return run.success ? run.stdout.toString().trim() : null;
};

export function shortSha(path) {
  const file = relative(root, path);
  const sha = git("log", "-1", "--format=%h", "--", file);
  if (!sha) return "unknown";
  return git("status", "--porcelain", "--", file) ? `${sha}-dirty` : sha;
}

export function stampVersion(html, engine) {
  return html
    .replaceAll("%GUI_VERSION%", shortSha(resolve(root, "extra", "web")))
    .replaceAll("%ENGINE_VERSION%", `${basename(engine)} ${shortSha(engine)}`);
}
