import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { NextResponse } from "next/server";
import { assertLocalRequest } from "@/lib/updater";
import type { BookProject } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const DAILY_SNAPSHOTS_KEPT = 30;

/**
 * Backups live outside the application folder so that updating or reinstalling Atelier Roman never touches them.
 * Override with ATELIER_BACKUP_DIR in .env.local.
 */
async function backupRoot(): Promise<string> {
  const configured = process.env.ATELIER_BACKUP_DIR?.trim();
  if (configured) return configured;
  const documents = path.join(os.homedir(), "Documents");
  const base = await fs.stat(/*turbopackIgnore: true*/ documents).then((stat) => (stat.isDirectory() ? documents : os.homedir())).catch(() => os.homedir());
  return path.join(base, "Atelier Roman", "Sauvegardes");
}

function safeId(id: string): string | null {
  return /^[A-Za-z0-9_-]{1,80}$/.test(id) ? id : null;
}

/** latest.json, one copy per day (YYYY-MM-DD.json) and copies kept before a restore (YYYY-MM-DDTHH-MM-SS.json). */
function safeFile(file: string): string | null {
  return /^(latest|\d{4}-\d{2}-\d{2}(T\d{2}-\d{2}-\d{2})?)\.json$/.test(file) ? file : null;
}

const KEPT_COPIES = 20;

function timeKey(date = new Date()): string {
  const two = (value: number) => String(value).padStart(2, "0");
  return `${dayKey(date)}T${two(date.getHours())}-${two(date.getMinutes())}-${two(date.getSeconds())}`;
}

function dayKey(date = new Date()): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

async function writeAtomic(target: string, content: string) {
  const temporary = `${target}.${process.pid}.tmp`;
  await fs.writeFile(/*turbopackIgnore: true*/ temporary, content, "utf8");
  await fs.rename(/*turbopackIgnore: true*/ temporary, target);
}

type BackupPayload = { savedAt?: string; project?: BookProject };

async function readPayload(directory: string, file: string | undefined): Promise<BackupPayload | null> {
  if (!file) return null;
  try {
    return JSON.parse(await fs.readFile(/*turbopackIgnore: true*/ path.join(directory, file), "utf8")) as BackupPayload;
  } catch {
    return null;
  }
}

/** The most recent copy of a novel: latest.json, or else its newest dated copy. */
async function newestPayload(directory: string): Promise<BackupPayload | null> {
  const latest = await readPayload(directory, "latest.json");
  if (latest?.project) return latest;
  const files = (await fs.readdir(/*turbopackIgnore: true*/ directory).catch(() => [] as string[])).filter((file) => safeFile(file) && file !== "latest.json");
  const dated = await Promise.all(files.map(async (file) => ({ file, time: (await fs.stat(/*turbopackIgnore: true*/ path.join(directory, file))).mtimeMs })));
  dated.sort((x, y) => y.time - x.time);
  return readPayload(directory, dated[0]?.file);
}

function localOnly(request: Request): NextResponse | null {
  try {
    assertLocalRequest(request);
    return null;
  } catch {
    return NextResponse.json({ error: "LOCAL_ONLY" }, { status: 403 });
  }
}

export async function POST(request: Request) {
  const blocked = localOnly(request);
  if (blocked) return blocked;
  try {
    const body = (await request.json()) as { project?: BookProject; keep?: boolean };
    const project = body.project;
    const id = project && typeof project.id === "string" ? safeId(project.id) : null;
    if (!project || !id || typeof project.title !== "string") {
      return NextResponse.json({ error: "INVALID_PROJECT" }, { status: 400 });
    }
    const root = await backupRoot();
    const directory = path.join(root, id);
    await fs.mkdir(/*turbopackIgnore: true*/ directory, { recursive: true });
    const content = JSON.stringify({ app: "atelier-roman", schemaVersion: 1, savedAt: new Date().toISOString(), project });
    if (body.keep) {
      // A copy kept on purpose (before a restore replaces this novel): latest.json is left untouched.
      await writeAtomic(path.join(directory, `${timeKey()}.json`), content);
      const copies = (await fs.readdir(/*turbopackIgnore: true*/ directory)).filter((file) => /^\d{4}-\d{2}-\d{2}T[\d-]+\.json$/.test(file)).sort();
      for (const file of copies.slice(0, Math.max(0, copies.length - KEPT_COPIES))) {
        await fs.rm(/*turbopackIgnore: true*/ path.join(directory, file), { force: true });
      }
      return NextResponse.json({ ok: true, directory: root, savedAt: new Date().toISOString() });
    }
    await writeAtomic(path.join(directory, "latest.json"), content);
    await writeAtomic(path.join(directory, `${dayKey()}.json`), content);

    const dated = (await fs.readdir(/*turbopackIgnore: true*/ directory)).filter((file) => /^\d{4}-\d{2}-\d{2}\.json$/.test(file)).sort();
    for (const file of dated.slice(0, Math.max(0, dated.length - DAILY_SNAPSHOTS_KEPT))) {
      await fs.rm(/*turbopackIgnore: true*/ path.join(directory, file), { force: true });
    }
    return NextResponse.json({ ok: true, directory: root, savedAt: new Date().toISOString() });
  } catch {
    return NextResponse.json({ error: "BACKUP_WRITE_FAILED" }, { status: 500 });
  }
}

export async function GET(request: Request) {
  const blocked = localOnly(request);
  if (blocked) return blocked;
  const root = await backupRoot();
  const url = new URL(request.url);
  const requestedId = url.searchParams.get("id");

  if (requestedId) {
    const id = safeId(requestedId);
    const requestedFile = url.searchParams.get("file");
    const file = requestedFile ? safeFile(requestedFile) : "latest.json";
    if (!id || !file) return NextResponse.json({ error: "INVALID_REQUEST" }, { status: 400 });
    const payload = requestedFile ? await readPayload(path.join(root, id), file) : await newestPayload(path.join(root, id));
    if (!payload?.project) return NextResponse.json({ error: "BACKUP_NOT_FOUND" }, { status: 404 });
    return NextResponse.json(payload.project);
  }

  const projects = [];
  const folders = await fs.readdir(/*turbopackIgnore: true*/ root, { withFileTypes: true }).catch(() => []);
  for (const folder of folders) {
    if (!folder.isDirectory() || !safeId(folder.name)) continue;
    const directory = path.join(root, folder.name);
    try {
      const files = (await fs.readdir(/*turbopackIgnore: true*/ directory)).filter((file) => safeFile(file) && file !== "latest.json").sort().reverse();
      const snapshots = [];
      for (const file of files) {
        const stat = await fs.stat(/*turbopackIgnore: true*/ path.join(directory, file));
        snapshots.push({ file, savedAt: stat.mtime.toISOString(), size: stat.size });
      }
      // The description comes from latest.json, or from the newest copy when only kept copies exist.
      const source = await readPayload(directory, "latest.json") || await readPayload(directory, [...snapshots].sort((x, y) => y.savedAt.localeCompare(x.savedAt))[0]?.file);
      if (!source?.project) continue;
      projects.push({
        id: folder.name,
        title: source.project.title || "",
        updatedAt: source.project.updatedAt || source.savedAt || "",
        wordCount: source.project.wordCount || 0,
        snapshots,
      });
    } catch {
      // A damaged folder must never prevent the others from being listed.
    }
  }
  projects.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  return NextResponse.json({ directory: root, projects });
}
