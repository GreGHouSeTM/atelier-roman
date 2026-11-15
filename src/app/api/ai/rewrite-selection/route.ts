import { NextResponse } from "next/server";
import { askGemini } from "@/lib/gemini";
import type { BookProject } from "@/lib/types";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      project?: Partial<BookProject>;
      selectedText?: string;
      before?: string;
      after?: string;
      instruction?: string;
    };
    if (!body.project || !body.selectedText?.trim()) {
      return NextResponse.json({ error: "PROJECT_AND_SELECTED_TEXT_REQUIRED" }, { status: 400 });
    }

    const project = body.project;
    const prompt = `You are a careful literary editor working inside a novel-writing studio. Rewrite only the selected passage.

NOVEL BIBLE:
${JSON.stringify({ title: project.title, pitch: project.pitch, synopsis: project.synopsis, genre: project.genre, tone: project.tone, pointOfView: project.pointOfView, tense: project.tense, setting: project.setting, era: project.era, characters: (project.characters || []).map((item) => ({ name: item.name, role: item.role, personality: item.personality, voice: item.voice })), locations: (project.locations || []).map((item) => ({ name: item.name, description: item.description, atmosphere: item.atmosphere })) }, null, 2)}

IMMEDIATE CONTEXT BEFORE THE SELECTION:
${(body.before || "").slice(-3500)}

PASSAGE TO REWRITE (this is the only text that may be replaced):
${body.selectedText}

IMMEDIATE CONTEXT AFTER THE SELECTION:
${(body.after || "").slice(0, 3500)}

AUTHOR INSTRUCTION:
${body.instruction?.trim() || "Improve the literary quality, flow and precision while preserving the meaning and approximate length."}

STRICT RULES:
- Write in ${project.storyLanguage || "French"}.
- Preserve the established point of view, narrative tense, character voices and facts.
- Do not add events, reveal new information, or change what happens.
- Respect the context before and after so the rewritten passage connects naturally.
- Keep approximately the same length unless the author's instruction asks otherwise.
- Return only the replacement passage. Do not include explanations, quotation marks or Markdown. `;

    const text = (await askGemini(prompt)).trim();
    if (!text) return NextResponse.json({ error: "EMPTY_AI_RESPONSE" }, { status: 502 });
    return NextResponse.json({ text });
  } catch (error) {
    const message = error instanceof Error ? error.message : "UNKNOWN_AI_ERROR";
    return NextResponse.json({ error: message }, { status: message === "GEMINI_API_KEY_MISSING" ? 503 : 502 });
  }
}
