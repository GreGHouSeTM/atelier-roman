"use client";

import { useMemo, useState } from "react";
import { FileText } from "lucide-react";
import { useLocale } from "@/components/Providers";
import { Banner, Field, Segmented, Spinner } from "@/components/ui";
import {
  BOOK_LANGUAGES, projectFromManuscript, splitScenes, structureStats,
  type BookLanguage, type ImportStructure, type ParsedManuscript,
} from "@/lib/import-project";
import { countWords, formatNumber } from "@/lib/text";
import type { BookProject } from "@/lib/types";
import styles from "./import.module.css";

export type ManuscriptPreviewProps = {
  fileName: string;
  parsed: ParsedManuscript;
  language: BookLanguage;
  suggestedTitle: string;
  busy: boolean;
  onCancel: () => void;
  onCreate: (project: BookProject) => void;
};

/** Preview of a text / Markdown / Word manuscript: title, language, structure, counts, first lines. */
export function ManuscriptPreview({ fileName, parsed, language: detected, suggestedTitle, busy, onCancel, onCreate }: ManuscriptPreviewProps) {
  const { tr, locale } = useLocale();
  const hasChapters = parsed.chapters.length > 0;
  const [title, setTitle] = useState(suggestedTitle);
  const [language, setLanguage] = useState<BookLanguage>(detected);
  const [structure, setStructure] = useState<ImportStructure>(hasChapters ? "chapters" : "single");
  const stats = structureStats(parsed, structure);

  const excerpt = useMemo(() => {
    const source = structure === "chapters" && hasChapters
      ? parsed.chapters.flatMap((chapter) => chapter.scenes).find((scene) => scene.text.trim())?.text || ""
      : structure === "single" ? splitScenes(parsed.body.split("\n"))[0] || "" : parsed.body;
    return source.split(/\n\s*\n/).slice(0, 3).join("\n\n").slice(0, 900);
  }, [parsed, structure, hasChapters]);

  const options = hasChapters
    ? [
        { value: "chapters" as const, label: tr(`${parsed.chapters.length} chapitres détectés`, `${parsed.chapters.length} chapters found`, `Найдено глав: ${parsed.chapters.length}`) },
        { value: "draft" as const, label: tr("Brouillon libre", "Free draft", "Свободный черновик") },
      ]
    : [
        { value: "single" as const, label: tr("Un chapitre", "One chapter", "Одна глава") },
        { value: "draft" as const, label: tr("Brouillon libre", "Free draft", "Свободный черновик") },
      ];

  const structureHint = structure === "draft"
    ? tr("Tout le texte va dans le brouillon libre du Manuscrit ; vous le découperez en chapitres quand vous voudrez.", "All the text goes into the Manuscript's free draft; split it into chapters whenever you like.", "Весь текст попадёт в свободный черновик; разделите его на главы когда захотите.")
    : structure === "single"
      ? parsed.sceneBreaks
        ? tr("Aucun titre de chapitre trouvé : le texte forme un chapitre, découpé en scènes aux séparateurs (***).", "No chapter heading found: the text becomes one chapter, split into scenes at the separators (***).", "Заголовков глав нет: текст станет одной главой, разбитой на сцены по разделителям (***).")
        : tr("Aucun titre de chapitre trouvé : le texte forme un seul chapitre.", "No chapter heading found: the text becomes a single chapter.", "Заголовков глав нет: текст станет одной главой.")
      : tr("Chaque titre de chapitre ouvre un chapitre ; les séparateurs (***) découpent les scènes.", "Each chapter heading starts a chapter; separators (***) split scenes.", "Каждый заголовок начинает главу; разделители (***) делят сцены.");

  const sceneWord = (count: number) => tr(count > 1 ? "scènes" : "scène", count === 1 ? "scene" : "scenes", "сцен");

  return (
    <div className={`${styles.preview} fade-in`}>
      <div className={styles.main}>
        <div className="card stack">
          <div className={styles.fileLine}><FileText size={15} aria-hidden="true" /><span>{fileName}</span></div>
          <Field label={tr("Titre du roman", "Novel title", "Название романа")}>
            <input className={`input input-lg ${styles.titleInput}`} value={title} onChange={(event) => setTitle(event.target.value)} placeholder={tr("Sans titre", "Untitled", "Без названия")} />
          </Field>
          <div className={styles.stats}>
            <div className={styles.stat}><strong>{formatNumber(stats.chapters, locale)}</strong><span>{tr(stats.chapters > 1 ? "chapitres" : "chapitre", stats.chapters === 1 ? "chapter" : "chapters", "глав")}</span></div>
            <div className={styles.stat}><strong>{formatNumber(stats.scenes, locale)}</strong><span>{sceneWord(stats.scenes)}</span></div>
            <div className={styles.stat}><strong>{formatNumber(stats.words, locale)}</strong><span>{tr("mots", "words", "слов")}</span></div>
          </div>
        </div>

        <section className="card stack-sm stack" aria-label={tr("Premières lignes", "First lines", "Первые строки")}>
          <div className="eyebrow">{tr("Premières lignes", "First lines", "Первые строки")}</div>
          <p className={styles.excerpt} lang={language === "Русский" ? "ru" : undefined}>{excerpt || tr("(aucun texte)", "(no text)", "(нет текста)")}</p>
        </section>

        {structure === "chapters" && hasChapters && (
          <section className="card stack-sm stack" aria-label={tr("Chapitres", "Chapters", "Главы")}>
            <div className="eyebrow">{tr("Chapitres", "Chapters", "Главы")}</div>
            <div className={styles.chapterList}>
              {parsed.chapters.slice(0, 12).map((chapter, index) => {
                const words = chapter.scenes.reduce((sum, scene) => sum + countWords(scene.text), 0);
                return (
                  <div key={index} className={styles.chapterItem}>
                    <span className={styles.chapterNumber}>{index + 1}</span>
                    <span className={styles.chapterTitle}>{chapter.title || tr(`Chapitre ${index + 1}`, `Chapter ${index + 1}`, `Глава ${index + 1}`)}</span>
                    <span className={styles.chapterWords}>{chapter.scenes.length} {sceneWord(chapter.scenes.length)} · {formatNumber(words, locale)} {tr("mots", "words", "слов")}</span>
                  </div>
                );
              })}
            </div>
            {parsed.chapters.length > 12 && <p className="caption">{tr(`Et ${parsed.chapters.length - 12} autres chapitres.`, `And ${parsed.chapters.length - 12} more chapters.`, `И ещё глав: ${parsed.chapters.length - 12}.`)}</p>}
          </section>
        )}
      </div>

      <aside className={styles.side}>
        <div className="card stack">
          <div className="stack-sm stack">
            <span className="field-label">{tr("Structure", "Structure", "Структура")}</span>
            <Segmented<ImportStructure> label={tr("Structure", "Structure", "Структура")} size="sm" value={structure} onChange={setStructure} options={options} />
            <p className="caption">{structureHint}</p>
          </div>
          <Field label={tr("Langue du livre", "Book language", "Язык книги")} hint={language === detected ? tr("Détectée automatiquement.", "Detected automatically.", "Определён автоматически.") : undefined}>
            <select className="select" value={language} onChange={(event) => setLanguage(event.target.value as BookLanguage)}>
              {BOOK_LANGUAGES.map((item) => <option key={item} value={item}>{item}</option>)}
            </select>
          </Field>
          {structure === "chapters" && parsed.preface.trim() && (
            <Banner tone="info">
              {tr(
                `Le texte placé avant le premier chapitre (${formatNumber(countWords(parsed.preface), locale)} mots) est gardé dans le brouillon libre.`,
                `The text before the first chapter (${formatNumber(countWords(parsed.preface), locale)} words) is kept in the free draft.`,
                `Текст до первой главы (${formatNumber(countWords(parsed.preface), locale)} слов) сохранится в свободном черновике.`,
              )}
            </Banner>
          )}
          <div className={styles.actions}>
            <button type="button" className="btn btn-ghost" onClick={onCancel} disabled={busy}>{tr("Choisir un autre fichier", "Choose another file", "Другой файл")}</button>
            <button type="button" className="btn btn-primary" disabled={busy} onClick={() => onCreate(projectFromManuscript(parsed, { title: title.trim() || suggestedTitle, language, structure }))}>
              {busy && <Spinner size={15} />}
              {tr("Créer le roman", "Create the novel", "Создать роман")}
            </button>
          </div>
        </div>
      </aside>
    </div>
  );
}
