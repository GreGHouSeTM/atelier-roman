import { NextResponse } from "next/server";
import { askGemini, extractJson } from "@/lib/gemini";
import type { BookProject, Character } from "@/lib/types";

export const runtime = "nodejs";

type CharacterProposal = Omit<Character, "id">;

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as { project?: Partial<BookProject>; instruction?: string; existing?: Character[] };
    if (!body.project) return NextResponse.json({ error: "Project context is required." }, { status: 400 });
    const language = body.project.storyLanguage || "French";
    const prompt = `You are a professional character designer for a literary novel.

NOVEL CONTEXT:
${JSON.stringify({ title: body.project.title, pitch: body.project.pitch, synopsis: body.project.synopsis, genre: body.project.genre, tone: body.project.tone, setting: body.project.setting, centralConflict: body.project.centralConflict }, null, 2)}

EXISTING CHARACTERS (avoid duplicating their names, roles and narrative functions):
${JSON.stringify((body.existing || []).map(({ name, role, motivation }) => ({ name, role, motivation })), null, 2)}

AUTHOR REQUEST:
${body.instruction || "Create a compelling, layered protagonist who fits this novel."}

Return one JSON object with exactly these string fields: name, role, age, gender, profession, appearance, personality, motivation, fear, flaw, secret, arc, voice, notes.

Rules:
- Write in ${language}.
- Create a psychologically nuanced character with contradictions, agency and a clear narrative function.
- Avoid generic traits and clichés. Make each detail usable in scenes.
- The secret must create potential story consequences, not just be decorative.
- The arc describes a possible evolution, not a predetermined personality change.
- JSON only. No Markdown fences or commentary.`;
    const raw = await askGemini(prompt);
    const character = extractJson<CharacterProposal>(raw);
    if (!character.name || !character.role) return NextResponse.json({ error: "AI_CHARACTER_INCOMPLETE" }, { status: 502 });
    return NextResponse.json({ character });
  } catch (error) {
    const message = error instanceof Error ? error.message : "UNKNOWN_AI_ERROR";
    return NextResponse.json({ error: message }, { status: message === "GEMINI_API_KEY_MISSING" ? 503 : 502 });
  }
}
