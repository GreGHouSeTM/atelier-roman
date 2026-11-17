"use client";

import Link from "@/components/AppLink";
import { useState } from "react";
import { Lock, PenLine } from "lucide-react";
import { useLocale } from "@/components/Providers";
import { ProgressBar } from "@/components/ui";
import { chapterWordCount, formatNumber } from "@/lib/text";
import type { BookProject } from "@/lib/types";
import styles from "@/components/overview/Overview.module.css";

const INITIAL = 8;

/** Compact list of chapters with a thin progress bar each. */
export function ChapterList({ project }: { project: BookProject }) {
  const { tr, locale } = useLocale();
  const [showAll, setShowAll] = useState(false);
  const base = `/projects/${project.id}`;
  if (!project.chapters.length) return null;
  const chapters = showAll ? project.chapters : project.chapters.slice(0, INITIAL);

  return (
    <section className="section" aria-labelledby="chapters-title">
      <div className="section-header">
        <h2 id="chapters-title">{tr("Chapitres", "Chapters", "Главы")}</h2>
        <Link href={`${base}/plan`} className="btn btn-ghost btn-sm">{tr("Ouvrir le plan", "Open the outline", "Открыть план")}</Link>
      </div>
      <ul className="list">
        {chapters.map((chapter) => {
          const words = chapterWordCount(chapter);
          const written = chapter.scenes.filter((scene) => scene.text?.trim()).length;
          const firstScene = chapter.scenes.find((scene) => !scene.text?.trim()) || chapter.scenes[0];
          const ratio = chapter.wordTarget > 0 ? words / chapter.wordTarget : written / Math.max(1, chapter.scenes.length);
          const name = chapter.title || tr(`Chapitre ${chapter.number}`, `Chapter ${chapter.number}`, `Глава ${chapter.number}`);
          return (
            <li key={chapter.id} className={`list-row ${styles.chapterRow}`}>
              <Link href={`${base}/plan?chapter=${chapter.id}`} className={styles.chapterLink}>
                <span className={`${styles.chapterNumber} tabular`}>{chapter.number}</span>
                <span className={styles.chapterMain}>
                  <span className={styles.chapterTitle}>
                    <strong className="truncate">{name}</strong>
                    {chapter.locked && <Lock size={12} className="faint" aria-label={tr("Verrouillé", "Locked", "Заблокирована")} />}
                  </span>
                  <ProgressBar value={ratio} size="sm" tone={ratio >= 1 ? "success" : "accent"} label={tr(`Progression du chapitre ${chapter.number}`, `Chapter ${chapter.number} progress`, `Прогресс главы ${chapter.number}`)} />
                </span>
                <span className={`${styles.chapterMeta} tabular`}>
                  <span>{formatNumber(words, locale)}{chapter.wordTarget > 0 && <span className="faint"> / {formatNumber(chapter.wordTarget, locale)}</span>}</span>
                  <span className="faint">{tr(`${written}/${chapter.scenes.length} scènes`, `${written}/${chapter.scenes.length} scenes`, `${written}/${chapter.scenes.length} сцен`)}</span>
                </span>
              </Link>
              {firstScene && (
                <Link
                  href={`${base}/write?scene=${firstScene.id}`}
                  className="btn btn-ghost btn-icon btn-sm"
                  aria-label={tr(`Écrire le chapitre ${chapter.number}`, `Write chapter ${chapter.number}`, `Писать главу ${chapter.number}`)}
                  title={tr("Ouvrir dans le manuscrit", "Open in the manuscript", "Открыть в рукописи")}
                >
                  <PenLine size={15} />
                </Link>
              )}
            </li>
          );
        })}
      </ul>
      {project.chapters.length > INITIAL && (
        <button type="button" className={`btn btn-ghost btn-sm ${styles.showAll}`} onClick={() => setShowAll((value) => !value)} aria-expanded={showAll}>
          {showAll
            ? tr("Afficher moins", "Show less", "Свернуть")
            : tr(`Afficher les ${project.chapters.length} chapitres`, `Show all ${project.chapters.length} chapters`, `Показать все главы (${project.chapters.length})`)}
        </button>
      )}
    </section>
  );
}
