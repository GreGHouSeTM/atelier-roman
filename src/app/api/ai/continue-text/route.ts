import { NextResponse } from "next/server";
import { askGemini } from "@/lib/gemini";
import type { BookProject } from "@/lib/types";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      project?: Partial<BookProject>;
      excerpt?: string;
      instruction?: string;
      locale?: "fr" | "en" | "ru";
    };
    if (!body.project) return NextResponse.json({ error: "Project context is required." }, { status: 400 });
    const project = body.project;
    const prompt = `You are the novelist's writing partner. Continue the manuscript, preserving its established style and continuity.

PROJECT BIBLE:
${JSON.stringify({ title: project.title, pitch: project.pitch, synopsis: project.synopsis, genre: project.genre, tone: project.tone, pointOfView: project.pointOfView, tense: project.tense, protagonistName: project.protagonistName, setting: project.setting, styleNotes: project.styleNotes }, null, 2)}

RECENT MANUSCRIPT:
${body.excerpt || "No manuscript text yet. Start with an opening scene that matches the project brief."}

AUTHOR INSTRUCTION:
${body.instruction || "Continue naturally for approximately 350 words."}

RULES:
- Write in ${project.storyLanguage || "French"}.
- Continue from the exact narrative point; do not summarize what has already happened.
- Do not contradict the established project details.
- Do not add headings or explanations unless they belong naturally in the novel.
- Return only the manuscript text.`;
    const text = await askGemini(prompt);
    return NextResponse.json({ text });
  } catch (error) {
    const message = error instanceof Error ? error.message : "UNKNOWN_AI_ERROR";
    return NextResponse.json({ error: message }, { status: message === "GEMINI_API_KEY_MISSING" ? 503 : 502 });
  }
}
