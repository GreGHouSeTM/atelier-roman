import { NextResponse } from "next/server";
import { askGemini, extractJson, getAIHttpStatus } from "@/lib/gemini";
import type { BookProject } from "@/lib/types";

export const runtime = "nodejs";

type EditorialIssue = {
  severity: "high" | "medium" | "suggestion";
  title: string;
  detail: string;
  chapterNumber: number | null;
  recommendation: string;
};

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as { project?: Partial<BookProject> };
    if (!body.project) return NextResponse.json({ error: "Project context is required." }, { status: 400 });
    const p = body.project;
    const context = {
      title: p.title,
      originalIdea: p.originalIdea,
      pitch: p.pitch,
      synopsis: p.synopsis,
      genre: p.genre,
      subgenre: p.subgenre,
      themes: p.themes,
      tone: p.tone,
      setting: p.setting,
      era: p.era,
      storyLanguage: p.storyLanguage,
      protagonistName: p.protagonistName,
      protagonistAge: p.protagonistAge,
      protagonistProfession: p.protagonistProfession,
      centralConflict: p.centralConflict,
      ending: p.ending,
      targetChapters: p.targetChapters,
      characters: (p.characters || []).map((c) => ({
        id: c.id, name: c.name, firstName: c.firstName, lastName: c.lastName,
        role: c.role, profession: c.profession, motivation: c.motivation,
        fear: c.fear, secret: c.secret, arc: c.arc, appearance: c.appearance,
        personality: c.personality, notes: c.notes,
      })),
      locations: (p.locations || []).map((l) => ({
        id: l.id, name: l.name, type: l.type, description: l.description,
        atmosphere: l.atmosphere, history: l.history, rules: l.rules,
      })),
      chapters: (p.chapters || []).map((c) => ({
        id: c.id, number: c.number, title: c.title, summary: c.summary,
        objective: c.objective, turningPoint: c.turningPoint,
        scenes: (c.scenes || []).map((s) => ({
          id: s.id, title: s.title, summary: s.summary, objective: s.objective,
          textExcerpt: (s.text || "").slice(0, 1200),
        })),
      })),
      plotThreads: p.plotThreads || [],
      timelineEvents: p.timelineEvents || [],
      manuscriptExcerpt: (p.manuscript || "").slice(0, 4500),
    };
    const prompt = `You are a careful developmental editor reviewing a novel plan. Identify only useful, evidence-based issues. Do not invent contradictions unsupported by the supplied material.

PROJECT:
${JSON.stringify(context, null, 2)}

Return JSON only: {"issues":[{"severity":"high"|"medium"|"suggestion","title":"...","detail":"...","chapterNumber":number|null,"recommendation":"..."}]}

Rules:
- Write in ${p.storyLanguage || "French"}.
- Maximum 12 issues.
- Distinguish objective contradictions from optional stylistic suggestions.
- Treat the character roster's firstName, lastName and name as the canonical character identity. Report a name mismatch only when text elsewhere clearly refers to that same character under a different name.
- Check language consistency against the project's storyLanguage, not against the interface language.
- Check character motivation and arc continuity, chronology clues, forgotten plot threads, chapter progression, repeated beats and vague or empty chapter purposes.
- Check whether the synopsis' major acts, climax and resolution are reflected in the chapter plan, without assuming that the author's target chapter count must already be complete.
- A missing detail is not automatically a contradiction. Classify missing structural information as a check or suggestion.
- Reference a chapter number only when the supplied plan makes it clear.
- If no concrete issue exists, return an empty list.
- JSON only, no Markdown fences.`;
    const raw = await askGemini(prompt);
    const result = extractJson<{ issues: EditorialIssue[] }>(raw);
    return NextResponse.json({ issues: Array.isArray(result.issues) ? result.issues.slice(0, 12) : [] });
  } catch (error) {
    const message = error instanceof Error ? error.message : "UNKNOWN_AI_ERROR";
    return NextResponse.json({ error: message, status: getAIHttpStatus(error) }, { status: getAIHttpStatus(error) });
  }
}
