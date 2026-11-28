"use client";

import { Palette } from "lucide-react";
import { useLocale, type ThemePreference } from "@/components/Providers";
import { Segmented } from "@/components/ui";
import type { Locale } from "@/lib/types";
import { SettingsGroup, SettingsRow, SettingsSection } from "./SettingsLayout";

export function AppearanceSettings() {
  const { tr, theme, setTheme, locale, setLocale } = useLocale();

  return (
    <SettingsSection id="appearance" icon={<Palette size={17} />} title={tr("Apparence", "Appearance", "Оформление")}>
      <SettingsGroup>
        <SettingsRow
          label={tr("Thème", "Theme", "Тема")}
          description={tr("Automatique suit le réglage de votre ordinateur.", "Automatic follows your system setting.", "«Авто» следует настройке системы.")}
        >
          <Segmented<ThemePreference>
            label={tr("Thème", "Theme", "Тема")}
            size="sm"
            value={theme}
            onChange={setTheme}
            options={[
              { value: "system", label: tr("Automatique", "Automatic", "Авто") },
              { value: "light", label: tr("Clair", "Light", "Светлая") },
              { value: "dark", label: tr("Sombre", "Dark", "Тёмная") },
            ]}
          />
        </SettingsRow>
        <SettingsRow
          label={tr("Langue de l'interface", "Interface language", "Язык интерфейса")}
          description={tr("La langue de chaque livre se règle dans son brief.", "Each book's language is set in its brief.", "Язык книги задаётся в её замысле.")}
        >
          <Segmented<Locale>
            label={tr("Langue de l'interface", "Interface language", "Язык интерфейса")}
            size="sm"
            value={locale}
            onChange={setLocale}
            options={[
              { value: "fr", label: "Français" },
              { value: "en", label: "English" },
              { value: "ru", label: "Русский" },
            ]}
          />
        </SettingsRow>
      </SettingsGroup>
    </SettingsSection>
  );
}
