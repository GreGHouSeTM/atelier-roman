import { NextResponse } from "next/server";
import { askGemini } from "@/lib/gemini";
import type { BookProject, Chapter, Scene } from "@/lib/types";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      project?: Partial<BookProject>;
      chapter?: Chapter;
      scene?: Scene;
      previousText?: string;
    };
    if (!body.project || !body.chapter || !body.scene) {
      return NextResponse.json({ error: "Project, chapter and scene are required." }, { status: 400 });
    }

    const p = body.project;
    const chapter = body.chapter;
    const scene = body.scene;
    const language = p.storyLanguage || "French";
    const otherScenes = chapter.scenes
      .filter((item) => item.id !== scene.id && item.text?.trim())
      .map((item) => ({ title: item.title, summary: item.summary, text: item.text.slice(-1800) }));
    const recentEvents = (p.chapters || [])
      .filter((item) => item.number < chapter.number)
      .slice(-5)
      .map((item) => ({ number: item.number, title: item.title, summary: item.summary }));

    const prompt = `You are the novelist and scene writer for a long-form literary project. Write the complete scene described below.

NOVEL BIBLE:
${JSON.stringify({
      title: p.title, pitch: p.pitch, synopsis: p.synopsis, genre: p.genre, subgenre: p.subgenre,
      themes: p.themes, tone: p.tone, pointOfView: p.pointOfView, tense: p.tense, setting: p.setting,
      era: p.era, targetAudience: p.targetAudience, centralConflict: p.centralConflict,
      protagonistName: p.protagonistName, protagonistAge: p.protagonistAge, protagonistProfession: p.protagonistProfession,
      ending: p.ending, styleNotes: p.styleNotes,
    }, null, 2)}

RELEVANT CHARACTERS:
${JSON.stringify((p.characters || []).map((c) => ({ name: c.name, role: c.role, age: c.age, personality: c.personality, motivation: c.motivation, fear: c.fear, secret: c.secret, arc: c.arc, voice: c.voice })), null, 2)}

RELEVANT LOCATIONS:
${JSON.stringify((p.locations || []).map((l) => ({ name: l.name, description: l.description, atmosphere: l.atmosphere, rules: l.rules })), null, 2)}

RECENT STORY EVENTS:
${JSON.stringify(recentEvents, null, 2)}

CURRENT CHAPTER:
${JSON.stringify({ number: chapter.number, title: chapter.title, summary: chapter.summary, objective: chapter.objective, turningPoint: chapter.turningPoint }, null, 2)}

SCENE TO WRITE:
${JSON.stringify({ title: scene.title, summary: scene.summary, objective: scene.objective }, null, 2)}

OTHER WRITTEN SCENES IN THIS CHAPTER:
${JSON.stringify(otherScenes, null, 2)}

PREVIOUS MANUSCRIPT CONTEXT:
${(body.previousText || "").slice(-6500)}

STRICT WRITING RULES:
- Write in ${language}.
- Aim for approximately ${Math.max(350, Math.min(1800, Math.round((chapter.wordTarget || 2400) / Math.max(1, chapter.scenes.length || 3))))} words. A natural ending is more important than hitting an exact count.
- Write polished, publication-quality literary prose, not an outline or a summary.
- Start directly with the scene. Do not add a scene heading, chapter heading, commentary, or explanation.
- Respect the project's point of view, tense, tone, character voices and established facts.
- Advance the scene's objective and create a meaningful change by its end.
- Do not repeat events already present in the supplied context.
- Do not resolve the novel's central conflict prematurely.
- Return only the scene manuscript text.`;

    const text = await askGemini(prompt);
    return NextResponse.json({ text });
  } catch (error) {
    const message = error instanceof Error ? error.message : "UNKNOWN_AI_ERROR";
    return NextResponse.json({ error: message }, { status: message === "GEMINI_API_KEY_MISSING" ? 503 : 502 });
  }
}
