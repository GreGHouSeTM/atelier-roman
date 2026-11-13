import { NextResponse } from "next/server";
import { askGemini } from "@/lib/gemini";
import type { BookProject, Chapter, Scene } from "@/lib/types";

export const runtime = "nodejs";

const chapterFields = new Set(["title", "summary", "objective", "turningPoint", "wordTarget"]);
const sceneFields = new Set(["title", "summary", "objective"]);

type RequestBody = {
  entity?: "chapter" | "scene";
  fieldKey?: string;
  fieldLabel?: string;
  project?: Partial<BookProject>;
  chapter?: Chapter;
  scene?: Scene;
  locale?: "fr" | "en" | "ru";
  instruction?: string;
};

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as RequestBody;
    if (!body.project || !body.entity || !body.fieldKey || !body.fieldLabel || !body.chapter) {
      return NextResponse.json({ error: "PROJECT_CHAPTER_AND_FIELD_REQUIRED" }, { status: 400 });
    }
    const allowed = body.entity === "chapter" ? chapterFields : sceneFields;
    if (!allowed.has(body.fieldKey)) return NextResponse.json({ error: "FIELD_NOT_ALLOWED" }, { status: 400 });
    if (body.entity === "scene" && !body.scene) {
      return NextResponse.json({ error: "SCENE_REQUIRED" }, { status: 400 });
    }

    const project = body.project;
    const chapter = body.chapter;
    const language = project.storyLanguage || (body.locale === "ru" ? "Russian" : body.locale === "en" ? "English" : "French");
    const currentValue = body.entity === "chapter"
      ? chapter[body.fieldKey as keyof Chapter]
      : body.scene?.[body.fieldKey as keyof Scene];
    const prompt = `You are a professional fiction editor helping an author develop a novel outline.

NOVEL CONTEXT:
${JSON.stringify({ title: project.title, pitch: project.pitch, synopsis: project.synopsis, genre: project.genre, tone: project.tone, setting: project.setting, characters: (project.characters || []).map((item) => ({ name: item.name, role: item.role, motivation: item.motivation })), locations: (project.locations || []).map((item) => ({ name: item.name, description: item.description })) }, null, 2)}

CHAPTER CONTEXT:
${JSON.stringify({ number: chapter.number, title: chapter.title, summary: chapter.summary, objective: chapter.objective, turningPoint: chapter.turningPoint, wordTarget: chapter.wordTarget, scenes: chapter.scenes.map((item) => ({ title: item.title, summary: item.summary, objective: item.objective })) }, null, 2)}

TARGET: ${body.entity}
FIELD: ${body.fieldLabel} (${body.fieldKey})
CURRENT VALUE: ${String(currentValue ?? "")}
SCENE CONTEXT: ${JSON.stringify(body.scene ? { title: body.scene.title, summary: body.scene.summary, objective: body.scene.objective } : null)}
AUTHOR DIRECTION: ${body.instruction || "No additional direction."}

RULES:
- Write in ${language}.
- Fit the existing premise, chapter purpose and surrounding scene sequence.
- Do not contradict established facts or duplicate another scene's purpose.
- Be concrete, distinctive and narratively useful; avoid generic filler.
- For wordTarget, return only a reasonable positive integer.
- Return only the field value. No labels, preamble or Markdown.`;

    const value = (await askGemini(prompt)).trim();
    if (!value) return NextResponse.json({ error: "EMPTY_AI_RESPONSE" }, { status: 502 });
    return NextResponse.json({ value });
  } catch (error) {
    const message = error instanceof Error ? error.message : "UNKNOWN_AI_ERROR";
    return NextResponse.json({ error: message }, { status: message === "GEMINI_API_KEY_MISSING" ? 503 : 502 });
  }
}
