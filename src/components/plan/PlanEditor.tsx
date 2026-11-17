"use client";

import Link from "@/components/AppLink";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  closestCenter, DndContext, DragOverlay, KeyboardSensor, PointerSensor, pointerWithin, useSensor, useSensors,
  type CollisionDetection, type DragEndEvent, type DragOverEvent, type DragStartEvent,
} from "@dnd-kit/core";
import { arrayMove, SortableContext, sortableKeyboardCoordinates, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { ChevronsDownUp, ChevronsUpDown, GripVertical, ListTree, Plus, Wand2 } from "lucide-react";
import { useLocale } from "@/components/Providers";
import { useProject } from "@/components/project/ProjectProvider";
import { AIButton, EmptyState, PageHeader, Segmented, useConfirm, useToast } from "@/components/ui";
import { formatNumber } from "@/lib/text";
import type { BookProject, Chapter, Scene } from "@/lib/types";
import { ChapterItem } from "@/components/plan/ChapterItem";
import { GenerateOutlineDialog } from "@/components/plan/GenerateOutlineDialog";
import { GenerationBanner } from "@/components/plan/GenerationBanner";
import { MoveSceneDialog } from "@/components/plan/MoveSceneDialog";
import { PlanContext, type PlanActions } from "@/components/plan/PlanContext";
import { ProposeScenesDialog } from "@/components/plan/ProposeScenesDialog";
import { SceneState } from "@/components/plan/SceneItem";
import { chapterWords, duplicateChapter, duplicateScene, moveItem, moveScene, newChapter, newScene, plannedWords, renumber, sceneWords } from "@/components/plan/outline";
import { useOutlineGeneration } from "@/components/plan/useOutlineGeneration";
import styles from "@/components/plan/Plan.module.css";

type Density = "structure" | "detail";
const DENSITY_KEY = "atelier-roman-plan-density";
/** Above this many chapters, the plan opens with every chapter folded. */
const FOLD_ABOVE = 10;

// Stable options: new objects on every render would make every sortable row re-render.
const POINTER_OPTIONS = { activationConstraint: { distance: 4 } };
const KEYBOARD_OPTIONS = { coordinateGetter: sortableKeyboardCoordinates };
const DROP_ANIMATION = { duration: 180, easing: "cubic-bezier(0.25, 0.1, 0.25, 1)" };

const chapterKey = (id: string) => `c:${id}`;
const idOf = (key: string | number) => String(key).slice(2);
const isChapterKey = (key: string | number) => String(key).startsWith("c:");

/** Arrangement of the outline by ids, applied on top of the latest project (never a stale copy). */
function arrange(project: BookProject, layout: Chapter[]): Chapter[] {
  const chapters = new Map(project.chapters.map((chapter) => [chapter.id, chapter]));
  const scenes = new Map<string, Scene>(project.chapters.flatMap((chapter) => chapter.scenes.map((scene) => [scene.id, scene] as const)));
  const placed = new Set<string>();
  const result = layout.flatMap((item) => {
    const chapter = chapters.get(item.id);
    if (!chapter) return [];
    const ordered = item.scenes.flatMap((scene) => {
      const latest = scenes.get(scene.id);
      if (!latest) return [];
      placed.add(latest.id);
      return [latest];
    });
    return [{ ...chapter, scenes: ordered }];
  });
  // Scenes created meanwhile stay in their chapter.
  for (const chapter of project.chapters) {
    const missing = chapter.scenes.filter((scene) => !placed.has(scene.id));
    if (!missing.length) continue;
    const target = result.find((item) => item.id === chapter.id);
    if (target) target.scenes = [...target.scenes, ...missing];
  }
  return renumber(result);
}

function chapterOfScene(chapters: Chapter[], sceneId: string): Chapter | undefined {
  return chapters.find((chapter) => chapter.scenes.some((scene) => scene.id === sceneId));
}

export function PlanEditor() {
  const { tr, locale } = useLocale();
  const { project, update, stats } = useProject();
  const { confirm } = useConfirm();
  const { toast } = useToast();
  const generation = useOutlineGeneration();
  const base = `/projects/${project.id}`;

  const [density, setDensityState] = useState<Density>("structure");
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set(project.chapters.length > FOLD_ABOVE ? project.chapters.map((chapter) => chapter.id) : []));
  const [focusId, setFocusId] = useState<string | null>(null);
  const [generateOpen, setGenerateOpen] = useState(false);
  const [proposeFor, setProposeFor] = useState<string | null>(null);
  const [moveSceneId, setMoveSceneId] = useState<string | null>(null);
  const [preview, setPreview] = useState<Chapter[] | null>(null);
  const [activeKey, setActiveKey] = useState<string | null>(null);
  const previewRef = useRef<Chapter[] | null>(null);
  // Handlers read the latest novel through this ref, so they stay stable while the author types
  // and the rows (memoised) do not all re-render on each keystroke.
  const projectRef = useRef(project);
  useEffect(() => { projectRef.current = project; }, [project]);
  const getProject = useCallback(() => projectRef.current, []);

  useEffect(() => {
    try {
      const stored = window.localStorage.getItem(DENSITY_KEY);
      if (stored === "detail" || stored === "structure") setDensityState(stored);
    } catch { /* per-viewer preference only */ }
    // ?chapter=<id>: unfold it and bring it into view.
    const target = new URLSearchParams(window.location.search).get("chapter");
    if (target) {
      setCollapsed((current) => { const next = new Set(current); next.delete(target); return next; });
      window.setTimeout(() => document.getElementById(`chapter-${target}`)?.scrollIntoView({ block: "start", behavior: "smooth" }), 80);
    }
  }, []);

  const setDensity = (value: Density) => {
    setDensityState(value);
    try { window.localStorage.setItem(DENSITY_KEY, value); } catch { /* ignore */ }
  };

  const chapters = preview ?? project.chapters;
  const chapterIds = chapters.map((chapter) => chapter.id).join("|");
  const chapterKeys = useMemo(() => (chapterIds ? chapterIds.split("|").map(chapterKey) : []), [chapterIds]);

  // ---------- Edits ----------
  const setChapters = useCallback((change: (chapters: Chapter[], project: BookProject) => Chapter[]) => {
    update((current) => ({ ...current, chapters: renumber(change(current.chapters, current)) }));
  }, [update]);

  const patchChapter = useCallback((chapterId: string, fields: Partial<Chapter>) => {
    setChapters((list) => list.map((chapter) => (chapter.id === chapterId ? { ...chapter, ...fields } : chapter)));
  }, [setChapters]);

  const patchScene = useCallback((sceneId: string, fields: Partial<Scene>) => {
    setChapters((list) => list.map((chapter) => (chapter.scenes.some((scene) => scene.id === sceneId)
      ? { ...chapter, scenes: chapter.scenes.map((scene) => (scene.id === sceneId ? { ...scene, ...fields } : scene)) }
      : chapter)));
  }, [setChapters]);

  const addChapter = useCallback(() => {
    const chapter = newChapter(projectRef.current);
    setChapters((list) => [...list, chapter]);
    setFocusId(chapter.id);
  }, [setChapters]);

  const addScene = useCallback((chapterId: string) => {
    const scene = newScene();
    setChapters((list) => list.map((chapter) => (chapter.id === chapterId ? { ...chapter, scenes: [...chapter.scenes, scene] } : chapter)));
    setCollapsed((current) => { const next = new Set(current); next.delete(chapterId); return next; });
    setFocusId(scene.id);
  }, [setChapters]);

  const moveChapterBy = useCallback((chapterId: string, delta: -1 | 1) => {
    setChapters((list) => {
      const index = list.findIndex((chapter) => chapter.id === chapterId);
      return moveItem(list, index, index + delta);
    });
  }, [setChapters]);

  /** Up/down within the chapter; at the edge, the scene crosses into the neighbouring chapter. */
  const moveSceneBy = useCallback((sceneId: string, delta: -1 | 1) => {
    setChapters((list) => {
      const chapterIndex = list.findIndex((chapter) => chapter.scenes.some((scene) => scene.id === sceneId));
      if (chapterIndex < 0) return list;
      const chapter = list[chapterIndex];
      const index = chapter.scenes.findIndex((scene) => scene.id === sceneId);
      const target = index + delta;
      if (target >= 0 && target < chapter.scenes.length) {
        return list.map((item) => (item.id === chapter.id ? { ...item, scenes: moveItem(item.scenes, index, target) } : item));
      }
      const neighbour = list[chapterIndex + delta];
      if (!neighbour) return list;
      return moveScene(list, sceneId, neighbour.id, delta < 0 ? neighbour.scenes.length : 0);
    });
  }, [setChapters]);

  const moveSceneTo = useCallback((sceneId: string, chapterId: string) => {
    setChapters((list) => moveScene(list, sceneId, chapterId));
    setCollapsed((current) => { const next = new Set(current); next.delete(chapterId); return next; });
    const target = projectRef.current.chapters.find((chapter) => chapter.id === chapterId);
    if (target) toast(tr(`Scène déplacée dans le chapitre ${target.number}`, `Scene moved to chapter ${target.number}`, `Сцена перенесена в главу ${target.number}`), { tone: "success" });
  }, [setChapters, toast, tr]);

  const copySuffix = tr("(copie)", "(copy)", "(копия)");

  const duplicateChapterById = useCallback((chapterId: string) => {
    setChapters((list) => {
      const index = list.findIndex((chapter) => chapter.id === chapterId);
      if (index < 0) return list;
      const copy = duplicateChapter(list[index], copySuffix);
      const next = [...list];
      next.splice(index + 1, 0, copy);
      return next;
    });
  }, [copySuffix, setChapters]);

  const duplicateSceneById = useCallback((sceneId: string) => {
    setChapters((list) => list.map((chapter) => {
      const index = chapter.scenes.findIndex((scene) => scene.id === sceneId);
      if (index < 0) return chapter;
      const scenes = [...chapter.scenes];
      scenes.splice(index + 1, 0, duplicateScene(chapter.scenes[index], copySuffix));
      return { ...chapter, scenes };
    }));
  }, [copySuffix, setChapters]);

  const deleteChapter = useCallback(async (chapterId: string) => {
    const list = projectRef.current.chapters;
    const index = list.findIndex((chapter) => chapter.id === chapterId);
    const chapter = list[index];
    if (!chapter) return;
    const words = chapterWords(chapter);
    const label = chapter.title || tr(`Chapitre ${chapter.number}`, `Chapter ${chapter.number}`, `Глава ${chapter.number}`);
    if (words > 0) {
      const ok = await confirm({
        title: tr(`Supprimer « ${label} » ?`, `Delete “${label}”?`, `Удалить «${label}»?`),
        description: tr(
          `Ce chapitre contient ${formatNumber(words, locale)} mots rédigés, qui seront supprimés avec lui. Vous pourrez annuler juste après.`,
          `This chapter contains ${formatNumber(words, locale)} written words, which will be deleted with it. You can undo right after.`,
          `В главе ${formatNumber(words, locale)} написанных слов — они будут удалены. Сразу после можно отменить.`,
        ),
        confirmLabel: tr("Supprimer le chapitre", "Delete the chapter", "Удалить главу"),
        destructive: true,
      });
      if (!ok) return;
    }
    setChapters((list) => list.filter((item) => item.id !== chapterId));
    toast(tr("Chapitre supprimé", "Chapter deleted", "Глава удалена"), {
      description: label,
      action: {
        label: tr("Annuler", "Undo", "Отменить"),
        onClick: () => setChapters((list) => {
          if (list.some((item) => item.id === chapterId)) return list;
          const next = [...list];
          next.splice(Math.min(index, next.length), 0, chapter);
          return next;
        }),
      },
    });
  }, [confirm, locale, setChapters, toast, tr]);

  const deleteScene = useCallback(async (sceneId: string) => {
    const chapter = chapterOfScene(projectRef.current.chapters, sceneId);
    const index = chapter?.scenes.findIndex((scene) => scene.id === sceneId) ?? -1;
    const scene = chapter?.scenes[index];
    if (!chapter || !scene) return;
    const words = sceneWords(scene);
    const label = scene.title || tr("Scène sans titre", "Untitled scene", "Сцена без названия");
    if (words > 0) {
      const ok = await confirm({
        title: tr(`Supprimer « ${label} » ?`, `Delete “${label}”?`, `Удалить «${label}»?`),
        description: tr(
          `Cette scène contient ${formatNumber(words, locale)} mots rédigés, qui seront supprimés avec elle. Vous pourrez annuler juste après.`,
          `This scene contains ${formatNumber(words, locale)} written words, which will be deleted with it. You can undo right after.`,
          `В сцене ${formatNumber(words, locale)} написанных слов — они будут удалены. Сразу после можно отменить.`,
        ),
        confirmLabel: tr("Supprimer la scène", "Delete the scene", "Удалить сцену"),
        destructive: true,
      });
      if (!ok) return;
    }
    setChapters((list) => list.map((item) => (item.id === chapter.id ? { ...item, scenes: item.scenes.filter((entry) => entry.id !== sceneId) } : item)));
    toast(tr("Scène supprimée", "Scene deleted", "Сцена удалена"), {
      description: label,
      action: {
        label: tr("Annuler", "Undo", "Отменить"),
        onClick: () => setChapters((list) => list.map((item) => {
          if (item.id !== chapter.id || item.scenes.some((entry) => entry.id === sceneId)) return item;
          const scenes = [...item.scenes];
          scenes.splice(Math.min(index, scenes.length), 0, scene);
          return { ...item, scenes };
        })),
      },
    });
  }, [confirm, locale, setChapters, toast, tr]);

  const toggleCollapsed = useCallback((chapterId: string) => {
    setCollapsed((current) => {
      const next = new Set(current);
      if (next.has(chapterId)) next.delete(chapterId); else next.add(chapterId);
      return next;
    });
  }, []);

  const clearFocus = useCallback(() => setFocusId(null), []);

  const actions = useMemo<PlanActions>(() => ({
    density,
    focusId,
    clearFocus,
    isCollapsed: (chapterId) => collapsed.has(chapterId),
    toggleCollapsed,
    patchChapter,
    patchScene,
    addScene,
    moveChapterBy,
    moveSceneBy,
    askMoveScene: setMoveSceneId,
    duplicateChapter: duplicateChapterById,
    duplicateScene: duplicateSceneById,
    deleteChapter: (id) => { void deleteChapter(id); },
    deleteScene: (id) => { void deleteScene(id); },
    proposeScenes: setProposeFor,
    base,
    chapterCount: project.chapters.length,
    getProject,
  }), [density, focusId, clearFocus, collapsed, toggleCollapsed, patchChapter, patchScene, addScene, moveChapterBy, moveSceneBy, duplicateChapterById, duplicateSceneById, deleteChapter, deleteScene, base, project.chapters.length, getProject]);

  // ---------- Drag and drop ----------
  const sensors = useSensors(
    useSensor(PointerSensor, POINTER_OPTIONS),
    useSensor(KeyboardSensor, KEYBOARD_OPTIONS),
  );

  const collision: CollisionDetection = useCallback((args) => {
    const draggingChapter = isChapterKey(args.active.id);
    if (draggingChapter) {
      return closestCenter({ ...args, droppableContainers: args.droppableContainers.filter((container) => isChapterKey(container.id)) });
    }
    // A scene: find the chapter under the pointer, then the nearest scene inside it (the dragged one included,
    // so hovering its own placeholder never moves it again). An empty or folded chapter takes the scene itself.
    const chapterHit = pointerWithin({ ...args, droppableContainers: args.droppableContainers.filter((container) => isChapterKey(container.id)) })[0];
    const scenes = args.droppableContainers.filter((container) => !isChapterKey(container.id));
    if (chapterHit) {
      const inside = scenes.filter((container) => container.data.current?.chapterId === idOf(chapterHit.id));
      return inside.length ? closestCenter({ ...args, droppableContainers: inside }) : [chapterHit];
    }
    return closestCenter({ ...args, droppableContainers: scenes });
  }, []);

  const setLayout = (next: Chapter[] | null) => {
    previewRef.current = next;
    setPreview(next);
  };

  const onDragStart = (event: DragStartEvent) => {
    setActiveKey(String(event.active.id));
    setLayout(project.chapters);
  };

  const onDragOver = ({ active, over }: DragOverEvent) => {
    const layout = previewRef.current;
    if (!layout || !over || over.id === active.id || isChapterKey(active.id)) return;
    const sceneId = idOf(active.id);
    const from = chapterOfScene(layout, sceneId);
    const to = isChapterKey(over.id) ? layout.find((chapter) => chapter.id === idOf(over.id)) : chapterOfScene(layout, idOf(over.id));
    if (!from || !to || from.id === to.id) return;
    // Spring-loaded folders: a folded chapter opens when a scene hovers it, so the scene stays visible.
    if (collapsed.has(to.id)) setCollapsed((current) => { const next = new Set(current); next.delete(to.id); return next; });
    const overIndex = isChapterKey(over.id) ? to.scenes.length : to.scenes.findIndex((scene) => scene.id === idOf(over.id));
    setLayout(moveScene(layout, sceneId, to.id, overIndex < 0 ? to.scenes.length : overIndex));
  };

  const onDragEnd = ({ active, over }: DragEndEvent) => {
    let layout = previewRef.current;
    setActiveKey(null);
    if (!layout) return;
    if (over) {
      if (isChapterKey(active.id)) {
        const from = layout.findIndex((chapter) => chapter.id === idOf(active.id));
        const to = layout.findIndex((chapter) => chapter.id === idOf(over.id));
        if (from >= 0 && to >= 0) layout = arrayMove(layout, from, to);
      } else if (!isChapterKey(over.id)) {
        const chapter = chapterOfScene(layout, idOf(active.id));
        if (chapter) {
          const from = chapter.scenes.findIndex((scene) => scene.id === idOf(active.id));
          const to = chapter.scenes.findIndex((scene) => scene.id === idOf(over.id));
          if (from >= 0 && to >= 0 && from !== to) {
            layout = layout.map((item) => (item.id === chapter.id ? { ...item, scenes: arrayMove(item.scenes, from, to) } : item));
          }
        }
      }
    }
    const finalLayout = layout;
    const before = project.chapters.map((chapter) => `${chapter.id}:${chapter.scenes.map((scene) => scene.id).join(",")}`).join("|");
    const after = finalLayout.map((chapter) => `${chapter.id}:${chapter.scenes.map((scene) => scene.id).join(",")}`).join("|");
    if (before !== after) update((current) => ({ ...current, chapters: arrange(current, finalLayout) }));
    setLayout(null);
  };

  const onDragCancel = () => {
    setActiveKey(null);
    setLayout(null);
  };

  const activeChapter = activeKey && isChapterKey(activeKey) ? chapters.find((chapter) => chapter.id === idOf(activeKey)) : undefined;
  const activeSceneChapter = activeKey && !isChapterKey(activeKey) ? chapterOfScene(chapters, idOf(activeKey)) : undefined;
  const activeScene = activeSceneChapter?.scenes.find((scene) => scene.id === idOf(activeKey || ""));

  // ---------- Render ----------
  const running = generation.state.status === "running";
  const allCollapsed = project.chapters.length > 0 && project.chapters.every((chapter) => collapsed.has(chapter.id));
  const planned = plannedWords(project.chapters);
  const proposeChapter = project.chapters.find((chapter) => chapter.id === proposeFor) || null;

  const header = (
    <PageHeader
      eyebrow={tr("Construire", "Build", "Структура")}
      title={tr("Plan", "Outline", "План")}
      subtitle={tr(
        "La structure du livre : les chapitres, et dans chacun les scènes à écrire. Glissez pour réorganiser.",
        "The structure of the book: chapters, and in each one the scenes to write. Drag to reorganise.",
        "Структура книги: главы, а в них — сцены. Перетаскивайте, чтобы менять порядок.",
      )}
      actions={project.chapters.length > 0 ? (
        <>
          <Link href={`${base}/draft`} className="btn btn-secondary">
            <Wand2 size={15} aria-hidden="true" />
            {tr("Rédiger avec l’IA…", "Draft with AI…", "Написать с ИИ…")}
          </Link>
          <AIButton onClick={() => setGenerateOpen(true)} disabled={running}>{tr("Générer le plan avec l’IA", "Generate the outline with AI", "Создать план с ИИ")}</AIButton>
        </>
      ) : undefined}
    />
  );

  return (
    <PlanContext.Provider value={actions}>
      <div className="page page-wide">
        {header}

        <GenerationBanner generation={generation} />

        {project.chapters.length === 0 ? (
          generation.state.status === "running" ? null : (
            <div className="card">
              <EmptyState
                icon={<ListTree size={26} />}
                title={tr("Le plan de votre roman", "The outline of your novel", "План вашего романа")}
                description={tr(
                  "Découpez l’histoire en chapitres, puis en scènes : vous saurez toujours quoi écrire ensuite, et l’assistant connaîtra la route. L’IA peut proposer un plan complet à partir de votre brief.",
                  "Break the story into chapters, then scenes: you will always know what to write next, and the assistant will know the road. The AI can propose a complete outline from your brief.",
                  "Разбейте историю на главы и сцены — вы всегда будете знать, что писать дальше. ИИ может предложить полный план по вашему замыслу.",
                )}
                actions={(
                  <>
                    <AIButton variant="solid" onClick={() => setGenerateOpen(true)}>{tr("Générer le plan avec l’IA", "Generate the outline with AI", "Создать план с ИИ")}</AIButton>
                    <button type="button" className="btn btn-secondary" onClick={addChapter}>
                      <Plus size={15} aria-hidden="true" />
                      {tr("Ajouter un chapitre", "Add a chapter", "Добавить главу")}
                    </button>
                  </>
                )}
              />
            </div>
          )
        ) : (
          <>
            <div className={styles.toolbar}>
              <dl className={styles.summary}>
                <div><dt>{tr("Chapitres", "Chapters", "Главы")}</dt><dd className="tabular">{stats.chapters}</dd></div>
                <div><dt>{tr("Scènes", "Scenes", "Сцены")}</dt><dd className="tabular">{stats.writtenScenes}<span className="faint"> / {stats.scenes} {tr("écrites", "written", "написано")}</span></dd></div>
                <div>
                  <dt>{tr("Rédigé", "Written", "Написано")}</dt>
                  <dd className="tabular">{formatNumber(stats.words, locale)}<span className="faint"> / {formatNumber(stats.targetWords || planned, locale)} {tr("mots", "words", "слов")}</span></dd>
                </div>
                {planned > 0 && <div><dt>{tr("Prévu au plan", "Planned in outline", "По плану")}</dt><dd className="tabular">{formatNumber(planned, locale)}<span className="faint"> {tr("mots", "words", "слов")}</span></dd></div>}
              </dl>
              <div className={styles.toolbarActions}>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setCollapsed(allCollapsed ? new Set() : new Set(project.chapters.map((chapter) => chapter.id)))}>
                  {allCollapsed ? <ChevronsUpDown size={15} aria-hidden="true" /> : <ChevronsDownUp size={15} aria-hidden="true" />}
                  {allCollapsed ? tr("Tout déplier", "Expand all", "Развернуть всё") : tr("Tout replier", "Collapse all", "Свернуть всё")}
                </button>
                <Segmented
                  size="sm"
                  label={tr("Densité", "Density", "Плотность")}
                  value={density}
                  onChange={setDensity}
                  options={[
                    { value: "structure", label: tr("Structure", "Structure", "Структура") },
                    { value: "detail", label: tr("Détail", "Detail", "Детали") },
                  ]}
                />
              </div>
            </div>

            <DndContext sensors={sensors} collisionDetection={collision} onDragStart={onDragStart} onDragOver={onDragOver} onDragEnd={onDragEnd} onDragCancel={onDragCancel}>
              <SortableContext items={chapterKeys} strategy={verticalListSortingStrategy}>
                <ol className={`${styles.chapters} ${density === "detail" ? styles.chaptersDetail : ""}`} aria-label={tr("Chapitres", "Chapters", "Главы")}>
                  {chapters.map((chapter) => <ChapterItem key={chapter.id} chapter={chapter} />)}
                </ol>
              </SortableContext>
              <DragOverlay dropAnimation={DROP_ANIMATION}>
                {activeChapter ? (
                  <div className={`${styles.dragPreview} ${styles.dragPreviewChapter}`}>
                    <GripVertical size={16} aria-hidden="true" />
                    <span className="tabular faint">{activeChapter.number}</span>
                    <strong className="truncate">{activeChapter.title || tr(`Chapitre ${activeChapter.number}`, `Chapter ${activeChapter.number}`, `Глава ${activeChapter.number}`)}</strong>
                    <span className="caption">{tr(`${activeChapter.scenes.length} scène${activeChapter.scenes.length > 1 ? "s" : ""}`, `${activeChapter.scenes.length} ${activeChapter.scenes.length === 1 ? "scene" : "scenes"}`, `сцен: ${activeChapter.scenes.length}`)}</span>
                  </div>
                ) : activeScene ? (
                  <div className={styles.dragPreview}>
                    <GripVertical size={15} aria-hidden="true" />
                    <span className="truncate">{activeScene.title || tr("Scène sans titre", "Untitled scene", "Сцена без названия")}</span>
                    <SceneState scene={activeScene} />
                  </div>
                ) : null}
              </DragOverlay>
            </DndContext>

            <button type="button" className={styles.addChapter} onClick={addChapter}>
              <Plus size={16} aria-hidden="true" />
              {tr("Ajouter un chapitre", "Add a chapter", "Добавить главу")}
            </button>
          </>
        )}
      </div>

      <GenerateOutlineDialog open={generateOpen} onClose={() => setGenerateOpen(false)} onStart={generation.start} />
      <ProposeScenesDialog chapter={proposeChapter} onClose={() => setProposeFor(null)} />
      <MoveSceneDialog chapters={project.chapters} sceneId={moveSceneId} onMove={moveSceneTo} onClose={() => setMoveSceneId(null)} />
    </PlanContext.Provider>
  );
}
