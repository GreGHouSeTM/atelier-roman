import { NextResponse } from "next/server";
import { askGemini, getAIHttpStatus } from "@/lib/gemini";
import type { BookProject, Chapter, Scene } from "@/lib/types";
import { getCharacterFullName } from "@/lib/characters";

export const runtime = "nodejs";

type ContextScene = { id: string; title: string; summary: string; objective: string; text: string };
type RewriteInput = {
  project?: BookProject;
  chapterId?: string;
  sceneId?: string;
  authorNotes?: string;
  preserveNotes?: string;
  intensity?: "light" | "deep" | "bold";
  length?: "shorter" | "similar" | "longer";
  contextScenes?: ContextScene[];
  editorialReview?: {
    overallAssessment?: string;
    strengths?: string[];
    issues?: Array<{ severity?: string; title?: string; analysis?: string; suggestion?: string }>;
    revisionPriorities?: string[];
  };
};

function limit(value: unknown, max: number): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

function intensityBrief(intensity: RewriteInput["intensity"]): string {
  if (intensity === "light") return "LIGHT REVISION: make restrained line-level improvements. Keep sentence architecture and phrasing when they already work. Correct awkwardness, repetition, clarity and rhythm without making the prose sound like a different author.";
  if (intensity === "bold") return "BOLD REVISION: take a confident literary approach to sentence structure, scene rhythm, dialogue and description. You may substantially recompose passages and reorder information within this scene, but you must preserve its events, outcome, character facts and continuity.";
  return "DEEP REVISION: substantially improve the scene's prose, pacing, emotional progression, dialogue and transitions while preserving the author's voice, all established events and the scene's narrative function.";
}

function lengthBrief(length: RewriteInput["length"]): string {
  if (length === "shorter") return "Aim for about 15–25% fewer words, removing only repetition, unnecessary exposition and slack. Do not remove essential beats.";
  if (length === "longer") return "Aim for about 15–25% more words only where additional concrete action, reaction, sensory grounding or subtext genuinely enriches the scene. Never pad.";
  return "Keep approximately the same length. A modest variation is acceptable when needed for better rhythm or clarity.";
}

