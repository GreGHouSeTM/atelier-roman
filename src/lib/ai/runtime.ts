/**
 * Where the AI engine reads its settings and keeps its daily usage.
 *
 * On the local server (Windows app) settings come from `process.env` (.env.local) and usage is written to a
 * file (see src/lib/ai/usage-file.ts, registered by src/instrumentation.ts). In the web version everything
 * runs in the browser: src/lib/web/ai-runtime.ts registers a browser implementation of both.
 * The engine never imports Node-only modules itself, so the same code runs in both places.
 */

export type AISettingName = "GEMINI_API_KEY" | "GROQ_API_KEY" | "MISTRAL_API_KEY" | "OPENROUTER_API_KEY" | "NVIDIA_NIM_API_KEY" | "GEMINI_MODEL" | "GROQ_MODEL" | "MISTRAL_MODEL" | "OPENROUTER_MODEL" | "NVIDIA_NIM_MODEL" | "AI_PROVIDER" | "AI_BUDGET" | "AI_MOCK_DELAY_MS";

export type UsageStore = {
  load(): unknown;
  save(value: unknown): void;
};

let settingsReader: (name: AISettingName) => string | undefined = (name) =>
  typeof process !== "undefined" && process.env ? process.env[name] : undefined;

let usageStore: UsageStore = { load: () => undefined, save: () => undefined };

export function readAISetting(name: AISettingName): string | undefined {
  return settingsReader(name);
}

export function setAISettingsReader(reader: (name: AISettingName) => string | undefined) {
  settingsReader = reader;
}

export function getUsageStore(): UsageStore {
  return usageStore;
}

export function setUsageStore(store: UsageStore) {
  usageStore = store;
}
