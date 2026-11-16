"use client";

import { ExternalLink, Info } from "lucide-react";
import { useLocale } from "@/components/Providers";
import { UPDATE_REPOSITORY_URL } from "@/lib/client-updater";
import { SettingsGroup, SettingsRow, SettingsSection } from "./SettingsLayout";
import styles from "./settings.module.css";

export function AboutSettings({ version }: { version: string }) {
  const { tr } = useLocale();
  return (
    <SettingsSection id="about" icon={<Info size={17} />} title={tr("À propos", "About", "О программе")}>
      <SettingsGroup>
        <SettingsRow
          label="Atelier Roman"
          description={tr("De l'idée au livre terminé, avec un partenaire éditorial. Vos romans restent sur cet ordinateur.", "From idea to finished book, with an editorial partner. Your novels stay on this computer.", "От идеи до готовой книги с редактором-партнёром. Романы остаются на этом компьютере.")}
        >
          <span className={styles.versionNumber}>{tr("Version", "Version", "Версия")} {version}</span>
        </SettingsRow>
        <SettingsRow label={tr("Code source", "Source code", "Исходный код")} description="GitHub · GreGHouSeTM/atelier-roman">
          <a className="btn btn-sm btn-ghost" href={UPDATE_REPOSITORY_URL} target="_blank" rel="noreferrer">
            {tr("Ouvrir le dépôt", "Open the repository", "Открыть репозиторий")}<ExternalLink size={13} aria-hidden="true" />
          </a>
        </SettingsRow>
      </SettingsGroup>
    </SettingsSection>
  );
}
