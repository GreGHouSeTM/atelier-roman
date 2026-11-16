"use client";

import { useCallback, useEffect, useState } from "react";

const PREFIX = "atelier-roman-studio-";

/**
 * A small per-browser preference (pane visibility, text size…), remembered in localStorage.
 * The fallback is used on the first render and whenever storage is unavailable.
 */
export function usePref<T extends string | boolean>(key: string, fallback: T): [T, (value: T) => void] {
  const [value, setValue] = useState<T>(fallback);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(PREFIX + key);
      if (raw === null) return;
      const parsed: unknown = JSON.parse(raw);
      if (typeof parsed === typeof fallback) setValue(parsed as T);
    } catch {
      // Unavailable storage or unreadable value: keep the fallback.
    }
  }, [key, fallback]);

  const update = useCallback((next: T) => {
    setValue(next);
    try { window.localStorage.setItem(PREFIX + key, JSON.stringify(next)); } catch { /* ignore */ }
  }, [key]);

  return [value, update];
}

export function readPref(key: string): string | null {
  try {
    const raw = window.localStorage.getItem(PREFIX + key);
    return raw === null ? null : (JSON.parse(raw) as string);
  } catch {
    return null;
  }
}

export function writePref(key: string, value: string) {
  try { window.localStorage.setItem(PREFIX + key, JSON.stringify(value)); } catch { /* ignore */ }
}
