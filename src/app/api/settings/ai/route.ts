import { NextResponse } from "next/server";
import { aiBudgetLevel, geminiModel, getAIUsage, groqModel, mistralModel, openRouterModel, nvidiaNimModel, isMockAI, type AIBudgetLevel, type AIUsage, type ProviderName } from "@/lib/ai/provider";
import { assertLocalRequest } from "@/lib/updater";
import { envFileOverridden, isSafeEnvValue, readEnvFile, updateEnvFile, type EditableKey, type EnvChanges } from "./env-file";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * AI settings of this computer: the Gemini / Groq keys, their models and the provider preference.
 * GET never returns a key, only whether it is configured and its last four characters.
 * POST writes .env.local (see env-file.ts) and updates process.env so the change applies immediately.
 */

export type AIProviderPreference = "auto" | "gemini" | "groq" | "mistral" | "openrouter" | "nvidia";

export type AIProviderSettings = { configured: boolean; masked: string; model: string };

export type AISettingsResponse = {
  gemini: AIProviderSettings;
  groq: AIProviderSettings;
  mistral: AIProviderSettings;
  openrouter: AIProviderSettings;
  nvidia: AIProviderSettings;
  provider: AIProviderPreference;
  /** How much novel material each request carries: "eco" suits the free plans. */
  budget: AIBudgetLevel;
  /** Requests and approximate tokens spent today, per provider; `onHold` = seconds before a rate-limited provider is tried again. */
  usage: AIUsage & { onHold: Partial<Record<ProviderName, number>> };
  /** Demo mode (AI_PROVIDER=mock): the assistant answers with built-in examples and needs no key. */
  mock: boolean;
  /** True when ATELIER_ENV_FILE points the settings to another file than .env.local (tests). */
  customFile: boolean;
};

type ProviderInput = { key?: unknown; model?: unknown };
type AISettingsInput = { gemini?: ProviderInput; groq?: ProviderInput; mistral?: ProviderInput; openrouter?: ProviderInput; nvidia?: ProviderInput; provider?: unknown; budget?: unknown };

const NO_STORE = { "Cache-Control": "no-store" };

function mask(key: string): string {
  return key ? `••••${key.slice(-4)}` : "";
}

function providerPreference(): AIProviderPreference {
  const value = process.env.AI_PROVIDER?.trim().toLowerCase();
  return value === "gemini" || value === "groq" || value === "mistral" || value === "openrouter" || value === "nvidia" ? value : "auto";
}

function snapshot(fileProvider?: string): AISettingsResponse {
  const gemini = process.env.GEMINI_API_KEY?.trim() || "";
  const groq = process.env.GROQ_API_KEY?.trim() || "";
  const mistral = process.env.MISTRAL_API_KEY?.trim() || "";
  const openrouter = process.env.OPENROUTER_API_KEY?.trim() || "";
  const nvidia = process.env.NVIDIA_NIM_API_KEY?.trim() || "";
  const mock = isMockAI();
  const stored = fileProvider?.trim().toLowerCase();
  return {
    gemini: { configured: Boolean(gemini), masked: mask(gemini), model: geminiModel() },
    groq: { configured: Boolean(groq), masked: mask(groq), model: groqModel() },
    mistral: { configured: Boolean(mistral), masked: mask(mistral), model: mistralModel() },
    openrouter: { configured: Boolean(openrouter), masked: mask(openrouter), model: openRouterModel() },
    nvidia: { configured: Boolean(nvidia), masked: mask(nvidia), model: nvidiaNimModel() },
    // In demo mode the running preference is "mock"; show what the file asks for once demo mode is off.
    provider: mock ? (["gemini", "groq", "mistral", "openrouter", "nvidia"].includes(stored || "") ? stored as AIProviderPreference : "auto") : providerPreference(),
    budget: aiBudgetLevel(),
    usage: getAIUsage(),
    mock,
    customFile: envFileOverridden(),
  };
}

function forbidden(error: unknown): NextResponse | null {
  const message = error instanceof Error ? error.message : "";
  return message === "LOCAL_ONLY" || message === "CROSS_ORIGIN_BLOCKED"
    ? NextResponse.json({ error: message }, { status: 403, headers: NO_STORE })
    : null;
}

