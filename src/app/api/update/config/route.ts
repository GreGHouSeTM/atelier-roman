import { NextResponse } from "next/server";
import {
  assertLocalRequest,
  clearUpdateConfig,
  readUpdateConfig,
  saveUpdateConfig,
  getUpdateStatus,
  validateGitHubToken,
} from "@/lib/updater";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    assertLocalRequest(request);
    const config = await readUpdateConfig();
    return NextResponse.json({ configured: Boolean(config?.token) }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "UPDATE_CONFIG_ERROR";
    return NextResponse.json({ error: message }, { status: message === "LOCAL_ONLY" || message === "CROSS_ORIGIN_BLOCKED" ? 403 : 500 });
  }
}

export async function POST(request: Request) {
  try {
    assertLocalRequest(request);
    const body = await request.json() as { token?: unknown };
    const token = typeof body.token === "string" ? body.token.trim() : "";
    if (token.length < 20 || token.length > 300) {
      return NextResponse.json({ error: "GITHUB_TOKEN_REQUIRED" }, { status: 400 });
    }

    await validateGitHubToken(token);
    let previous = null;
    try {
      previous = await readUpdateConfig();
    } catch {
      // Allow the user to replace a DPAPI token that cannot be decrypted anymore.
    }
    await saveUpdateConfig({ token, installedSha: previous?.installedSha || "" });
    if (!previous?.installedSha) {
      try {
        const current = await getUpdateStatus();
        // When the local release already matches the published version, pin
        // its current commit so later same-version commits are still detected.
        if (!current.updateAvailable && current.latestSha) {
          await saveUpdateConfig({ token, installedSha: current.latestSha });
        }
      } catch {
        // Keep the token; the user can retry the explicit version check.
      }
    }
    return NextResponse.json({ configured: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : "UPDATE_CONFIG_ERROR";
    const status = message === "LOCAL_ONLY" || message === "CROSS_ORIGIN_BLOCKED"
      ? 403
      : message === "GITHUB_TOKEN_INVALID" || message === "GITHUB_REPOSITORY_ACCESS_DENIED"
        ? 400
        : 502;
    return NextResponse.json({ error: message }, { status });
  }
}

export async function DELETE(request: Request) {
  try {
    assertLocalRequest(request);
    await clearUpdateConfig();
    return NextResponse.json({ configured: false });
  } catch (error) {
    const message = error instanceof Error ? error.message : "UPDATE_CONFIG_ERROR";
    return NextResponse.json({ error: message }, { status: message === "LOCAL_ONLY" || message === "CROSS_ORIGIN_BLOCKED" ? 403 : 500 });
  }
}
