import { withSceneRevision } from "@/lib/revisions";
import { countWords } from "@/lib/text";
import { relocateTextAnnotations } from "@/lib/text-annotations";
import type {
  BookProject,
  Chapter,
  EditorialHistoryEntry,
  EditorialUndoOperation,
  Location,
  PlotThread,
  SceneRevision,
  TimelineEvent,
} from "@/lib/types";

/**
 * Reversible batch corrections of the brief, the plan, the characters and the world (Révision › Roman).
 *
 * Guarantees:
 * - a change is applied only while its field still holds the value the proposal was built on;
 * - two changes of one batch never write the same field;
 * - undoing an application restores a field only if it still holds exactly what that application wrote,
 *   and removes an added item only while it is untouched: later manual edits are never erased;
 * - scene text, when it is changed, goes through the scene's version history and keeps its notes anchored.
 */

/** Applications kept in `project.editorialHistory`. */
export const MAX_EDITORIAL_HISTORY = 20;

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

type ReplaceTarget = Pick<EditorialReplaceChange, "collection" | "entityId" | "field">;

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

/** A stable target key used to expose proposals that compete for the same data. */
export function editorialChangeTarget(change: EditorialChange): string {
  return change.kind === "append"
    ? "append:" + change.collection
    : change.collection + ":" + (change.entityId || "project") + ":" + change.field;
}

/** Current value of a field a replacement targets (undefined when the field or its owner does not exist). */
export function readEditorialValue(project: BookProject, target: ReplaceTarget): unknown {
  if (!allowedField(target.collection, target.field)) return undefined;
  if (target.collection === "project") return (project as unknown as Record<string, unknown>)[target.field];
  if (!target.entityId) return undefined;
  const entity = findEntity(project, target.collection, target.entityId) as Record<string, unknown> | undefined;
  return entity?.[target.field];
}

export function validateEditorialChange(project: BookProject, change: EditorialChange): boolean {
  if (!change || typeof change.id !== "string" || !change.label || !change.reason) return false;

  if (change.kind === "replace") {
    if (typeof change.before !== "string" || typeof change.after !== "string" || !change.after.trim()) return false;
    const current = readEditorialValue(project, change);
    return typeof current === "string" && current === change.before;
  }

  if (change.kind !== "append" || !Array.isArray(change.items) || change.items.length < 1 || change.items.length > 4) return false;
  const current = project[change.collection] as unknown[];
  if (!Array.isArray(current) || current.length !== change.beforeCount) return false;
  return change.items.every((item) =>
    Boolean(item)
    && typeof item === "object"
    && !Array.isArray(item)
    && typeof item.id === "string"
    && item.id.length > 0
  );
}

function appendItems(project: BookProject, change: EditorialAppendChange) {
  if (change.collection === "chapters") project.chapters = [...project.chapters, ...change.items as unknown as Chapter[]];
  else if (change.collection === "locations") project.locations = [...project.locations, ...change.items as unknown as Location[]];
  else if (change.collection === "plotThreads") project.plotThreads = [...project.plotThreads, ...change.items as unknown as PlotThread[]];
  else if (change.collection === "timelineEvents") project.timelineEvents = [...project.timelineEvents, ...change.items as unknown as TimelineEvent[]];
}

function writeReplaceValue(project: BookProject, target: ReplaceTarget, value: string, action: SceneRevision["action"]): boolean {
  if (target.collection === "project") {
    if (target.field === "manuscript") {
      project.manuscriptAnnotations = relocateTextAnnotations(project.manuscript || "", value, project.manuscriptAnnotations || []);
    }
    (project as unknown as Record<string, unknown>)[target.field] = value;
    return true;
  }
  if (!target.entityId) return false;

  if (target.collection === "scenes") {
    let updated = false;
    project.chapters = project.chapters.map((chapter) => ({
      ...chapter,
      scenes: chapter.scenes.map((scene) => {
        if (scene.id !== target.entityId) return scene;
        updated = true;
        if (target.field !== "text") return { ...scene, [target.field]: value };
        // Prose is never replaced silently: the previous text stays in the scene history and the notes follow the text.
        const before = scene.text || "";
        return withSceneRevision({
          ...scene,
          text: value,
          wordCount: countWords(value),
          status: !value.trim() ? "planned" : scene.status === "planned" ? "draft" : scene.status,
          annotations: relocateTextAnnotations(before, value, scene.annotations || []),
        }, { originalText: before, revisedText: value, action });
      }),
    }));
    return updated;
  }

  const collection = project[target.collection] as Array<Record<string, unknown>>;
  const index = collection.findIndex((item) => item.id === target.entityId);
  if (index < 0) return false;
  collection[index] = { ...collection[index], [target.field]: value };
  return true;
}

