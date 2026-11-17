import { installWebAIRuntime } from "@/lib/web/ai-runtime";

/**
 * The web version has no server: this table runs the code of each API route in the browser.
 * AI routes are the very same modules as on the local app; the few routes that depend on the computer
 * (backups, settings, updates, connection test) have a browser twin in src/lib/web/.
 */

type Handler = (request: Request) => Response | Promise<Response>;
type RouteModule = Partial<Record<"GET" | "POST" | "DELETE", Handler>>;

const ROUTES: Record<string, () => Promise<RouteModule>> = {
  "/api/ai/analyze-project": () => import("@/app/api/ai/analyze-project/route"),
  "/api/ai/chat": () => import("@/app/api/ai/chat/route"),
  "/api/ai/check-coherence": () => import("@/app/api/ai/check-coherence/route"),
  "/api/ai/generate-character": () => import("@/app/api/ai/generate-character/route"),
  "/api/ai/generate-location": () => import("@/app/api/ai/generate-location/route"),
  "/api/ai/generate-outline": () => import("@/app/api/ai/generate-outline/route"),
  "/api/ai/generate-setup": () => import("@/app/api/ai/generate-setup/route"),
  "/api/ai/plan-scenes": () => import("@/app/api/ai/plan-scenes/route"),
  "/api/ai/propose-editorial-fix": () => import("@/app/api/ai/propose-editorial-fix/route"),
  "/api/ai/publish-blurb": () => import("@/app/api/ai/publish-blurb/route"),
  "/api/ai/review-chapter": () => import("@/app/api/ai/review-chapter/route"),
  "/api/ai/review-propose-fix": () => import("@/app/api/ai/review-propose-fix/route"),
  "/api/ai/rewrite-annotations": () => import("@/app/api/ai/rewrite-annotations/route"),
  "/api/ai/rewrite-chapter-scene": () => import("@/app/api/ai/rewrite-chapter-scene/route"),
  "/api/ai/suggest-entity-field": () => import("@/app/api/ai/suggest-entity-field/route"),
  "/api/ai/suggest-field": () => import("@/app/api/ai/suggest-field/route"),
  "/api/ai/suggest-narrative-field": () => import("@/app/api/ai/suggest-narrative-field/route"),
  "/api/ai/summarize-scene": () => import("@/app/api/ai/summarize-scene/route"),
  "/api/ai/translate-text": () => import("@/app/api/ai/translate-text/route"),
  "/api/ai/write-scene": () => import("@/app/api/ai/write-scene/route"),
  "/api/ai/status": () => import("@/lib/web/status-route"),
  "/api/settings/ai": () => import("@/lib/web/settings-route"),
  "/api/backup": () => import("@/lib/web/backup-route"),
  "/api/update/check": () => import("@/lib/web/update-route"),
  "/api/update/config": () => import("@/lib/web/update-route"),
  "/api/update/install": () => import("@/lib/web/update-route"),
};

export async function webFetch(path: string, init: RequestInit = {}): Promise<Response> {
  installWebAIRuntime();
  const url = new URL(path, window.location.origin);
  const load = ROUTES[url.pathname];
  if (!load) return Response.json({ error: "NOT_FOUND" }, { status: 404 });
  const method = ((init.method || "GET").toUpperCase()) as keyof RouteModule;
  const handler = (await load())[method];
  if (!handler) return Response.json({ error: "METHOD_NOT_ALLOWED" }, { status: 405 });
  const request = new Request(url, { ...init, method });
  const signal = init.signal;
  if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
  const response = await handler(request);
  if (!signal || !response.body) return response;
  // Like a real network response: reading the body fails with AbortError once the caller cancels.
  const reader = response.body.getReader();
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      signal.addEventListener("abort", () => {
        void reader.cancel().catch(() => undefined);
        try { controller.error(new DOMException("Aborted", "AbortError")); } catch { /* already closed */ }
      }, { once: true });
    },
    async pull(controller) {
      try {
        const { done, value } = await reader.read();
        if (done) controller.close();
        else controller.enqueue(value);
      } catch (error) {
        try { controller.error(error); } catch { /* already errored */ }
      }
    },
  });
  return new Response(body, { status: response.status, headers: response.headers });
}
