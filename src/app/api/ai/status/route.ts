import { NextResponse } from "next/server";
import { testAIProviders } from "@/lib/ai/provider";
import { assertLocalRequest } from "@/lib/updater";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store, max-age=0" };

/** "Tester la connexion": sends a tiny real request to each provider. Keys never leave the server. */
export async function POST(request: Request) {
  try {
    assertLocalRequest(request);
  } catch {
    return NextResponse.json({ error: "LOCAL_ONLY" }, { status: 403, headers: NO_STORE });
  }
  try {
    const providers = await testAIProviders();
    return NextResponse.json({ providers, checkedAt: new Date().toISOString() }, { headers: NO_STORE });
  } catch {
    return NextResponse.json({ error: "AI_HEALTH_CHECK_FAILED" }, { status: 500, headers: NO_STORE });
  }
}
