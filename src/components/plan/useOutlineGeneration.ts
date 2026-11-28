"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useLocale } from "@/components/Providers";
import { useProject } from "@/components/project/ProjectProvider";
import { aiErrorMessage, isCancelled, needsAISetup, postAI } from "@/lib/ai-client";
import type { BookProject, Chapter } from "@/lib/types";
import { chapterIsProtected, newChapter, newScene, renumber } from "@/components/plan/outline";

/**
 * Generates the outline in small batches (BATCH_SIZE chapters per call). Each batch is saved as soon as
 * it arrives, so a stop or an error never loses what was already generated, and `resume` continues
 * with the next missing chapters. Locked chapters and chapters containing written text are never replaced.
 */

const BATCH_SIZE = 5;

type GeneratedChapter = {
  number: number;
  title: string;
  summary: string;
  objective: string;
  turningPoint: string;
  wordTarget: number;
  scenes: Array<{ title: string; summary: string; objective: string }>;
};

export type OutlineMode = "complete" | "replace";
export type OutlineOptions = { total: number; scenesPerChapter: number; direction: string; mode: OutlineMode };

export type GenerationState =
  | { status: "idle" }
  | { status: "running"; from: number; to: number; total: number; done: number; remaining: number }
  | { status: "stopped" | "error"; total: number; done: number; remaining: number; message?: string; needsSetup?: boolean }
  | { status: "done"; generated: number };

type Run = {
  /** The finished plan, slot by slot: an existing chapter id to keep, a generated chapter, or null (still to generate). */
  slots: Array<{ keepId: string } | { chapter: Chapter } | null>;
  /** Chapters replaced by this run: removed together with the first successful batch, never before. */
  removeIds: string[];
  options: OutlineOptions;
  generated: number;
};

/** What a generation with these options would do, for the dialog and its confirmation. */
export function planGeneration(chapters: Chapter[], options: Pick<OutlineOptions, "total" | "mode">) {
  const replaced = options.mode === "complete" ? [] : chapters.filter((chapter) => !chapterIsProtected(chapter));
  const slots: Run["slots"] = [];
  if (options.mode === "complete") {
    for (const chapter of chapters) slots.push({ keepId: chapter.id });
  } else {
    // Kept chapters stay at their place in the book; the gaps around them are generated.
    chapters.forEach((chapter, index) => {
      if (!chapterIsProtected(chapter)) return;
      while (slots.length < index) slots.push(null);
      slots.push({ keepId: chapter.id });
    });
  }
  while (slots.length < options.total) slots.push(null);
  return { slots, replaced: replaced.map((chapter) => chapter.id), toGenerate: slots.filter((slot) => slot === null).length };
}

function nextBatch(slots: Run["slots"]): { start: number; count: number } | null {
  const start = slots.findIndex((slot) => slot === null);
  if (start < 0) return null;
  let count = 1;
  while (count < BATCH_SIZE && start + count < slots.length && slots[start + count] === null) count += 1;
  return { start, count };
}

/** Rebuilds the chapter list from the run, on top of the latest project (the author may edit meanwhile). */
function applyRun(project: BookProject, run: Run): Chapter[] {
  const byId = new Map(project.chapters.map((chapter) => [chapter.id, chapter]));
  const placed = new Set<string>();
  const ordered: Chapter[] = [];
  for (const slot of run.slots) {
    if (!slot) continue;
    if ("keepId" in slot) {
      const chapter = byId.get(slot.keepId);
      if (chapter) { ordered.push(chapter); placed.add(chapter.id); }
    } else {
      const existing = byId.get(slot.chapter.id);
      ordered.push(existing || slot.chapter);
      placed.add(slot.chapter.id);
    }
  }
  const removed = new Set(run.removeIds);
  // Anything added by the author during the run is kept, at the end.
  for (const chapter of project.chapters) if (!placed.has(chapter.id) && !removed.has(chapter.id)) ordered.push(chapter);
  return renumber(ordered);
}

