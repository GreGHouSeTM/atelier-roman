import { EMPTY_DRAFT, type BookProject, type BookDraft, type Chapter, type Scene, type Character, type Location, type PlotThread, type TimelineEvent } from "@/lib/types";

type JsonObject = Record<string, unknown>;

const asObject = (value: unknown): JsonObject =>
  value && typeof value === "object" && !Array.isArray(value) ? value as JsonObject : {};

const asArray = (value: unknown): unknown[] => Array.isArray(value) ? value : [];
const asText = (value: unknown, fallback = ""): string => typeof value === "string" ? value : value == null ? fallback : String(value);
const newId = () => crypto.randomUUID();

function makeTextProject(text: string, fileName: string): BookProject {
  const now = new Date().toISOString();
  const title = fileName.replace(/\.(atelier\.)?(json|txt|md)$/i, "").replace(/[-_]+/g, " ").trim() || "Roman importé";
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  return {
    ...EMPTY_DRAFT,
    title,
    subtitle: "",
    originalIdea: "",
    pitch: "",
    synopsis: "",
    storyLanguage: "Français",
    id: newId(),
    createdAt: now,
    updatedAt: now,
    mode: "advanced",
    wordCount: words,
    status: text.trim() ? "writing" : "idea",
    manuscript: text,
    chapters: [],
    characters: [],
    locations: [],
    plotThreads: [],
    timelineEvents: [],
  };
}

function normalizeCharacter(value: unknown): Character {
  const raw = asObject(value);
  const firstName = asText(raw.firstName);
  const lastName = asText(raw.lastName);
  const name = asText(raw.name, [firstName, lastName].filter(Boolean).join(" ")).trim();
  const split = name.split(/\s+/);
  const id = newId();
  return {
    id,
    name,
    firstName: firstName || split[0] || "",
    lastName: lastName || split.slice(1).join(" "),
    role: asText(raw.role),
    age: asText(raw.age),
    gender: asText(raw.gender),
    profession: asText(raw.profession),
    appearance: asText(raw.appearance),
    personality: asText(raw.personality),
    motivation: asText(raw.motivation),
    fear: asText(raw.fear),
    flaw: asText(raw.flaw),
    secret: asText(raw.secret),
    arc: asText(raw.arc),
    voice: asText(raw.voice),
    notes: asText(raw.notes),
  };
}

function normalizeScene(value: unknown, sceneIdMap: Map<string, string>): Scene {
  const raw = asObject(value);
  const id = newId();
  if (raw.id != null) sceneIdMap.set(String(raw.id), id);
  const text = asText(raw.text ?? raw.content);
  return {
    id,
    title: asText(raw.title, "Scène sans titre"),
    summary: asText(raw.summary ?? raw.description),
    objective: asText(raw.objective),
    text,
    status: text.trim() ? "draft" : raw.status === "approved" ? "approved" : "planned",
    wordCount: text.trim().split(/\s+/).filter(Boolean).length,
    revisionHistory: [],
    annotations: [],
  };
}

function normalizeChapter(value: unknown, index: number, sceneIdMap: Map<string, string>, chapterIdMap: Map<string, string>): Chapter {
  const raw = asObject(value);
  const id = newId();
  if (raw.id != null) chapterIdMap.set(String(raw.id), id);
  const scenes = asArray(raw.scenes).map((scene) => normalizeScene(scene, sceneIdMap));
  const hasText = scenes.some((scene) => scene.text.trim());
  return {
    id,
    number: Number.isFinite(Number(raw.number)) && Number(raw.number) > 0 ? Math.round(Number(raw.number)) : index + 1,
    title: asText(raw.title, "Chapitre " + (index + 1)),
    summary: asText(raw.summary ?? raw.synopsis),
    objective: asText(raw.objective),
    turningPoint: asText(raw.turningPoint),
    wordTarget: Number.isFinite(Number(raw.wordTarget)) && Number(raw.wordTarget) > 0 ? Math.round(Number(raw.wordTarget)) : 2000,
    status: hasText ? "draft" : raw.status === "approved" ? "approved" : "planned",
    scenes,
  };
}

function normalizeLocation(value: unknown): Location {
  const raw = asObject(value);
  return {
    id: newId(),
    name: asText(raw.name, "Lieu sans nom"),
    type: asText(raw.type),
    description: asText(raw.description),
    atmosphere: asText(raw.atmosphere),
    history: asText(raw.history),
    rules: asText(raw.rules),
    notes: asText(raw.notes),
  };
}

function normalizePlotThread(value: unknown): PlotThread {
  const raw = asObject(value);
  const status = raw.status === "resolved" || raw.status === "paused" ? raw.status : "open";
  return {
    id: newId(),
    title: asText(raw.title, "Fil narratif sans titre"),
    description: asText(raw.description),
    startChapter: Number.isFinite(Number(raw.startChapter)) && Number(raw.startChapter) > 0 ? Math.round(Number(raw.startChapter)) : null,
    targetResolution: asText(raw.targetResolution),
    status,
  };
}

