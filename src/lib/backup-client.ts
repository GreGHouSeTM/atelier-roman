import { apiFetch } from "@/lib/api";
import { IS_WEB } from "@/lib/platform";
import type { BookProject } from "@/lib/types";

/**
 * Automatic backup on disk.
 *
 * Novels live in the browser's IndexedDB, which disappears when the browser data is cleared.
 * Every saved project is therefore also copied, a few seconds later, to a folder on the computer
 * through the local server (POST /api/backup). The library can restore from those copies.
 */

export type BackupSnapshot = { file: string; savedAt: string; size: number };
export type BackupProjectEntry = {
  id: string;
  title: string;
  updatedAt: string;
  wordCount: number;
  snapshots: BackupSnapshot[];
};
export type BackupListing = { directory: string; projects: BackupProjectEntry[] };

export type BackupStatus = {
  state: "idle" | "pending" | "saved" | "error";
  /** ISO time of the last successful copy on disk during this session. */
  lastSavedAt?: string;
  directory?: string;
};

const BACKUP_DELAY_MS = 12_000;
const pending = new Map<string, { project: BookProject; timer: number }>();
const lastSentStamp = new Map<string, string>();
const listeners = new Set<(status: BackupStatus) => void>();
let status: BackupStatus = { state: "idle" };
let unloadHookInstalled = false;

function setStatus(next: BackupStatus) {
  status = next;
  listeners.forEach((listener) => listener(status));
}

export function getBackupStatus(): BackupStatus {
  return status;
}

export function subscribeBackupStatus(listener: (status: BackupStatus) => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

async function send(project: BookProject) {
  if (lastSentStamp.get(project.id) === project.updatedAt) return;
  try {
    const response = await apiFetch("/api/backup", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ project }),
      keepalive: false,
    });
    const data = (await response.json().catch(() => ({}))) as { directory?: string; savedAt?: string };
    if (!response.ok) throw new Error("BACKUP_FAILED");
    lastSentStamp.set(project.id, project.updatedAt);
    setStatus({ state: pending.size ? "pending" : "saved", lastSavedAt: data.savedAt || new Date().toISOString(), directory: data.directory });
  } catch {
    setStatus({ ...status, state: "error" });
  }
}

function installUnloadHook() {
  if (unloadHookInstalled || typeof window === "undefined") return;
  unloadHookInstalled = true;
  // When the tab is closed or hidden, push whatever is still waiting without delaying the page.
  window.addEventListener("pagehide", () => {
    for (const [id, entry] of pending) {
      window.clearTimeout(entry.timer);
      pending.delete(id);
      try {
        const blob = new Blob([JSON.stringify({ project: entry.project })], { type: "application/json" });
        // The web version has no server: its "backup route" writes in the browser, best effort.
        if (IS_WEB) void apiFetch("/api/backup", { method: "POST", headers: { "Content-Type": "application/json" }, body: blob });
        else navigator.sendBeacon("/api/backup", blob);
      } catch {
        // Best effort: the project is already safe in IndexedDB.
      }
    }
  });
}

/** Schedules a copy of the project on disk. Calls made in quick succession are merged. */
export function queueDiskBackup(project: BookProject) {
  if (typeof window === "undefined") return;
  installUnloadHook();
  const existing = pending.get(project.id);
  if (existing) window.clearTimeout(existing.timer);
  const timer = window.setTimeout(() => {
    const entry = pending.get(project.id);
    pending.delete(project.id);
    if (entry) void send(entry.project);
  }, BACKUP_DELAY_MS);
  pending.set(project.id, { project, timer });
  if (status.state !== "pending") setStatus({ ...status, state: "pending" });
}

/** Writes any waiting backup immediately (used by "Sauvegarder maintenant"). */
export async function flushDiskBackups() {
  const entries = [...pending.values()];
  pending.clear();
  for (const entry of entries) {
    window.clearTimeout(entry.timer);
    await send(entry.project);
  }
}

export async function backupProjectNow(project: BookProject) {
  const existing = pending.get(project.id);
  if (existing) {
    window.clearTimeout(existing.timer);
    pending.delete(project.id);
  }
  lastSentStamp.delete(project.id);
  await send(project);
  return status;
}

export async function listDiskBackups(): Promise<BackupListing> {
  const response = await apiFetch("/api/backup", { cache: "no-store" });
  if (!response.ok) throw new Error("BACKUP_LIST_FAILED");
  return (await response.json()) as BackupListing;
}

/** Reads one backed-up project. Omit `file` to get the most recent copy. */
export async function readDiskBackup(projectId: string, file?: string): Promise<BookProject> {
  const query = new URLSearchParams({ id: projectId });
  if (file) query.set("file", file);
  const response = await apiFetch(`/api/backup?${query.toString()}`, { cache: "no-store" });
  if (!response.ok) throw new Error("BACKUP_READ_FAILED");
  return (await response.json()) as BookProject;
}
