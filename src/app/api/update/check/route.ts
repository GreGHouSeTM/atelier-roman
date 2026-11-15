import { NextResponse } from "next/server";
import { assertLocalRequest, getUpdateStatus } from "@/lib/updater";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    assertLocalRequest(request);
    const status = await getUpdateStatus();
    return NextResponse.json(status, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "UPDATE_CHECK_FAILED";
    const status = message === "LOCAL_ONLY" || message === "CROSS_ORIGIN_BLOCKED" ? 403 : 502;
    return NextResponse.json({ error: message }, { status });
  }
}
