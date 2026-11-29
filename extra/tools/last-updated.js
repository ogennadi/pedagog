// "Last updated" stamp for the game page: index.html's %LAST_UPDATED% becomes the date (YYYY-MM-DD)
// of the newest commit to extra/web/ or the engine source, or today's date if either has
// uncommitted changes. Used by extra/tools/serve.js and extra/tools/build.js.
import { resolve, dirname, relative } from "node:path";

const root = resolve(dirname(import.meta.path), "..", "..");
const git = (...args) => {
  const run = Bun.spawnSync(["git", ...args], { cwd: root });
  return run.success ? run.stdout.toString().trim() : null;
};
const today = () => new Date().toLocaleDateString("en-CA");

export function lastUpdated(paths) {
  const files = paths.map((path) => relative(root, path));
  if (git("status", "--porcelain", "--", ...files)) return today();
  return git("log", "-1", "--format=%cs", "--", ...files) || "unknown";
}

export function stampLastUpdated(html, engine) {
  return html.replaceAll("%LAST_UPDATED%", lastUpdated([resolve(root, "extra", "web"), engine]));
}