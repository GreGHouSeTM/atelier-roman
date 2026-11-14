import type { BookProject, Chapter, Location, PlotThread, TimelineEvent } from "@/lib/types";

export type EditorialCollection =
  | "project"
  | "characters"
  | "chapters"
  | "scenes"
  | "locations"
  | "plotThreads"
  | "timelineEvents";

export type EditorialReplaceChange = {
  id: string;
  kind: "replace";
  collection: EditorialCollection;
  entityId?: string;
  field: string;
  before: string;
  after: string;
  label: string;
  reason: string;
};

export type EditorialAppendChange = {
  id: string;
  kind: "append";
  collection: "chapters" | "locations" | "plotThreads" | "timelineEvents";
  beforeCount: number;
  items: Array<Record<string, unknown>>;
  label: string;
  reason: string;
};

export type EditorialChange = EditorialReplaceChange | EditorialAppendChange;
export type EditorialProposal = { summary: string; changes: EditorialChange[]; rejectedChangeCount?: number };

const projectFields = new Set([
  "title", "subtitle", "pitch", "synopsis", "genre", "subgenre", "themes", "tone",
  "pointOfView", "tense", "setting", "era", "targetAudience", "protagonistName",
  "protagonistAge", "protagonistProfession", "centralConflict", "ending", "styleNotes",
  "originalIdea", "manuscript",
]);
const characterFields = new Set([
  "role", "age", "gender", "profession", "appearance",
  "personality", "motivation", "fear", "flaw", "secret", "arc", "voice", "notes",
]);
const chapterFields = new Set(["title", "summary", "objective", "turningPoint"]);
const sceneFields = new Set(["title", "summary", "objective", "text"]);
const locationFields = new Set(["name", "type", "description", "atmosphere", "history", "rules", "notes"]);
const plotThreadFields = new Set(["title", "description", "targetResolution"]);
const timelineFields = new Set(["label", "date", "description"]);

function findEntity(project: BookProject, collection: EditorialCollection, id: string) {
  if (collection === "characters") return project.characters.find((item) => item.id === id);
  if (collection === "chapters") return project.chapters.find((item) => item.id === id);
  if (collection === "locations") return project.locations.find((item) => item.id === id);
  if (collection === "plotThreads") return project.plotThreads.find((item) => item.id === id);
  if (collection === "timelineEvents") return project.timelineEvents.find((item) => item.id === id);
  if (collection === "scenes") {
    for (const chapter of project.chapters) {
      const scene = chapter.scenes.find((item) => item.id === id);
      if (scene) return scene;
    }
  }
  return undefined;
}

function allowedField(collection: EditorialCollection, field: string): boolean {
  if (collection === "project") return projectFields.has(field);
  if (collection === "characters") return characterFields.has(field);
  if (collection === "chapters") return chapterFields.has(field);
  if (collection === "scenes") return sceneFields.has(field);
  if (collection === "locations") return locationFields.has(field);
  if (collection === "plotThreads") return plotThreadFields.has(field);
  if (collection === "timelineEvents") return timelineFields.has(field);
  return false;
}

export function validateEditorialChange(project: BookProject, change: EditorialChange): boolean {
  if (!change || typeof change.id !== "string" || !change.label || !change.reason) return false;

  if (change.kind === "replace") {
    if (!allowedField(change.collection, change.field) || typeof change.before !== "string" || typeof change.after !== "string" || !change.after.trim()) return false;
    if (change.collection === "project") {
      return typeof (project as unknown as Record<string, unknown>)[change.field] === "string"
        && (project as unknown as Record<string, unknown>)[change.field] === change.before;
    }
    if (!change.entityId) return false;
    const entity = findEntity(project, change.collection, change.entityId) as Record<string, unknown> | undefined;
    return Boolean(entity && typeof entity[change.field] === "string" && entity[change.field] === change.before);
  }

  if (change.kind !== "append" || !Array.isArray(change.items) || change.items.length < 1 || change.items.length > 4) return false;
  const current = project[change.collection] as unknown[];
  if (!Array.isArray(current) || current.length !== change.beforeCount) return false;
  return change.items.every((item) => Boolean(item) && typeof item === "object" && !Array.isArray(item));
}

function appendItems(project: BookProject, change: EditorialAppendChange) {
  if (change.collection === "chapters") project.chapters = [...project.chapters, ...change.items as unknown as Chapter[]];
  else if (change.collection === "locations") project.locations = [...project.locations, ...change.items as unknown as Location[]];
  else if (change.collection === "plotThreads") project.plotThreads = [...project.plotThreads, ...change.items as unknown as PlotThread[]];
  else if (change.collection === "timelineEvents") project.timelineEvents = [...project.timelineEvents, ...change.items as unknown as TimelineEvent[]];
}

/** Applies only changes whose original value still matches the displayed proposal. */
export function applyEditorialChanges(
  source: BookProject,
  changes: EditorialChange[],
): { project: BookProject; applied: string[]; skipped: string[] } {
  const project = JSON.parse(JSON.stringify(source)) as BookProject;
  const applied: string[] = [];
  const skipped: string[] = [];
  const seenTargets = new Set<string>();

  for (const change of changes) {
    // Validate every proposed value against the same source snapshot shown to
    // the author, not against a partially modified clone.
    if (!validateEditorialChange(source, change)) {
      skipped.push(change.id);
      continue;
    }

    const targetKey = change.kind === "append"
      ? "append:" + change.collection
      : change.collection + ":" + (change.entityId || "project") + ":" + change.field;
    if (change.kind === "replace" && seenTargets.has(targetKey)) {
      skipped.push(change.id);
      continue;
    }
    seenTargets.add(targetKey);

    if (change.kind === "append") {
      appendItems(project, change);
      applied.push(change.id);
      continue;
    }

    if (change.collection === "project") {
      (project as unknown as Record<string, unknown>)[change.field] = change.after;
      applied.push(change.id);
      continue;
    }

    if (!change.entityId) {
      skipped.push(change.id);
      continue;
    }

    if (change.collection === "scenes") {
      let updated = false;
      project.chapters = project.chapters.map((chapter) => ({
        ...chapter,
        scenes: chapter.scenes.map((scene) => {
          if (scene.id !== change.entityId) return scene;
          updated = true;
          return { ...scene, [change.field]: change.after };
        }),
      }));
      (updated ? applied : skipped).push(change.id);
      continue;
    }

    const collection = project[change.collection] as Array<Record<string, unknown>>;
    const index = collection.findIndex((item) => item.id === change.entityId);
    if (index < 0) {
      skipped.push(change.id);
      continue;
    }
    collection[index] = { ...collection[index], [change.field]: change.after };
    applied.push(change.id);
  }

  project.updatedAt = new Date().toISOString();
  return { project, applied, skipped };
}
