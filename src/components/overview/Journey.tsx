"use client";

import Link from "@/components/AppLink";
import { Check, ChevronRight } from "lucide-react";
import { useLocale } from "@/components/Providers";
import { formatNumber, type ProjectStats } from "@/lib/text";
import type { BookProject } from "@/lib/types";
import styles from "@/components/overview/Overview.module.css";

type Step = { key: string; label: string; detail: string; href: string; done: boolean };

/** The five steps of the journey as a compact checklist with real counts. */
export function Journey({ project, stats }: { project: BookProject; stats: ProjectStats }) {
  const { tr, locale } = useLocale();
  const base = `/projects/${project.id}`;
  const characters = project.characters.length;
  const places = project.locations.length;
  const emptyChapters = project.chapters.filter((chapter) => !chapter.scenes.length).length;
  const hasSynopsis = Boolean(project.synopsis.trim());

  const steps: Step[] = [
    {
      key: "prepare",
      label: tr("Préparer", "Prepare", "Подготовка"),
      detail: [
        hasSynopsis ? tr("Synopsis", "Synopsis", "Синопсис") : tr("Synopsis à écrire", "Synopsis to write", "Нет синопсиса"),
        tr(`${characters} personnage${characters > 1 ? "s" : ""}`, `${characters} ${characters === 1 ? "character" : "characters"}`, `персонажей: ${characters}`),
        tr(`${places} lieu${places > 1 ? "x" : ""}`, `${places} ${places === 1 ? "place" : "places"}`, `мест: ${places}`),
      ].join(" · "),
      href: hasSynopsis ? (characters ? `${base}/world` : `${base}/characters`) : `${base}/brief`,
      done: hasSynopsis && characters > 0,
    },
    {
      key: "build",
      label: tr("Construire", "Build", "Структура"),
      detail: stats.chapters
        ? tr(`${stats.chapters} chapitre${stats.chapters > 1 ? "s" : ""} · ${stats.scenes} scène${stats.scenes > 1 ? "s" : ""}`, `${stats.chapters} ${stats.chapters === 1 ? "chapter" : "chapters"} · ${stats.scenes} ${stats.scenes === 1 ? "scene" : "scenes"}`, `глав: ${stats.chapters} · сцен: ${stats.scenes}`)
        : tr("Aucun chapitre", "No chapter yet", "Глав пока нет"),
      href: `${base}/plan`,
      done: stats.chapters > 0 && emptyChapters === 0,
    },
    {
      key: "write",
      label: tr("Écrire", "Write", "Текст"),
      detail: stats.scenes
        ? tr(`${stats.writtenScenes} / ${stats.scenes} scènes · ${formatNumber(stats.words, locale)} mots`, `${stats.writtenScenes} / ${stats.scenes} scenes · ${formatNumber(stats.words, locale)} words`, `${stats.writtenScenes} / ${stats.scenes} сцен · ${formatNumber(stats.words, locale)} слов`)
        : tr(`${formatNumber(stats.words, locale)} mots`, `${formatNumber(stats.words, locale)} words`, `${formatNumber(stats.words, locale)} слов`),
      href: `${base}/write`,
      done: stats.scenes > 0 && stats.writtenScenes === stats.scenes,
    },
    {
      key: "review",
      label: tr("Réviser", "Revise", "Редактура"),
      detail: [
        tr(`${stats.approvedScenes} / ${stats.scenes} validées`, `${stats.approvedScenes} / ${stats.scenes} approved`, `утверждено ${stats.approvedScenes} / ${stats.scenes}`),
        stats.openAnnotations ? tr(`${stats.openAnnotations} note${stats.openAnnotations > 1 ? "s" : ""}`, `${stats.openAnnotations} ${stats.openAnnotations === 1 ? "note" : "notes"}`, `заметок: ${stats.openAnnotations}`) : "",
      ].filter(Boolean).join(" · "),
      href: `${base}/review`,
      done: stats.scenes > 0 && stats.approvedScenes === stats.scenes && stats.openAnnotations === 0,
    },
    {
      key: "publish",
      label: tr("Publier", "Publish", "Публикация"),
      detail: project.status === "finished" ? tr("Livre terminé", "Book finished", "Книга готова") : tr("Couverture, aperçu, EPUB", "Cover, preview, EPUB", "Обложка, просмотр, EPUB"),
      href: `${base}/publish`,
      done: project.status === "finished",
    },
  ];
  const current = steps.findIndex((step) => !step.done);

  return (
    <section className="section" aria-labelledby="journey-title">
      <div className="section-header"><h2 id="journey-title">{tr("Le parcours", "The journey", "Путь")}</h2></div>
      <ol className={styles.journey}>
        {steps.map((step, index) => (
          <li key={step.key}>
            <Link href={step.href} className={`${styles.step} ${index === current ? styles.stepCurrent : ""} ${step.done ? styles.stepDone : ""}`} aria-current={index === current ? "step" : undefined}>
              <span className={styles.stepMark} aria-hidden="true">{step.done ? <Check size={13} strokeWidth={3} /> : index + 1}</span>
              <span className={styles.stepText}>
                <strong>{step.label}</strong>
                <span>{step.detail}</span>
              </span>
              <ChevronRight size={15} className={styles.stepChevron} aria-hidden="true" />
              {step.done && <span className="sr-only">{tr("terminé", "done", "готово")}</span>}
            </Link>
          </li>
        ))}
      </ol>
    </section>
  );
}
