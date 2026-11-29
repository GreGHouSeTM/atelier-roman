"use client";

import Link from "@/components/AppLink";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { BookX } from "lucide-react";
import { useLocale } from "@/components/Providers";
import { EmptyState } from "@/components/ui";
import { postAI, AIRequestError } from "@/lib/ai-client";
import { getProject, saveProject } from "@/lib/storage";
import { countWords, hashText, localDateKey, projectStats, totalWordCount, type ProjectStats } from "@/lib/text";
import type { BookProject, Scene } from "@/lib/types";

/**
 * One live copy of the open novel, shared by every screen under /projects/[id].
 *
 * - `project` is always complete (arrays are never undefined).
 * - `update` applies a change; saving to IndexedDB (and to disk) happens automatically ~0.7 s later.
 * - Derived fields are maintained here, never by pages: updatedAt, wordCount, writingLog, status.
 * - The novel memory (scene.memory) is refreshed in the background when written text changes.
 */

export type SaveState = "saved" | "saving" | "error";

export type MemoryState = {
  /**
   * Background refresh of scene digests is allowed. It is frugal: it waits for a two-minute pause, skips light
   * retouches, groups scenes in one request and stops after a daily number of requests.
   */
  enabled: boolean;
  setEnabled: (enabled: boolean) => void;
  /** Written scenes whose digest is missing or out of date. */
  pending: number;
  running: boolean;
  /** Refresh every stale digest now (light retouches included), in as few requests as possible. */
  refreshNow: () => void;
};

export type ProjectContextValue = {
  project: BookProject;
  /**
   * Apply a change to the novel: `update((p) => ({ ...p, title }))`.
   * The function receives the latest project and must return a new object (never mutate).
   */
  update: (change: (project: BookProject) => BookProject) => void;
  /** Shortcut for top-level fields: `patch({ synopsis })`. */
  patch: (fields: Partial<BookProject>) => void;
  /** Change one scene wherever it is: `updateScene(id, (scene) => ({ ...scene, text }))`. wordCount and status follow the text automatically. */
  updateScene: (sceneId: string, change: (scene: Scene) => Scene) => void;
  saveState: SaveState;
  /** Write pending changes immediately. Resolves when the project is safely stored. */
  saveNow: () => Promise<void>;
  /** Word counts, progress, streak… always in sync with `project`. */
  stats: ProjectStats;
  memory: MemoryState;
};

const ProjectContext = createContext<ProjectContextValue | null>(null);

const SAVE_DELAY_MS = 700;
// The novel memory is kept frugal on purpose (free AI tiers allow few requests per day):
// it waits for a real pause, ignores light retouches, groups scenes in one request and caps its daily requests.
const MEMORY_IDLE_MS = 120_000;
const MEMORY_GAP_MS = 8_000;
const MEMORY_MIN_WORDS = 60;
const MEMORY_BATCH_CHARS = 160_000;
const MEMORY_DAILY_AUTO_REQUESTS = 24;
const MEMORY_KEY = "atelier-roman-auto-memory";
const MEMORY_COUNT_KEY = "atelier-roman-memory-requests";

/** Written scenes whose digest does not describe the current text. */
function staleScenes(project: BookProject): Scene[] {
  return project.chapters.flatMap((chapter) => chapter.scenes).filter((scene) => {
    if (countWords(scene.text) < MEMORY_MIN_WORDS) return false;
    return scene.memory?.sourceHash !== hashText(scene.text);
  });
}

/** Stale AND changed enough to be worth a request on its own: no digest yet, or a real rewrite rather than a retouch. */
function needsRefresh(scene: Scene): boolean {
  const memory = scene.memory;
  if (!memory || !memory.sourceLength) return true;
  return Math.abs(scene.text.length - memory.sourceLength) >= Math.max(300, memory.sourceLength * 0.12);
}

function autoRequestsToday(): number {
  try {
    const stored = JSON.parse(window.localStorage.getItem(MEMORY_COUNT_KEY) || "null") as { date?: string; count?: number } | null;
    return stored && stored.date === localDateKey() ? Number(stored.count) || 0 : 0;
  } catch {
    return 0;
  }
}

