import { NextResponse } from "next/server";
import { askGemini, extractJson, getAIHttpStatus } from "@/lib/gemini";
import type { BookDraft, Locale } from "@/lib/types";

export const runtime = "nodejs";

const languageNames: Record<Locale, string> = {
  fr: "French",
  en: "English",
  ru: "Russian",
};

const localizedLanguageNames: Record<Locale, string> = {
  fr: "Français",
  en: "English",
  ru: "Русский",
};

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      draft?: Partial<BookDraft>;
      idea?: string;
      locale?: Locale;
      mode?: "simple" | "advanced";
      instruction?: string;
    };

    const locale: Locale = body.locale === "en" || body.locale === "ru" || body.locale === "fr" ? body.locale : "fr";
    const interfaceLanguage = languageNames[locale];
    const storyLanguage = body.draft?.storyLanguage?.trim() || interfaceLanguage;
    const prompt = `You are the creative development director of a professional novel-writing studio.

Create a coherent, original and usable novel setup from the author's free-form idea. Do not require the author to know literary terminology or to provide a complete brief.

AUTHOR'S ORIGINAL IDEA:
${body.idea?.trim() || "No separate idea was supplied; work from the existing draft."}

Author's current choices (JSON):
${JSON.stringify(body.draft ?? {}, null, 2)}

Mode: ${body.mode || "simple"}
Additional direction: ${body.instruction?.trim() || "None"}

Return a single valid JSON object with exactly these string keys:
${Object.keys({
      title: "", subtitle: "", pitch: "", synopsis: "", genre: "", subgenre: "", themes: "", tone: "", pointOfView: "", tense: "", setting: "", era: "", targetAudience: "", protagonistName: "", protagonistAge: "", protagonistProfession: "", centralConflict: "", ending: "", styleNotes: "", targetWords: "", targetChapters: "", storyLanguage: "",
    }).join(", ")}

Rules:
- Write all creative content in the selected novel language: ${storyLanguage}. The storyLanguage field itself must contain a language name localized for the interface (${localizedLanguageNames[locale]}) if you need to choose it.
- Treat the author's original idea as the foundation of the novel. Preserve its core premise, emotional intent and any named characters or details.
- Preserve every non-empty author-provided value exactly. Do not replace or reinterpret it.
- Complete empty fields only. Do not invent contradictory facts.
- When the original idea is short or incomplete, develop it with concrete, distinctive creative choices rather than generic filler. Do not merely paraphrase the idea.
- Keep the story distinctive, internally coherent and suitable for a full-length novel.
- targetWords and targetChapters must be numeric strings. Use the author's existing target if already supplied.
- Use a practical, coherent synopsis of roughly 150–250 words with a beginning, escalation, major turning point and ending direction. Avoid generic filler.
- Return JSON only: no Markdown, no code fences and no comments.`;

    const raw = await askGemini(prompt);
    const values = extractJson<Partial<BookDraft>>(raw);
    return NextResponse.json({ values });
  } catch (error) {
    const message = error instanceof Error ? error.message : "UNKNOWN_AI_ERROR";
    return NextResponse.json({ error: message }, { status: getAIHttpStatus(error) });
  }
}
