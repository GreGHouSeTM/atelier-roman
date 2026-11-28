"use client";

import Link from "@/components/AppLink";
import { useCallback, useEffect, useRef, useState } from "react";
import { CircleAlert, Square } from "lucide-react";
import { useLocale } from "@/components/Providers";
import { Banner, Spinner } from "@/components/ui";
import { aiErrorMessage, isCancelled, needsAISetup } from "@/lib/ai-client";

export type AIRunProgress = { label: string; done?: number; total?: number };
export type AIRunError = { message: string; setup: boolean };

/**
 * One AI action started by a click: busy state, progress across sequential requests, Stop, and an error
 * the author can act on. Nothing here ever starts a request by itself.
 */
export function useAIRun() {
  const { locale } = useLocale();
  const [progress, setProgress] = useState<AIRunProgress | null>(null);
  const [error, setError] = useState<AIRunError | null>(null);
  const controller = useRef<AbortController | null>(null);

  useEffect(() => () => controller.current?.abort(), []);

  const run = useCallback(async (label: string, task: (signal: AbortSignal, report: (progress: AIRunProgress) => void) => Promise<void>): Promise<boolean> => {
    if (controller.current) return false;
    const current = new AbortController();
    controller.current = current;
    setError(null);
    setProgress({ label });
    try {
      await task(current.signal, setProgress);
      return true;
    } catch (failure) {
      if (!isCancelled(failure)) setError({ message: aiErrorMessage(failure, locale), setup: needsAISetup(failure) });
      return false;
    } finally {
      controller.current = null;
      setProgress(null);
    }
  }, [locale]);

  const stop = useCallback(() => controller.current?.abort(), []);
  const clearError = useCallback(() => setError(null), []);

  return { busy: progress !== null, progress, error, run, stop, clearError };
}

/** Progress of a running AI action, with its Stop button. */
export function RunProgress({ progress, onStop }: { progress: AIRunProgress; onStop: () => void }) {
  const { tr } = useLocale();
  const steps = progress.total && progress.total > 1 ? ` · ${Math.min((progress.done ?? 0) + 1, progress.total)} / ${progress.total}` : "";
  return (
    <Banner
      tone="ai"
      icon={<Spinner size={16} />}
      actions={<button type="button" className="btn btn-secondary btn-sm" onClick={onStop}><Square size={12} />{tr("Arrêter", "Stop", "Остановить")}</button>}
    >
      <span role="status">{progress.label}{steps}</span>
    </Banner>
  );
}

/** Error of an AI action, with the link to Settings when a key is missing. */
export function RunError({ error, onDismiss }: { error: AIRunError; onDismiss: () => void }) {
  const { tr } = useLocale();
  return (
    <Banner
      tone="error"
      icon={<CircleAlert size={17} />}
      actions={(
        <>
          {error.setup && <Link href="/settings#ai" className="btn btn-secondary btn-sm">{tr("Ouvrir les Réglages", "Open Settings", "Открыть настройки")}</Link>}
          <button type="button" className="btn btn-ghost btn-sm" onClick={onDismiss}>{tr("Fermer", "Dismiss", "Закрыть")}</button>
        </>
      )}
    >
      {error.message}
    </Banner>
  );
}
