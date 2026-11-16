/**
 * Builds the sample novel's EPUB exactly as an author would: seeds the novel (with complete book settings),
 * opens the Book screen in Chromium, clicks "Exporter en EPUB" and saves the download.
 *
 *   node --experimental-strip-types tests/export/build-sample-epub.mts <output.epub> [--port 3105] [--theme moderne] [--template polar] [--lang English]
 *
 * Needs a running dev server (AI_PROVIDER=mock is enough). Used by tests/export/epubcheck.sh.
 */
import { existsSync } from "node:fs";
import { chromium } from "@playwright/test";
import { sampleProject } from "../e2e/fixture.ts";

const args = process.argv.slice(2);
const output = args[0];
if (!output || output.startsWith("--")) {
  console.error("usage: build-sample-epub.mts <output.epub> [--port 3105] [--theme classique|moderne|epure] [--template bandeau|blanche|polar|soleil|epure|arche] [--lang Français]");
  process.exit(1);
}
const option = (name: string, fallback: string) => {
  const index = args.indexOf(`--${name}`);
  return index >= 0 && args[index + 1] ? args[index + 1] : fallback;
};

const port = option("port", process.env.PORT || "3000");
const base = `http://127.0.0.1:${port}`;
const project = sampleProject({
  storyLanguage: option("lang", "Français"),
  publication: {
    author: "Jeanne Martin",
    publisher: "Éditions de la Digue",
    publicationYear: "2026",
    isbn: "978-2-07-036822-8",
    description: "Dix ans après la disparition de son père en mer, Camille capte sa voix sur la radio d'un phare désaffecté.",
    keywords: "thriller, mystère maritime, Bretagne",
    dedication: "À mon père,\nqui m'a appris à lire la mer.",
    epigraph: "La mer efface tout, sauf ce qu'on lui confie.",
    epigraphSource: "Proverbe breton",
    acknowledgements: "Merci à *Anne*, première lectrice, et à l'équipe de la station de Port-Brume.",
    aboutAuthor: "Jeanne Martin vit à Brest. *Le dernier signal* est son premier roman.",
    theme: option("theme", "classique"),
    cover: { mode: "generated", template: option("template", "bandeau"), palette: option("palette", "craie") },
  },
});

const executablePath = existsSync("/opt/pw-browsers/chromium") ? "/opt/pw-browsers/chromium" : undefined;
const browser = await chromium.launch({ executablePath });
try {
  const context = await browser.newContext({ acceptDownloads: true });
  const page = await context.newPage();
  await page.goto(`${base}/settings`);
  await page.evaluate(async (item) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("atelier-roman", 2);
      request.onupgradeneeded = () => {
        const database = request.result;
        if (!database.objectStoreNames.contains("projects")) database.createObjectStore("projects", { keyPath: "id" }).createIndex("by-updated", "updatedAt");
        if (!database.objectStoreNames.contains("conversations")) database.createObjectStore("conversations", { keyPath: "projectId" });
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction("projects", "readwrite");
      transaction.objectStore("projects").clear();
      transaction.objectStore("projects").put(item);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error);
    });
    db.close();
  }, project);
  await page.goto(`${base}/projects/${project.id}/publish`);
  const button = page.getByRole("button", { name: "Exporter en EPUB" });
  await button.waitFor();
  const [download] = await Promise.all([page.waitForEvent("download"), button.click()]);
  await download.saveAs(output);
  console.log(`saved ${output}`);
} finally {
  await browser.close();
}
