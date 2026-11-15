import { NextResponse } from "next/server";
import { askGemini, getAIHttpStatus } from "@/lib/gemini";
import type { BookProject } from "@/lib/types";
import { getCharacterFullName } from "@/lib/characters";

export const runtime = "nodejs";

type ReviewInput = { project?: BookProject; chapterId?: string };
type ReviewIssue = {
  severity: "priority" | "consider" | "optional";
  category: string;
  title: string;
  evidence: string;
  analysis: string;
  suggestion: string;
};
type ChapterReview = {
  overallAssessment: string;
  strengths: string[];
  issues: ReviewIssue[];
  continuityChecks: string[];
  revisionPriorities: string[];
};

function cleanList(value: unknown, max = 6): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string" && item.trim().length > 0).slice(0, max).map((item) => item.trim())
    : [];
}

function cleanReview(value: unknown): ChapterReview {
  const raw = value && typeof value === "object" ? value as Record<string, unknown> : {};
  const issues = Array.isArray(raw.issues) ? raw.issues.slice(0, 8).flatMap((item) => {
    if (!item || typeof item !== "object") return [];
    const issue = item as Record<string, unknown>;
    const severity: ReviewIssue["severity"] = issue.severity === "priority" || issue.severity === "consider" || issue.severity === "optional" ? issue.severity : "consider";
    const fields = ["category", "title", "evidence", "analysis", "suggestion"] as const;
    if (fields.some((key) => typeof issue[key] !== "string" || !String(issue[key]).trim())) return [];
    return [{
      severity,
      category: String(issue.category).trim(),
      title: String(issue.title).trim(),
      evidence: String(issue.evidence).trim().slice(0, 500),
      analysis: String(issue.analysis).trim(),
      suggestion: String(issue.suggestion).trim(),
    }];
  }) : [];

  return {
    overallAssessment: typeof raw.overallAssessment === "string" ? raw.overallAssessment.trim() : "",
    strengths: cleanList(raw.strengths),
    issues,
    continuityChecks: cleanList(raw.continuityChecks),
    revisionPriorities: cleanList(raw.revisionPriorities, 5),
  };
}

