"use client";

export type LiveUpdateStatus = {
  localVersion: string;
  latestVersion?: string;
  latestSha?: string;
  installedSha?: string;
  updateAvailable: boolean;
};

const wait = (milliseconds: number) =>
  new Promise<void>((resolve) => window.setTimeout(resolve, milliseconds));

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
      const response = await fetch("/api/update/check", {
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
        return status;
      }
    } catch {
      // The app is expected to be offline briefly while Windows replaces files.
    }
  }

  throw new Error("UPDATE_RESTART_TIMEOUT");
}