/**
 * Import format:
 * {
 *   "format": "atelier-roman-import", "version": 1,
 *   "project": { ...BookDraft fields... },
 *   "characters": [], "locations": [], "plotThreads": [],
 *   "timelineEvents": [], "chapters": [], "manuscript": ""
 * }
 *
 * Source IDs are replaced with fresh local IDs; timeline references are remapped.
 */
export function createBookProjectFromImport(payload: unknown, fileName = "Roman importé.json"): BookProject {
  if (typeof payload === "string") return makeTextProject(payload, fileName);

  const root = asObject(payload);
  if (root.format !== "atelier-roman-import" || Number(root.version) !== 1) {
    throw new Error("FORMAT_NOT_SUPPORTED");
  }

  const sourceProject = asObject(root.project);
  const draft: BookDraft = { ...EMPTY_DRAFT };
  for (const key of Object.keys(EMPTY_DRAFT) as Array<keyof BookDraft>) {
    if (sourceProject[key] != null) draft[key] = asText(sourceProject[key], EMPTY_DRAFT[key]);
  }

  const manuscript = asText(root.manuscript ?? sourceProject.manuscript);
  const charactersSource = asArray(root.characters ?? sourceProject.characters);
  const locationsSource = asArray(root.locations ?? sourceProject.locations);
  const threadsSource = asArray(root.plotThreads ?? sourceProject.plotThreads);
  const chaptersSource = asArray(root.chapters ?? sourceProject.chapters);
  const timelineSource = asArray(root.timelineEvents ?? sourceProject.timelineEvents);

  const characterIdMap = new Map<string, string>();
  const chapterIdMap = new Map<string, string>();
  const sceneIdMap = new Map<string, string>();

  const characters = charactersSource.slice(0, 300).map((item) => {
    const raw = asObject(item);
    const character = normalizeCharacter(raw);
    if (raw.id != null) characterIdMap.set(String(raw.id), character.id);
    return character;
  });
  const chapters = chaptersSource.slice(0, 500).map((item, index) => normalizeChapter(item, index, sceneIdMap, chapterIdMap));
  const locations = locationsSource.slice(0, 300).map(normalizeLocation);
  const plotThreads = threadsSource.slice(0, 500).map(normalizePlotThread);
  const timelineEvents: TimelineEvent[] = timelineSource.slice(0, 1000).map((item) => {
    const raw = asObject(item);
    const sourceChapterId = raw.chapterId == null ? "" : String(raw.chapterId);
    const sourceCharacterIds = asArray(raw.characterIds).map(String);
    return {
      id: newId(),
      label: asText(raw.label, "Événement sans titre"),
      date: asText(raw.date),
      description: asText(raw.description),
      chapterId: chapterIdMap.get(sourceChapterId) || null,
      characterIds: sourceCharacterIds.map((id) => characterIdMap.get(id)).filter((id): id is string => Boolean(id)),
    };
  });

  const sceneWords = chapters.reduce((total, chapter) => total + chapter.scenes.reduce((sum, scene) => sum + scene.wordCount, 0), 0);
  const manuscriptWords = manuscript.trim().split(/\s+/).filter(Boolean).length;
  const wordCount = sceneWords + manuscriptWords;
  const now = new Date().toISOString();
  const titleFromFile = fileName.replace(/\.(atelier\.)?(json|txt|md)$/i, "").replace(/[-_]+/g, " ").trim();

  if (!draft.title.trim()) draft.title = titleFromFile || "Roman importé";
  if (!draft.pitch.trim() && !draft.synopsis.trim() && !manuscript.trim() && !chapters.length) {
    throw new Error("IMPORT_HAS_NO_CONTENT");
  }

  return {
    ...draft,
    originalIdea: asText(root.originalIdea ?? sourceProject.originalIdea, draft.pitch),
    id: newId(),
    createdAt: now,
    updatedAt: now,
    mode: "advanced",
    wordCount,
    status: wordCount > 0 || manuscript.trim() ? "writing" : chapters.length ? "planning" : "idea",
    manuscript,
    chapters,
    characters,
    locations,
    plotThreads,
    timelineEvents,
  };
}

/** Read either the structured JSON hand-off or a plain-text manuscript file. */
export async function readImportedBookFile(file: File): Promise<BookProject> {
  const text = await file.text();
  if (text.length > 25 * 1024 * 1024) throw new Error("IMPORT_FILE_TOO_LARGE");
  const trimmed = text.trim();
  if (!trimmed) throw new Error("IMPORT_FILE_EMPTY");

  const looksLikeJson = trimmed.startsWith("{") || trimmed.startsWith("```json");
  if (looksLikeJson) {
    const cleaned = trimmed.replace(/^```json\s*/i, "").replace(/\s*```$/, "").trim();
    let parsed: unknown;
    try {
      parsed = JSON.parse(cleaned);
    } catch {
      throw new Error("IMPORT_INVALID_JSON");
    }
    return createBookProjectFromImport(parsed, file.name);
  }

  if (!/\.(txt|md)$/i.test(file.name)) throw new Error("IMPORT_INVALID_JSON");
  return createBookProjectFromImport(text, file.name);
}