export function useOutlineGeneration() {
  const { locale } = useLocale();
  const { project, update } = useProject();
  const projectRef = useRef(project);
  useEffect(() => { projectRef.current = project; }, [project]);
  const runRef = useRef<Run | null>(null);
  const controllerRef = useRef<AbortController | null>(null);
  const [state, setState] = useState<GenerationState>({ status: "idle" });

  useEffect(() => () => controllerRef.current?.abort(), []);

  const progress = (run: Run) => ({
    total: run.slots.length,
    done: run.slots.filter(Boolean).length,
    remaining: run.slots.filter((slot) => slot === null).length,
  });

  const loop = useCallback(async () => {
    const run = runRef.current;
    if (!run) return;
    const controller = new AbortController();
    controllerRef.current = controller;
    try {
      for (let batch = nextBatch(run.slots); batch; batch = nextBatch(run.slots)) {
        const { start, count } = batch;
        setState({ status: "running", from: start + 1, to: start + count, ...progress(run) });
        const latest = projectRef.current;
        const byId = new Map(latest.chapters.map((chapter) => [chapter.id, chapter]));
        // The plan as it will be, without the chapters this run replaces: the AI continues it.
        const planned: Chapter[] = [];
        const fixed: Array<{ number: number; title: string; summary: string }> = [];
        run.slots.forEach((slot, index) => {
          if (!slot) return;
          const chapter = "keepId" in slot ? byId.get(slot.keepId) : slot.chapter;
          if (!chapter) return;
          planned.push({ ...chapter, number: index + 1 });
          if ("keepId" in slot && index > start) fixed.push({ number: index + 1, title: chapter.title, summary: chapter.summary });
        });
        const result = await postAI<{ chapters: GeneratedChapter[] }>("/api/ai/generate-outline", {
          project: { ...latest, chapters: planned },
          locale,
          startNumber: start + 1,
          count,
          totalChapters: run.slots.length,
          scenesPerChapter: run.options.scenesPerChapter,
          direction: run.options.direction,
          protectedOutline: fixed,
        }, { signal: controller.signal });
        if (!Array.isArray(result.chapters) || !result.chapters.length) throw new Error("AI_INVALID_JSON");
        // The server may return fewer chapters than asked (smaller AI quota): the next round asks for the rest.
        const received = Math.min(count, result.chapters.length);

        result.chapters.slice(0, received).forEach((generated, offset) => {
          run.slots[start + offset] = {
            chapter: newChapter(latest, {
              title: generated.title,
              summary: generated.summary,
              objective: generated.objective,
              turningPoint: generated.turningPoint,
              wordTarget: generated.wordTarget,
              scenes: generated.scenes.map((scene) => newScene(scene)),
            }),
          };
        });
        run.generated += received;
        update((current) => ({ ...current, chapters: applyRun(current, run) }));
        // Once saved, a generated chapter belongs to the author like any other: if they delete it
        // before resuming, it must not come back.
        for (let offset = 0; offset < received; offset += 1) {
          const slot = run.slots[start + offset];
          if (slot && "chapter" in slot) run.slots[start + offset] = { keepId: slot.chapter.id };
        }
      }
      runRef.current = null;
      setState({ status: "done", generated: run.generated });
    } catch (error) {
      const cancelled = isCancelled(error);
      setState({
        status: cancelled ? "stopped" : "error",
        ...progress(run),
        message: cancelled ? undefined : aiErrorMessage(error, locale),
        needsSetup: cancelled ? undefined : needsAISetup(error),
      });
    } finally {
      if (controllerRef.current === controller) controllerRef.current = null;
    }
  }, [locale, update]);

  const start = useCallback((options: OutlineOptions) => {
    if (controllerRef.current) return;
    const plan = planGeneration(projectRef.current.chapters, options);
    runRef.current = { slots: plan.slots, removeIds: plan.replaced, options, generated: 0 };
    void loop();
  }, [loop]);

  const resume = useCallback(() => {
    if (controllerRef.current || !runRef.current) return;
    void loop();
  }, [loop]);

  const stop = useCallback(() => controllerRef.current?.abort(), []);

  const dismiss = useCallback(() => {
    if (controllerRef.current) return;
    runRef.current = null;
    setState({ status: "idle" });
  }, []);

  return { state, start, resume, stop, dismiss };
}