export async function GET(request: Request) {
  try {
    assertLocalRequest(request);
    const file = await readEnvFile();
    return NextResponse.json(snapshot(file.AI_PROVIDER), { headers: NO_STORE });
  } catch (error) {
    return forbidden(error) || NextResponse.json({ error: "AI_SETTINGS_READ_FAILED" }, { status: 500, headers: NO_STORE });
  }
}

class InvalidInput extends Error {}

function readKey(input: ProviderInput | undefined, name: EditableKey, changes: EnvChanges) {
  if (!input || input.key === undefined) return;
  if (input.key === null || input.key === "") {
    changes[name] = null;
    return;
  }
  if (typeof input.key !== "string") throw new InvalidInput("AI_KEY_INVALID_FORMAT");
  const key = input.key.trim();
  if (key.length < 10 || !isSafeEnvValue(key)) throw new InvalidInput("AI_KEY_INVALID_FORMAT");
  changes[name] = key;
}

function readModel(input: ProviderInput | undefined, name: EditableKey, changes: EnvChanges) {
  if (!input || input.model === undefined) return;
  if (input.model === null || input.model === "") {
    changes[name] = null;
    return;
  }
  if (typeof input.model !== "string" || !/^[A-Za-z0-9._/:-]{1,120}$/.test(input.model.trim())) {
    throw new InvalidInput("AI_MODEL_INVALID_FORMAT");
  }
  changes[name] = input.model.trim();
}

export async function POST(request: Request) {
  try {
    assertLocalRequest(request);
    const body = (await request.json().catch(() => null)) as AISettingsInput | null;
    if (!body || typeof body !== "object") throw new InvalidInput("AI_SETTINGS_INVALID");

    const changes: EnvChanges = {};
    readKey(body.gemini, "GEMINI_API_KEY", changes);
    readKey(body.groq, "GROQ_API_KEY", changes);
    readKey(body.mistral, "MISTRAL_API_KEY", changes);
    readKey(body.openrouter, "OPENROUTER_API_KEY", changes);
    readKey(body.nvidia, "NVIDIA_NIM_API_KEY", changes);
    readModel(body.gemini, "GEMINI_MODEL", changes);
    readModel(body.groq, "GROQ_MODEL", changes);
    readModel(body.mistral, "MISTRAL_MODEL", changes);
    readModel(body.openrouter, "OPENROUTER_MODEL", changes);
    readModel(body.nvidia, "NVIDIA_NIM_MODEL", changes);
    if (body.provider !== undefined) {
      if (body.provider !== "auto" && body.provider !== "gemini" && body.provider !== "groq" && body.provider !== "mistral" && body.provider !== "openrouter" && body.provider !== "nvidia") throw new InvalidInput("AI_PROVIDER_INVALID");
      changes.AI_PROVIDER = body.provider;
    }
    if (body.budget !== undefined) {
      if (body.budget !== "eco" && body.budget !== "standard" && body.budget !== "large") throw new InvalidInput("AI_BUDGET_INVALID");
      changes.AI_BUDGET = body.budget;
    }

    await updateEnvFile(changes);

    // Apply immediately: the provider reads process.env at call time.
    const demo = isMockAI();
    for (const [name, value] of Object.entries(changes) as Array<[EditableKey, string | null]>) {
      // Demo mode is chosen when the app is launched; the settings screen never switches it off by surprise.
      if (name === "AI_PROVIDER" && demo) continue;
      if (value === null) delete process.env[name];
      else process.env[name] = value;
    }

    const file = await readEnvFile();
    return NextResponse.json(snapshot(file.AI_PROVIDER), { headers: NO_STORE });
  } catch (error) {
    if (error instanceof InvalidInput) return NextResponse.json({ error: error.message }, { status: 400, headers: NO_STORE });
    return forbidden(error) || NextResponse.json({ error: "AI_SETTINGS_WRITE_FAILED" }, { status: 500, headers: NO_STORE });
  }
}
