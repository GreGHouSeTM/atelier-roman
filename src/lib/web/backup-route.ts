import type { BookProject } from "@/lib/types";
import { webGet, webSet } from "@/lib/web/web-store";

/**
 * Web version of /api/backup: the same latest / daily / kept copies as the local app, written in a folder
 * the author chooses once (File System Access API: Chrome, Edge). The browser asks again for permission
 * after a restart; until it is given back, backups wait and the screens say so.
 */

type PermissionMode = { mode: "readwrite" };
type Handle = FileSystemDirectoryHandle & {
  queryPermission?: (options: PermissionMode) => Promise<PermissionState>;
  requestPermission?: (options: PermissionMode) => Promise<PermissionState>;
  values?: () => AsyncIterable<FileSystemHandle>;
};
type PickerWindow = Window & { showDirectoryPicker?: (options?: { id?: string; mode?: "readwrite" }) => Promise<Handle> };

const HANDLE_KEY = "backup-folder";
const DAILY_SNAPSHOTS_KEPT = 30;
const KEPT_COPIES = 20;

export type BackupFolderState = {
  /** The browser can write in a folder (Chrome, Edge). */
  supported: boolean;
  /** Name of the chosen folder, when there is one. */
  name?: string;
  /** "granted": backups are written; "prompt": the author must allow it again (one click). */
  permission?: PermissionState;
};

export function backupFolderSupported(): boolean {
  return typeof window !== "undefined" && typeof (window as PickerWindow).showDirectoryPicker === "function";
}

async function storedHandle(): Promise<Handle | undefined> {
  try {
    return await webGet<Handle>(HANDLE_KEY);
  } catch {
    return undefined;
  }
}

export async function backupFolderState(): Promise<BackupFolderState> {
  if (!backupFolderSupported()) return { supported: false };
  const handle = await storedHandle();
  if (!handle) return { supported: true };
  const permission = (await handle.queryPermission?.({ mode: "readwrite" }).catch(() => "prompt" as PermissionState)) || "prompt";
  return { supported: true, name: handle.name, permission };
}

/** Opens the folder picker (must follow a click). Returns the new state. */
export async function chooseBackupFolder(): Promise<BackupFolderState> {
  const picker = (window as PickerWindow).showDirectoryPicker;
  if (!picker) return { supported: false };
  const handle = await picker({ id: "atelier-roman-backups", mode: "readwrite" });
  await webSet(HANDLE_KEY, handle);
  return backupFolderState();
}

/** Gives the permission back after a browser restart (must follow a click). */
export async function allowBackupFolder(): Promise<BackupFolderState> {
  const handle = await storedHandle();
  if (handle?.requestPermission) await handle.requestPermission({ mode: "readwrite" }).catch(() => undefined);
  return backupFolderState();
}

async function writableRoot(): Promise<Handle | null> {
  const handle = await storedHandle();
  if (!handle) return null;
  const permission = await handle.queryPermission?.({ mode: "readwrite" }).catch(() => "denied" as PermissionState);
  return permission === "granted" || permission === undefined ? handle : null;
}

function dayKey(date = new Date()): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function timeKey(date = new Date()): string {
  const two = (value: number) => String(value).padStart(2, "0");
  return `${dayKey(date)}T${two(date.getHours())}-${two(date.getMinutes())}-${two(date.getSeconds())}`;
}

const safeId = (id: string) => /^[A-Za-z0-9_-]{1,80}$/.test(id);
const safeFile = (file: string) => /^(latest|\d{4}-\d{2}-\d{2}(T\d{2}-\d{2}-\d{2})?)\.json$/.test(file);

async function writeFile(directory: FileSystemDirectoryHandle, name: string, content: string) {
  const file = await directory.getFileHandle(name, { create: true });
  const stream = await file.createWritable();
  await stream.write(content);
  await stream.close();
}

async function entries(directory: Handle): Promise<FileSystemHandle[]> {
  const list: FileSystemHandle[] = [];
  if (!directory.values) return list;
  for await (const entry of directory.values()) list.push(entry);
  return list;
}

