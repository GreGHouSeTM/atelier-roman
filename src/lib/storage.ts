import { openDB, type DBSchema, type IDBPDatabase } from "idb";
import type { BookProject } from "@/lib/types";
import type { ChatMessage } from "@/lib/chat";
import { queueDiskBackup } from "@/lib/backup-client";

/** The assistant conversation of one novel. Stored apart from the project so the manuscript stays light. */
export type Conversation = {
  projectId: string;
  messages: ChatMessage[];
  updatedAt: string;
};

interface AtelierDB extends DBSchema {
  projects: {
    key: string;
    value: BookProject;
    indexes: { "by-updated": string };
  };
  conversations: {
    key: string;
    value: Conversation;
  };
}

let dbPromise: Promise<IDBPDatabase<AtelierDB>> | undefined;

function database() {
  if (typeof window === "undefined") throw new Error("Local project storage is only available in the browser.");
  if (!dbPromise) {
    dbPromise = openDB<AtelierDB>("atelier-roman", 2, {
      upgrade(db, oldVersion) {
        if (oldVersion < 1) {
          const store = db.createObjectStore("projects", { keyPath: "id" });
          store.createIndex("by-updated", "updatedAt");
        }
        if (oldVersion < 2) {
          db.createObjectStore("conversations", { keyPath: "projectId" });
        }
      },
    });
    // Ask the browser not to evict the novels under storage pressure (best effort, silent).
    void navigator.storage?.persist?.().catch(() => undefined);
  }
  return dbPromise;
}

/**
 * Projects written by older versions (or imported files) may miss optional collections.
 * Every project read from storage goes through this so pages never have to guard against undefined arrays.
 */
export function normalizeProject(project: BookProject): BookProject {
  return {
    ...project,
    manuscript: project.manuscript || "",
    chapters: (project.chapters || []).map((chapter) => ({ ...chapter, scenes: chapter.scenes || [] })),
    characters: project.characters || [],
    locations: project.locations || [],
    plotThreads: project.plotThreads || [],
    timelineEvents: project.timelineEvents || [],
  };
}

/**
 * Writes the project to IndexedDB and schedules a copy on disk (see backup-client).
 * Pass `{ backup: false }` only for throw-away writes.
 */
export async function saveProject(project: BookProject, options: { backup?: boolean } = {}) {
  const db = await database();
  await db.put("projects", project);
  if (options.backup !== false) queueDiskBackup(project);
  return project;
}

export async function getProjects() {
  const db = await database();
  const projects = await db.getAll("projects");
  return projects.map(normalizeProject).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function getProject(id: string) {
  const db = await database();
  const project = await db.get("projects", id);
  return project ? normalizeProject(project) : undefined;
}

export async function deleteProject(id: string) {
  const db = await database();
  await db.delete("projects", id);
  await db.delete("conversations", id);
}

export async function getConversation(projectId: string): Promise<Conversation> {
  const db = await database();
  return (await db.get("conversations", projectId)) || { projectId, messages: [], updatedAt: new Date().toISOString() };
}

export async function saveConversation(conversation: Conversation) {
  const db = await database();
  await db.put("conversations", { ...conversation, updatedAt: new Date().toISOString() });
}

export async function clearConversation(projectId: string) {
  const db = await database();
  await db.delete("conversations", projectId);
}
