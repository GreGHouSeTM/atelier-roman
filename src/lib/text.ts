import type { BookProject, Chapter, Locale, Scene } from "@/lib/types";

/** Identifier used wherever a "document" can be either a scene or the free draft (project.manuscript). */
export const FREE_DRAFT_ID = "__manuscript__";

export function countWords(text: string | undefined | null): number {
  if (!text) return 0;
  const trimmed = text.trim();
  return trimmed ? trimmed.split(/\s+/).length : 0;
}

/** Small, fast, stable string hash (FNV-1a, 32 bit) used to detect that a text changed. */
export function hashText(text: string): string {
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}

/** Local calendar day as YYYY-MM-DD (not UTC: an author's "today" follows their clock). */
export function localDateKey(date = new Date()): string {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

export function allScenes(project: Pick<BookProject, "chapters">): Scene[] {
  return (project.chapters || []).flatMap((chapter) => chapter.scenes || []);
}

export function findScene(project: Pick<BookProject, "chapters">, sceneId: string | null | undefined): { chapter: Chapter; scene: Scene } | null {
  if (!sceneId) return null;
  for (const chapter of project.chapters || []) {
    const scene = (chapter.scenes || []).find((item) => item.id === sceneId);
    if (scene) return { chapter, scene };
  }
  return null;
}

export function totalWordCount(project: Pick<BookProject, "chapters" | "manuscript">): number {
  return countWords(project.manuscript) + allScenes(project).reduce((sum, scene) => sum + countWords(scene.text), 0);
}

export type ProjectStats = {
  words: number;
  targetWords: number;
  /** 0–1, capped. */
  progress: number;
  chapters: number;
  scenes: number;
  writtenScenes: number;
  approvedScenes: number;
  openAnnotations: number;
  /** Words written today, from the writing log. */
  wordsToday: number;
  /** Consecutive days (ending today or yesterday) on which the word count grew. */
  streak: number;
};

export function chapterWordCount(chapter: Chapter): number {
  return (chapter.scenes || []).reduce((sum, scene) => sum + countWords(scene.text), 0);
}

export function wordsWrittenOn(project: Pick<BookProject, "writingLog">, dayKey: string): number {
  const log = project.writingLog || {};
  if (!(dayKey in log)) return 0;
  const previousDays = Object.keys(log).filter((key) => key < dayKey).sort();
  const before = previousDays.length ? log[previousDays[previousDays.length - 1]] : 0;
  return Math.max(0, log[dayKey] - before);
}

export function projectStats(project: BookProject): ProjectStats {
  const scenes = allScenes(project);
  const words = totalWordCount(project);
  const targetWords = Math.max(0, Number.parseInt(project.targetWords || "0", 10) || 0);
  const today = localDateKey();

  let streak = 0;
  const cursor = new Date();
  if (wordsWrittenOn(project, today) === 0) cursor.setDate(cursor.getDate() - 1);
  for (let guard = 0; guard < 3650; guard += 1) {
    if (wordsWrittenOn(project, localDateKey(cursor)) <= 0) break;
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }

  return {
    words,
    targetWords,
    progress: targetWords > 0 ? Math.min(1, words / targetWords) : 0,
    chapters: (project.chapters || []).length,
    scenes: scenes.length,
    writtenScenes: scenes.filter((scene) => scene.text?.trim()).length,
    approvedScenes: scenes.filter((scene) => scene.status === "approved").length,
    openAnnotations: scenes.reduce((sum, scene) => sum + (scene.annotations || []).filter((item) => item.status === "open").length, 0),
    wordsToday: wordsWrittenOn(project, today),
    streak,
  };
}

export function intlLocale(locale: Locale): string {
  return locale === "fr" ? "fr-FR" : locale === "ru" ? "ru-RU" : "en-US";
}

export function formatNumber(value: number, locale: Locale): string {
  return new Intl.NumberFormat(intlLocale(locale)).format(value);
}

export function formatDate(value: string | number | Date, locale: Locale, options: Intl.DateTimeFormatOptions = { day: "numeric", month: "long", year: "numeric" }): string {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat(intlLocale(locale), options).format(date);
}

/** "il y a 3 min", "yesterday"… for save states and lists. */
export function formatRelativeTime(value: string | number | Date, locale: Locale): string {
  const date = value instanceof Date ? value : new Date(value);
  const seconds = Math.round((date.getTime() - Date.now()) / 1000);
  const formatter = new Intl.RelativeTimeFormat(intlLocale(locale), { numeric: "auto" });
  const abs = Math.abs(seconds);
  if (abs < 60) return formatter.format(Math.round(seconds), "second");
  if (abs < 3600) return formatter.format(Math.round(seconds / 60), "minute");
  if (abs < 86400) return formatter.format(Math.round(seconds / 3600), "hour");
  if (abs < 86400 * 30) return formatter.format(Math.round(seconds / 86400), "day");
  return formatDate(date, locale);
}

/** Estimated reading time in minutes at a comfortable 250 words per minute. */
export function readingMinutes(words: number): number {
  return Math.max(1, Math.round(words / 250));
}

/** Two-letter language code of the book from the free-form "storyLanguage" field. */
export function bookLanguageCode(value: string | undefined): string {
  const normalized = (value || "").trim().toLowerCase();
  if (normalized.startsWith("en") || normalized.startsWith("анг")) return "en";
  if (normalized.startsWith("ru") || normalized.startsWith("рус")) return "ru";
  if (normalized.startsWith("es") || normalized.startsWith("esp")) return "es";
  if (normalized.startsWith("de") || normalized.startsWith("all")) return "de";
  if (normalized.startsWith("it")) return "it";
  if (normalized.startsWith("pt") || normalized.startsWith("por")) return "pt";
  return "fr";
}
