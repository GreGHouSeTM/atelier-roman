import { NextResponse } from "next/server";
import { testAIProviders } from "@/lib/gemini";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST() {
  try {
    const providers = await testAIProviders();
    return NextResponse.json(
      { providers, checkedAt: new Date().toISOString() },
      { headers: { "Cache-Control": "no-store, max-age=0" } },
    );
  } catch {
    return NextResponse.json(
      { error: "AI_HEALTH_CHECK_FAILED" },
      { status: 500, headers: { "Cache-Control": "no-store, max-age=0" } },
    );
  }
}
