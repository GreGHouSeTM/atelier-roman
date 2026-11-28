"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import { useLocale } from "@/components/Providers";
import { useProject } from "@/components/project/ProjectProvider";
import { useToast } from "@/components/ui";
import { postAI } from "@/lib/ai-client";
import { locatePassage } from "@/lib/chat";
import { findScene } from "@/lib/text";
import { resolveAnnotationRange } from "@/lib/text-annotations";
import type { BookProject } from "@/lib/types";
import type { FixRequestItem, PassageFix, PassageFixResponse } from "@/components/review/shared";
import { useAIRun } from "@/components/review/useAIRun";
import { useSceneWriter } from "@/components/review/useSceneWriter";

export type NoteRequest = { sceneId: string; annotationId: string };
export type FixView = PassageFix & {
  /** The original passage is no longer in the text: the proposal can only be asked again. */
  stale: boolean;
  /** Another pending proposal rewrites some of the same words. */
  overlaps: boolean;
};

function rangeOf(project: BookProject, fix: PassageFix, isNote: boolean): { start: number; end: number } | null {
  const scene = findScene(project, fix.sceneId)?.scene;
  if (!scene) return null;
  const text = scene.text || "";
  if (!isNote) return locatePassage(text, fix.original);
  const note = scene.annotations?.find((item) => item.id === fix.sourceId);
  const range = note ? resolveAnnotationRange(text, note) : null;
  return range && text.slice(range.start, range.end) === fix.original ? range : null;
}

/**
 * Correction proposals on passages (observations, coherence issues, author notes): asking for them in as few
 * requests as possible, reviewing them one by one, accepting with undo. Proposals live for the session only;
 * what is accepted is in the manuscript and its history.
 */
export function usePassageFixes(handlers: { onAccepted: (sourceId: string) => void; onUndone: (sourceId: string) => void }) {
  const { tr, locale } = useLocale();
  const { project } = useProject();
  const { toast } = useToast();
  const writer = useSceneWriter();
  const ai = useAIRun();
  const [fixes, setFixes] = useState<Record<string, PassageFix>>({});
  const [failed, setFailed] = useState<Record<string, true>>({});
  const [requested, setRequested] = useState<string[]>([]);
  const noteIds = useRef(new Set<string>());
  const projectRef = useRef(project);
  projectRef.current = project;
  const handlersRef = useRef(handlers);
  handlersRef.current = handlers;

  const drop = useCallback((sourceId: string) => setFixes((current) => {
    const next = { ...current };
    delete next[sourceId];
    return next;
  }), []);

  /** Asks for proposals. Items and notes that fit one request travel together; the rest follows in the next one. */
  const request = useCallback((items: FixRequestItem[], notes: NoteRequest[] = []) => {
    const ids = [...items.map((item) => item.id), ...notes.map((note) => note.annotationId)];
    if (!ids.length) return Promise.resolve(false);
    for (const note of notes) noteIds.current.add(note.annotationId);
    setRequested(ids);
    setFailed((current) => Object.fromEntries(Object.entries(current).filter(([id]) => !ids.includes(id))));
    const label = ids.length > 1
      ? tr("Préparation des corrections…", "Preparing the corrections…", "Готовлю исправления…")
      : tr("Préparation de la correction…", "Preparing the correction…", "Готовлю исправление…");
    return ai.run(label, async (signal, report) => {
      const collect = (response: PassageFixResponse) => {
        setFixes((current) => ({ ...current, ...Object.fromEntries(response.fixes.map((fix) => [fix.sourceId, fix])) }));
        if (response.skipped.length) setFailed((current) => ({ ...current, ...Object.fromEntries(response.skipped.map((id) => [id, true as const])) }));
        setRequested((current) => current.filter((id) => response.deferred.includes(id)));
      };
      let done = 0;
      let waitingItems = items;
      while (waitingItems.length) {
        report({ label, done, total: ids.length });
        const response = await postAI<PassageFixResponse>("/api/ai/review-propose-fix", { project: projectRef.current, items: waitingItems, locale }, { signal });
        collect(response);
        const next = waitingItems.filter((item) => response.deferred.includes(item.id));
        done += waitingItems.length - next.length;
        if (next.length === waitingItems.length) break;
        waitingItems = next;
      }
      let waitingNotes = notes;
      while (waitingNotes.length) {
        report({ label, done, total: ids.length });
        const response = await postAI<PassageFixResponse>("/api/ai/rewrite-annotations", { project: projectRef.current, notes: waitingNotes, locale }, { signal });
        collect(response);
        const next = waitingNotes.filter((note) => response.deferred.includes(note.annotationId));
        done += waitingNotes.length - next.length;
        if (next.length === waitingNotes.length) break;
        waitingNotes = next;
      }
    }).finally(() => setRequested([]));
  }, [ai, locale, tr]);

  const accept = useCallback((sourceId: string, edited?: string) => {
    const fix = fixes[sourceId];
    if (!fix) return;
    const isNote = noteIds.current.has(sourceId);
    const change = writer.replacePassage(fix.sceneId, fix.original, (edited ?? fix.replacement).trim(), isNote ? sourceId : undefined);
    if (!change) {
      toast(tr("Le passage a changé depuis cette proposition : rien n’a été modifié.", "The passage changed since this proposal: nothing was modified.", "Фрагмент изменился после предложения: ничего не изменено."), { tone: "error" });
      return;
    }
    drop(sourceId);
    handlersRef.current.onAccepted(sourceId);
    toast(tr("Correction acceptée", "Correction accepted", "Исправление принято"), {
      tone: "success",
      description: tr("L’ancienne version reste dans l’historique de la scène.", "The previous version stays in the scene history.", "Прежняя версия осталась в истории сцены."),
      action: {
        label: tr("Annuler", "Undo", "Отменить"),
        onClick: () => {
          if (!writer.undo(change)) {
            toast(tr("Impossible d’annuler : le passage a été retravaillé depuis. L’historique de la scène permet de revenir en arrière.", "Cannot undo: the passage was reworked since. The scene history lets you go back.", "Нельзя отменить: фрагмент с тех пор изменён. Вернуться можно через историю сцены."), { tone: "error" });
            return;
          }
          setFixes((current) => ({ ...current, [sourceId]: fix }));
          handlersRef.current.onUndone(sourceId);
        },
      },
    });
  }, [fixes, writer, toast, tr, drop]);

  const views = useMemo(() => {
    const located = Object.values(fixes).map((fix) => ({ fix, range: rangeOf(project, fix, noteIds.current.has(fix.sourceId)) }));
    const out: Record<string, FixView> = {};
    for (const { fix, range } of located) {
      const overlaps = Boolean(range) && located.some((other) => other.fix !== fix && other.fix.sceneId === fix.sceneId && other.range && range && other.range.start < range.end && range.start < other.range.end);
      out[fix.sourceId] = { ...fix, stale: !range, overlaps };
    }
    return out;
  }, [fixes, project]);

  return { fixes: views, failed, requested, request, accept, reject: drop, busy: ai.busy, progress: ai.progress, error: ai.error, stop: ai.stop, clearError: ai.clearError };
}
