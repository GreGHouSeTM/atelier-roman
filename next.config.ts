import type { NextConfig } from "next";

/**
 * Two builds from the same code:
 * - local app (default): a small server on the author's computer;
 * - web version (`npm run build:web`, NEXT_PUBLIC_ATELIER_WEB=1): a static site in out/, published on GitHub Pages,
 *   where everything runs in the browser (see src/lib/web/). Route files (*.ts) are left out of that build:
 *   their code runs in the browser through src/lib/web/router.ts.
 */
const web = process.env.NEXT_PUBLIC_ATELIER_WEB === "1";
const basePath = process.env.NEXT_PUBLIC_BASE_PATH || "";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  reactStrictMode: true,
  devIndicators: false,
  // Do not let `next dev` write an AGENTS.md file into the repository.
  agentRules: false,
  ...(web
    ? {
        output: "export" as const,
        // The static site is written in out/ (and never touches the local app's .next/).
        distDir: process.env.NEXT_DIST_DIR || "out",
        basePath: basePath || undefined,
        trailingSlash: true,
        images: { unoptimized: true },
        pageExtensions: ["tsx"],
      }
    : {}),
};

export default nextConfig;
