"use client";

import { Settings } from "lucide-react";
import { UpdateManager } from "@/components/UpdateManager";
import { useLocale } from "@/components/Providers";

export default function SettingsPage() {
  const { locale } = useLocale();
  const tr = (fr: string, en: string, ru: string) => locale === "fr" ? fr : locale === "ru" ? ru : en;

  return (
    <div className="page-shell settings-page">
      <header className="settings-page-header">
        <div className="eyebrow"><span className="eyebrow-line" /> {tr("PARAMÈTRES DE L'APPLICATION", "APPLICATION SETTINGS", "НАСТРОЙКИ ПРИЛОЖЕНИЯ")}</div>
        <h1>{tr("Paramètres", "Settings", "Настройки")}</h1>
        <p>{tr("Gère les réglages d'Atelier Roman et les mises à jour de l'application.", "Manage Atelier Roman settings and application updates.", "Управляйте настройками Atelier Roman и обновлениями приложения.")}</p>
      </header>

      <section className="settings-section">
        <div className="settings-section-heading">
          <div className="settings-section-icon"><Settings size={18} /></div>
          <div>
            <h2>{tr("Maintenance et mises à jour", "Maintenance and updates", "Обслуживание и обновления")}</h2>
            <p>{tr(
              "Configure l'accès sécurisé à GitHub, vérifie les nouvelles versions et installe-les sans remplacer manuellement les fichiers.",
              "Configure secure GitHub access, check for new versions and install them without manually replacing application files.",
              "Настройте безопасный доступ к GitHub, проверяйте новые версии и устанавливайте их без ручной замены файлов приложения.",
            )}</p>
          </div>
        </div>
        <UpdateManager />
      </section>
    </div>
  );
}
