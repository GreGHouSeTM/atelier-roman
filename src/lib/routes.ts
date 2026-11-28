import { IS_WEB } from "@/lib/platform";

/**
 * Addresses of the screens of a novel.
 *
 * The local app uses /projects/<id>/write. A static site cannot have one page per novel, so the web version
 * serves a single set of pages under /projects/_/… and carries the novel in the query: /projects/_/write?p=<id>.
 * Screens keep writing /projects/<id>/… everywhere: AppLink and useAppRouter convert at the last moment.
 */

export const WEB_PROJECT_SLUG = "_";

const PROJECT_PATH = /^\/projects\/([^/?#]+)(\/[^?#]*)?(\?[^#]*)?(#.*)?$/;

/** "/projects/abc/write?scene=1" → "/projects/_/write?p=abc&scene=1" in the web version; unchanged otherwise. */
export function appHref(href: string): string {
  if (!IS_WEB) return href;
  const match = PROJECT_PATH.exec(href);
  if (!match || match[1] === "new" || match[1] === WEB_PROJECT_SLUG) return href;
  const [, id, rest = "", query = "", hash = ""] = match;
  const params = new URLSearchParams(query.slice(1));
  params.delete("p");
  const tail = params.toString();
  return `/projects/${WEB_PROJECT_SLUG}${rest}?p=${encodeURIComponent(id)}${tail ? `&${tail}` : ""}${hash}`;
}

/**
 * The path of the current page as the screens think of it (/projects/<id>/write), whatever the version.
 * `pathname` comes from usePathname(); `search` from window.location.search.
 */
export function logicalPath(pathname: string, search: string): string {
  if (!IS_WEB) return pathname;
  const match = /^\/projects\/_(\/.*)?$/.exec(pathname.replace(/\/$/, ""));
  if (!match) return pathname.replace(/(.)\/$/, "$1");
  const id = new URLSearchParams(search).get("p") || "";
  return `/projects/${id}${match[1] || ""}`;
}
