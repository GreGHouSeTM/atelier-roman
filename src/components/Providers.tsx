"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { Locale } from "@/lib/types";
import { translate, type TranslationKey } from "@/lib/i18n";
import { ToastProvider } from "@/components/ui/Toast";
import { ConfirmProvider } from "@/components/ui/Confirm";

export type ThemePreference = "system" | "light" | "dark";

type LocaleContextValue = {
  locale: Locale;
  setLocale: (locale: Locale) => void;
  /** Inline translation: `tr("Français", "English", "Русский")`. The standard way to write interface text. */
  tr: (fr: string, en: string, ru: string) => string;
  /** @deprecated Dictionary lookup kept for older screens. Prefer `tr`. */
  t: (key: TranslationKey) => string;
  theme: ThemePreference;
  setTheme: (theme: ThemePreference) => void;
};

const LocaleContext = createContext<LocaleContextValue | null>(null);

const LOCALE_KEY = "atelier-roman-locale";
const THEME_KEY = "atelier-roman-theme";

function applyTheme(theme: ThemePreference) {
  const root = document.documentElement;
  if (theme === "system") root.removeAttribute("data-theme");
  else root.setAttribute("data-theme", theme);
}

export function Providers({ children }: { children: React.ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>("fr");
  const [theme, setThemeState] = useState<ThemePreference>("system");

  useEffect(() => {
    try {
      const storedLocale = window.localStorage.getItem(LOCALE_KEY);
      if (storedLocale === "fr" || storedLocale === "en" || storedLocale === "ru") setLocaleState(storedLocale);
      const storedTheme = window.localStorage.getItem(THEME_KEY);
      if (storedTheme === "light" || storedTheme === "dark") setThemeState(storedTheme);
    } catch {
      // Storage may be unavailable (private mode): defaults apply.
    }
  }, []);

  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  const setLocale = useCallback((next: Locale) => {
    setLocaleState(next);
    try { window.localStorage.setItem(LOCALE_KEY, next); } catch { /* ignore */ }
  }, []);

  const setTheme = useCallback((next: ThemePreference) => {
    setThemeState(next);
    applyTheme(next);
    try {
      if (next === "system") window.localStorage.removeItem(THEME_KEY);
      else window.localStorage.setItem(THEME_KEY, next);
    } catch { /* ignore */ }
  }, []);

  const value = useMemo<LocaleContextValue>(() => ({
    locale,
    setLocale,
    tr: (fr, en, ru) => (locale === "fr" ? fr : locale === "ru" ? ru : en),
    t: (key) => translate(locale, key),
    theme,
    setTheme,
  }), [locale, setLocale, theme, setTheme]);

  return (
    <LocaleContext.Provider value={value}>
      <ToastProvider>
        <ConfirmProvider>{children}</ConfirmProvider>
      </ToastProvider>
    </LocaleContext.Provider>
  );
}

export function useLocale() {
  const context = useContext(LocaleContext);
  if (!context) throw new Error("useLocale must be used inside Providers");
  return context;
}
