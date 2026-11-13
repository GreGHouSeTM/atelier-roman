import { NextResponse } from "next/server";
import { askGemini } from "@/lib/gemini";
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
      fieldKey?: keyof BookDraft;
      fieldLabel?: string;
      draft?: Partial<BookDraft>;
      locale?: Locale;
      instruction?: string;
    };

    if (!body.fieldKey || !body.fieldLabel) {
      return NextResponse.json({ error: "A field key and label are required." }, { status: 400 });
    }

    const locale: Locale = body.locale === "en" || body.locale === "ru" || body.locale === "fr" ? body.locale : "fr";
    const interfaceLanguage = languageNames[locale];
    const storyLanguage = body.draft?.storyLanguage?.trim() || interfaceLanguage;
    const prompt = `You are the creative development assistant of a professional novel-writing studio.

Task: propose a value for the field "${body.fieldLabel}" (internal key: ${body.fieldKey}) for the novel described below.

Novel context (JSON):
${JSON.stringify(body.draft ?? {}, null, 2)}

Additional author instruction: ${body.instruction?.trim() || "None"}

Rules:
- Reply in the novel's selected language: ${storyLanguage}. If the requested field is the storyLanguage field itself, return one language name localized for the interface (${localizedLanguageNames[locale]}), choosing the most suitable language for this project.
- Return only the proposed value, without a preamble, labels, quotation marks or Markdown fences.
- Keep it coherent with the existing project context.
- Do not contradict values already supplied by the author.
- If the field is a word count or chapter count, return only a reasonable integer.
- Keep the answer proportionate to the field: a title should be short, a synopsis can be several paragraphs.
- The author has the final say; this is a proposal, not canon.`;

    const suggestion = await askGemini(prompt);
    return NextResponse.json({ value: suggestion });
  } catch (error) {
    const message = error instanceof Error ? error.message : "UNKNOWN_AI_ERROR";
    const status = message === "GEMINI_API_KEY_MISSING" ? 503 : 502;
    return NextResponse.json({ error: message }, { status });
  }
}
