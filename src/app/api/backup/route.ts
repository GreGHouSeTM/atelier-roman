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
  const base = await fs.stat(documents).then((stat) => (stat.isDirectory() ? documents : os.homedir())).catch(() => os.homedir());
  return path.join(base, "Atelier Roman", "Sauvegardes");
}

function safeId(id: string): string | null {
  return /^[A-Za-z0-9_-]{1,80}$/.test(id) ? id : null;
}

function safeFile(file: string): string | null {
  return /^(latest|\d{4}-\d{2}-\d{2})\.json$/.test(file) ? file : null;
}

function dayKey(date = new Date()): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

async function writeAtomic(target: string, content: string) {
  const temporary = `${target}.${process.pid}.tmp`;
  await fs.writeFile(temporary, content, "utf8");
  await fs.rename(temporary, target);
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
    const body = (await request.json()) as { project?: BookProject };
    const project = body.project;
    const id = project && typeof project.id === "string" ? safeId(project.id) : null;
    if (!project || !id || typeof project.title !== "string") {
      return NextResponse.json({ error: "INVALID_PROJECT" }, { status: 400 });
    }
    const root = await backupRoot();
    const directory = path.join(root, id);
    await fs.mkdir(directory, { recursive: true });
    const content = JSON.stringify({ app: "atelier-roman", schemaVersion: 1, savedAt: new Date().toISOString(), project });
    await writeAtomic(path.join(directory, "latest.json"), content);
    await writeAtomic(path.join(directory, `${dayKey()}.json`), content);

    const dated = (await fs.readdir(directory)).filter((file) => /^\d{4}-\d{2}-\d{2}\.json$/.test(file)).sort();
    for (const file of dated.slice(0, Math.max(0, dated.length - DAILY_SNAPSHOTS_KEPT))) {
      await fs.rm(path.join(directory, file), { force: true });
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
    const file = safeFile(url.searchParams.get("file") || "latest.json");
    if (!id || !file) return NextResponse.json({ error: "INVALID_REQUEST" }, { status: 400 });
    try {
      const payload = JSON.parse(await fs.readFile(path.join(root, id, file), "utf8")) as { project?: BookProject };
      if (!payload.project) throw new Error("EMPTY");
      return NextResponse.json(payload.project);
    } catch {
      return NextResponse.json({ error: "BACKUP_NOT_FOUND" }, { status: 404 });
    }
  }

  const projects = [];
  const folders = await fs.readdir(root, { withFileTypes: true }).catch(() => []);
  for (const folder of folders) {
    if (!folder.isDirectory() || !safeId(folder.name)) continue;
    const directory = path.join(root, folder.name);
    try {
      const latest = JSON.parse(await fs.readFile(path.join(directory, "latest.json"), "utf8")) as { savedAt?: string; project?: BookProject };
      if (!latest.project) continue;
      const files = (await fs.readdir(directory)).filter((file) => safeFile(file) && file !== "latest.json").sort().reverse();
      const snapshots = [];
      for (const file of files) {
        const stat = await fs.stat(path.join(directory, file));
        snapshots.push({ file, savedAt: stat.mtime.toISOString(), size: stat.size });
      }
      projects.push({
        id: latest.project.id,
        title: latest.project.title || "",
        updatedAt: latest.project.updatedAt || latest.savedAt || "",
        wordCount: latest.project.wordCount || 0,
        snapshots,
      });
    } catch {
      // A damaged folder must never prevent the others from being listed.
    }
  }
  projects.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  return NextResponse.json({ directory: root, projects });
}
