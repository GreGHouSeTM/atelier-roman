"use client";

import Link from "@/components/AppLink";
import { forwardRef } from "react";
import { ChevronRight, PenLine } from "lucide-react";
import { useLocale } from "@/components/Providers";
import { AIButton, AutoTextarea } from "@/components/ui";
import { usePref } from "@/components/studio/prefs";
import type { Chapter, Scene } from "@/lib/types";
import styles from "./Studio.module.css";

type SceneHeaderProps = {
  chapter: Chapter;
  scene: Scene;
  onChange: (fields: Partial<Pick<Scene, "title" | "summary" | "objective">>) => void;
  /** Enter in the title moves on to the text. */
  onTitleDone: () => void;
};

/** Chapter eyebrow, editable scene title and the scene sheet (what the plan says the scene must do). */
export const SceneHeader = forwardRef<HTMLTextAreaElement, SceneHeaderProps>(function SceneHeader({ chapter, scene, onChange, onTitleDone }, titleRef) {
  const { tr } = useLocale();
  const [sheetOpen, setSheetOpen] = usePref<boolean>("scene-sheet", false);
  return (
    <header className={styles.sceneHeader}>
      <div className="eyebrow">{tr(`Chapitre ${chapter.number}`, `Chapter ${chapter.number}`, `Глава ${chapter.number}`)}{chapter.title ? ` · ${chapter.title}` : ""}</div>
      <AutoTextarea
        ref={titleRef}
        className={`input input-plain ${styles.sceneTitle}`}
        minRows={1}
        value={scene.title}
        placeholder={tr("Titre de la scène", "Scene title", "Название сцены")}
        aria-label={tr("Titre de la scène", "Scene title", "Название сцены")}
        onChange={(event) => onChange({ title: event.target.value.replace(/\s*\n\s*/g, " ") })}
        onKeyDown={(event) => {
          if (event.key === "Enter") { event.preventDefault(); onTitleDone(); }
        }}
      />
      <button type="button" className={styles.sheetToggle} aria-expanded={sheetOpen} onClick={() => setSheetOpen(!sheetOpen)}>
        <ChevronRight size={14} />
        <span className={styles.sheetLabel}>{tr("Fiche de la scène", "Scene sheet", "Карточка сцены")}</span>
        {!sheetOpen && scene.summary && <span className={`${styles.sheetPreview} truncate`}>{scene.summary}</span>}
      </button>
      {sheetOpen && (
        <div className={styles.sheetFields}>
          <label className="field">
            <span className="field-label">{tr("Ce qui s'y passe", "What happens", "Что происходит")}</span>
            <AutoTextarea className="textarea" minRows={2} value={scene.summary} onChange={(event) => onChange({ summary: event.target.value })} placeholder={tr("Résumé prévu dans le plan", "Summary planned in the outline", "Краткое содержание из плана")} />
          </label>
          <label className="field">
            <span className="field-label">{tr("Objectif", "Purpose", "Цель")}</span>
            <AutoTextarea className="textarea" minRows={1} value={scene.objective} onChange={(event) => onChange({ objective: event.target.value })} placeholder={tr("Ce que la scène doit accomplir dans le récit", "What the scene must achieve in the story", "Что сцена должна дать истории")} />
          </label>
        </div>
      )}
    </header>
  );
});

type EmptySceneProps = {
  scene: Scene;
  planHref: string;
  onStartTyping: () => void;
  onWriteWithAssistant: () => void;
};

/** What an empty scene shows above the blank page: what it must tell, and two ways to start. */
export function EmptyScene({ scene, planHref, onStartTyping, onWriteWithAssistant }: EmptySceneProps) {
  const { tr } = useLocale();
  return (
    <div className={`${styles.emptyScene} fade-in`}>
      <div className="eyebrow">{tr("Ce que cette scène doit raconter", "What this scene must tell", "О чём эта сцена")}</div>
      {scene.summary || scene.objective ? (
        <div className={styles.emptyScenePlan}>
          {scene.summary && <p>{scene.summary}</p>}
          {scene.objective && <p className="muted">{tr("Objectif : ", "Purpose: ", "Цель: ")}{scene.objective}</p>}
        </div>
      ) : (
        <p className="muted">{tr("Le plan ne dit encore rien de cette scène.", "The outline says nothing about this scene yet.", "В плане пока ничего не сказано об этой сцене.")} <Link href={planHref} className="link">{tr("Compléter le plan", "Complete the outline", "Дополнить план")}</Link></p>
      )}
      <div className={styles.emptySceneActions}>
        <button type="button" className="btn btn-secondary" onClick={onStartTyping}><PenLine size={15} />{tr("Commencer à écrire", "Start writing", "Начать писать")}</button>
        <AIButton variant="solid" onClick={onWriteWithAssistant}>{tr("Écrire cette scène avec l'assistant", "Write this scene with the assistant", "Написать сцену с помощником")}</AIButton>
      </div>
    </div>
  );
}