export async function POST(request: Request) {
  try {
    const body = await request.json() as ReviewInput;
    if (!body.project || !body.chapterId) return NextResponse.json({ error: "PROJECT_AND_CHAPTER_REQUIRED" }, { status: 400 });

    const project = body.project;
    const chapter = (project.chapters || []).find((item) => item.id === body.chapterId);
    if (!chapter) return NextResponse.json({ error: "CHAPTER_NOT_FOUND" }, { status: 404 });
    const writtenScenes = (chapter.scenes || []).filter((scene) => scene.text?.trim());
    if (!writtenScenes.length) return NextResponse.json({ error: "CHAPTER_HAS_NO_WRITTEN_SCENES" }, { status: 400 });

    const maxChapterText = 46000;
    let remaining = maxChapterText;
    let inputTruncated = false;
    const scenesForPrompt = chapter.scenes.map((scene) => {
      const available = Math.max(0, Math.min(scene.text?.length || 0, remaining));
      const sceneText = (scene.text || "").slice(0, available);
      if ((scene.text || "").length > available) inputTruncated = true;
      remaining -= available;
      return {
        id: scene.id, title: scene.title, summary: scene.summary,
        objective: scene.objective, wordCount: scene.wordCount, text: sceneText,
      };
    });

    const previous = project.chapters.find((item) => item.number === chapter.number - 1);
    const next = project.chapters.find((item) => item.number === chapter.number + 1);
    const context = {
      title: project.title, genre: project.genre, subgenre: project.subgenre,
      tone: project.tone, pointOfView: project.pointOfView, tense: project.tense,
      setting: project.setting, era: project.era, themes: project.themes,
      centralConflict: project.centralConflict, synopsis: project.synopsis,
      ending: project.ending, styleNotes: project.styleNotes,
      characters: (project.characters || []).map((character) => ({
        name: getCharacterFullName(character) || character.name,
        role: character.role, personality: character.personality,
        motivation: character.motivation, voice: character.voice, arc: character.arc,
      })),
      locations: (project.locations || []).map((location) => ({
        name: location.name, description: location.description,
        atmosphere: location.atmosphere, rules: location.rules,
      })),
      previousChapter: previous ? {
        title: previous.title, summary: previous.summary,
        scenes: previous.scenes.map((scene) => ({ title: scene.title, summary: scene.summary, endingExcerpt: scene.text.slice(-500) })),
      } : null,
      nextChapter: next ? { title: next.title, summary: next.summary } : null,
    };

    const prompt = [
      "You are an experienced, honest developmental editor and literary line editor. Review the chapter as a whole, not as disconnected scenes.",
      "PROJECT CONTEXT:",
      JSON.stringify(context, null, 2),
      "CHAPTER:",
      JSON.stringify({
        number: chapter.number, title: chapter.title, summary: chapter.summary,
        objective: chapter.objective, turningPoint: chapter.turningPoint,
        wordTarget: chapter.wordTarget, scenes: scenesForPrompt,
      }, null, 2),
      "Return JSON only with this shape:",
      JSON.stringify({
        overallAssessment: "A concise, candid assessment of how the chapter works as a whole.",
        strengths: ["Specific strength grounded in the text."],
        issues: [{
          severity: "priority | consider | optional",
          category: "Pacing | Point of view | Character | Dialogue | Clarity | Style | Continuity | Structure",
          title: "Short, actionable issue",
          evidence: "A short exact quote or identifiable moment from the supplied chapter.",
          analysis: "Explain what is or is not working and its effect on the reader.",
          suggestion: "A practical revision direction, not a rewrite.",
        }],
        continuityChecks: ["A continuity point to verify; distinguish uncertainty from proven contradiction."],
        revisionPriorities: ["The three most useful revision priorities, in order."],
      }, null, 2),
      "EDITORIAL PRINCIPLES:",
      "Write in " + (project.storyLanguage || "French") + ".",
      "Be honest and specific. Do not flatter automatically and do not invent flaws to fill a quota.",
      "Distinguish objective problems from taste-based options. A stylistic preference is never a factual error.",
      "Ground each issue in the chapter. Evidence must be a short exact quote or a precise identifiable moment; never fabricate quotations.",
      "Examine dramatic purpose, progression, tension, pacing, transitions, character agency, emotional credibility, dialogue, exposition, repetition, sensory detail, point of view, tense and sentence-level flow.",
      "Check every character against the supplied character bible and voice, and the chapter against the synopsis, previous chapter and next chapter.",
      "Do not recommend adding events or changing established facts unless you explain the narrative reason and mark it as a significant structural choice.",
      "Preserve the author's voice and genre. Do not impose generic show-don't-tell advice when telling is effective.",
      "Maximum 6 strengths, 8 issues, 5 continuity checks and 3 revision priorities.",
      "If the chapter is already effective, say so and suggest only worthwhile refinements.",
      "Output valid JSON only.",
    ].join("\n");

    const raw = await askGemini(prompt);
    const start = raw.indexOf("{");
    const end = raw.lastIndexOf("}");
    if (start < 0 || end <= start) throw new Error("AI_REVIEW_INVALID_JSON");
    const review = cleanReview(JSON.parse(raw.slice(start, end + 1)));
    if (!review.overallAssessment) return NextResponse.json({ error: "AI_REVIEW_INCOMPLETE" }, { status: 502 });
    return NextResponse.json({ review, inputTruncated });
  } catch (error) {
    const message = error instanceof Error ? error.message : "UNKNOWN_AI_ERROR";
    return NextResponse.json({ error: message }, { status: getAIHttpStatus(error) });
  }
}
