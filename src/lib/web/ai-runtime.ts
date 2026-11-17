import { setAISettingsReader, setUsageStore, type AISettingName } from "@/lib/ai/runtime";

/**
 * Web version: the AI settings (keys, models, provider, budget) are kept in this browser's localStorage,
 * and the daily usage too. Installed once, before the first route runs (see router.ts).
 */
export const AI_SETTINGS_KEY = "atelier-roman-ai-settings";
const USAGE_KEY = "atelier-roman-ai-usage";

export type WebAISettings = Partial<Record<AISettingName, string>>;

export function readWebAISettings(): WebAISettings {
  try {
    const value = JSON.parse(window.localStorage.getItem(AI_SETTINGS_KEY) || "{}") as WebAISettings;
    return value && typeof value === "object" ? value : {};
  } catch {
    return {};
  }
}

export function writeWebAISettings(settings: WebAISettings) {
  window.localStorage.setItem(AI_SETTINGS_KEY, JSON.stringify(settings));
}

let installed = false;

export function installWebAIRuntime() {
  if (installed) return;
  installed = true;
  setAISettingsReader((name) => {
    // Demo builds (tests, previews) can force the mock provider at build time.
    if (name === "AI_PROVIDER" && process.env.NEXT_PUBLIC_AI_PROVIDER) return process.env.NEXT_PUBLIC_AI_PROVIDER;
    return readWebAISettings()[name];
  });
  setUsageStore({
    load() {
      try {
        return JSON.parse(window.localStorage.getItem(USAGE_KEY) || "null") ?? undefined;
      } catch {
        return undefined;
      }
    },
    save(value) {
      try {
        window.localStorage.setItem(USAGE_KEY, JSON.stringify(value));
      } catch {
        // Usage figures are informative only.
      }
    },
  });
}
