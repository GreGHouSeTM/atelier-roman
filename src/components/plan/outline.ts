import { chapterWordCount, countWords } from "@/lib/text";
import type { BookProject, Chapter, Scene } from "@/lib/types";

/**
 * Pure helpers to edit the outline (chapters and scenes). Every function returns new objects;
 * chapter numbers always follow the order of the list.
 */

export function renumber(chapters: Chapter[]): Chapter[] {
  return chapters.map((chapter, index) => (chapter.number === index + 1 ? chapter : { ...chapter, number: index + 1 }));
}

/** Default word target of a new chapter: the book target spread over the planned chapter count. */
export function defaultChapterTarget(project: Pick<BookProject, "targetWords" | "targetChapters">): number {
  const words = Number.parseInt(project.targetWords || "0", 10) || 80000;
  const chapters = Number.parseInt(project.targetChapters || "0", 10) || 30;
  return Math.max(500, Math.round(words / Math.max(1, chapters) / 100) * 100);
}

export function newScene(fields: Partial<Scene> = {}): Scene {
  return { id: crypto.randomUUID(), title: "", summary: "", objective: "", text: "", status: "planned", wordCount: 0, annotations: [], ...fields };
}

export function newChapter(project: Pick<BookProject, "targetWords" | "targetChapters">, fields: Partial<Chapter> = {}): Chapter {
  return {
    id: crypto.randomUUID(),
    number: 0,
    title: "",
    summary: "",
    objective: "",
    turningPoint: "",
    wordTarget: defaultChapterTarget(project),
    status: "planned",
    locked: false,
    scenes: [],
    ...fields,
  };
}

export function sceneHasText(scene: Scene): boolean {
  return Boolean(scene.text?.trim());
}

/** A chapter whose manuscript must never be replaced automatically. */
export function chapterHasWrittenText(chapter: Chapter): boolean {
  return chapter.scenes.some(sceneHasText);
}

/** Locked by the author, or already containing manuscript text / notes / history: AI outline generation keeps it. */
export function chapterIsProtected(chapter: Chapter): boolean {
  return Boolean(
    chapter.locked
    || chapter.status === "approved"
    || chapter.scenes.some((scene) => sceneHasText(scene) || scene.status === "approved" || scene.annotations?.length || scene.revisionHistory?.length),
  );
}

export function chapterWords(chapter: Chapter): number {
  return chapterWordCount(chapter);
}

export function sceneWords(scene: Scene): number {
  return countWords(scene.text);
}

/** State shown for a chapter, derived from its scenes. */
export function chapterState(chapter: Chapter): "planned" | "draft" | "approved" {
  if (!chapter.scenes.length) return chapter.status === "approved" ? "approved" : "planned";
  if (chapter.scenes.every((scene) => scene.status === "approved")) return "approved";
  if (chapter.scenes.some(sceneHasText)) return "draft";
  return "planned";
}

export function duplicateScene(scene: Scene, suffix: string): Scene {
  return newScene({ title: scene.title ? `${scene.title} ${suffix}` : "", summary: scene.summary, objective: scene.objective });
}

export function duplicateChapter(chapter: Chapter, suffix: string): Chapter {
  return {
    ...chapter,
    id: crypto.randomUUID(),
    title: chapter.title ? `${chapter.title} ${suffix}` : "",
    locked: false,
    status: "planned",
    // The copy keeps the structure (titles, summaries, objectives), never the manuscript text.
    scenes: chapter.scenes.map((scene) => newScene({ title: scene.title, summary: scene.summary, objective: scene.objective })),
  };
}

export function moveItem<T>(items: T[], from: number, to: number): T[] {
  if (from === to || from < 0 || to < 0 || from >= items.length || to >= items.length) return items;
  const next = [...items];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}

/** Moves a scene to `toChapterId` at `toIndex` (end when omitted). */
export function moveScene(chapters: Chapter[], sceneId: string, toChapterId: string, toIndex?: number): Chapter[] {
  const fromChapter = chapters.find((chapter) => chapter.scenes.some((scene) => scene.id === sceneId));
  const scene = fromChapter?.scenes.find((item) => item.id === sceneId);
  if (!fromChapter || !scene) return chapters;
  const withoutScene = chapters.map((chapter) => (chapter.id === fromChapter.id ? { ...chapter, scenes: chapter.scenes.filter((item) => item.id !== sceneId) } : chapter));
  return withoutScene.map((chapter) => {
    if (chapter.id !== toChapterId) return chapter;
    const scenes = [...chapter.scenes];
    const index = toIndex === undefined ? scenes.length : Math.max(0, Math.min(scenes.length, toIndex));
    scenes.splice(index, 0, scene);
    return { ...chapter, scenes };
  });
}

/** Sum of the chapters' word targets. */
export function plannedWords(chapters: Chapter[]): number {
  return chapters.reduce((sum, chapter) => sum + (chapter.wordTarget || 0), 0);
}
