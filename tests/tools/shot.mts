/**
 * Screenshot helper for visual checks while developing.
 *
 *   node --experimental-strip-types tests/tools/shot.mts <path> <output.png> [options]
 *
 * Options:
 *   --port 3000        dev server port (default: $PORT or 3000)
 *   --width 1440       viewport width (use 390 for a phone)
 *   --height 900       viewport height
 *   --dark             dark colour scheme
 *   --full             capture the full page height
 *   --no-seed          keep the browser storage empty (default: the sample novel is seeded)
 *   --click "text"     click the first element with this text before the capture (repeatable)
 *   --wait 500         extra milliseconds to wait before the capture
 *   --eval "js"        run JavaScript in the page before the capture
 *
 * Example: node --experimental-strip-types tests/tools/shot.mts /projects/sample-novel/write /tmp/write.png --dark
 */
import { existsSync } from "node:fs";
import { chromium } from "@playwright/test";
import { sampleProject } from "../e2e/fixture.ts";

const args = process.argv.slice(2);
const [path, output] = args;
if (!path || !output) {
  console.error("usage: shot.mts <path> <output.png> [options]");
  process.exit(1);
}
const option = (name: string, fallback: string) => {
  const index = args.indexOf(`--${name}`);
  return index >= 0 && args[index + 1] ? args[index + 1] : fallback;
};
const all = (name: string) => args.flatMap((arg, index) => (arg === `--${name}` && args[index + 1] ? [args[index + 1]] : []));
const flag = (name: string) => args.includes(`--${name}`);

const port = option("port", process.env.PORT || "3000");
const base = `http://127.0.0.1:${port}`;
const executablePath = existsSync("/opt/pw-browsers/chromium") ? "/opt/pw-browsers/chromium" : undefined;
const browser = await chromium.launch({ executablePath });
const context = await browser.newContext({
  viewport: { width: Number(option("width", "1440")), height: Number(option("height", "900")) },
  colorScheme: flag("dark") ? "dark" : "light",
  deviceScaleFactor: 1,
});
const page = await context.newPage();
page.on("pageerror", (error) => console.error("[page error]", error.message));
page.on("console", (message) => { if (message.type() === "error") console.error("[console]", message.text()); });

if (!flag("no-seed")) {
  await page.goto(`${base}/settings`);
  await page.evaluate(async (project) => {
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
      transaction.objectStore("projects").put(project);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error);
    });
    db.close();
  }, sampleProject());
}

await page.goto(`${base}${path}`, { waitUntil: "networkidle" });
for (const text of all("click")) {
  await page.getByText(text, { exact: false }).first().click();
  await page.waitForTimeout(350);
}
const script = option("eval", "");
if (script) await page.evaluate(script);
await page.waitForTimeout(Number(option("wait", "400")));
await page.screenshot({ path: output, fullPage: flag("full") });
await browser.close();
console.log(`saved ${output}`);
