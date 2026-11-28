"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useLocale } from "@/components/Providers";
import { aiErrorMessage, isCancelled, needsAISetup, postAI } from "@/lib/ai-client";

export type AIErrorState = { message: string; setup: boolean };

/**
 * One AI request at a time for a component: which action is running, its error (already translated),
 * and a stop button. Unmounting cancels the request.
 */
export function useAIRequest() {
  const { locale } = useLocale();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<AIErrorState | null>(null);
  const controller = useRef<AbortController | null>(null);

  useEffect(() => () => controller.current?.abort(), []);

  const run = useCallback(async <T,>(key: string, path: string, body: unknown): Promise<T | null> => {
    controller.current?.abort();
    const next = new AbortController();
    controller.current = next;
    setBusy(key);
    setError(null);
    try {
      return await postAI<T>(path, { locale, ...(body as object) }, { signal: next.signal });
    } catch (caught) {
      if (!isCancelled(caught)) setError({ message: aiErrorMessage(caught, locale), setup: needsAISetup(caught) });
      return null;
    } finally {
      if (controller.current === next) {
        controller.current = null;
        setBusy(null);
      }
    }
  }, [locale]);

  const stop = useCallback(() => controller.current?.abort(), []);
  const clearError = useCallback(() => setError(null), []);

  return { busy, error, run, stop, clearError };
}
