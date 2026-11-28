import { aiBudgetLevel, geminiModel, getAIUsage, groqModel, mistralModel, openRouterModel, nvidiaNimModel, isMockAI } from "@/lib/ai/provider";
import type { AISettingsResponse } from "@/app/api/settings/ai/route";
import { readWebAISettings, writeWebAISettings, type WebAISettings } from "@/lib/web/ai-runtime";

/**
 * Web version of /api/settings/ai: same answers as the local app's route, but the keys are kept in this
 * browser (localStorage) instead of .env.local. GET never returns a key, only its last four characters.
 */

const mask = (key: string) => (key ? `••••${key.slice(-4)}` : "");

function snapshot(): AISettingsResponse {
  const settings = readWebAISettings();
  const gemini = settings.GEMINI_API_KEY?.trim() || "";
  const groq = settings.GROQ_API_KEY?.trim() || "";
  const mistral = settings.MISTRAL_API_KEY?.trim() || "";
  const openrouter = settings.OPENROUTER_API_KEY?.trim() || "";
  const nvidia = settings.NVIDIA_NIM_API_KEY?.trim() || "";
  const provider = ["gemini", "groq", "mistral", "openrouter", "nvidia"].includes(settings.AI_PROVIDER || "") ? settings.AI_PROVIDER as AISettingsResponse["provider"] : "auto";
  return {
    gemini: { configured: Boolean(gemini), masked: mask(gemini), model: geminiModel() },
    groq: { configured: Boolean(groq), masked: mask(groq), model: groqModel() },
    mistral: { configured: Boolean(mistral), masked: mask(mistral), model: mistralModel() },
    openrouter: { configured: Boolean(openrouter), masked: mask(openrouter), model: openRouterModel() },
    nvidia: { configured: Boolean(nvidia), masked: mask(nvidia), model: nvidiaNimModel() },
    provider,
    budget: aiBudgetLevel(),
    usage: getAIUsage(),
    mock: isMockAI(),
    customFile: false,
  };
}

export async function GET() {
  return Response.json(snapshot());
}

type ProviderInput = { key?: unknown; model?: unknown };
type Input = { gemini?: ProviderInput; groq?: ProviderInput; mistral?: ProviderInput; openrouter?: ProviderInput; nvidia?: ProviderInput; provider?: unknown; budget?: unknown };

function apply(settings: WebAISettings, name: keyof WebAISettings, value: unknown, check: (value: string) => boolean): string | null {
  if (value === undefined) return null;
  if (value === null || value === "") {
    delete settings[name];
    return null;
  }
  if (typeof value !== "string" || !check(value.trim())) return "AI_SETTINGS_INVALID";
  settings[name] = value.trim();
  return null;
}

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as Input | null;
  if (!body || typeof body !== "object") return Response.json({ error: "AI_SETTINGS_INVALID" }, { status: 400 });
  const settings = readWebAISettings();
  const isKey = (value: string) => value.length >= 10 && /^[\x21-\x7e]+$/.test(value);
  const isModel = (value: string) => /^[A-Za-z0-9._/:-]{1,120}$/.test(value);
  const errors = [
    apply(settings, "GEMINI_API_KEY", body.gemini?.key, isKey),
    apply(settings, "GROQ_API_KEY", body.groq?.key, isKey),
    apply(settings, "MISTRAL_API_KEY", body.mistral?.key, isKey),
    apply(settings, "OPENROUTER_API_KEY", body.openrouter?.key, isKey),
    apply(settings, "NVIDIA_NIM_API_KEY", body.nvidia?.key, isKey),
    apply(settings, "GEMINI_MODEL", body.gemini?.model, isModel),
    apply(settings, "GROQ_MODEL", body.groq?.model, isModel),
    apply(settings, "MISTRAL_MODEL", body.mistral?.model, isModel),
    apply(settings, "OPENROUTER_MODEL", body.openrouter?.model, isModel),
    apply(settings, "NVIDIA_NIM_MODEL", body.nvidia?.model, isModel),
    apply(settings, "AI_PROVIDER", body.provider, (value) => ["auto", "gemini", "groq", "mistral", "openrouter", "nvidia"].includes(value)),
    apply(settings, "AI_BUDGET", body.budget, (value) => ["eco", "standard", "large"].includes(value)),
  ].filter(Boolean);
  if (errors.length) return Response.json({ error: errors[0] }, { status: 400 });
  writeWebAISettings(settings);
  return Response.json(snapshot());
}
