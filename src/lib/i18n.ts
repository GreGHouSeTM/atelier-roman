import type { Locale } from "@/lib/types";

/**
 * Legacy dictionary, kept only so that `useLocale().t(key)` (deprecated) still compiles.
 * Every screen writes its text inline with `tr("Français", "English", "Русский")` instead.
 */
export const translations = {
  fr: { appName: "Atelier Roman", tagline: "De l'idée au livre terminé." },
  en: { appName: "Atelier Roman", tagline: "From idea to finished book." },
  ru: { appName: "Atelier Roman", tagline: "От идеи до готовой книги." },
} satisfies Record<Locale, Record<string, string>>;

export type TranslationKey = keyof typeof translations.fr;

export function translate(locale: Locale, key: TranslationKey): string {
  return translations[locale]?.[key] ?? translations.fr[key] ?? key;
}
