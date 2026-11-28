/**
 * Which version of Atelier Roman is running.
 * - Local app (default): a small server on this computer (Node.js), started by START-WINDOWS.bat.
 * - Web version (`npm run build:web`, NEXT_PUBLIC_ATELIER_WEB=1): a static site that does everything in the browser,
 *   for computers where nothing can be installed. See src/lib/web/.
 */
export const IS_WEB = process.env.NEXT_PUBLIC_ATELIER_WEB === "1";

/** Path prefix of the web version (e.g. "/atelier-roman" on GitHub Pages); "" for the local app. */
export const BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH || "";

/** A file of the public/ folder, with the site prefix (images, icons). */
export function publicPath(path: string): string {
  return `${BASE_PATH}${path}`;
}
