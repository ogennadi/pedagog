// Assemble the deployable web app in dist/:  bun extra/tools/build.js  (or: bun run build)
// dist/ is the site root: the contents of extra/web/ plus engine.js (engine.ts without its types), the
// style variants as engines/<name>.js, and the licence files beside index.html, the same layout
// extra/tools/serve.js serves (index.html gets its "last updated" date; see last-updated.js). dist/ is
// generated and ignored by Git.
import { resolve, dirname, basename } from "node:path";
import { cpSync, rmSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { engineJs, engineTs, ENGINE_SOURCES } from "./engine-js.js";
import { stampLastUpdated } from "./last-updated.js";

const root = resolve(dirname(Bun.main), "..", "..");
const dist = resolve(root, "dist");
rmSync(dist, { recursive: true, force: true });
mkdirSync(dist);
cpSync(resolve(root, "extra", "web"), dist, { recursive: true });
const index = resolve(dist, "index.html");
writeFileSync(index, stampLastUpdated(readFileSync(index, "utf8"), engineTs));
writeFileSync(resolve(dist, "engine.js"), engineJs());
mkdirSync(resolve(dist, "engines"), { recursive: true });
for (const [site, source] of Object.entries(ENGINE_SOURCES)) writeFileSync(resolve(dist, site), engineJs(source));
for (const file of ["LICENSE", "docs/THIRD_PARTY_NOTICES.md"]) cpSync(resolve(root, file), resolve(dist, basename(file)));
console.log(`wrote ${dist} (${readdirSync(dist).length} entries); deploy its contents as the site root`);
