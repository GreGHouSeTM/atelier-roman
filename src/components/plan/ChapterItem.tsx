"use client";

import Link from "@/components/AppLink";
import { memo, useEffect, useMemo, useRef } from "react";
import { useAppRouter } from "@/components/AppLink";
import { SortableContext, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { ArrowDown, ArrowUp, ChevronRight, Copy, GripVertical, Lock, LockOpen, MoreHorizontal, Plus, Sparkles, Trash2, Wand2 } from "lucide-react";
import { useLocale } from "@/components/Providers";
import { AutoTextarea, Menu } from "@/components/ui";
import { formatNumber } from "@/lib/text";
import type { Chapter } from "@/lib/types";
import { FieldSuggestion } from "@/components/plan/FieldSuggestion";
import { usePlan } from "@/components/plan/PlanContext";
import { SceneItem } from "@/components/plan/SceneItem";
import { chapterState, chapterWords, sceneHasText } from "@/components/plan/outline";
import styles from "@/components/plan/Plan.module.css";

/** One chapter of the outline with its scenes. Sortable; its scenes are a sortable list too (also across chapters). */
export const ChapterItem = memo(function ChapterItem({ chapter }: { chapter: Chapter }) {
  const { tr, locale } = useLocale();
  const plan = usePlan();
  const router = useAppRouter();
  const titleRef = useRef<HTMLInputElement>(null);
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging, isOver, active } = useSortable({
    id: `c:${chapter.id}`,
    data: { type: "chapter" },
  });

  const { focusId, clearFocus } = plan;
  useEffect(() => {
    if (focusId === chapter.id) {
      titleRef.current?.focus();
      clearFocus();
    }
  }, [focusId, clearFocus, chapter.id]);

  const collapsed = plan.isCollapsed(chapter.id);
  const sceneIds = chapter.scenes.map((scene) => scene.id).join("|");
  const sceneKeys = useMemo(() => (sceneIds ? sceneIds.split("|").map((id) => `s:${id}`) : []), [sceneIds]);
  const detail = plan.density === "detail";
  const words = chapterWords(chapter);
  const written = chapter.scenes.filter(sceneHasText).length;
  const state = chapterState(chapter);
  const sceneDropTarget = isOver && active?.data.current?.type === "scene" && active.data.current.chapterId !== chapter.id;
  const name = `${chapter.number}`;

  const stateLabel = state === "approved" ? tr("Validé", "Approved", "Утверждена") : state === "draft" ? tr("En cours", "In progress", "В работе") : tr("Prévu", "Planned", "Запланирована");
  const meta = [
    chapter.wordTarget > 0
      ? tr(`${formatNumber(words, locale)} / ${formatNumber(chapter.wordTarget, locale)} mots`, `${formatNumber(words, locale)} / ${formatNumber(chapter.wordTarget, locale)} words`, `${formatNumber(words, locale)} / ${formatNumber(chapter.wordTarget, locale)} сл.`)
      : tr(`${formatNumber(words, locale)} mots`, `${formatNumber(words, locale)} words`, `${formatNumber(words, locale)} сл.`),
    chapter.scenes.length
      ? tr(`${written}/${chapter.scenes.length} scène${chapter.scenes.length > 1 ? "s" : ""} écrite${written > 1 ? "s" : ""}`, `${written}/${chapter.scenes.length} ${chapter.scenes.length === 1 ? "scene" : "scenes"} written`, `написано ${written}/${chapter.scenes.length}`)
      : tr("Aucune scène", "No scene", "Нет сцен"),
  ].join(" · ");

  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={`${styles.chapter} ${detail ? styles.chapterDetail : ""} ${isDragging ? styles.dragging : ""} ${sceneDropTarget ? styles.dropTarget : ""}`}
      data-chapter-id={chapter.id}
      id={`chapter-${chapter.id}`}
    >
      <div className={styles.chapterRow}>
        <button type="button" ref={setActivatorNodeRef} className={styles.grip} aria-label={tr(`Déplacer le chapitre ${name}`, `Move chapter ${name}`, `Переместить главу ${name}`)} {...attributes} {...listeners}>
          <GripVertical size={16} aria-hidden="true" />
        </button>
        <button
          type="button"
          className={`${styles.chevron} ${collapsed ? "" : styles.chevronOpen}`}
          onClick={() => plan.toggleCollapsed(chapter.id)}
          aria-expanded={!collapsed}
          aria-label={collapsed ? tr(`Déplier le chapitre ${name}`, `Expand chapter ${name}`, `Развернуть главу ${name}`) : tr(`Replier le chapitre ${name}`, `Collapse chapter ${name}`, `Свернуть главу ${name}`)}
        >
          <ChevronRight size={16} aria-hidden="true" />
        </button>
        <span className={`${styles.chapterNumber} tabular`} aria-hidden="true">{chapter.number}</span>
        <div className={styles.chapterHeading}>
          <input
            ref={titleRef}
            className={`input input-plain ${styles.chapterTitle}`}
            value={chapter.title}
            placeholder={tr("Titre du chapitre", "Chapter title", "Название главы")}
            aria-label={tr(`Titre du chapitre ${name}`, `Title of chapter ${name}`, `Название главы ${name}`)}
            onChange={(event) => plan.patchChapter(chapter.id, { title: event.target.value })}
          />
          <span className={styles.chapterMeta}>
            <span className={`${styles.stateBadge} ${styles[`state-${state}`]}`}>{stateLabel}</span>
            <span className="tabular">{meta}</span>
          </span>
        </div>
        <button
          type="button"
          className={`btn btn-icon btn-ghost btn-sm ${chapter.locked ? styles.locked : styles.unlocked}`}
          onClick={() => plan.patchChapter(chapter.id, { locked: !chapter.locked })}
          aria-pressed={Boolean(chapter.locked)}
          aria-label={chapter.locked ? tr(`Déverrouiller le chapitre ${name}`, `Unlock chapter ${name}`, `Разблокировать главу ${name}`) : tr(`Verrouiller le chapitre ${name}`, `Lock chapter ${name}`, `Заблокировать главу ${name}`)}
          title={chapter.locked
            ? tr("Verrouillé : la génération du plan ne le remplacera jamais", "Locked: outline generation will never replace it", "Заблокирована: генерация плана её не заменит")
            : tr("Verrouiller pour protéger ce chapitre de la génération du plan", "Lock to protect this chapter from outline generation", "Заблокировать, чтобы защитить от генерации плана")}
        >
          {chapter.locked ? <Lock size={14} /> : <LockOpen size={14} />}
        </button>
        <Menu
          label={tr(`Actions du chapitre ${name}`, `Chapter ${name} actions`, `Действия с главой ${name}`)}
          trigger={<MoreHorizontal size={16} />}
          triggerClassName="btn btn-icon btn-ghost btn-sm"
          items={[
            { label: tr("Monter", "Move up", "Вверх"), icon: <ArrowUp size={15} />, onSelect: () => plan.moveChapterBy(chapter.id, -1), disabled: chapter.number === 1 },
            { label: tr("Descendre", "Move down", "Вниз"), icon: <ArrowDown size={15} />, onSelect: () => plan.moveChapterBy(chapter.id, 1), disabled: chapter.number === plan.chapterCount },
            "separator",
            { label: tr("Ajouter une scène", "Add a scene", "Добавить сцену"), icon: <Plus size={15} />, onSelect: () => plan.addScene(chapter.id) },
            { label: tr("Proposer des scènes…", "Suggest scenes…", "Предложить сцены…"), icon: <Sparkles size={15} />, onSelect: () => plan.proposeScenes(chapter.id) },
            { label: tr("Rédiger avec l’IA…", "Draft with AI…", "Написать с ИИ…"), icon: <Wand2 size={15} />, onSelect: () => router.push(`${plan.base}/draft?chapter=${chapter.id}`), disabled: !chapter.scenes.length },
            { label: tr("Dupliquer le chapitre", "Duplicate the chapter", "Дублировать главу"), icon: <Copy size={15} />, onSelect: () => plan.duplicateChapter(chapter.id) },
            "separator",
            { label: tr("Supprimer le chapitre", "Delete the chapter", "Удалить главу"), icon: <Trash2 size={15} />, destructive: true, onSelect: () => plan.deleteChapter(chapter.id) },
          ]}
        />
      </div>

      {!collapsed && (
        <div className={styles.chapterBody}>
          {detail && (
            <div className={styles.chapterFields}>
              <FieldSuggestion label={tr("Résumé", "Summary", "Краткое содержание")} target={{ entity: "chapter", fieldKey: "summary", chapterId: chapter.id }} current={chapter.summary} onAccept={(value) => plan.patchChapter(chapter.id, { summary: value })}>
                <AutoTextarea className={`textarea ${styles.area}`} minRows={2} value={chapter.summary} placeholder={tr("Les événements du chapitre et leurs conséquences", "The chapter’s events and their consequences", "События главы и их последствия")} aria-label={tr(`Résumé du chapitre ${name}`, `Summary of chapter ${name}`, `Содержание главы ${name}`)} onChange={(event) => plan.patchChapter(chapter.id, { summary: event.target.value })} />
              </FieldSuggestion>
              <div className={styles.fieldPair}>
                <FieldSuggestion label={tr("Objectif", "Objective", "Цель")} target={{ entity: "chapter", fieldKey: "objective", chapterId: chapter.id }} current={chapter.objective} onAccept={(value) => plan.patchChapter(chapter.id, { objective: value })}>
                  <AutoTextarea className={`textarea ${styles.area}`} minRows={1} value={chapter.objective} placeholder={tr("Sa fonction dans l’histoire", "Its role in the story", "Его роль в истории")} aria-label={tr(`Objectif du chapitre ${name}`, `Objective of chapter ${name}`, `Цель главы ${name}`)} onChange={(event) => plan.patchChapter(chapter.id, { objective: event.target.value })} />
                </FieldSuggestion>
                <FieldSuggestion label={tr("Tournant", "Turning point", "Поворот")} target={{ entity: "chapter", fieldKey: "turningPoint", chapterId: chapter.id }} current={chapter.turningPoint} onAccept={(value) => plan.patchChapter(chapter.id, { turningPoint: value })}>
                  <AutoTextarea className={`textarea ${styles.area}`} minRows={1} value={chapter.turningPoint} placeholder={tr("Ce qui change à la fin", "What changes at the end", "Что меняется в конце")} aria-label={tr(`Tournant du chapitre ${name}`, `Turning point of chapter ${name}`, `Поворот главы ${name}`)} onChange={(event) => plan.patchChapter(chapter.id, { turningPoint: event.target.value })} />
                </FieldSuggestion>
              </div>
              <label className={styles.targetField}>
                <span className={styles.fieldLabel}>{tr("Objectif de mots", "Word target", "Цель по словам")}</span>
                <input
                  className={`input ${styles.targetInput}`}
                  inputMode="numeric"
                  value={chapter.wordTarget ? String(chapter.wordTarget) : ""}
                  placeholder="3000"
                  onChange={(event) => plan.patchChapter(chapter.id, { wordTarget: Number.parseInt(event.target.value.replace(/[^\d]/g, "").slice(0, 6), 10) || 0 })}
                />
              </label>
            </div>
          )}

          <SortableContext items={sceneKeys} strategy={verticalListSortingStrategy}>
            <ul className={styles.scenes} aria-label={tr(`Scènes du chapitre ${name}`, `Scenes of chapter ${name}`, `Сцены главы ${name}`)}>
              {chapter.scenes.map((scene, index) => <SceneItem key={scene.id} scene={scene} chapter={chapter} index={index} />)}
            </ul>
          </SortableContext>
          {!chapter.scenes.length && (
            <p className={styles.noScene}>
              {tr("Aucune scène. Ajoutez-en une, ou glissez-en une ici depuis un autre chapitre.", "No scene. Add one, or drag one here from another chapter.", "Нет сцен. Добавьте или перетащите сюда из другой главы.")}
            </p>
          )}
          <div className={styles.chapterFoot}>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => plan.addScene(chapter.id)}>
              <Plus size={14} aria-hidden="true" />
              {tr("Ajouter une scène", "Add a scene", "Добавить сцену")}
            </button>
            {detail && (
            <button type="button" className={`btn btn-ghost btn-sm ${styles.aiGhost}`} onClick={() => plan.proposeScenes(chapter.id)}>
              <Sparkles size={13} aria-hidden="true" />
              {tr("Proposer des scènes", "Suggest scenes", "Предложить сцены")}
            </button>
            )}
            {detail && chapter.scenes.length > 0 && (
              <Link href={`${plan.base}/draft?chapter=${chapter.id}`} className={`btn btn-ghost btn-sm ${styles.aiGhost}`}>
                <Wand2 size={13} aria-hidden="true" />
                {tr("Rédiger avec l’IA…", "Draft with AI…", "Написать с ИИ…")}
              </Link>
            )}
          </div>
        </div>
      )}
    </li>
  );
});
