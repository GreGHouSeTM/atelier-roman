import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import type { UsageStore } from "@/lib/ai/runtime";

/** Daily AI usage kept next to the other application data on this computer (server only). */
function usageFile(): string {
  const base = process.env.ATELIER_DATA_DIR?.trim() || path.join(process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming"), "AtelierRoman");
  return path.join(base, "ai-usage.json");
}

export const fileUsageStore: UsageStore = {
  load() {
    try {
      return JSON.parse(readFileSync(usageFile(), "utf8"));
    } catch {
      return undefined;
    }
  },
  save(value) {
    try {
      const file = usageFile();
      mkdirSync(path.dirname(file), { recursive: true });
      writeFileSync(file, JSON.stringify(value), "utf8");
    } catch {
      // Usage figures are informative only.
    }
  },
};