function countAutoRequest() {
  try {
    window.localStorage.setItem(MEMORY_COUNT_KEY, JSON.stringify({ date: localDateKey(), count: autoRequestsToday() + 1 }));
  } catch {
    // Without storage the cap simply does not apply.
  }
}

/** Maintains everything that derives from the content, so pages only describe the change itself. */
function finalize(previous: BookProject, next: BookProject): BookProject {
  const words = totalWordCount(next);
  let writingLog = next.writingLog;
  // First change ever recorded: what already exists is the baseline, not "words written today".
  if (!writingLog) writingLog = { "0000-00-00": totalWordCount(previous) };
  const today = localDateKey();
  if (writingLog[today] !== words) writingLog = { ...writingLog, [today]: words };
  let status = next.status;
  if (words > 0 && (status === "idea" || status === "planning")) status = "writing";
  else if (words === 0 && status === "idea" && next.chapters.length > 0) status = "planning";
  return { ...next, wordCount: words, writingLog, status, updatedAt: new Date().toISOString() };
}

export function ProjectProvider({ projectId, children }: { projectId: string; children: React.ReactNode }) {
  const [project, setProject] = useState<BookProject | null>(null);
  const [loadState, setLoadState] = useState<"loading" | "ready" | "missing">("loading");
  const [saveState, setSaveState] = useState<SaveState>("saved");
  const projectRef = useRef<BookProject | null>(null);
  const dirtyRef = useRef(false);
  const saveTimer = useRef<number | null>(null);
  const savingRef = useRef<Promise<void> | null>(null);

  const [memoryEnabled, setMemoryEnabledState] = useState(false);
  const [memoryRunning, setMemoryRunning] = useState(false);
  const memoryTimer = useRef<number | null>(null);
  const memoryBlockedUntil = useRef(0);
  const memoryBusy = useRef(false);

  useEffect(() => {
    let cancelled = false;
    setLoadState("loading");
    getProject(projectId)
      .then((value) => {
        if (cancelled) return;
        if (!value) {
          setLoadState("missing");
          return;
        }
        projectRef.current = value;
        setProject(value);
        setLoadState("ready");
      })
      .catch(() => { if (!cancelled) setLoadState("missing"); });
    try { setMemoryEnabledState(window.localStorage.getItem(MEMORY_KEY) === "on"); } catch { /* ignore */ }
    return () => { cancelled = true; };
  }, [projectId]);

  const persist = useCallback(async () => {
    if (saveTimer.current) {
      window.clearTimeout(saveTimer.current);
      saveTimer.current = null;
    }
    if (savingRef.current) await savingRef.current;
    if (!dirtyRef.current || !projectRef.current) return;
    dirtyRef.current = false;
    const snapshot = projectRef.current;
    const run = saveProject(snapshot)
      .then(() => { if (!dirtyRef.current) setSaveState("saved"); })
      .catch(() => {
        dirtyRef.current = true;
        setSaveState("error");
      })
      .finally(() => { savingRef.current = null; });
    savingRef.current = run;
    await run;
  }, []);

  const update = useCallback((change: (project: BookProject) => BookProject) => {
    const current = projectRef.current;
    if (!current) return;
    const changed = change(current);
    if (changed === current) return;
    const next = finalize(current, changed);
    projectRef.current = next;
    dirtyRef.current = true;
    setProject(next);
    setSaveState("saving");
    if (saveTimer.current) window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => { void persist(); }, SAVE_DELAY_MS);
  }, [persist]);

  const patch = useCallback((fields: Partial<BookProject>) => update((current) => ({ ...current, ...fields })), [update]);

  const updateScene = useCallback((sceneId: string, change: (scene: Scene) => Scene) => {
    update((current) => {
      let touched = false;
      const chapters = current.chapters.map((chapter) => {
        if (!chapter.scenes.some((scene) => scene.id === sceneId)) return chapter;
        return {
          ...chapter,
          scenes: chapter.scenes.map((scene) => {
            if (scene.id !== sceneId) return scene;
            const next = change(scene);
            if (next === scene) return scene;
            touched = true;
            const hasText = Boolean(next.text?.trim());
            const status = !hasText ? "planned" as const : next.status === "planned" ? "draft" as const : next.status;
            return { ...next, wordCount: countWords(next.text), status };
          }),
        };
      });
      return touched ? { ...current, chapters } : current;
    });
  }, [update]);

  // Never lose the last keystrokes: flush when the tab is hidden, closed, or the provider unmounts.
  useEffect(() => {
    const flush = () => { void persist(); };
    const onVisibility = () => { if (document.visibilityState === "hidden") flush(); };
    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("pagehide", flush);
      document.removeEventListener("visibilitychange", onVisibility);
      flush();
    };
  }, [persist]);

  // Warn before leaving while a save has failed.
  useEffect(() => {
    if (saveState !== "error") return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [saveState]);

  const runMemory = useCallback(async (manual: boolean) => {
    if (memoryBusy.current || Date.now() < memoryBlockedUntil.current) return;
    memoryBusy.current = true;
    setMemoryRunning(true);
    const given = new Set<string>();
    try {
      for (;;) {
        const current = projectRef.current;
        if (!current) break;
        if (!manual && autoRequestsToday() >= MEMORY_DAILY_AUTO_REQUESTS) break;
        const candidates = staleScenes(current).filter((scene) => !given.has(scene.id) && (manual || needsRefresh(scene)));
        if (!candidates.length) break;

        // One request carries as many scenes as the provider accepts; the server answers for those that fitted.
        const batch: Scene[] = [];
        let size = 0;
        for (const scene of candidates) {
          if (batch.length && (size + scene.text.length > MEMORY_BATCH_CHARS || batch.length >= 40)) break;
          batch.push(scene);
          size += scene.text.length;
        }
        const sent = new Map(batch.map((scene) => [scene.id, { hash: hashText(scene.text), length: scene.text.length }]));
        given.add(batch[0].id);
        try {
          if (!manual) countAutoRequest();
          const result = await postAI<{ items: Array<{ id: string; summary: string; facts: string[] }> }>("/api/ai/summarize-scene", {
            storyLanguage: current.storyLanguage,
            characterNames: current.characters.map((character) => character.name).filter(Boolean),
            scenes: batch.map((scene) => ({
              id: scene.id,
              chapterTitle: current.chapters.find((chapter) => chapter.scenes.some((entry) => entry.id === scene.id))?.title,
              sceneTitle: scene.title,
              text: scene.text,
            })),
          });
          const digests = new Map(result.items.map((item) => [item.id, item]));
          for (const id of digests.keys()) given.add(id);
          update((latest) => ({
            ...latest,
            chapters: latest.chapters.map((chapter) => ({
              ...chapter,
              scenes: chapter.scenes.map((scene) => {
                const digest = digests.get(scene.id);
                const source = sent.get(scene.id);
                if (!digest || !source) return scene;
                // The digest is stored with the hash of the text it describes; if the author kept
                // typing meanwhile, the scene simply stays stale and is refreshed again later.
                return { ...scene, memory: { summary: digest.summary, facts: digest.facts, sourceHash: source.hash, sourceLength: source.length, updatedAt: new Date().toISOString() } };
              }),
            })),
          }));
        } catch (error) {
          const code = error instanceof AIRequestError ? error.code : "AI_ERROR";
          // Missing key: stop until the next visit. Quota reached: leave the quota to the author's own requests.
          const pause = code === "AI_KEYS_MISSING" || code === "AI_KEY_INVALID" ? 3_600_000 : code === "AI_RATE_LIMITED" ? 1_800_000 : 300_000;
          memoryBlockedUntil.current = Date.now() + pause;
          break;
        }
        await new Promise((resolve) => window.setTimeout(resolve, MEMORY_GAP_MS));
      }
    } finally {
      memoryBusy.current = false;
      setMemoryRunning(false);
    }
  }, [update]);

  const pendingMemory = useMemo(() => (project ? staleScenes(project).length : 0), [project]);
  const worthRefreshing = useMemo(() => (project ? staleScenes(project).some(needsRefresh) : false), [project]);

  useEffect(() => {
    if (!memoryEnabled || !worthRefreshing) return;
    if (memoryTimer.current) window.clearTimeout(memoryTimer.current);
    memoryTimer.current = window.setTimeout(() => { void runMemory(false); }, MEMORY_IDLE_MS);
    return () => { if (memoryTimer.current) window.clearTimeout(memoryTimer.current); };
  }, [project, memoryEnabled, worthRefreshing, runMemory]);

  const setMemoryEnabled = useCallback((enabled: boolean) => {
    setMemoryEnabledState(enabled);
    try { window.localStorage.setItem(MEMORY_KEY, enabled ? "on" : "off"); } catch { /* ignore */ }
  }, []);

  const refreshMemoryNow = useCallback(() => {
    memoryBlockedUntil.current = 0;
    void runMemory(true);
  }, [runMemory]);

  const stats = useMemo(() => (project ? projectStats(project) : null), [project]);

  const value = useMemo<ProjectContextValue | null>(() => {
    if (!project || !stats) return null;
    return {
      project,
      update,
      patch,
      updateScene,
      saveState,
      saveNow: persist,
      stats,
      memory: { enabled: memoryEnabled, setEnabled: setMemoryEnabled, pending: pendingMemory, running: memoryRunning, refreshNow: refreshMemoryNow },
    };
  }, [project, stats, update, patch, updateScene, saveState, persist, memoryEnabled, setMemoryEnabled, pendingMemory, memoryRunning, refreshMemoryNow]);

  return (
    <ProjectContext.Provider value={value}>
      <ProjectLoadContext.Provider value={value ? "ready" : loadState === "missing" ? "missing" : "loading"}>{children}</ProjectLoadContext.Provider>
    </ProjectContext.Provider>
  );
}

