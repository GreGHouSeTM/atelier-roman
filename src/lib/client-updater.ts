"use client";

import { apiFetch } from "@/lib/api";

/** Browser side of the GitHub updater (see src/lib/updater.ts and /api/update/*). */

export type LiveUpdateStatus = {
  configured?: boolean;
  localVersion: string;
  latestVersion?: string;
  latestSha?: string;
  installedSha?: string;
  latestCommitDate?: string;
  updateAvailable: boolean;
};

/** Private repository the updater installs from (see UPDATE_REPOSITORY in src/lib/updater.ts). */
export const UPDATE_REPOSITORY_URL = "https://github.com/GreGHouSeTM/atelier-roman";

const CACHE_KEY = "atelier-roman-update-check";
const CACHE_TTL_MS = 12 * 60 * 60 * 1000;

type CachedCheck = { checkedAt: number; status: LiveUpdateStatus };

const wait = (milliseconds: number) =>
  new Promise<void>((resolve) => window.setTimeout(resolve, milliseconds));

/** Calls the local server, throwing the server's error code (GITHUB_TOKEN_INVALID…) on failure. */
async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await apiFetch(url, { cache: "no-store", ...init });
  const data = (await response.json().catch(() => ({}))) as T & { error?: string };
  if (!response.ok) throw new Error(data.error || "UPDATE_REQUEST_FAILED");
  return data;
}

export async function isUpdaterConfigured(): Promise<boolean> {
  const data = await requestJson<{ configured?: boolean }>("/api/update/config");
  return Boolean(data.configured);
}

export async function saveUpdaterToken(token: string): Promise<void> {
  await requestJson("/api/update/config", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ token }),
  });
}

export async function removeUpdaterToken(): Promise<void> {
  await requestJson("/api/update/config", { method: "DELETE" });
  try { window.localStorage.removeItem(CACHE_KEY); } catch { /* ignore */ }
}

/** Asks GitHub (through the local server) whether a newer version exists, and remembers the answer. */
export async function checkForUpdate(): Promise<LiveUpdateStatus> {
  const status = await requestJson<LiveUpdateStatus>("/api/update/check");
  try {
    window.localStorage.setItem(CACHE_KEY, JSON.stringify({ checkedAt: Date.now(), status } satisfies CachedCheck));
  } catch { /* ignore */ }
  return status;
}

/**
 * The library shows a discreet banner when an update exists. It checks at most every 12 hours,
 * and only when the updater has been set up, so opening the app never waits for GitHub.
 */
export async function backgroundUpdateCheck(currentVersion: string): Promise<LiveUpdateStatus | null> {
  try {
    const cached = JSON.parse(window.localStorage.getItem(CACHE_KEY) || "null") as CachedCheck | null;
    if (cached && Date.now() - cached.checkedAt < CACHE_TTL_MS && cached.status.localVersion === currentVersion) {
      return cached.status;
    }
  } catch { /* ignore a damaged cache */ }
  try {
    if (!(await isUpdaterConfigured())) return null;
    return await checkForUpdate();
  } catch {
    return null;
  }
}

export type InstallStart = { started: boolean; latestVersion?: string; latestSha?: string };

export async function startUpdateInstall(): Promise<InstallStart> {
  const data = await requestJson<InstallStart>("/api/update/install", { method: "POST" });
  if (data.started !== true) throw new Error("UPDATE_INSTALL_NOT_STARTED");
  return data;
}

/**
 * The updater runs in a detached Windows process. The old Next.js server goes
 * away while files are replaced, so temporary fetch failures are expected.
 * We only report completion once the restarted server confirms both the
 * expected version and the installed commit SHA.
 */
export async function waitForUpdateToFinish(
  expectedVersion: string,
  expectedSha: string,
  onWaiting?: () => void,
): Promise<LiveUpdateStatus> {
  // The installer itself waits up to 10 minutes for npm install + the production build.
  const deadline = Date.now() + 15 * 60 * 1000;
  let attempts = 0;

  while (Date.now() < deadline) {
    await wait(5_000);
    attempts += 1;
    if (attempts === 2) onWaiting?.();

    try {
      const response = await apiFetch("/api/update/check", {
        cache: "no-store",
        headers: { "Cache-Control": "no-cache" },
      });
      if (!response.ok) continue;

      const status = await response.json() as LiveUpdateStatus;
      if (
        status.localVersion === expectedVersion &&
        status.latestSha === expectedSha &&
        status.installedSha === expectedSha &&
        status.updateAvailable === false
      ) {
        try { window.localStorage.removeItem(CACHE_KEY); } catch { /* ignore */ }
        return status;
      }
    } catch {
      // The app is expected to be offline briefly while Windows replaces files.
    }
  }

  throw new Error("UPDATE_RESTART_TIMEOUT");
}
