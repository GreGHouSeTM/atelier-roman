import { IS_WEB } from "@/lib/platform";

/**
 * Calls an Atelier Roman API route ("/api/…"). Every call to the API goes through this function:
 * the local app sends it to its server; the web version runs the same route code in the browser
 * (src/lib/web/router.ts), so screens never need to know which version they run in.
 */
export async function apiFetch(path: string, init: RequestInit = {}): Promise<Response> {
  if (!IS_WEB) return fetch(path, init);
  const { webFetch } = await import("@/lib/web/router");
  return webFetch(path, init);
}
