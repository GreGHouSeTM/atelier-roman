import { NextResponse } from "next/server";
import { askGemini, getAIHttpStatus } from "@/lib/gemini";
import type { BookProject, Character, Location } from "@/lib/types";

export const runtime = "nodejs";

const characterFields = new Set<keyof Character>(["name", "firstName", "lastName", "role", "age", "gender", "profession", "appearance", "personality", "motivation", "fear", "flaw", "secret", "arc", "voice", "notes"]);
const locationFields = new Set<keyof Location>(["name", "type", "description", "atmosphere", "history", "rules", "notes"]);

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      entity?: "character" | "location";
      fieldKey?: string;
      fieldLabel?: string;
      project?: Partial<BookProject>;
      draft?: Partial<Character | Location>;
      instruction?: string;
    };
    if (!body.project || !body.entity || !body.fieldKey || !body.fieldLabel) {
      return NextResponse.json({ error: "PROJECT_ENTITY_AND_FIELD_REQUIRED" }, { status: 400 });
    }
    const allowed = body.entity === "character" ? characterFields : locationFields;
    if (!allowed.has(body.fieldKey as never)) return NextResponse.json({ error: "FIELD_NOT_ALLOWED" }, { status: 400 });

    const language = body.project.storyLanguage || "French";
    const prompt = `You are a specialist in literary worldbuilding. Propose one high-quality value for the requested field.

NOVEL CONTEXT:
${JSON.stringify({ title: body.project.title, pitch: body.project.pitch, synopsis: body.project.synopsis, genre: body.project.genre, tone: body.project.tone, setting: body.project.setting, centralConflict: body.project.centralConflict }, null, 2)}

ENTITY TYPE: ${body.entity}
EXISTING ENTITY DATA:
${JSON.stringify(body.draft || {}, null, 2)}
REQUESTED FIELD: ${body.fieldLabel} (${body.fieldKey})
ADDITIONAL AUTHOR DIRECTION: ${body.instruction || "None"}

Rules:
- Write in ${language}.
- Fit the existing novel and entity data.
- Do not contradict existing facts.
- Avoid clichés, vague filler and generic phrases.
- Return only the proposed field value, without labels or Markdown.`;
    return NextResponse.json({ value: (await askGemini(prompt)).trim() });
  } catch (error) {
    const message = error instanceof Error ? error.message : "UNKNOWN_AI_ERROR";
    return NextResponse.json({ error: message }, { status: getAIHttpStatus(error) });
  }
}
