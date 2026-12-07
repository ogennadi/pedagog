// Pedagog with chess variants, for a UCI GUI: `bun engine-variants.js`. It speaks UCI like
// engine-book.ts, plus "setoption name UCI_Variant value <name>" for the games in
// variants-js.js. The engine's start-up runs this file again as its search worker.
import { variantsJs } from "./variants-js.js";

(0, eval)(variantsJs());
