"use client";

import { useCallback } from "react";
import { useProject } from "@/components/project/ProjectProvider";
import { withSceneRevision } from "@/lib/revisions";
import { relocateTextAnnotations } from "@/lib/text-annotations";
import { FREE_DRAFT_ID, allScenes, findScene } from "@/lib/text";
import type { BookProject, Chapter, Scene, SceneAnnotation, SceneRevision } from "@/lib/types";

/**
 * A "document" of the studio is either a scene or the free draft (project.manuscript, id FREE_DRAFT_ID).
 * Everything that reads or writes manuscript text in the studio goes through this file, so that
 * annotations are always relocated and every non-typing change is recorded in the scene history.
 */

export type StudioDocument =
  | { kind: "scene"; id: string; chapter: Chapter; scene: Scene; text: string; annotations: SceneAnnotation[] }
  | { kind: "draft"; id: string; text: string; annotations: SceneAnnotation[] };

export function resolveDocument(project: BookProject, id: string | null): StudioDocument | null {
  if (!id) return null;
  if (id === FREE_DRAFT_ID) {
    return { kind: "draft", id, text: project.manuscript || "", annotations: project.manuscriptAnnotations || [] };
  }
  const found = findScene(project, id);
  if (!found) return null;
  return { kind: "scene", id, chapter: found.chapter, scene: found.scene, text: found.scene.text || "", annotations: found.scene.annotations || [] };
}

/** The free draft is listed only when it holds text or when the novel has no chapter yet. */
export function showsFreeDraft(project: BookProject): boolean {
  return Boolean(project.manuscript?.trim()) || project.chapters.length === 0;
}

/** Documents in reading order (free draft first when it is shown). */
export function documentOrder(project: BookProject): string[] {
  return [...(showsFreeDraft(project) ? [FREE_DRAFT_ID] : []), ...allScenes(project).map((scene) => scene.id)];
}

export type TextChange = {
  before: string;
  after: string;
  /** Notes that were marked "applied" by this change. */
  appliedNoteIds: string[];
};

export type WriteOptions = {
  /** Records the change in the scene history (anything that is not the author's own typing). */
  action?: SceneRevision["action"];
  /** Returns the ids of notes that this change addresses, computed on the text before the change. */
  resolveNotes?: (before: string, after: string, annotations: SceneAnnotation[]) => string[];
  /** Notes to put back to "open" (undo of an accepted proposal). */
  reopenNoteIds?: string[];
};

/** Writes text and notes of studio documents through the project state. */
export function useDocumentActions() {
  const { update, updateScene } = useProject();

  /**
   * Replaces the text of a document. `next` may be a function of the latest text: use it whenever the new text
   * is derived from the old one, so it is computed on the current state, not on a stale copy.
   * Returns what changed, or null when nothing did.
   */
  const writeText = useCallback((documentId: string, next: string | ((current: string) => string | null), options: WriteOptions = {}): TextChange | null => {
    const out: { change: TextChange | null } = { change: null };
    const transform = (before: string, annotations: SceneAnnotation[]) => {
      const after = typeof next === "function" ? next(before) : next;
      if (after === null || after === before) return null;
      const appliedNoteIds = options.resolveNotes ? options.resolveNotes(before, after, annotations) : [];
      const reopen = new Set(options.reopenNoteIds || []);
      const marked = annotations.map((annotation) => {
        if (appliedNoteIds.includes(annotation.id)) return { ...annotation, status: "applied" as const };
        if (reopen.has(annotation.id)) return { ...annotation, status: "open" as const };
        return annotation;
      });
      out.change = { before, after, appliedNoteIds };
      return { after, annotations: relocateTextAnnotations(before, after, marked) };
    };

    if (documentId === FREE_DRAFT_ID) {
      update((project) => {
        const result = transform(project.manuscript || "", project.manuscriptAnnotations || []);
        return result ? { ...project, manuscript: result.after, manuscriptAnnotations: result.annotations } : project;
      });
    } else {
      updateScene(documentId, (scene) => {
        const before = scene.text || "";
        const result = transform(before, scene.annotations || []);
        if (!result) return scene;
        const changed: Scene = { ...scene, text: result.after, annotations: result.annotations };
        return options.action ? withSceneRevision(changed, { originalText: before, revisedText: result.after, action: options.action }) : changed;
      });
    }
    return out.change;
  }, [update, updateScene]);

  /** Changes the notes of a document. */
  const writeNotes = useCallback((documentId: string, change: (annotations: SceneAnnotation[], text: string) => SceneAnnotation[]) => {
    if (documentId === FREE_DRAFT_ID) {
      update((project) => ({ ...project, manuscriptAnnotations: change(project.manuscriptAnnotations || [], project.manuscript || "") }));
    } else {
      updateScene(documentId, (scene) => ({ ...scene, annotations: change(scene.annotations || [], scene.text || "") }));
    }
  }, [update, updateScene]);

  return { writeText, writeNotes };
}
