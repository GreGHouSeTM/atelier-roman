import { NextResponse } from "next/server";
import { askGemini, extractJson } from "@/lib/gemini";
import type { BookProject } from "@/lib/types";

export const runtime = "nodejs";

type EditorialIssue = { severity: "high" | "medium" | "suggestion"; title: string; detail: string; chapterNumber: number | null; recommendation: string };

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as { project?: Partial<BookProject> };
    if (!body.project) return NextResponse.json({ error: "Project context is required." }, { status: 400 });
    const p = body.project;
    const context = {
      title: p.title, pitch: p.pitch, synopsis: p.synopsis, genre: p.genre, tone: p.tone,
      characters: (p.characters || []).map((c) => ({ name: c.name, role: c.role, motivation: c.motivation, fear: c.fear, secret: c.secret, arc: c.arc })),
      locations: (p.locations || []).map((l) => ({ name: l.name, description: l.description, rules: l.rules })),
      chapters: (p.chapters || []).map((c) => ({ number: c.number, title: c.title, summary: c.summary, objective: c.objective, turningPoint: c.turningPoint, scenes: (c.scenes || []).map((s) => ({ title: s.title, summary: s.summary, objective: s.objective })) })),
      plotThreads: p.plotThreads || [],
      timelineEvents: p.timelineEvents || [],
    };
    const prompt = `You are a careful developmental editor reviewing a novel plan. Identify only useful, evidence-based issues. Do not invent contradictions unsupported by the supplied material.

PROJECT:
${JSON.stringify(context, null, 2)}

Return JSON only: {"issues":[{"severity":"high"|"medium"|"suggestion","title":"...","detail":"...","chapterNumber":number|null,"recommendation":"..."}]}

Rules:
- Write in ${p.storyLanguage || "French"}.
- Maximum 12 issues.
- Distinguish objective contradictions from optional stylistic suggestions.
- Check character motivation and arc continuity, chronology clues, forgotten plot threads, chapter progression, repeated beats and vague or empty chapter purposes.
- Do not claim that a missing detail is a contradiction; classify it as a suggestion or medium issue.
- Reference a chapter number only when the supplied plan makes it clear.
- If no concrete issue exists, return an empty list.
- JSON only, no Markdown fences.`;
    const raw = await askGemini(prompt);
    const result = extractJson<{ issues: EditorialIssue[] }>(raw);
    return NextResponse.json({ issues: Array.isArray(result.issues) ? result.issues.slice(0, 12) : [] });
  } catch (error) {
    const message = error instanceof Error ? error.message : "UNKNOWN_AI_ERROR";
    return NextResponse.json({ error: message }, { status: message === "GEMINI_API_KEY_MISSING" ? 503 : 502 });
  }
}
