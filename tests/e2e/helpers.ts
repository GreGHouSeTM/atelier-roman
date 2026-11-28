import type { Page } from "@playwright/test";
import type { BookProject } from "../../src/lib/types";

/**
 * Writes projects straight into the app's IndexedDB (same schema as src/lib/storage.ts),
 * replacing whatever was there. Call before navigating to the screen under test:
 *
 *   await seedProjects(page, [sampleProject()]);
 *   await page.goto(`/projects/${SAMPLE_ID}/write`);
 */
export async function seedProjects(page: Page, projects: BookProject[]) {
  await page.goto("/settings");
  await page.evaluate(async (items) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("atelier-roman", 2);
      request.onupgradeneeded = () => {
        const database = request.result;
        if (!database.objectStoreNames.contains("projects")) {
          database.createObjectStore("projects", { keyPath: "id" }).createIndex("by-updated", "updatedAt");
        }
        if (!database.objectStoreNames.contains("conversations")) {
          database.createObjectStore("conversations", { keyPath: "projectId" });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction(["projects", "conversations"], "readwrite");
      transaction.objectStore("projects").clear();
      transaction.objectStore("conversations").clear();
      for (const item of items) transaction.objectStore("projects").put(item);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error);
    });
    db.close();
  }, projects);
}

/** Reads a project back from IndexedDB, to assert what was really saved. */
export async function readProject(page: Page, id: string): Promise<BookProject | undefined> {
  return page.evaluate(async (projectId) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("atelier-roman");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const value = await new Promise<unknown>((resolve, reject) => {
      const request = db.transaction("projects").objectStore("projects").get(projectId);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    db.close();
    return value as BookProject | undefined;
  }, id);
}

/** True when the page scrolls horizontally (layout overflow bug). */
export async function hasHorizontalOverflow(page: Page): Promise<boolean> {
  return page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
}
