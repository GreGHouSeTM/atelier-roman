import { NextResponse } from "next/server";
import { askGemini, extractJson, getAIHttpStatus } from "@/lib/gemini";
import { resolveAnnotationRange } from "@/lib/text-annotations";
import type { BookProject, SceneAnnotation } from "@/lib/types";
import { getCharacterFullName } from "@/lib/characters";

export const runtime = "nodejs";

type Input = {
  project?: BookProject;
  chapterId?: string;
  sceneId?: string;
};

type Replacement = {
  annotationId: string;
  replacement: string;
};

export async function POST(request: Request) {
  try {
    const body = await request.json() as Input;
    if (!body.project || !body.chapterId || !body.sceneId) {
      return NextResponse.json({ error: "PROJECT_CHAPTER_AND_SCENE_REQUIRED" }, { status: 400 });
    }

    const project = body.project;
    const chapter = project.chapters.find((item) => item.id === body.chapterId);
    if (!chapter) return NextResponse.json({ error: "CHAPTER_NOT_FOUND" }, { status: 404 });
    const scene = chapter.scenes.find((item) => item.id === body.sceneId);
    if (!scene) return NextResponse.json({ error: "SCENE_NOT_FOUND" }, { status: 404 });
    if (!scene.text?.trim()) return NextResponse.json({ error: "SCENE_HAS_NO_WRITTEN_TEXT" }, { status: 400 });

    const annotations = (scene.annotations || []).filter((item) => item.status === "open");
    if (!annotations.length) return NextResponse.json({ error: "NO_OPEN_ANNOTATIONS" }, { status: 400 });

    const anchored = annotations.map((annotation) => {
      const range = resolveAnnotationRange(scene.text, annotation);
      return range ? { annotation, ...range } : null;
    });
    const unresolvedCount = anchored.filter((item) => item === null).length;
    if (unresolvedCount) {
      return NextResponse.json({
        error: "ANNOTATION_ANCHOR_UNRESOLVED",
        unresolvedCount,
        message: "Some annotated passages could not be located safely. Review or reselect them in the writing studio.",
      }, { status: 409 });
    }

    const ranges = (anchored.filter(Boolean) as Array<{ annotation: SceneAnnotation; start: number; end: number }>)
      .sort((a, b) => a.start - b.start);
    for (let index = 1; index < ranges.length; index += 1) {
      if (ranges[index].start < ranges[index - 1].end) {
        return NextResponse.json({ error: "ANNOTATIONS_OVERLAP", message: "Two annotated selections overlap. Separate them before rewriting." }, { status: 409 });
      }
    }

    const promptAnnotations = ranges.map(({ annotation, start, end }, index) => ({
      id: annotation.id,
      order: index + 1,
      selectedPassage: scene.text.slice(start, end),
      authorNote: annotation.note,
      contextBefore: scene.text.slice(Math.max(0, start - 500), start),
      contextAfter: scene.text.slice(end, Math.min(scene.text.length, end + 500)),
    }));

    const projectContext = {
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
        personality: character.personality,
        motivation: character.motivation,
        voice: character.voice,
        arc: character.arc,
      })),
      locations: (project.locations || []).map((location) => ({
        name: location.name, description: location.description, atmosphere: location.atmosphere,
      })),
      previousChapter: project.chapters.find((item) => item.number === chapter.number - 1)
        ? { title: project.chapters.find((item) => item.number === chapter.number - 1)?.title, summary: project.chapters.find((item) => item.number === chapter.number - 1)?.summary }
        : null,
      nextChapter: project.chapters.find((item) => item.number === chapter.number + 1)
        ? { title: project.chapters.find((item) => item.number === chapter.number + 1)?.title, summary: project.chapters.find((item) => item.number === chapter.number + 1)?.summary }
        : null,
    };

    const prompt = [
      "You are the author's literary co-editor. The author has attached precise comments to selected passages, like editorial margin notes.",
      "Your task is to rewrite only the selected passages according to their attached notes.",
      "NOVEL CONTEXT:",
      JSON.stringify(projectContext, null, 2),
      "CHAPTER:",
      JSON.stringify({ number: chapter.number, title: chapter.title, summary: chapter.summary, objective: chapter.objective, turningPoint: chapter.turningPoint }, null, 2),
      "FULL ORIGINAL SCENE (context only; never return or rewrite the full scene):",
      scene.text.slice(0, 18000),
      "ANNOTATED PASSAGES TO REWRITE:",
      JSON.stringify(promptAnnotations, null, 2),
      "RETURN JSON ONLY WITH THIS SHAPE:",
      JSON.stringify({ replacements: [{ annotationId: "copy one supplied id exactly", replacement: "complete replacement passage" }] }, null, 2),
      "STRICT RULES:",
      "Write in " + (project.storyLanguage || "French") + ".",
      "Return exactly one replacement for each supplied annotation ID, no more and no fewer.",
      "Each replacement must address its own author's note. Treat the author's note as the highest-priority editorial instruction for that passage.",
      "Preserve the novel's established voice, point of view, tense, character knowledge, facts and chronology.",
      "Use the surrounding text only to keep transitions natural and avoid contradictions.",
      "Do not copy the author's note into the prose and do not explain your changes.",
      "Do not modify any unannotated text. The application will preserve all text outside the selected ranges byte for byte.",
      "Do not merge two annotated passages, do not create new events, and do not resolve later plot points prematurely.",
      "Return only valid JSON. Do not use Markdown fences.",
    ].join("\n\n");

    const parsed = extractJson<{ replacements?: Replacement[] }>(await askGemini(prompt));
    const received = Array.isArray(parsed.replacements) ? parsed.replacements : [];
    const byId = new Map<string, string>();
    for (const item of received) {
      if (item && typeof item.annotationId === "string" && typeof item.replacement === "string" && item.replacement.trim()) {
        byId.set(item.annotationId, item.replacement.trim());
      }
    }

    const expectedIds = new Set(ranges.map((item) => item.annotation.id));
    if (byId.size !== expectedIds.size || [...expectedIds].some((id) => !byId.has(id))) {
      return NextResponse.json({ error: "ANNOTATION_REWRITE_INCOMPLETE", expected: expectedIds.size, received: byId.size }, { status: 502 });
    }

    let text = scene.text;
    for (const range of [...ranges].reverse()) {
      const replacement = byId.get(range.annotation.id);
      if (!replacement) return NextResponse.json({ error: "ANNOTATION_REWRITE_INCOMPLETE" }, { status: 502 });
      text = text.slice(0, range.start) + replacement + text.slice(range.end);
    }

    return NextResponse.json({
      text,
      annotationIds: ranges.map((item) => item.annotation.id),
      annotationCount: ranges.length,
      annotationSnapshot: ranges.map((item) => ({
        id: item.annotation.id,
        quote: item.annotation.quote,
        note: item.annotation.note,
      })),
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "UNKNOWN_AI_ERROR";
    return NextResponse.json({ error: message, status: getAIHttpStatus(error) }, { status: getAIHttpStatus(error) });
  }
}
