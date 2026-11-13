import { GoogleGenAI } from "@google/genai";

let client: GoogleGenAI | undefined;

function getClient() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new Error("GEMINI_API_KEY_MISSING");
  if (!client) client = new GoogleGenAI({ apiKey });
  return client;
}

export async function askGemini(prompt: string) {
  const model = process.env.GEMINI_MODEL || "gemini-3.8-flash";
  const response = await getClient().interactions.create({
    model,
    input: prompt,
    // Atelier Roman keeps its own narrative memory; it does not need Gemini-side conversation history.
    store: false,
  });
  const text = response.output_text?.trim();
  if (!text) throw new Error("EMPTY_AI_RESPONSE");
  return text;
}

export function extractJson<T>(text: string): T {
  const cleaned = text.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "").trim();
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("INVALID_AI_JSON");
  return JSON.parse(cleaned.slice(start, end + 1)) as T;
}
