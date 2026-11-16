"use client";

import { useState } from "react";
import { FileText } from "lucide-react";
import { useLocale } from "@/components/Providers";
import { Spinner } from "@/components/ui";
import { formatNumber, formatRelativeTime } from "@/lib/text";
import type { BookProject } from "@/lib/types";
import styles from "./import.module.css";

/** What to do with a novel whose identity already exists in this library. */
export type ConflictChoice = "copy" | "replace" | "skip";

export type AtelierPreviewProps = {
  fileName: string;
  projects: BookProject[];
  /** Novels of this library with the same id. */
  existing: Map<string, BookProject>;
  busy: boolean;
  onCancel: () => void;
  onImport: (choices: Map<string, ConflictChoice>) => void;
};

/** Preview of an Atelier Roman file (one novel, an export or a backup). Existing novels are never replaced silently. */
export function AtelierPreview({ fileName, projects, existing, busy, onCancel, onImport }: AtelierPreviewProps) {
  const { tr, locale } = useLocale();
  const [choices, setChoices] = useState<Map<string, ConflictChoice>>(() => new Map(projects.filter((project) => existing.has(project.id)).map((project) => [project.id, "copy"])));

  const imported = projects.filter((project) => choices.get(project.id) !== "skip").length;
  const conflicts = projects.filter((project) => existing.has(project.id)).length;

  return (
    <div className="stack fade-in">
      <div className={styles.fileLine}><FileText size={15} aria-hidden="true" /><span>{fileName}</span></div>
      <div className="list">
        <div className={styles.novels}>
          {projects.map((project) => {
            const current = existing.get(project.id);
            const choice = choices.get(project.id);
            return (
              <div key={project.id} className={styles.novel}>
                <div className={styles.novelText}>
                  <strong>{project.title || tr("Sans titre", "Untitled", "Без названия")}</strong>
                  <span>
                    {formatNumber(project.wordCount, locale)} {tr("mots", "words", "слов")} · {project.chapters.length} {tr("chapitres", "chapters", "глав")} · {tr("modifié", "edited", "изменён")} {formatRelativeTime(project.updatedAt, locale)}
                  </span>
                  {current && (
                    <span className={styles.conflict}>
                      {current.updatedAt > project.updatedAt
                        ? tr(`Déjà dans la bibliothèque, dans une version plus récente (modifiée ${formatRelativeTime(current.updatedAt, locale)}).`, `Already in the library, in a newer version (edited ${formatRelativeTime(current.updatedAt, locale)}).`, `Уже в библиотеке, в более новой версии (изменён ${formatRelativeTime(current.updatedAt, locale)}).`)
                        : tr(`Déjà dans la bibliothèque (modifié ${formatRelativeTime(current.updatedAt, locale)}).`, `Already in the library (edited ${formatRelativeTime(current.updatedAt, locale)}).`, `Уже в библиотеке (изменён ${formatRelativeTime(current.updatedAt, locale)}).`)}
                    </span>
                  )}
                </div>
                {current && (
                  <select
                    className="select"
                    aria-label={tr(`Que faire de « ${project.title} » ?`, `What to do with “${project.title}”?`, `Что сделать с «${project.title}»?`)}
                    value={choice}
                    disabled={busy}
                    onChange={(event) => setChoices((map) => new Map(map).set(project.id, event.target.value as ConflictChoice))}
                  >
                    <option value="copy">{tr("Importer comme copie", "Import as a copy", "Импортировать как копию")}</option>
                    <option value="replace">{tr("Remplacer", "Replace", "Заменить")}</option>
                    <option value="skip">{tr("Ignorer", "Skip", "Пропустить")}</option>
                  </select>
                )}
              </div>
            );
          })}
        </div>
      </div>
      {conflicts > 0 && (
        <p className="caption">{tr(
          "« Importer comme copie » ajoute un roman à côté de l'existant. « Remplacer » garde d'abord la version actuelle dans les sauvegardes.",
          "“Import as a copy” adds a novel next to the existing one. “Replace” first keeps the current version in the backups.",
          "«Как копию» добавляет роман рядом с существующим. «Заменить» сначала сохраняет текущую версию в резервных копиях.",
        )}</p>
      )}
      <div className={styles.actions}>
        <button type="button" className="btn btn-ghost" onClick={onCancel} disabled={busy}>{tr("Choisir un autre fichier", "Choose another file", "Другой файл")}</button>
        <button type="button" className="btn btn-primary" onClick={() => onImport(choices)} disabled={busy || imported === 0}>
          {busy && <Spinner size={15} />}
          {projects.length === 1
            ? tr("Importer le roman", "Import the novel", "Импортировать роман")
            : tr(`Importer ${imported} roman${imported > 1 ? "s" : ""}`, `Import ${imported} novel${imported > 1 ? "s" : ""}`, `Импортировать романов: ${imported}`)}
        </button>
      </div>
    </div>
  );
}
