import { countWords } from "@/lib/text";
import type { BookProject } from "@/lib/types";

/**
 * "Translate the book": builds an independent translated copy of a novel. The original is never modified.
 * Pure helpers: which texts to translate, how to batch them for the AI route, and how to assemble the copy.
 */

type Path = Array<string | number>;
export type TranslationUnit = { path: Path; parts: string[] };
export type TranslationTask = { id: string; text: string };

/** Limits accepted by /api/ai/translate-text. */
export const MAX_ITEMS_PER_BATCH = 8;
export const MAX_ITEM_CHARS = 5000;
export const MAX_BATCH_CHARS = 10_000;

/** Splits long texts at paragraph (or word) boundaries so each part fits in one request. */
export function splitForTranslation(value: string, maxLength = 4400): string[] {
  if (value.length <= maxLength) return [value];
  const chunks: string[] = [];
  let start = 0;
  while (start < value.length) {
    let end = Math.min(start + maxLength, value.length);
    if (end < value.length) {
      const paragraphBreak = value.lastIndexOf("\n\n", end);
      const wordBreak = value.lastIndexOf(" ", end);
      end = paragraphBreak > start + 1800 ? paragraphBreak + 2 : wordBreak > start + 1800 ? wordBreak + 1 : end;
    }
    if (end < value.length && /[\uD800-\uDBFF]/.test(value[end - 1])) end -= 1;
    if (end <= start) end = Math.min(start + maxLength, value.length);
    chunks.push(value.slice(start, end));
    start = end;
  }
  return chunks;
}

const DRAFT_FIELDS = [
  "title", "subtitle", "pitch", "synopsis", "genre", "subgenre", "themes", "tone", "pointOfView", "tense", "setting", "era",
  "targetAudience", "protagonistProfession", "centralConflict", "ending", "styleNotes", "originalIdea", "manuscript",
] as const;
const CHARACTER_FIELDS = ["role", "profession", "appearance", "personality", "motivation", "fear", "flaw", "secret", "arc", "voice", "notes"] as const;
const LOCATION_FIELDS = ["type", "description", "atmosphere", "history", "rules", "notes"] as const;
const PUBLICATION_FIELDS = ["description", "keywords", "dedication", "epigraph", "acknowledgements", "aboutAuthor"] as const;

/** Every author-written text of the novel that belongs in a translated edition. Names and dates are kept as they are. */
export function buildTranslationUnits(project: BookProject): TranslationUnit[] {
  const units: TranslationUnit[] = [];
  const add = (path: Path, value: unknown) => {
    if (typeof value === "string" && value.trim()) units.push({ path, parts: splitForTranslation(value) });
  };
  for (const field of DRAFT_FIELDS) add([field], project[field]);
  project.characters.forEach((character, index) => CHARACTER_FIELDS.forEach((field) => add(["characters", index, field], character[field])));
  project.locations.forEach((location, index) => LOCATION_FIELDS.forEach((field) => add(["locations", index, field], location[field])));
  project.chapters.forEach((chapter, chapterIndex) => {
    (["title", "summary", "objective", "turningPoint"] as const).forEach((field) => add(["chapters", chapterIndex, field], chapter[field]));
    chapter.scenes.forEach((scene, sceneIndex) => {
      (["title", "summary", "objective", "text"] as const).forEach((field) => add(["chapters", chapterIndex, "scenes", sceneIndex, field], scene[field]));
    });
  });
  project.plotThreads.forEach((thread, index) => (["title", "description", "targetResolution"] as const).forEach((field) => add(["plotThreads", index, field], thread[field])));
  project.timelineEvents.forEach((event, index) => (["label", "description"] as const).forEach((field) => add(["timelineEvents", index, field], event[field])));
  const publication = project.publication || {};
  PUBLICATION_FIELDS.forEach((field) => add(["publication", field], publication[field]));
  return units;
}

/**
 * Groups the parts into requests the translate route accepts. `maxChars` comes from the route
 * (GET /api/ai/translate-text): large for a generous provider, to spend few requests; small for a tight one.
 */
export function translationBatches(units: TranslationUnit[], maxChars = MAX_BATCH_CHARS - 1800): TranslationTask[][] {
  const tasks = units.flatMap((unit, unitIndex) => unit.parts.map((text, partIndex) => ({ id: `u${unitIndex}-p${partIndex}`, text })));
  const batches: TranslationTask[][] = [];
  let batch: TranslationTask[] = [];
  let size = 0;
  for (const task of tasks) {
    if (batch.length >= 24 || size + task.text.length > maxChars) {
      if (batch.length) batches.push(batch);
      batch = [];
      size = 0;
    }
    batch.push(task);
    size += task.text.length;
  }
  if (batch.length) batches.push(batch);
  return batches;
}

function setAt(root: unknown, path: Path, value: string) {
  let current = root as Record<string | number, unknown>;
  for (const key of path.slice(0, -1)) {
    const next = current[key];
    if (!next || typeof next !== "object") throw new Error("TRANSLATION_PATH_INVALID");
    current = next as Record<string | number, unknown>;
  }
  current[path[path.length - 1]] = value;
}

/**
 * Assembles the translated copy: a new novel with its own id, the target language, and no history that only
 * makes sense for the original (notes anchored to the original wording, revision history, memory digests, reports).
 */
export function assembleTranslatedCopy(
  original: BookProject,
  units: TranslationUnit[],
  translated: Map<string, string>,
  target: { label: string; id: string; now: string },
): BookProject {
  const copy = structuredClone(original);
  if (!copy.publication) copy.publication = {};
  units.forEach((unit, unitIndex) => {
    const text = unit.parts.map((_, partIndex) => {
      const part = translated.get(`u${unitIndex}-p${partIndex}`);
      if (typeof part !== "string") throw new Error("TRANSLATION_RESPONSE_INCOMPLETE");
      return part;
    }).join("");
    setAt(copy, unit.path, text);
  });
  const chapters = copy.chapters.map((chapter) => ({
    ...chapter,
    locked: false,
    scenes: chapter.scenes.map((scene) => ({ ...scene, wordCount: countWords(scene.text), annotations: [], revisionHistory: [], memory: undefined })),
  }));
  const words = countWords(copy.manuscript) + chapters.reduce((sum, chapter) => sum + chapter.scenes.reduce((total, scene) => total + scene.wordCount, 0), 0);
  return {
    ...copy,
    id: target.id,
    createdAt: target.now,
    updatedAt: target.now,
    storyLanguage: target.label,
    chapters,
    manuscriptAnnotations: [],
    editorialHistory: [],
    coherence: undefined,
    writingLog: { "0000-00-00": words },
    wordCount: words,
    publication: { ...copy.publication, isbn: "" },
  };
}
