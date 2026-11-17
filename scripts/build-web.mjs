// Builds the web version (static site in out/) — see next.config.ts and src/lib/web/.
// Usage: npm run build:web   (BASE_PATH=/autre-chemin npm run build:web to publish elsewhere)
import { spawnSync } from "node:child_process";
import { writeFileSync } from "node:fs";

const env = {
  ...process.env,
  NEXT_PUBLIC_ATELIER_WEB: "1",
  NEXT_PUBLIC_BASE_PATH: process.env.BASE_PATH ?? "/atelier-roman",
  NEXT_DIST_DIR: "out",
};
const result = spawnSync("npx", ["next", "build"], { stdio: "inherit", env, shell: process.platform === "win32" });
if (result.status !== 0) process.exit(result.status ?? 1);
// GitHub Pages must serve folders starting with "_" (Next's _next/): disable Jekyll.
writeFileSync("out/.nojekyll", "");
