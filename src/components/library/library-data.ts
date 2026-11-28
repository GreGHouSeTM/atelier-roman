"use client";

import { apiFetch } from "@/lib/api";
import type { BookProject } from "@/lib/types";
import type { BackupProjectEntry } from "@/lib/backup-client";
import { exportEnvelope } from "@/lib/import-project";

/** Browser helpers shared by the library, the import screen and the backup settings. */

const SET_ASIDE_KEY = "atelier-roman-backups-set-aside";

/**
 * Novels the author deleted (or chose to ignore) keep their copy on disk. They are remembered here,
 * with the date of the version set aside, so the library does not offer to restore them again —
 * unless a newer copy appears. They stay restorable from Réglages › Sauvegardes.
 */
function readSetAside(): Record<string, string> {
  try {
    const value = JSON.parse(window.localStorage.getItem(SET_ASIDE_KEY) || "{}") as unknown;
    return value && typeof value === "object" ? value as Record<string, string> : {};
  } catch {
    return {};
  }
}

export function setAsideBackups(entries: Array<{ id: string; updatedAt: string }>) {
  const current = readSetAside();
  for (const entry of entries) current[entry.id] = entry.updatedAt;
  try { window.localStorage.setItem(SET_ASIDE_KEY, JSON.stringify(current)); } catch { /* ignore */ }
}

export function forgetSetAside(id: string) {
  const current = readSetAside();
  delete current[id];
  try { window.localStorage.setItem(SET_ASIDE_KEY, JSON.stringify(current)); } catch { /* ignore */ }
}

/** Backed-up novels this browser does not have, minus those deliberately set aside. */
export function missingBackups(backups: BackupProjectEntry[], localIds: Set<string>, includeSetAside = false): BackupProjectEntry[] {
  const setAside = includeSetAside ? {} : readSetAside();
  return backups.filter((entry) => !localIds.has(entry.id) && !(setAside[entry.id] && setAside[entry.id] >= entry.updatedAt));
}

export function fileSafeName(title: string): string {
  return (title || "roman").normalize("NFC").replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 80) || "roman";
}

export function downloadJson(data: unknown, filename: string) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export function exportProjects(projects: BookProject[], filename: string) {
  downloadJson(exportEnvelope(projects), filename);
}

/**
 * Keeps a dated copy of a novel on disk without touching its "latest" backup.
 * Called before anything replaces a novel, so the replaced version can always be restored.
 */
export async function keepCopyOnDisk(project: BookProject): Promise<void> {
  const response = await apiFetch("/api/backup", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ project, keep: true }),
  });
  if (!response.ok) throw new Error("BACKUP_KEEP_FAILED");
}

/** Label of a backup file: "latest", a day (YYYY-MM-DD) or a copy kept before a restore (YYYY-MM-DDTHH-MM-SS). */
export function snapshotDate(file: string): { date: Date | null; kept: boolean } {
  const match = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2})-(\d{2})-(\d{2}))?\.json$/.exec(file);
  if (!match) return { date: null, kept: false };
  const [, year, month, day, hours, minutes, seconds] = match;
  return {
    date: new Date(Number(year), Number(month) - 1, Number(day), Number(hours || 12), Number(minutes || 0), Number(seconds || 0)),
    kept: Boolean(hours),
  };
}
