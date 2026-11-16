"use client";

import { useState } from "react";
import { FileText } from "lucide-react";
import { useLocale } from "@/components/Providers";
import { Field, Spinner } from "@/components/ui";
import { allScenes, formatNumber, totalWordCount } from "@/lib/text";
import type { BookProject } from "@/lib/types";
import styles from "./import.module.css";

/** Preview of the structured hand-off produced by an external AI: a complete new novel. */
export function ProjectPreview({ fileName, project, busy, onCancel, onCreate }: {
  fileName: string;
  project: BookProject;
  busy: boolean;
  onCancel: () => void;
  onCreate: (project: BookProject) => void;
}) {
  const { tr, locale } = useLocale();
  const [title, setTitle] = useState(project.title);
  const scenes = allScenes(project).length;
  const words = totalWordCount(project);
  const excerpt = project.pitch || project.synopsis || allScenes(project).find((scene) => scene.text.trim())?.text || project.manuscript;

  return (
    <div className={`${styles.preview} fade-in`}>
      <div className={styles.main}>
        <div className="card stack">
          <div className={styles.fileLine}><FileText size={15} aria-hidden="true" /><span>{fileName}</span></div>
          <Field label={tr("Titre du roman", "Novel title", "Название романа")}>
            <input className={`input input-lg ${styles.titleInput}`} value={title} onChange={(event) => setTitle(event.target.value)} />
          </Field>
          <div className={styles.stats}>
            <div className={styles.stat}><strong>{formatNumber(project.chapters.length, locale)}</strong><span>{tr("chapitres", "chapters", "глав")}</span></div>
            <div className={styles.stat}><strong>{formatNumber(scenes, locale)}</strong><span>{tr("scènes", "scenes", "сцен")}</span></div>
            <div className={styles.stat}><strong>{formatNumber(project.characters.length, locale)}</strong><span>{tr("personnages", "characters", "персонажей")}</span></div>
          </div>
        </div>
        {excerpt && (
          <section className="card stack-sm stack" aria-label={tr("Aperçu", "Preview", "Предпросмотр")}>
            <div className="eyebrow">{project.pitch ? tr("Pitch", "Pitch", "Питч") : tr("Premières lignes", "First lines", "Первые строки")}</div>
            <p className={styles.excerpt}>{excerpt.slice(0, 900)}</p>
          </section>
        )}
      </div>
      <aside className={styles.side}>
        <div className="card stack">
          <p className="caption">{tr(
            `Un nouveau roman complet sera créé : brief, ${project.characters.length} personnage(s), ${project.locations.length} lieu(x), plan et ${formatNumber(words, locale)} mots de texte.`,
            `A complete new novel will be created: brief, ${project.characters.length} character(s), ${project.locations.length} place(s), outline and ${formatNumber(words, locale)} words of text.`,
            `Будет создан новый роман: замысел, персонажей: ${project.characters.length}, мест: ${project.locations.length}, план и ${formatNumber(words, locale)} слов текста.`,
          )}</p>
          <div className={styles.actions}>
            <button type="button" className="btn btn-ghost" onClick={onCancel} disabled={busy}>{tr("Choisir un autre fichier", "Choose another file", "Другой файл")}</button>
            <button type="button" className="btn btn-primary" disabled={busy} onClick={() => onCreate({ ...project, title: title.trim() || project.title })}>
              {busy && <Spinner size={15} />}
              {tr("Créer le roman", "Create the novel", "Создать роман")}
            </button>
          </div>
        </div>
      </aside>
    </div>
  );
}
