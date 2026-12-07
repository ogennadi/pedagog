// A slow figure's data, computed once per input: keyed by a hash of everything it depends on, and kept in
// $PEDAGOG_FIGURE_CACHE (a book's build-pdf.js sets it outside its scratch tree, which is deleted after each
// build). Without it, always computed.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { createHash } from "node:crypto";

export function cached(name, inputs, compute) {
  const dir = process.env.PEDAGOG_FIGURE_CACHE;
  const key = createHash("sha256").update(JSON.stringify(inputs)).digest("hex").slice(0, 16);
  const path = dir && resolve(dir, `${name}-${key}.json`);
  try {
    if (path) return JSON.parse(readFileSync(path, "utf8"));
  } catch { /* not cached yet */ }
  const value = compute();
  if (path) {
    mkdirSync(dir, { recursive: true });
    writeFileSync(path, JSON.stringify(value));
  }
  return value;
}
