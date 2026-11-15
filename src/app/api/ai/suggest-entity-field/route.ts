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
    const draftForPrompt = { ...(body.draft || {}) } as Record<string, unknown>;

    // A field-level suggestion is a replacement, not a completion.
    // Hide the selected field's old value from the model so it cannot anchor
    // its answer to the very text the author wants to change.
    delete draftForPrompt[body.fieldKey];
    if (body.entity === "character" && (body.fieldKey === "firstName" || body.fieldKey === "lastName" || body.fieldKey === "name")) {
      // The legacy combined name could otherwise reintroduce the old first or last name.
      delete draftForPrompt.name;
    }

    const novelContext = {
      originalIdea: body.project.originalIdea,
      title: body.project.title,
      pitch: body.project.pitch,
      synopsis: body.project.synopsis,
      genre: body.project.genre,
      subgenre: body.project.subgenre,
      themes: body.project.themes,
      tone: body.project.tone,
      setting: body.project.setting,
      era: body.project.era,
      centralConflict: body.project.centralConflict,
      protagonistName: body.project.protagonistName,
      protagonistAge: body.project.protagonistAge,
      protagonistProfession: body.project.protagonistProfession,
    };

    const prompt = [
      "You are a specialist literary novelist and story editor. Suggest a fresh replacement for exactly one field.",
      "",
      "NOVEL CONTEXT — use the pitch, original idea and synopsis to ground the suggestion:",
      JSON.stringify(novelContext, null, 2),
      "",
      "ENTITY TYPE: " + body.entity,
      "EXISTING ENTITY DATA (the requested field has deliberately been omitted):",
      JSON.stringify(draftForPrompt, null, 2),
      "",
      "REQUESTED FIELD: " + body.fieldLabel + " (" + body.fieldKey + ")",
      "AUTHOR DIRECTION: " + (body.instruction?.trim() || "Propose a different, stronger value that fits the novel."),
      "",
      "Rules:",
      "- Write in " + language + ".",
      "- This is a replacement. Do not repeat, paraphrase or preserve the previous value of the requested field.",
      "- Base the new value on the novel pitch and the other supplied entity facts.",
      "- Preserve every other established fact; change only the requested field.",
      "- For firstName or lastName, provide only that name component, not a full name.",
      "- Avoid generic filler, clichés and unnecessary explanations.",
      "- Return only the proposed field value, without labels or Markdown.",
    ].join("\n");

    return NextResponse.json({ value: (await askGemini(prompt)).trim() });
  } catch (error) {
    const message = error instanceof Error ? error.message : "UNKNOWN_AI_ERROR";
    return NextResponse.json({ error: message }, { status: getAIHttpStatus(error) });
  }
}
