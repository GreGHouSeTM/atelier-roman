"use client";

import { useCallback } from "react";
import { useProject } from "@/components/project/ProjectProvider";
import { locatePassage } from "@/lib/chat";
import { withSceneRevision } from "@/lib/revisions";
import { countWords } from "@/lib/text";
import { relocateTextAnnotations, resolveAnnotationRange } from "@/lib/text-annotations";
import type { Scene, SceneRevision } from "@/lib/types";
import { chapterTextHash } from "@/components/review/shared";

/** What an accepted correction changed, kept to undo it. */
export type AppliedChange = {
  sceneId: string;
  before: string;
  after: string;
  /** Passage that was replaced, the text now in its place, and where it starts. */
  replaced: string;
  inserted: string;
  start: number;
  /** Notes marked as handled by this change. */
  noteIds: string[];
  /** The whole scene was replaced (the chapter analysis then no longer describes the text). */
  whole?: boolean;
};

type RevisionMeta = Partial<Pick<SceneRevision, "authorNotes" | "intensity" | "length">>;

/**
 * Every write of the Révision screen to scene text goes through here: the change is computed on the latest
 * text (a proposal whose passage is gone is never applied), handled notes are marked before the others are
 * re-anchored, the previous text goes to the scene history, and a chapter analysis that was up to date stays so.
 */
export function useSceneWriter() {
  const { update } = useProject();

  const write = useCallback((sceneId: string, compute: (scene: Scene) => { next: string; start: number; replaced: string; inserted: string; noteIds: string[]; reopen?: string[]; whole?: boolean; action: SceneRevision["action"]; meta?: RevisionMeta } | null): AppliedChange | null => {
    const out: { applied: AppliedChange | null } = { applied: null };
    update((project) => {
      const chapter = project.chapters.find((item) => item.scenes.some((scene) => scene.id === sceneId));
      const scene = chapter?.scenes.find((item) => item.id === sceneId);
      if (!chapter || !scene) return project;
      const before = scene.text || "";
      const result = compute(scene);
      if (!result || result.next === before) return project;
      const state = (scene.annotations || []).map((note) => ({ id: note.id, start: note.start, end: note.end, status: note.status }));
      const marked = (scene.annotations || []).map((note) => (
        result.noteIds.includes(note.id) ? { ...note, status: "applied" as const }
          : result.reopen?.includes(note.id) ? { ...note, status: "open" as const }
            : note
      ));
      const changed: Scene = withSceneRevision({
        ...scene,
        text: result.next,
        wordCount: countWords(result.next),
        annotations: relocateTextAnnotations(before, result.next, marked),
      }, { originalText: before, revisedText: result.next, action: result.action, appliedAnnotationIds: result.noteIds, annotationState: state, ...result.meta });
      const wasCurrent = !result.whole && chapter.review && chapter.review.textHash === chapterTextHash(chapter);
      const scenes = chapter.scenes.map((item) => (item.id === sceneId ? changed : item));
      const nextChapter = { ...chapter, scenes };
      out.applied = { sceneId, before, after: result.next, replaced: result.replaced, inserted: result.inserted, start: result.start, noteIds: result.noteIds, whole: result.whole };
      return {
        ...project,
        chapters: project.chapters.map((item) => (item.id !== chapter.id ? item
          // A passage corrected here does not make the analysis out of date: it is what the analysis asked for.
          // A whole-scene rewrite does: its observations quote text that may be gone.
          : wasCurrent && chapter.review ? { ...nextChapter, review: { ...chapter.review, textHash: chapterTextHash(nextChapter) } } : nextChapter)),
      };
    });
    return out.applied;
  }, [update]);

  /** Replaces `original` by `replacement` in the scene. With `noteId`, the passage is the one the note is anchored on. */
  const replacePassage = useCallback((sceneId: string, original: string, replacement: string, noteId?: string): AppliedChange | null => write(sceneId, (scene) => {
    const text = scene.text || "";
    const notes = scene.annotations || [];
    const note = noteId ? notes.find((item) => item.id === noteId) : undefined;
    let range = note ? resolveAnnotationRange(text, note) : null;
    if (range && text.slice(range.start, range.end) !== original) range = null;
    if (!range && !noteId) range = locatePassage(text, original);
    if (!range) return null;
    const { start, end } = range;
    // Open notes anchored inside the replaced passage are answered by the correction too.
    const noteIds = notes.filter((item) => {
      if (item.id === noteId) return true;
      const anchor = resolveAnnotationRange(text, item);
      return Boolean(anchor && anchor.start >= start && anchor.end <= end);
    }).map((item) => item.id);
    return { next: text.slice(0, start) + replacement + text.slice(end), start, replaced: text.slice(start, end), inserted: replacement, noteIds, action: noteId ? "annotation" : "rewrite" };
  }), [write]);

  /** Replaces the whole text of a scene, only if it is still the text the proposal was written from. */
  const replaceScene = useCallback((sceneId: string, original: string, replacement: string, meta?: RevisionMeta): AppliedChange | null => write(sceneId, (scene) => (
    (scene.text || "") === original ? { next: replacement, start: 0, replaced: original, inserted: replacement, noteIds: [], whole: true, action: "rewrite", meta } : null
  )), [write]);

  /** Puts the previous passage back. Returns false when the text was reworked since and the passage cannot be found. */
  const undo = useCallback((change: AppliedChange): boolean => Boolean(write(change.sceneId, (scene) => {
    const text = scene.text || "";
    const base = { start: change.start, replaced: change.inserted, inserted: change.replaced, noteIds: [], reopen: change.noteIds, whole: change.whole, action: "restore" as const };
    if (text === change.after) return { ...base, next: change.before };
    const found = locatePassage(text, change.inserted, change.start);
    return found ? { ...base, next: text.slice(0, found.start) + change.replaced + text.slice(found.end) } : null;
  })), [write]);

  return { replacePassage, replaceScene, undo };
}
