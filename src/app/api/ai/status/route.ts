import { testAIProviders } from "@/lib/ai/provider";
import { assertLocalRequest } from "@/lib/updater";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store, max-age=0" };

/** Connection tests make a real, quota-consuming API call. By default tests all providers; clients may request one. */
export async function POST(request: Request) {
  try {
    assertLocalRequest(request);
  } catch {
    return Response.json({ error: "LOCAL_ONLY" }, { status: 403, headers: NO_STORE });
  }
  let selected: Parameters<typeof testAIProviders>[0];
  try {
    const body = await request.json().catch(() => ({})) as { provider?: string };
    const names = ["Gemini", "Groq", "Mistral", "OpenRouter", "NVIDIA NIM"] as const;
    selected = typeof body.provider === "string" && names.includes(body.provider as typeof names[number]) ? [body.provider as typeof names[number]] : undefined;
  } catch {
    selected = undefined;
  }
  try {
    const providers = await testAIProviders(selected);
    return Response.json({ providers, checkedAt: new Date().toISOString() }, { headers: NO_STORE });
  } catch {
    return Response.json({ error: "AI_HEALTH_CHECK_FAILED" }, { status: 500, headers: NO_STORE });
  }
}
