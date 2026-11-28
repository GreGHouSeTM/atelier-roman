"use client";

import { useEffect } from "react";
import { useLocale } from "@/components/Providers";
import { PageHeader } from "@/components/ui";
import { AboutSettings } from "@/components/settings/AboutSettings";
import { AISettings } from "@/components/settings/AISettings";
import { AppearanceSettings } from "@/components/settings/AppearanceSettings";
import { BackupSettings } from "@/components/settings/BackupSettings";
import { UpdateSettings } from "@/components/settings/UpdateSettings";
import styles from "@/components/settings/settings.module.css";
import { IS_WEB } from "@/lib/platform";
import packageJson from "../../../../package.json";

export default function SettingsPage() {
  const { tr } = useLocale();

  // Links such as /settings#backup land on the right section. Sections above it grow as their data
  // arrives, so the position is corrected a few times — until the author scrolls by themselves.
  useEffect(() => {
    const id = window.location.hash.slice(1);
    if (!id) return;
    const timers = [60, 350, 900, 1800].map((delay) => window.setTimeout(() => document.getElementById(id)?.scrollIntoView({ block: "start" }), delay));
    const stop = () => timers.forEach((timer) => window.clearTimeout(timer));
    const events = ["wheel", "touchstart", "keydown", "pointerdown"] as const;
    events.forEach((name) => window.addEventListener(name, stop, { once: true, passive: true }));
    return () => {
      stop();
      events.forEach((name) => window.removeEventListener(name, stop));
    };
  }, []);

  const sections = [
    { id: "appearance", label: tr("Apparence", "Appearance", "Оформление") },
    { id: "ai", label: tr("Intelligence artificielle", "AI", "ИИ") },
    { id: "backup", label: tr("Sauvegardes", "Backups", "Копии") },
    ...(IS_WEB ? [] : [{ id: "update", label: tr("Mises à jour", "Updates", "Обновления") }]),
    { id: "about", label: tr("À propos", "About", "О программе") },
  ];

  return (
    <div className="page page-narrow">
      <PageHeader
        title={tr("Réglages", "Settings", "Настройки")}
        subtitle={IS_WEB
          ? tr("Les réglages de ce navigateur : apparence, intelligence artificielle et sauvegardes. La version web est toujours à jour.", "Settings for this browser: appearance, artificial intelligence and backups. The web version is always up to date.", "Настройки этого браузера: оформление, ИИ и копии. Веб-версия всегда актуальна.")
          : tr("Les réglages de cet ordinateur : apparence, intelligence artificielle, sauvegardes et mises à jour.", "Settings for this computer: appearance, artificial intelligence, backups and updates.", "Настройки этого компьютера: оформление, ИИ, резервные копии и обновления.")}
      />
      <nav className={styles.index} aria-label={tr("Sections des réglages", "Settings sections", "Разделы настроек")}>
        {sections.map((section) => <a key={section.id} href={`#${section.id}`} className={styles.indexLink}>{section.label}</a>)}
      </nav>
      <AppearanceSettings />
      <AISettings />
      <BackupSettings />
      {!IS_WEB && <UpdateSettings version={packageJson.version} />}
      <AboutSettings version={packageJson.version} />
    </div>
  );
}
