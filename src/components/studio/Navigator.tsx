"use client";

import Link from "@/components/AppLink";
import { useMemo, useState } from "react";
import { ChevronRight, FileText, ListTree, Plus, Search } from "lucide-react";
import { useLocale } from "@/components/Providers";
import { usePref } from "@/components/studio/prefs";
import { FREE_DRAFT_ID, chapterWordCount, countWords, formatNumber } from "@/lib/text";
import type { BookProject, SceneStatus } from "@/lib/types";
import { showsFreeDraft } from "./documents";
import styles from "./Navigator.module.css";

type NavigatorProps = {
  project: BookProject;
  currentId: string | null;
  totalWords: number;
  onOpen: (documentId: string) => void;
  onCreateScene: (chapterId: string, title: string) => void;
  onCreateChapter: (title: string) => void;
};

const FILTER_THRESHOLD = 12;

export function statusDot(status: SceneStatus): string {
  return status === "approved" ? "dot dot-success" : status === "draft" ? "dot dot-warning" : "dot";
}

export function Navigator({ project, currentId, totalWords, onOpen, onCreateScene, onCreateChapter }: NavigatorProps) {
  const { tr, locale } = useLocale();
  const [collapsedValue, setCollapsedValue] = usePref<string>(`collapsed-${project.id}`, "");
  const [filter, setFilter] = useState("");
  const [adding, setAdding] = useState<{ chapterId: string | null; title: string } | null>(null);

  const collapsed = useMemo(() => new Set(collapsedValue.split(",").filter(Boolean)), [collapsedValue]);
  const toggle = (chapterId: string) => {
    const next = new Set(collapsed);
    if (next.has(chapterId)) next.delete(chapterId);
    else next.add(chapterId);
    setCollapsedValue([...next].join(","));
  };

  const sceneCount = project.chapters.reduce((sum, chapter) => sum + chapter.scenes.length, 0);
  const query = filter.trim().toLowerCase();
  const chapters = project.chapters
    .map((chapter) => ({
      chapter,
      scenes: query && !chapter.title.toLowerCase().includes(query)
        ? chapter.scenes.filter((scene) => scene.title.toLowerCase().includes(query))
        : chapter.scenes,
    }))
    .filter((entry) => !query || entry.scenes.length || entry.chapter.title.toLowerCase().includes(query));

  const submit = () => {
    if (!adding) return;
    const title = adding.title.trim();
    if (title) {
      if (adding.chapterId) onCreateScene(adding.chapterId, title);
      else onCreateChapter(title);
    }
    setAdding(null);
  };

  const addInput = (placeholder: string) => (
    <input
      className={`input ${styles.addInput}`}
      autoFocus
      value={adding?.title || ""}
      placeholder={placeholder}
      aria-label={placeholder}
      onChange={(event) => setAdding((current) => (current ? { ...current, title: event.target.value } : current))}
      onBlur={submit}
      onKeyDown={(event) => {
        if (event.key === "Enter") { event.preventDefault(); submit(); }
        if (event.key === "Escape") { event.stopPropagation(); setAdding(null); }
      }}
    />
  );

  return (
    <nav className={styles.nav} aria-label={tr("Chapitres et scènes", "Chapters and scenes", "Главы и сцены")}>
      <div className={styles.head}>
        <div className={styles.headTitle}>
          <span className="eyebrow">{tr("Manuscrit", "Manuscript", "Рукопись")}</span>
          <span className={`${styles.total} tabular`}>{formatNumber(totalWords, locale)} {tr("mots", "words", "слов")}</span>
        </div>
        {sceneCount > FILTER_THRESHOLD && (
          <label className={`search ${styles.filter}`}>
            <Search size={14} />
            <input className="input" type="search" value={filter} onChange={(event) => setFilter(event.target.value)} placeholder={tr("Filtrer les scènes", "Filter scenes", "Фильтр сцен")} aria-label={tr("Filtrer les scènes", "Filter scenes", "Фильтр сцен")} />
          </label>
        )}
      </div>

      <div className={styles.scroll}>
        {showsFreeDraft(project) && !query && (
          <button type="button" className={`${styles.scene} ${styles.draft}`} aria-current={currentId === FREE_DRAFT_ID ? "true" : undefined} onClick={() => onOpen(FREE_DRAFT_ID)}>
            <FileText size={14} className={styles.draftIcon} />
            <span className={`${styles.sceneTitle} truncate`}>{tr("Brouillon libre", "Free draft", "Свободный черновик")}</span>
            <span className={`${styles.count} tabular`}>{formatNumber(countWords(project.manuscript), locale)}</span>
          </button>
        )}

        {!project.chapters.length && (
          <p className={styles.emptyHint}>{tr(
            "Aucun chapitre pour l'instant. Écrivez librement, ou construisez le plan du roman.",
            "No chapters yet. Write freely, or build the novel's outline.",
            "Глав пока нет. Пишите свободно или составьте план романа.",
          )}</p>
        )}

        {chapters.map(({ chapter, scenes }) => {
          const isCollapsed = collapsed.has(chapter.id) && !query;
          return (
            <section key={chapter.id} className={styles.chapter}>
              <div className={styles.chapterRow}>
                <button type="button" className={styles.chapterToggle} aria-expanded={!isCollapsed} onClick={() => toggle(chapter.id)} title={chapter.title}>
                  <ChevronRight size={14} className={styles.chevron} />
                  <span className={styles.chapterNumber}>{chapter.number}</span>
                  <span className={`${styles.chapterTitle} truncate`}>{chapter.title || tr(`Chapitre ${chapter.number}`, `Chapter ${chapter.number}`, `Глава ${chapter.number}`)}</span>
                  <span className={`${styles.count} tabular`}>{chapterWordCount(chapter) ? formatNumber(chapterWordCount(chapter), locale) : ""}</span>
                </button>
                <button
                  type="button"
                  className={`btn btn-ghost btn-icon btn-sm ${styles.add}`}
                  onClick={() => { if (isCollapsed) toggle(chapter.id); setAdding({ chapterId: chapter.id, title: "" }); }}
                  aria-label={tr(`Nouvelle scène dans « ${chapter.title} »`, `New scene in “${chapter.title}”`, `Новая сцена в «${chapter.title}»`)}
                  title={tr("Nouvelle scène", "New scene", "Новая сцена")}
                >
                  <Plus size={14} />
                </button>
              </div>
              {!isCollapsed && (
                <div className={styles.scenes}>
                  {scenes.map((scene, index) => (
                    <button
                      key={scene.id}
                      type="button"
                      className={styles.scene}
                      aria-current={scene.id === currentId ? "true" : undefined}
                      onClick={() => onOpen(scene.id)}
                      title={scene.title}
                    >
                      <span className={statusDot(scene.status)} aria-hidden="true" />
                      <span className={`${styles.sceneTitle} truncate`}><span className={styles.sceneIndex}>{index + 1}.</span> {scene.title || tr("Scène sans titre", "Untitled scene", "Сцена без названия")}</span>
                      <span className={`${styles.count} tabular`}>{scene.text?.trim() ? formatNumber(countWords(scene.text), locale) : ""}</span>
                    </button>
                  ))}
                  {!chapter.scenes.length && adding?.chapterId !== chapter.id && <p className={styles.noScene}>{tr("Aucune scène", "No scenes", "Сцен нет")}</p>}
                  {adding?.chapterId === chapter.id && addInput(tr("Titre de la scène", "Scene title", "Название сцены"))}
                </div>
              )}
            </section>
          );
        })}

        {query && !chapters.length && <p className={styles.emptyHint}>{tr("Aucune scène ne correspond.", "No scene matches.", "Нет подходящих сцен.")}</p>}

        {adding && adding.chapterId === null && addInput(tr("Titre du chapitre", "Chapter title", "Название главы"))}
      </div>

      <div className={styles.foot}>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setAdding({ chapterId: null, title: "" })}><Plus size={14} />{tr("Nouveau chapitre", "New chapter", "Новая глава")}</button>
        <Link href={`/projects/${project.id}/plan`} className="btn btn-ghost btn-sm"><ListTree size={14} />{tr("Ouvrir le plan", "Open the outline", "Открыть план")}</Link>
      </div>
    </nav>
  );
}
