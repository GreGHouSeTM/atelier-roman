import { NextResponse } from "next/server";
import { askGemini, extractJson, getAIHttpStatus } from "@/lib/gemini";
import type { BookProject, Character } from "@/lib/types";
import { getCharacterFullName, getCharacterNameParts } from "@/lib/characters";

export const runtime = "nodejs";

type CharacterProposal = Omit<Character, "id">;

function comparableName(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/\\p{Diacritic}/gu, "")
    .toLocaleLowerCase()
    .replace(/[^\\p{L}\\p{N}]/gu, "");
}

function hasDuplicateFullName(character: CharacterProposal, existing: Character[]): boolean {
  const candidate = getCharacterFullName(character);
  if (!candidate) return false;
  const normalizedCandidate = comparableName(candidate);
  return existing.some((item) => {
    const existingName = getCharacterFullName(item) || item.name;
    return Boolean(existingName) && comparableName(existingName) === normalizedCandidate;
  });
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      project?: Partial<BookProject>;
      draft?: Partial<Character>;
      instruction?: string;
      existing?: Character[];
    };
    if (!body.project) return NextResponse.json({ error: "Project context is required." }, { status: 400 });

    const draft = body.draft || {};
    const cast = body.existing || body.project.characters || [];
    const editingExistingCharacter = Boolean(draft.id && cast.some((item) => item.id === draft.id));
    const existingCharacters = cast.filter((item) => item.id !== draft.id);
    const protagonistAlreadyDefined = Boolean(body.project.protagonistName?.trim() || existingCharacters.length);
    const language = body.project.storyLanguage || "French";

    const authorDirection = body.instruction?.trim() || (
      editingExistingCharacter
        ? "Complete and deepen this existing character while preserving their established identity and role."
        : protagonistAlreadyDefined
          ? "Create a new supporting character who fills a distinct narrative need in this particular story. Do not create a second protagonist."
          : "Create the central protagonist of this novel, grounded in the specific story pitch."
    );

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

    const existingCast = existingCharacters.map((item) => ({
      name: getCharacterFullName(item) || item.name,
      role: item.role,
      profession: item.profession,
      motivation: item.motivation,
      secret: item.secret,
    }));

    const prompt = [
      "You are a professional character designer and story editor for a literary novel.",
      "Your first duty is to understand the author's actual story, not to invent a generic character.",
      "",
      "NOVEL CONTEXT — treat the pitch, original idea and synopsis as the source of truth:",
      JSON.stringify(novelContext, null, 2),
      "",
      "PARTIAL CHARACTER SHEET — preserve every non-empty value exactly:",
      JSON.stringify(draft, null, 2),
      "",
      "NAME HANDLING:",
      "- firstName and lastName are independent fields.",
      "- If firstName is supplied, preserve it exactly and invent a fitting lastName only if lastName is empty.",
      "- If lastName is supplied, preserve it exactly and invent a fitting firstName only if firstName is empty.",
      "- If either name field is empty, invent a name that does not reproduce an existing character's full name.",
      "- The legacy name field is only a display compatibility field. It must never override firstName or lastName.",
      "",
      "EXISTING CAST — do not repeat their full names, narrative roles or story functions:",
      JSON.stringify(existingCast, null, 2),
      "",
      "AUTHOR DIRECTION:",
      authorDirection,
      "",
      "CHARACTER DESIGN REQUIREMENTS:",
      "- Read the pitch carefully. The character's narrative role, motivation, fears, secret and possible evolution must arise from this novel's actual conflict, setting and themes.",
      "- Explain through the character's role, motivation or notes how this person connects to the protagonist and/or the central conflict.",
      "- Choose a distinct story function genuinely useful to this plot: for example an antagonist, ally, witness, rival, relative, mentor, accomplice or another role suggested by the pitch. Do not pick a random archetype.",
      "- When the cast already contains characters, assume the central protagonist is already established. Create a complementary character with a different function, unless the author's explicit direction asks otherwise.",
      "- Do not recycle the same basic character concept with a different name. Avoid repeating the cast's professions, motivations, secrets and relationships unless the pitch gives a clear reason.",
      "- If the pitch is too sparse to justify a specific detail, make a restrained, plausible choice instead of adding elaborate unrelated subplots.",
      "",
      "Return one JSON object with exactly these string fields: firstName, lastName, role, age, gender, profession, appearance, personality, motivation, fear, flaw, secret, arc, voice, notes. Do not return the legacy name field; the application builds it from firstName and lastName.",
      "",
      "Rules:",
      "- Write in " + language + ".",
      "- Preserve the author's non-empty character fields exactly. Complete only missing fields.",
      "- Create a psychologically nuanced character with contradictions, agency and a clear narrative function.",
      "- Avoid generic traits and clichés. Make each detail usable in scenes.",
      "- The secret must create potential story consequences, not just be decorative.",
      "- The arc describes a possible evolution, not a predetermined personality change.",
      "- JSON only. No Markdown fences or commentary.",
    ].join("\\n");

    let character = extractJson<CharacterProposal>(await askGemini(prompt));
    if (hasDuplicateFullName(character, existingCharacters)) {
      const retryPrompt = [
        prompt,
        "",
        "STRICT CORRECTION:",
        "Your previous answer reused an existing character's full name. That answer is rejected.",
        "Generate a completely different full name and a genuinely distinct character concept.",
        "Do not reuse any of these names: " + existingCast.map((item) => item.name).filter(Boolean).join(", "),
        "Return the complete corrected JSON object only.",
      ].join("\\n");
      character = extractJson<CharacterProposal>(await askGemini(retryPrompt));
      if (hasDuplicateFullName(character, existingCharacters)) {
        return NextResponse.json({ error: "AI_CHARACTER_DUPLICATE_NAME: the AI repeated an existing character name. Please try again or enter a name manually." }, { status: 502 });
      }
    }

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
