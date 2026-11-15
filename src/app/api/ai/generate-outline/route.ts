import { NextResponse } from "next/server";
import { askGeminiJson, getAIHttpStatus } from "@/lib/gemini";
import type { BookProject, Locale } from "@/lib/types";

export const runtime = "nodejs";

const languageNames: Record<Locale, string> = { fr: "French", en: "English", ru: "Russian" };

type OutlineChapter = {
  number: number;
  title: string;
  summary: string;
  objective: string;
  turningPoint: string;
  wordTarget: number;
  scenes: Array<{ title: string; summary: string; objective: string }>;
};

type OutlineResult = { chapters: OutlineChapter[] };

const CHAPTERS_PER_REQUEST = 2;

function buildOutlinePrompt(input: {
  project: Partial<BookProject>;
  locale: Locale;
  startNumber: number;
  count: number;
  previous: Array<{ number: number; title: string; summary: string }>;
  protectedChapters: Array<{ number: number; title: string; summary: string; objective?: string; turningPoint?: string }>;
}): string {
  const { project, locale, startNumber, count, previous, protectedChapters } = input;
  const language = project.storyLanguage || languageNames[locale];

  return `You are a senior fiction plot architect. Build a detailed, coherent chapter outline for the novel below.

NOVEL BIBLE:
${JSON.stringify({
  title: project.title,
  pitch: project.pitch,
  synopsis: project.synopsis,
  genre: project.genre,
  subgenre: project.subgenre,
  themes: project.themes,
  tone: project.tone,
  pointOfView: project.pointOfView,
  tense: project.tense,
  setting: project.setting,
  era: project.era,
  protagonistName: project.protagonistName,
  protagonistAge: project.protagonistAge,
  protagonistProfession: project.protagonistProfession,
  centralConflict: project.centralConflict,
  ending: project.ending,
  styleNotes: project.styleNotes,
  targetWords: project.targetWords,
  targetChapters: project.targetChapters,
}, null, 2)}

PREVIOUS CHAPTERS (continuity reference):
${JSON.stringify(previous, null, 2)}

LOCKED CHAPTERS (fixed story anchors; these chapters must never be rewritten):
${JSON.stringify(protectedChapters, null, 2)}

Generate exactly ${count} chapters, numbered ${startNumber} through ${startNumber + count - 1}. The entire book aims for approximately ${project.targetChapters || "30"} chapters and ${project.targetWords || "80000"} words.

For every chapter provide:
- number: integer
- title: evocative but not generic
- summary: 80–130 words, concrete events and consequences
- objective: dramatic function of the chapter
- turningPoint: important change, reveal or decision
- wordTarget: integer estimate
- scenes: 3 or 4 scenes, each with title, summary and objective

RULES:
- Write all creative content in ${language}.
- Preserve the established premise, characters, genre and ending direction.
- Ensure causality: every chapter follows from prior events and advances the central conflict.
- Vary rhythm and scene types. Do not repeat the same dramatic beat.
- Build escalation and leave unresolved threads intentionally, not accidentally.
- Do not resolve the entire central conflict before the final chapters.
- If previous chapters are supplied, continue their events without retelling them.
- Locked chapters are fixed story anchors. Respect their established facts, choices, reveals, characters and consequences.
- When a locked chapter occurs after the chapters you are generating, build a believable progression toward it without contradicting it or prematurely repeating its events.
- Never generate a replacement for a locked chapter; only return the exact requested chapter numbers.
- Output valid JSON only with the shape {"chapters":[...]}. No Markdown fences or commentary.`;
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      project?: Partial<BookProject>;
      locale?: Locale;
      startNumber?: number;
      count?: number;
      previousOutline?: Array<{ number: number; title: string; summary: string }>;
      protectedOutline?: Array<{ number: number; title: string; summary: string; objective?: string; turningPoint?: string }>;
    };
    if (!body.project) return NextResponse.json({ error: "Project context is required." }, { status: 400 });

    const locale: Locale = body.locale === "en" || body.locale === "ru" || body.locale === "fr" ? body.locale : "fr";
    const project = body.project;
    const startNumber = Math.max(1, Math.floor(body.startNumber || 1));
    const count = Math.max(1, Math.min(8, Math.floor(body.count || 8)));
    const previous = (body.previousOutline || []).slice(-12);
    const protectedChapters = body.protectedOutline || [];
    const generated: OutlineChapter[] = [];

    // Large outlines are split into small consecutive requests. This keeps
    // provider latency and output-token requirements bounded while carrying
    // already generated chapters forward as continuity context.
    for (let offset = 0; offset < count; offset += CHAPTERS_PER_REQUEST) {
      const batchCount = Math.min(CHAPTERS_PER_REQUEST, count - offset);
      const batchStart = startNumber + offset;
      const continuity = [...previous, ...generated].slice(-12);
      const prompt = buildOutlinePrompt({
        project,
        locale,
        startNumber: batchStart,
        count: batchCount,
        previous: continuity,
        protectedChapters,
      });

      const result = await askGeminiJson<OutlineResult>(prompt, {
        timeoutMs: 120_000,
        maxCompletionTokens: 6144,
        reasoningEffort: "low",
        responseFormat: "json_object",
      });

      if (!Array.isArray(result.chapters) || result.chapters.length !== batchCount) {
        return NextResponse.json({
          error: "AI_OUTLINE_INVALID_COUNT",
          received: result.chapters?.length ?? 0,
          expected: batchCount,
          startNumber: batchStart,
        }, { status: 502 });
      }

      const hasCorrectNumbers = result.chapters.every((chapter, index) =>
        Number(chapter.number) === batchStart + index
        && typeof chapter.title === "string"
        && typeof chapter.summary === "string"
        && typeof chapter.objective === "string"
        && typeof chapter.turningPoint === "string"
        && Array.isArray(chapter.scenes)
        && chapter.scenes.length >= 3
        && chapter.scenes.length <= 4
      );
      if (!hasCorrectNumbers) {
        return NextResponse.json({
          error: "AI_OUTLINE_INVALID_STRUCTURE",
          expectedStart: batchStart,
          expectedCount: batchCount,
        }, { status: 502 });
      }

      generated.push(...result.chapters);
    }

    return NextResponse.json({ chapters: generated });
  } catch (error) {
    const message = error instanceof Error ? error.message : "UNKNOWN_AI_ERROR";
    return NextResponse.json({ error: message }, { status: getAIHttpStatus(error) });
  }
}
