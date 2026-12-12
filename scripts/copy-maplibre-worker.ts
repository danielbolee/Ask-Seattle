// MapLibre 6 loads its tile worker from a separate file next to its own module, which Next's
// bundler doesn't emit. Copy the installed version into public/ so the map can load it.
// Runs automatically before `npm run dev` and `npm run build` (predev / prebuild).
import { copyFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";

const require = createRequire(import.meta.url);
const distDir = dirname(require.resolve("maplibre-gl/package.json"));
const from = join(distDir, "dist", "maplibre-gl-worker.mjs");
const to = join(process.cwd(), "public", "maplibre-gl-worker.mjs");
copyFileSync(from, to);
console.log(`Copied MapLibre worker to ${to}`);
