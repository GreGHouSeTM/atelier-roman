import { NextResponse } from "next/server";
import { askGemini, extractJson } from "@/lib/gemini";
import type { BookProject, Location } from "@/lib/types";

export const runtime = "nodejs";
type LocationProposal = Omit<Location, "id">;

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as { project?: Partial<BookProject>; instruction?: string; existing?: Location[]; draft?: Partial<Location> };
    if (!body.project) return NextResponse.json({ error: "PROJECT_CONTEXT_REQUIRED" }, { status: 400 });
    const language = body.project.storyLanguage || "French";
    const prompt = `You are an expert fictional setting designer. Create one memorable and reusable location for this novel.

NOVEL CONTEXT:
${JSON.stringify({ title: body.project.title, pitch: body.project.pitch, synopsis: body.project.synopsis, genre: body.project.genre, tone: body.project.tone, setting: body.project.setting, era: body.project.era }, null, 2)}

EXISTING LOCATIONS (avoid duplicates):
${JSON.stringify((body.existing || []).map(({ name, type, description }) => ({ name, type, description })), null, 2)}

PARTIAL LOCATION DATA TO PRESERVE:
${JSON.stringify(body.draft || {}, null, 2)}

AUTHOR DIRECTION:
${body.instruction || "Create a location that can support several meaningful scenes."}

Return exactly these string fields: name, type, description, atmosphere, history, rules, notes.
Rules: write in ${language}; complete missing data; preserve non-empty supplied values exactly; make the location distinctive, usable and internally coherent; JSON only.`;
    const location = extractJson<LocationProposal>(await askGemini(prompt));
    if (!location.name || !location.description) return NextResponse.json({ error: "AI_LOCATION_INCOMPLETE" }, { status: 502 });
    return NextResponse.json({ location });
  } catch (error) {
    const message = error instanceof Error ? error.message : "UNKNOWN_AI_ERROR";
    return NextResponse.json({ error: message }, { status: message === "GEMINI_API_KEY_MISSING" ? 503 : 502 });
  }
}
