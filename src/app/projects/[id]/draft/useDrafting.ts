"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useLocale } from "@/components/Providers";
import { useProject } from "@/components/project/ProjectProvider";
import { aiErrorMessage, isCancelled, needsAISetup, streamAI } from "@/lib/ai-client";
import { withSceneRevision } from "@/lib/revisions";
import { countWords, findScene } from "@/lib/text";

/**
 * Automatic drafting: the AI writes the queued scenes one after another.
 * Each finished scene is saved immediately; a scene that fails pauses the run without touching its text;
 * a pause takes effect at the end of the current scene. If the page is left while running,
 * the current scene is still finished and saved, then the run stops.
 */

export type DraftResult = { sceneId: string; words: number };
export type DraftPhase = "running" | "pausing" | "paused" | "error" | "finished";

export type DraftRun = {
  phase: DraftPhase;
  queue: string[];
  /** Index in `queue` of the scene being (or to be) written next. */
  index: number;
  live: string;
  results: DraftResult[];
  skipped: number;
  error?: { message: string; setup: boolean };
  /** True when "Arrêter" ended the run before the queue was done. */
  stopped?: boolean;
};

/**
 * Scenes being written right now, shared by every instance of the hook: when the author leaves the page
 * mid-run and comes back, the scene still streaming in the background is not offered (or written) twice.
 */
const inFlight = new Set<string>();
export function isSceneInFlight(sceneId: string): boolean {
  return inFlight.has(sceneId);
}

/** Removes what a model sometimes adds around prose: fences, a heading line, surrounding quotes. */
function cleanProse(text: string): string {
  return text
    .replace(/```[a-z]*\n?/gi, "")
    .replace(/^\s*#{1,6}\s+[^\n]*\n+/, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function useDrafting() {
  const { locale } = useLocale();
  const { project, updateScene } = useProject();
  const projectRef = useRef(project);
  useEffect(() => { projectRef.current = project; }, [project]);

  const [run, setRun] = useState<DraftRun | null>(null);
  const runRef = useRef<DraftRun | null>(null);
  const rewriteRef = useRef(false);
  const pauseRef = useRef(false);
  const controllerRef = useRef<AbortController | null>(null);
  const loopingRef = useRef(false);
  const mountedRef = useRef(true);

  const commit = useCallback((next: DraftRun) => {
    runRef.current = next;
    if (mountedRef.current) setRun(next);
  }, []);

  const loop = useCallback(async () => {
    if (loopingRef.current) return;
    loopingRef.current = true;
    pauseRef.current = false;
    try {
      let current = runRef.current;
      while (current && current.index < current.queue.length) {
        const sceneId = current.queue[current.index];
        const found = findScene(projectRef.current, sceneId);
        // Deleted meanwhile, or written by the author meanwhile (and rewriting was not asked): skip.
        if (!found || inFlight.has(sceneId) || (!rewriteRef.current && found.scene.text?.trim())) {
          current = { ...current, index: current.index + 1, skipped: current.skipped + 1 };
          commit(current);
          continue;
        }
        commit({ ...current, phase: pauseRef.current ? "pausing" : "running", live: "", error: undefined });
        const controller = new AbortController();
        controllerRef.current = controller;
        let text = "";
        inFlight.add(sceneId);
        try {
          const answer = await streamAI("/api/ai/write-scene", { project: projectRef.current, sceneId, locale }, {
            signal: controller.signal,
            onText: (partial) => {
              const latest = runRef.current;
              if (latest && mountedRef.current) {
                runRef.current = { ...latest, live: partial };
                setRun(runRef.current);
              }
            },
          });
          if (answer.errorCode) throw answer.errorCode;
          text = cleanProse(answer.text);
          if (!text) throw "AI_EMPTY_RESPONSE";
        } catch (error) {
          inFlight.delete(sceneId);
          controllerRef.current = null;
          const latest = runRef.current || current;
          if (isCancelled(error) || error === "AI_CANCELLED") {
            commit({ ...latest, phase: "finished", live: "", stopped: true });
          } else {
            commit({ ...latest, phase: "error", live: "", error: { message: aiErrorMessage(error, locale), setup: needsAISetup(error) } });
          }
          return;
        }
        controllerRef.current = null;
        inFlight.delete(sceneId);
        updateScene(sceneId, (scene) => {
          const next = { ...scene, text, status: scene.status === "approved" ? "draft" as const : scene.status };
          return scene.text?.trim() ? withSceneRevision(next, { originalText: scene.text, revisedText: text, action: "generation" }) : next;
        });
        const latest = runRef.current || current;
        current = { ...latest, index: latest.index + 1, live: "", results: [...latest.results, { sceneId, words: countWords(text) }] };
        if (!mountedRef.current) {
          // The author left the page: the current scene is saved, the run stops here.
          runRef.current = null;
          return;
        }
        if (pauseRef.current && current.index < current.queue.length) {
          commit({ ...current, phase: "paused" });
          return;
        }
        commit(current);
      }
      if (current) commit({ ...current, phase: "finished", live: "" });
    } finally {
      loopingRef.current = false;
    }
  }, [commit, locale, updateScene]);

  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  const start = useCallback((queue: string[], rewrite: boolean) => {
    if (loopingRef.current || !queue.length) return;
    rewriteRef.current = rewrite;
    commit({ phase: "running", queue, index: 0, live: "", results: [], skipped: 0 });
    void loop();
  }, [commit, loop]);

  /** Finish the current scene, then wait. */
  const pause = useCallback(() => {
    pauseRef.current = true;
    const current = runRef.current;
    if (current && current.phase === "running") commit({ ...current, phase: "pausing" });
  }, [commit]);

  /** Continue after a pause, or try the failed scene again. */
  const resume = useCallback(() => {
    const current = runRef.current;
    if (!current || loopingRef.current) {
      pauseRef.current = false;
      if (current?.phase === "pausing") commit({ ...current, phase: "running" });
      return;
    }
    commit({ ...current, phase: "running", error: undefined });
    void loop();
  }, [commit, loop]);

  /** Stop now: the scene being written is abandoned (its text is not touched), finished scenes stay saved. */
  const stop = useCallback(() => {
    if (controllerRef.current) {
      controllerRef.current.abort();
      return;
    }
    const current = runRef.current;
    if (current) commit({ ...current, phase: "finished", live: "", stopped: current.index < current.queue.length });
  }, [commit]);

  const reset = useCallback(() => {
    if (loopingRef.current) return;
    runRef.current = null;
    setRun(null);
  }, []);

  return { run, start, pause, resume, stop, reset };
}