async function readPayload(directory: FileSystemDirectoryHandle, name: string): Promise<{ savedAt?: string; project?: BookProject } | null> {
  try {
    const file = await (await directory.getFileHandle(name)).getFile();
    return JSON.parse(await file.text());
  } catch {
    return null;
  }
}

async function trim(directory: Handle, pattern: RegExp, keep: number) {
  const names = (await entries(directory)).map((entry) => entry.name).filter((name) => pattern.test(name)).sort();
  for (const name of names.slice(0, Math.max(0, names.length - keep))) await directory.removeEntry(name).catch(() => undefined);
}

export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as { project?: BookProject; keep?: boolean };
  const project = body.project;
  if (!project || typeof project.id !== "string" || !safeId(project.id) || typeof project.title !== "string") {
    return Response.json({ error: "INVALID_PROJECT" }, { status: 400 });
  }
  const root = await writableRoot();
  if (!root) return Response.json({ error: "BACKUP_FOLDER_NEEDED" }, { status: 409 });
  try {
    const directory = (await root.getDirectoryHandle(project.id, { create: true })) as Handle;
    const content = JSON.stringify({ app: "atelier-roman", schemaVersion: 1, savedAt: new Date().toISOString(), project });
    if (body.keep) {
      await writeFile(directory, `${timeKey()}.json`, content);
      await trim(directory, /^\d{4}-\d{2}-\d{2}T[\d-]+\.json$/, KEPT_COPIES);
    } else {
      await writeFile(directory, "latest.json", content);
      await writeFile(directory, `${dayKey()}.json`, content);
      await trim(directory, /^\d{4}-\d{2}-\d{2}\.json$/, DAILY_SNAPSHOTS_KEPT);
    }
    return Response.json({ ok: true, directory: root.name, savedAt: new Date().toISOString() });
  } catch {
    return Response.json({ error: "BACKUP_WRITE_FAILED" }, { status: 500 });
  }
}

export async function GET(request: Request) {
  const root = await writableRoot();
  const url = new URL(request.url);
  const id = url.searchParams.get("id");
  if (id) {
    if (!root || !safeId(id)) return Response.json({ error: "BACKUP_NOT_FOUND" }, { status: 404 });
    try {
      const directory = (await root.getDirectoryHandle(id)) as Handle;
      const requested = url.searchParams.get("file");
      let payload = requested && safeFile(requested) ? await readPayload(directory, requested) : await readPayload(directory, "latest.json");
      if (!payload?.project && !requested) {
        const dated = (await entries(directory)).map((entry) => entry.name).filter((name) => safeFile(name) && name !== "latest.json").sort().reverse();
        if (dated[0]) payload = await readPayload(directory, dated[0]);
      }
      if (!payload?.project) return Response.json({ error: "BACKUP_NOT_FOUND" }, { status: 404 });
      return Response.json(payload.project);
    } catch {
      return Response.json({ error: "BACKUP_NOT_FOUND" }, { status: 404 });
    }
  }

  if (!root) return Response.json({ directory: "", projects: [] });
  const projects = [];
  for (const entry of await entries(root)) {
    if (entry.kind !== "directory" || !safeId(entry.name)) continue;
    try {
      const directory = entry as Handle;
      const snapshots = [];
      for (const file of await entries(directory)) {
        if (file.kind !== "file" || !safeFile(file.name) || file.name === "latest.json") continue;
        const data = await (file as FileSystemFileHandle).getFile();
        snapshots.push({ file: file.name, savedAt: new Date(data.lastModified).toISOString(), size: data.size });
      }
      snapshots.sort((a, b) => b.file.localeCompare(a.file));
      const source = (await readPayload(directory, "latest.json")) || (snapshots[0] ? await readPayload(directory, snapshots[0].file) : null);
      if (!source?.project) continue;
      projects.push({ id: entry.name, title: source.project.title || "", updatedAt: source.project.updatedAt || source.savedAt || "", wordCount: source.project.wordCount || 0, snapshots });
    } catch {
      // A damaged folder never prevents the others from being listed.
    }
  }
  projects.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  return Response.json({ directory: root.name, projects });
}