function removeAppendedItems(project: BookProject, operation: Extract<EditorialUndoOperation, { kind: "append" }>): boolean {
  const collection = project[operation.collection] as unknown as Array<Record<string, unknown>>;
  const ids = operation.items.map((item) => String(item.id || ""));
  if (ids.some((id) => !id) || new Set(ids).size !== ids.length) return false;

  // Never delete an item that the author has edited since the AI proposal was applied.
  const itemsStillExact = operation.items.every((snapshot) => {
    const current = collection.find((item) => item.id === snapshot.id);
    return Boolean(current && JSON.stringify(current) === JSON.stringify(snapshot));
  });
  if (!itemsStillExact) return false;

  const idSet = new Set(ids);
  const remaining = collection.filter((item) => !idSet.has(String(item.id)));
  (project as unknown as Record<string, unknown>)[operation.collection] = remaining;
  return true;
}

/** Applies only changes whose original value still matches the displayed proposal. */
export function applyEditorialChanges(
  source: BookProject,
  changes: EditorialChange[],
): { project: BookProject; applied: string[]; skipped: string[]; inverseOperations: EditorialUndoOperation[] } {
  const project = JSON.parse(JSON.stringify(source)) as BookProject;
  const applied: string[] = [];
  const skipped: string[] = [];
  const inverseOperations: EditorialUndoOperation[] = [];
  const seenTargets = new Set<string>();

  for (const change of changes) {
    if (!validateEditorialChange(source, change)) {
      skipped.push(change.id);
      continue;
    }

    const targetKey = editorialChangeTarget(change);
    // An append proposal and a second replacement of the same field must never
    // be applied twice from a single original snapshot.
    if (seenTargets.has(targetKey)) {
      skipped.push(change.id);
      continue;
    }
    seenTargets.add(targetKey);

    if (change.kind === "append") {
      appendItems(project, change);
      inverseOperations.push({
        id: change.id,
        kind: "append",
        collection: change.collection,
        items: JSON.parse(JSON.stringify(change.items)) as Array<Record<string, unknown>>,
      });
      applied.push(change.id);
      continue;
    }

    if (writeReplaceValue(project, change, change.after, "rewrite")) {
      inverseOperations.push({
        id: change.id, kind: "replace", collection: change.collection, entityId: change.entityId,
        field: change.field, before: change.before, after: change.after,
      });
      applied.push(change.id);
    } else {
      skipped.push(change.id);
    }
  }

  project.updatedAt = new Date().toISOString();
  return { project, applied, skipped, inverseOperations };
}

/** Adds one application to the history, so that it can be undone later with `undoEditorialApplication`. */
export function recordEditorialApplication(project: BookProject, summary: string, operations: EditorialUndoOperation[]): { project: BookProject; entryId: string | null } {
  if (!operations.length) return { project, entryId: null };
  const entry: EditorialHistoryEntry = { id: crypto.randomUUID(), createdAt: new Date().toISOString(), summary, operations };
  return {
    project: { ...project, editorialHistory: [...(project.editorialHistory || []), entry].slice(-MAX_EDITORIAL_HISTORY) },
    entryId: entry.id,
  };
}

/**
 * Reverts one prior editorial application. A field is restored only when it
 * still contains the exact value written by that application. Appended items
 * are removed only while they remain byte-for-byte unchanged.
 */
export function undoEditorialApplication(
  source: BookProject,
  historyId: string,
): { project: BookProject; undone: string[]; skipped: string[]; remainingOperations: number } {
  const project = JSON.parse(JSON.stringify(source)) as BookProject;
  const history = [...(project.editorialHistory || [])];
  const entryIndex = history.findIndex((entry) => entry.id === historyId);
  if (entryIndex < 0) return { project, undone: [], skipped: [], remainingOperations: 0 };

  const entry = history[entryIndex];
  const undone: string[] = [];
  const skipped: string[] = [];

  for (const operation of [...entry.operations].reverse()) {
    if (operation.kind === "append") {
      if (removeAppendedItems(project, operation)) undone.push(operation.id);
      else skipped.push(operation.id);
      continue;
    }

    if (readEditorialValue(project, operation) !== operation.after) {
      skipped.push(operation.id);
      continue;
    }
    if (writeReplaceValue(project, operation, operation.before, "restore")) undone.push(operation.id);
    else skipped.push(operation.id);
  }

  const remainingIds = new Set(skipped);
  const remainingOperations = entry.operations.filter((operation) => remainingIds.has(operation.id));
  if (remainingOperations.length) {
    history[entryIndex] = { ...entry, operations: remainingOperations };
  } else {
    history.splice(entryIndex, 1);
  }
  project.editorialHistory = history.slice(-MAX_EDITORIAL_HISTORY);
  project.updatedAt = new Date().toISOString();

  return { project, undone, skipped, remainingOperations: remainingOperations.length };
}
