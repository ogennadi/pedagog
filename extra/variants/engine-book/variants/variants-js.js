// The variants engine as one script: engine.ts, then each variant file, with their types
// removed, then the call that adds the variants to UCI_Variant. Used by engine-variants.js (UCI)
// and perft.js.
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";

const here = dirname(import.meta.path);

// Each variant's file and the Rules it defines.
export const VARIANT_FILES = {
  "king-of-the-hill.ts": "KING_OF_THE_HILL",
  "three-check.ts": "THREE_CHECK",
  "antichess.ts": "ANTICHESS",
  "atomic.ts": "ATOMIC",
  "horde.ts": "HORDE",
  "racing-kings.ts": "RACING_KINGS",
  "crazyhouse.ts": "CRAZYHOUSE",
  "duck.ts": "DUCK",
};

export function variantsJs() {
  const transpiler = new Bun.Transpiler({ loader: "ts", trimUnusedImports: false });
  const files = [resolve(here, "..", "..", "engine-two-knob", "engine-two-knob.ts"),
    ...Object.keys(VARIANT_FILES).map((file) => resolve(here, file))];
  const sources = files.map((file) => transpiler.transformSync(readFileSync(file, "utf8")));
  return [...sources, `addVariants([${Object.values(VARIANT_FILES).join(", ")}]);`].join("\n");
}
