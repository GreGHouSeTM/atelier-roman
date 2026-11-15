import { NextResponse } from "next/server";
import { askGemini, extractJson, getAIHttpStatus } from "@/lib/gemini";

export const runtime = "nodejs";

type TranslationItem = { id: string; text: string };

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      items?: TranslationItem[];
      targetLanguage?: "French" | "English" | "Russian";
      context?: { title?: string; genre?: string; synopsis?: string };
    };

    const allowedLanguages = ["French", "English", "Russian"];
    if (!body.targetLanguage || !allowedLanguages.includes(body.targetLanguage)) {
      return NextResponse.json({ error: "A supported target language is required." }, { status: 400 });
    }
    if (!Array.isArray(body.items) || body.items.length < 1 || body.items.length > 8) {
      return NextResponse.json({ error: "Provide between 1 and 8 text segments." }, { status: 400 });
    }

    const items = body.items;
    const valid = items.every((item) =>
      item &&
      typeof item.id === "string" &&
      item.id.length > 0 &&
      typeof item.text === "string" &&
      item.text.length > 0 &&
      item.text.length <= 5000
    );
    const totalCharacters = items.reduce((total, item) => total + (typeof item?.text === "string" ? item.text.length : 0), 0);
    if (!valid || totalCharacters > 10000) {
      return NextResponse.json({ error: "Translation batch is invalid or too large." }, { status: 400 });
    }

    const prompt = `You are a professional literary translator. Translate every supplied text segment into ${body.targetLanguage}.

NOVEL CONTEXT:
Title: ${(body.context?.title || "").slice(0, 300)}
Genre: ${(body.context?.genre || "").slice(0, 200)}
Synopsis: ${(body.context?.synopsis || "").slice(0, 1800)}

TRANSLATION REQUIREMENTS:
- Translate faithfully, naturally and fluently; write as a native literary author in the target language.
- Preserve meaning, narrative voice, point of view, tense, register, emotional tone and pacing.
- Preserve paragraph breaks, dialogue formatting, punctuation conventions and meaningful line breaks.
- Keep character names, place names, invented proper nouns and established terminology consistent. Do not transliterate names unless the text itself clearly uses an established localized form.
- Do not summarize, shorten, censor, add explanations or invent details.
- Do not translate the IDs. Return every ID exactly once.
- Each translated text must correspond to the input segment with the same ID.
- Return valid JSON only, with exactly this shape: {"items":[{"id":"same-id","text":"translated text"}]}.

TEXT SEGMENTS:
${JSON.stringify(items)}`;

    const response = await askGemini(prompt);
    const parsed = extractJson<{ items?: TranslationItem[] }>(response);
    if (!Array.isArray(parsed.items) || parsed.items.length !== items.length) {
      return NextResponse.json({ error: "TRANSLATION_RESPONSE_INCOMPLETE" }, { status: 502 });
    }

    const expectedIds = new Set(items.map((item) => item.id));
    const seen = new Set<string>();
    const translated = parsed.items.map((item) => {
      if (!item || typeof item.id !== "string" || typeof item.text !== "string" || !expectedIds.has(item.id) || seen.has(item.id) || !item.text.trim()) {
        throw new Error("TRANSLATION_RESPONSE_INVALID");
      }
      seen.add(item.id);
      return { id: item.id, text: item.text };
    });
    if (seen.size !== expectedIds.size) {
      return NextResponse.json({ error: "TRANSLATION_RESPONSE_INCOMPLETE" }, { status: 502 });
    }

    return NextResponse.json({ items: translated });
  } catch (error) {
    const message = error instanceof Error ? error.message : "UNKNOWN_AI_ERROR";
    return NextResponse.json({ error: message }, { status: getAIHttpStatus(error) });
  }
}
