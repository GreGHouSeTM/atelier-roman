"use client";

import { useLocale } from "@/components/Providers";
import { countWords, formatNumber, readingMinutes } from "@/lib/text";
import type { Chapter } from "@/lib/types";
import styles from "./Studio.module.css";

function paragraphs(text: string): string[] {
  return text.replace(/\r/g, "").split(/\n\s*\n|\n/).map((paragraph) => paragraph.trim()).filter(Boolean);
}

type ReadingViewProps = {
  chapter: Chapter | null;
  /** Free draft text when no chapter is open. */
  draft: string | null;
  bookTitle: string;
  spacing: "indent" | "spacing";
  textSize: "s" | "m" | "l";
  onOpenScene: (sceneId: string) => void;
};

/** The current chapter typeset as continuous prose, to reread it like a book. */
export function ReadingView({ chapter, draft, bookTitle, spacing, textSize, onOpenScene }: ReadingViewProps) {
  const { tr, locale } = useLocale();
  const scenes = chapter ? chapter.scenes.filter((scene) => scene.text?.trim()) : [];
  const words = chapter ? scenes.reduce((sum, scene) => sum + countWords(scene.text), 0) : countWords(draft);

  return (
    <article className={`prose ${styles.reading}`} data-spacing={spacing} data-size={textSize}>
      <header className={styles.readingHead}>
        <div className="eyebrow">{chapter ? tr(`Chapitre ${chapter.number}`, `Chapter ${chapter.number}`, `Глава ${chapter.number}`) : bookTitle}</div>
        <h1>{chapter ? chapter.title : tr("Brouillon libre", "Free draft", "Свободный черновик")}</h1>
        <p className={styles.readingMeta}>
          {formatNumber(words, locale)} {tr("mots", "words", "слов")} · {tr(`${readingMinutes(words)} min de lecture`, `${readingMinutes(words)} min read`, `${readingMinutes(words)} мин чтения`)}
        </p>
      </header>
      {chapter ? (
        scenes.length ? scenes.map((scene, index) => (
          <section key={scene.id} className={styles.readingScene} aria-label={scene.title}>
            {index > 0 && <div className={styles.sceneBreak} aria-hidden="true">⁂</div>}
            {paragraphs(scene.text).map((paragraph, paragraphIndex) => <p key={paragraphIndex}>{paragraph}</p>)}
            <button type="button" className={styles.readingEdit} onClick={() => onOpenScene(scene.id)}>{tr(`Modifier « ${scene.title} »`, `Edit “${scene.title}”`, `Изменить «${scene.title}»`)}</button>
          </section>
        )) : <p className={styles.readingEmpty}>{tr("Ce chapitre n'a pas encore de texte.", "This chapter has no text yet.", "В этой главе пока нет текста.")}</p>
      ) : (
        paragraphs(draft || "").map((paragraph, index) => <p key={index}>{paragraph}</p>)
      )}
    </article>
  );
}
