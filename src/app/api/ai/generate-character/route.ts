import { NextResponse } from "next/server";
import { askGemini, extractJson, getAIHttpStatus } from "@/lib/gemini";
import type { BookProject, Character } from "@/lib/types";
import { getCharacterNameParts } from "@/lib/characters";

export const runtime = "nodejs";

type CharacterProposal = Omit<Character, "id">;

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as { project?: Partial<BookProject>; draft?: Partial<Character>; instruction?: string; existing?: Character[] };
    if (!body.project) return NextResponse.json({ error: "Project context is required." }, { status: 400 });
    const language = body.project.storyLanguage || "French";
    const prompt = `You are a professional character designer for a literary novel.

NOVEL CONTEXT:
${JSON.stringify({ title: body.project.title, pitch: body.project.pitch, synopsis: body.project.synopsis, genre: body.project.genre, tone: body.project.tone, setting: body.project.setting, centralConflict: body.project.centralConflict }, null, 2)}

PARTIAL CHARACTER SHEET (preserve every non-empty value exactly):
${JSON.stringify(body.draft || {}, null, 2)}

NAME HANDLING:
- The firstName and lastName are two independent fields.
- If firstName is already supplied, keep it exactly and invent a fitting lastName if that field is empty.
- If lastName is already supplied, keep it exactly and invent a fitting firstName only when that field is empty.
- The legacy name field, when present, is the combined display name and must not override the split fields.

EXISTING CHARACTERS (avoid duplicating their names, roles and narrative functions):
${JSON.stringify((body.existing || []).map(({ name, role, motivation }) => ({ name, role, motivation })), null, 2)}

AUTHOR REQUEST:
${body.instruction || "Create a compelling, layered protagonist who fits this novel."}

Return one JSON object with exactly these string fields: firstName, lastName, role, age, gender, profession, appearance, personality, motivation, fear, flaw, secret, arc, voice, notes. Do not return the legacy name field; the application builds it from firstName and lastName.

Rules:
- Write in ${language}.
- Preserve the author's non-empty character fields exactly. Complete only missing fields.
- Create a psychologically nuanced character with contradictions, agency and a clear narrative function.
- Avoid generic traits and clichés. Make each detail usable in scenes.
- The secret must create potential story consequences, not just be decorative.
- The arc describes a possible evolution, not a predetermined personality change.
- JSON only. No Markdown fences or commentary.`;
    const raw = await askGemini(prompt);
    const character = extractJson<CharacterProposal>(raw);
    const parts = getCharacterNameParts(character);
    const normalized = {
      ...character,
      firstName: parts.firstName,
      lastName: parts.lastName,
      name: [parts.firstName, parts.lastName].filter(Boolean).join(" "),
    };
    if (!normalized.firstName || !normalized.role) return NextResponse.json({ error: "AI_CHARACTER_INCOMPLETE" }, { status: 502 });
    return NextResponse.json({ character: normalized });
  } catch (error) {
    const message = error instanceof Error ? error.message : "UNKNOWN_AI_ERROR";
    return NextResponse.json({ error: message }, { status: getAIHttpStatus(error) });
  }
}
