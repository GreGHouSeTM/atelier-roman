import { testAIProviders } from "@/lib/ai/provider";

/** Web version of /api/ai/status: "Tester la connexion", straight from the browser. */
export async function POST() {
  try {
    return Response.json({ providers: await testAIProviders(), checkedAt: new Date().toISOString() });
  } catch {
    return Response.json({ error: "AI_HEALTH_CHECK_FAILED" }, { status: 500 });
  }
}
