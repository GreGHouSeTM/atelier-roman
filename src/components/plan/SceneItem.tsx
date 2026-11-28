"use client";

import Link from "@/components/AppLink";
import { memo, useEffect, useRef } from "react";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { ArrowDown, ArrowUp, CheckCircle2, Copy, FolderInput, GripVertical, MoreHorizontal, PenLine, RotateCcw, Trash2 } from "lucide-react";
import { useLocale } from "@/components/Providers";
import { AutoTextarea, Menu } from "@/components/ui";
import { formatNumber } from "@/lib/text";
import type { Chapter, Scene } from "@/lib/types";
import { FieldSuggestion } from "@/components/plan/FieldSuggestion";
import { usePlan } from "@/components/plan/PlanContext";
import { sceneWords } from "@/components/plan/outline";
import styles from "@/components/plan/Plan.module.css";

export function SceneState({ scene }: { scene: Scene }) {
  const { tr, locale } = useLocale();
  const words = sceneWords(scene);
  if (!words) return <span className={styles.statePlanned}>{tr("Prévue", "Planned", "Запланирована")}</span>;
  return (
    <span className={styles.stateWritten}>
      <span className={`dot ${scene.status === "approved" ? "dot-success" : "dot-accent"}`} aria-hidden="true" />
      <span className="tabular">{tr(`${formatNumber(words, locale)} mots`, `${formatNumber(words, locale)} words`, `${formatNumber(words, locale)} сл.`)}</span>
      <span className="sr-only">{scene.status === "approved" ? tr("validée", "approved", "утверждена") : tr("brouillon", "draft", "черновик")}</span>
    </span>
  );
}

/** One scene of the outline: a compact row (Structure) or a small card with every field (Détail). */
export const SceneItem = memo(function SceneItem({ scene, chapter, index }: { scene: Scene; chapter: Chapter; index: number }) {
  const { tr } = useLocale();
  const plan = usePlan();
  const titleRef = useRef<HTMLInputElement>(null);
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({
    id: `s:${scene.id}`,
    data: { type: "scene", chapterId: chapter.id },
  });

  const { focusId, clearFocus } = plan;
  useEffect(() => {
    if (focusId === scene.id) {
      titleRef.current?.focus();
      clearFocus();
    }
  }, [focusId, clearFocus, scene.id]);

  const position = `${chapter.number}.${index + 1}`;
  const detail = plan.density === "detail";
  const written = sceneWords(scene) > 0;
  const isFirst = chapter.number === 1 && index === 0;
  const isLast = chapter.number === plan.chapterCount && index === chapter.scenes.length - 1;

  const menu = (
    <Menu
      label={tr(`Actions de la scène ${position}`, `Scene ${position} actions`, `Действия со сценой ${position}`)}
      trigger={<MoreHorizontal size={16} />}
      triggerClassName="btn btn-icon btn-ghost btn-sm"
      items={[
        { label: tr("Monter", "Move up", "Вверх"), icon: <ArrowUp size={15} />, onSelect: () => plan.moveSceneBy(scene.id, -1), disabled: isFirst },
        { label: tr("Descendre", "Move down", "Вниз"), icon: <ArrowDown size={15} />, onSelect: () => plan.moveSceneBy(scene.id, 1), disabled: isLast },
        { label: tr("Déplacer vers le chapitre…", "Move to chapter…", "Перенести в главу…"), icon: <FolderInput size={15} />, onSelect: () => plan.askMoveScene(scene.id), disabled: plan.chapterCount < 2 },
        "separator",
        ...(written ? [scene.status === "approved"
          ? { label: tr("Repasser en brouillon", "Back to draft", "Вернуть в черновик"), icon: <RotateCcw size={15} />, onSelect: () => plan.patchScene(scene.id, { status: "draft" }) }
          : { label: tr("Marquer comme validée", "Mark as approved", "Отметить как утверждённую"), icon: <CheckCircle2 size={15} />, onSelect: () => plan.patchScene(scene.id, { status: "approved" }) }] : []),
        { label: tr("Dupliquer", "Duplicate", "Дублировать"), icon: <Copy size={15} />, onSelect: () => plan.duplicateScene(scene.id) },
        "separator",
        { label: tr("Supprimer la scène", "Delete the scene", "Удалить сцену"), icon: <Trash2 size={15} />, destructive: true, onSelect: () => plan.deleteScene(scene.id) },
      ]}
    />
  );

  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={`${styles.scene} ${detail ? styles.sceneDetail : ""} ${isDragging ? styles.dragging : ""}`}
      data-scene-id={scene.id}
    >
      <div className={styles.sceneRow}>
        <button
          type="button"
          ref={setActivatorNodeRef}
          className={styles.grip}
          aria-label={tr(`Déplacer la scène ${position}`, `Move scene ${position}`, `Переместить сцену ${position}`)}
          {...attributes}
          {...listeners}
        >
          <GripVertical size={15} aria-hidden="true" />
        </button>
        <span className={`${styles.scenePosition} tabular`} aria-hidden="true">{position}</span>
        <input
          ref={titleRef}
          className={`input input-plain ${styles.sceneTitle}`}
          value={scene.title}
          placeholder={tr("Titre de la scène", "Scene title", "Название сцены")}
          aria-label={tr(`Titre de la scène ${position}`, `Title of scene ${position}`, `Название сцены ${position}`)}
          onChange={(event) => plan.patchScene(scene.id, { title: event.target.value })}
        />
        <SceneState scene={scene} />
        <Link href={`${plan.base}/write?scene=${scene.id}`} className={`btn btn-ghost btn-sm ${styles.open}`} title={tr("Ouvrir dans le manuscrit", "Open in the manuscript", "Открыть в рукописи")}>
          <PenLine size={14} aria-hidden="true" />
          <span>{tr("Ouvrir", "Open", "Открыть")}</span>
        </Link>
        {menu}
      </div>
      {detail && (
        <div className={`${styles.sceneFields} ${styles.fieldPair}`}>
          <FieldSuggestion label={tr("Résumé", "Summary", "Краткое содержание")} target={{ entity: "scene", fieldKey: "summary", chapterId: chapter.id, sceneId: scene.id }} current={scene.summary} onAccept={(value) => plan.patchScene(scene.id, { summary: value })}>
            <AutoTextarea className={`textarea ${styles.area}`} minRows={1} value={scene.summary} placeholder={tr("Ce qui se passe dans la scène", "What happens in the scene", "Что происходит в сцене")} aria-label={tr(`Résumé de la scène ${position}`, `Summary of scene ${position}`, `Содержание сцены ${position}`)} onChange={(event) => plan.patchScene(scene.id, { summary: event.target.value })} />
          </FieldSuggestion>
          <FieldSuggestion label={tr("Objectif", "Objective", "Цель")} target={{ entity: "scene", fieldKey: "objective", chapterId: chapter.id, sceneId: scene.id }} current={scene.objective} onAccept={(value) => plan.patchScene(scene.id, { objective: value })}>
            <AutoTextarea className={`textarea ${styles.area}`} minRows={1} value={scene.objective} placeholder={tr("Ce qui doit avoir changé à la fin", "What must have changed by the end", "Что должно измениться к концу")} aria-label={tr(`Objectif de la scène ${position}`, `Objective of scene ${position}`, `Цель сцены ${position}`)} onChange={(event) => plan.patchScene(scene.id, { objective: event.target.value })} />
          </FieldSuggestion>
        </div>
      )}
    </li>
  );
});