const ProjectLoadContext = createContext<"loading" | "ready" | "missing">("loading");

/**
 * Wraps the pages of the project layout: they only render once the novel is loaded,
 * so pages never handle "loading" or "not found" themselves.
 */
export function ProjectContent({ children }: { children: React.ReactNode }) {
  const state = useContext(ProjectLoadContext);
  if (state === "ready") return <>{children}</>;
  return <ProjectFallback state={state} />;
}

function ProjectFallback({ state }: { state: "loading" | "missing" }) {
  const { tr } = useLocale();
  if (state === "missing") {
    return (
      <div className="page">
        <EmptyState
          icon={<BookX size={26} />}
          title={tr("Ce roman est introuvable", "This novel could not be found", "Роман не найден")}
          description={tr(
            "Il a peut-être été supprimé, ou les données de ce navigateur ont été effacées. Vous pouvez le restaurer depuis une sauvegarde dans la bibliothèque.",
            "It may have been deleted, or this browser's data was cleared. You can restore it from a backup in the library.",
            "Возможно, он был удалён или данные браузера очищены. Его можно восстановить из резервной копии в библиотеке.",
          )}
          actions={<Link href="/" className="btn btn-primary">{tr("Ouvrir la bibliothèque", "Open the library", "Открыть библиотеку")}</Link>}
        />
      </div>
    );
  }
  return (
    <div className="page" aria-busy="true">
      <div className="skeleton skeleton-title" />
      <div className="skeleton skeleton-line" />
      <div className="skeleton skeleton-block" />
    </div>
  );
}

/** The open novel. Only usable in pages and components under /projects/[id]. */
export function useProject(): ProjectContextValue {
  const context = useContext(ProjectContext);
  if (!context) throw new Error("useProject must be used under /projects/[id] once the project is loaded");
  return context;
}

/** Same as useProject but returns null outside a project or while it loads (used by the shell). */
export function useOptionalProject(): ProjectContextValue | null {
  return useContext(ProjectContext);
}
