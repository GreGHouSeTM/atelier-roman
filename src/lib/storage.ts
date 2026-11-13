import { openDB, type DBSchema, type IDBPDatabase } from "idb";
import type { BookProject } from "@/lib/types";

interface AtelierDB extends DBSchema {
  projects: {
    key: string;
    value: BookProject;
    indexes: { "by-updated": string };
  };
}

let dbPromise: Promise<IDBPDatabase<AtelierDB>> | undefined;

function database() {
  if (typeof window === "undefined") throw new Error("Local project storage is only available in the browser.");
  if (!dbPromise) {
    dbPromise = openDB<AtelierDB>("atelier-roman", 1, {
      upgrade(db) {
        const store = db.createObjectStore("projects", { keyPath: "id" });
        store.createIndex("by-updated", "updatedAt");
      },
    });
  }
  return dbPromise;
}

export async function saveProject(project: BookProject) {
  const db = await database();
  await db.put("projects", project);
  return project;
}

export async function getProjects() {
  const db = await database();
  const projects = await db.getAll("projects");
  return projects.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function getProject(id: string) {
  const db = await database();
  return db.get("projects", id);
}

export async function deleteProject(id: string) {
  const db = await database();
  await db.delete("projects", id);
}