export async function POST(request: Request) {
  try {
    const body = await request.json() as RewriteInput;
    if (!body.project || !body.chapterId || !body.sceneId) {
      return NextResponse.json({ error: "PROJECT_CHAPTER_AND_SCENE_REQUIRED" }, { status: 400 });
    }

    const project = body.project;
    const chapter = (project.chapters || []).find((item) => item.id === body.chapterId) as Chapter | undefined;
    if (!chapter) return NextResponse.json({ error: "CHAPTER_NOT_FOUND" }, { status: 404 });
    const scene = chapter.scenes.find((item) => item.id === body.sceneId) as Scene | undefined;
    if (!scene) return NextResponse.json({ error: "SCENE_NOT_FOUND" }, { status: 404 });
    if (!scene.text?.trim()) return NextResponse.json({ error: "SCENE_HAS_NO_WRITTEN_TEXT" }, { status: 400 });

    const suppliedContext = Array.isArray(body.contextScenes) ? body.contextScenes : [];
    const contextById = new Map(suppliedContext.filter((item) => item && typeof item.id === "string").map((item) => [item.id, item]));
    const orderedScenes = chapter.scenes.map((item) => {
      const context = contextById.get(item.id);
      const text = item.id === scene.id
        ? item.text
        : context && typeof context.text === "string" ? context.text : item.text;
      return {
        id: item.id,
        title: item.title,
        summary: item.summary,
        objective: item.objective,
        text: (text || "").slice(0, item.id === scene.id ? 16000 : 3800),
      };
    });
    const targetIndex = orderedScenes.findIndex((item) => item.id === scene.id);
    const previousScenes = orderedScenes.slice(0, targetIndex).filter((item) => item.text.trim());
    const followingScenes = orderedScenes.slice(targetIndex + 1).filter((item) => item.text.trim());

    const projectBible = {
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
      centralConflict: project.centralConflict,
      ending: project.ending,
      styleNotes: project.styleNotes,
      characters: (project.characters || []).map((character) => ({
        name: getCharacterFullName(character) || character.name,
        role: character.role,
        profession: character.profession,
        appearance: character.appearance,
        personality: character.personality,
        motivation: character.motivation,
        fear: character.fear,
        secret: character.secret,
        arc: character.arc,
        voice: character.voice,
      })),
      locations: (project.locations || []).map((location) => ({
        name: location.name, description: location.description,
        atmosphere: location.atmosphere, rules: location.rules,
      })),
      previousChapter: project.chapters.find((item) => item.number === chapter.number - 1)
        ? {
            title: project.chapters.find((item) => item.number === chapter.number - 1)?.title,
            summary: project.chapters.find((item) => item.number === chapter.number - 1)?.summary,
          }
        : null,
      nextChapter: project.chapters.find((item) => item.number === chapter.number + 1)
        ? {
            title: project.chapters.find((item) => item.number === chapter.number + 1)?.title,
            summary: project.chapters.find((item) => item.number === chapter.number + 1)?.summary,
          }
        : null,
    };

    const authorNotes = limit(body.authorNotes, 6000);
    const preserveNotes = limit(body.preserveNotes, 4000);
    const prompt = [
      "You are the author's careful literary co-editor. Rewrite exactly one existing scene from a larger novel. This is a proposed replacement, not an instruction to edit or save the project.",
      "NOVEL BIBLE:",
      JSON.stringify(projectBible, null, 2),
      "CHAPTER PURPOSE AND STRUCTURE:",
      JSON.stringify({
        number: chapter.number,
        title: chapter.title,
        summary: chapter.summary,
        objective: chapter.objective,
        turningPoint: chapter.turningPoint,
      }, null, 2),
      "SCENE TO REWRITE (the only scene text you may replace):",
      JSON.stringify({
        title: scene.title,
        summary: scene.summary,
        objective: scene.objective,
        originalText: scene.text.slice(0, 16000),
      }, null, 2),
      "PRECEDING SCENES (use to maintain continuity; do not rewrite or repeat them):",
      JSON.stringify(previousScenes.map((item) => ({ title: item.title, summary: item.summary, text: item.text })), null, 2),
      "FOLLOWING SCENES (use to preserve continuity and avoid duplicating their events):",
      JSON.stringify(followingScenes.map((item) => ({ title: item.title, summary: item.summary, text: item.text.slice(0, 1800) })), null, 2),
      "EDITORIAL DIAGNOSIS FROM THE PREVIOUS REVIEW (use as guidance, not as absolute truth):",
      JSON.stringify(body.editorialReview || null, null, 2).slice(0, 6500),
      "AUTHOR'S PERSONAL FEEDBACK (this takes priority over the AI diagnosis):",
      authorNotes || "No specific comments. Improve only what genuinely needs improvement while respecting the original scene.",
      "WHAT MUST REMAIN UNTOUCHED:",
      preserveNotes || "Preserve all plot facts, character identities, key information, narrative point of view, tense and the scene's place in the chapter.",
      "REVISION INTENSITY:",
      intensityBrief(body.intensity),
      "LENGTH:",
      lengthBrief(body.length),
      "MANDATORY RULES:",
      "Write in " + (project.storyLanguage || "French") + ".",
      "Listen to the author's criticism, but do not interpret it as permission to alter unrelated aspects of the story.",
      "Preserve the scene's essential events, chronology, outcome, character intentions and information needed by later scenes.",
      "Do not introduce new characters, locations, objects, secrets, clues, events or plot outcomes that are not already established or clearly required by the scene brief.",
      "Maintain the novel's point of view and narrative tense consistently.",
      "Keep each character's established voice, personality, knowledge and relationships consistent.",
      "Avoid generic prose, repetitive metaphors, over-explaining emotions and unnecessary adverbs.",
      "Do not turn dialogue into exposition. Keep dialogue natural and differentiated by character.",
      "Do not summarize. Return the complete rewritten scene as polished narrative prose.",
      "Do not include a heading, a change log, commentary, quotation marks around the scene, or Markdown fences.",
      "Return only the replacement scene text.",
    ].join("\n\n");

    const text = (await askGemini(prompt)).trim();
    if (!text) return NextResponse.json({ error: "EMPTY_AI_RESPONSE" }, { status: 502 });
    return NextResponse.json({ text });
  } catch (error) {
    const message = error instanceof Error ? error.message : "UNKNOWN_AI_ERROR";
    return NextResponse.json({ error: message }, { status: getAIHttpStatus(error) });
  }
}
