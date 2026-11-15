"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, ChevronDown, ChevronRight, LoaderCircle, Lock, Plus, RefreshCw, Save, Sparkles, Trash2, Unlock } from "lucide-react";
import { useLocale } from "@/components/Providers";
import { ProjectTabs } from "@/components/ProjectTabs";
import { getProject, saveProject } from "@/lib/storage";
import type { BookProject, Chapter, Scene } from "@/lib/types";

function chapterHasProtectedWork(chapter: Chapter): boolean {
  return chapter.status === "approved" || (chapter.scenes || []).some((scene) => Boolean(
    scene.text?.trim()
    || scene.status === "approved"
    || scene.annotations?.length
    || scene.revisionHistory?.length,
  ));
}

function chapterIsProtected(chapter: Chapter): boolean {
  return Boolean(chapter.locked || chapterHasProtectedWork(chapter));
}

export default function PlanningPage() {
  const params = useParams<{ id: string }>();
  const { locale } = useLocale();
  const [project, setProject] = useState<BookProject | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [progress, setProgress] = useState("");
  const [error, setError] = useState("");
  const [expanded, setExpanded] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [busyField, setBusyField] = useState<string | null>(null);
  const tr = (fr: string, en: string, ru: string) => locale === "fr" ? fr : locale === "ru" ? ru : en;

  useEffect(() => {
    getProject(params.id).then((value) => setProject(value ?? null)).finally(() => setLoaded(true));
  }, [params.id]);

  async function persist(next: BookProject) {
    const updated = { ...next, updatedAt: new Date().toISOString() };
    setProject(updated);
    await saveProject(updated);
    setDirty(false);
  }

  async function toggleChapterLock(chapterId: string) {
    if (!project || generating) return;
    const target = project.chapters.find((chapter) => chapter.id === chapterId);
    if (!target) return;
    const next = {
      ...project,
      chapters: project.chapters.map((chapter) => chapter.id === chapterId
        ? { ...chapter, locked: !chapter.locked }
        : chapter),
    };
    try {
      await persist(next);
      setError("");
    } catch {
      setError(tr(
        "Impossible d'enregistrer le verrouillage du chapitre.",
        "Could not save the chapter lock.",
        "Не удалось сохранить блокировку главы.",
      ));
    }
  }

  async function generateOutline() {
    if (!project || generating) return;

    const configuredTotal = Math.max(1, Number.parseInt(project.targetChapters || "30", 10) || 30);
    // Keep manually locked chapters, chapters containing manuscript text or
    // annotations, and chapters beyond the configured target. The last two
    // cases are protected automatically to prevent accidental data loss.
    const preservedChapters = (project.chapters || []).filter((chapter) =>
      chapterIsProtected(chapter) || chapter.number > configuredTotal,
    );
    const total = Math.max(configuredTotal, ...preservedChapters.map((chapter) => chapter.number));
    const byNumber = new Map<number, Chapter>();
    for (const chapter of preservedChapters) byNumber.set(chapter.number, chapter);

    const numbersToGenerate = Array.from({ length: total }, (_, index) => index + 1)
      .filter((number) => !byNumber.has(number));
    const replaceableCount = (project.chapters || []).filter((chapter) => !preservedChapters.includes(chapter)).length;

    if (!numbersToGenerate.length) {
      setError(tr(
        "Tous les numéros demandés sont déjà occupés par des chapitres protégés. Augmente le nombre cible ou déverrouille un chapitre vide à régénérer.",
        "All requested chapter numbers are already occupied by protected chapters. Increase the target count or unlock an empty chapter to regenerate.",
        "Все запрошенные номера уже заняты защищёнными главами. Увеличьте целевое число глав или разблокируйте пустую главу.",
      ));
      return;
    }

    if (project.chapters?.length && !window.confirm(tr(
      `Les ${preservedChapters.length} chapitre(s) verrouillé(s), approuvé(s) ou contenant du texte/des annotations seront conservés. Les ${replaceableCount} autre(s) chapitre(s) seront remplacés, et les numéros manquants seront générés. Continuer ?`,
      `${preservedChapters.length} locked, approved, or text/annotation-containing chapters will be kept. The ${replaceableCount} other chapter(s) will be replaced, and missing chapter numbers will be generated. Continue?`,
      `Главы с блокировкой, утверждённые главы, главы с текстом или заметками (${preservedChapters.length}) будут сохранены. Остальные главы (${replaceableCount}) будут заменены, а пропущенные номера — созданы. Продолжить?`,
    ))) return;

    setGenerating(true);
    setError("");
    const newlyGeneratedIds: string[] = [];
    try {
      let cursor = 0;
      while (cursor < numbersToGenerate.length) {
        const start = numbersToGenerate[cursor];
        let count = 1;
        while (
          count < 8
          && cursor + count < numbersToGenerate.length
          && numbersToGenerate[cursor + count] === start + count
        ) count += 1;

        const end = start + count - 1;
        const orderedBeforeRequest = [...byNumber.values()].sort((a, b) => a.number - b.number);
        setProgress(`${tr("Création du plan", "Outline generation", "Создание плана")} ${start}–${end} / ${total}`);

        const response = await fetch("/api/ai/generate-outline", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            project: { ...project, chapters: orderedBeforeRequest },
            locale,
            startNumber: start,
            count,
            previousOutline: orderedBeforeRequest
              .filter((chapter) => chapter.number < start)
              .map((chapter) => ({ number: chapter.number, title: chapter.title, summary: chapter.summary })),
            protectedOutline: preservedChapters.map((chapter) => ({
              number: chapter.number,
              title: chapter.title,
              summary: chapter.summary,
              objective: chapter.objective,
              turningPoint: chapter.turningPoint,
            })),
          }),
        });

        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "OUTLINE_ERROR");
        if (!Array.isArray(data.chapters) || data.chapters.length !== count) {
          throw new Error("AI_OUTLINE_INVALID_COUNT");
        }

        const expectedNumbers = new Set(Array.from({ length: count }, (_, index) => start + index));
        const returnedNumbers = new Set<number>();
        const generated = (data.chapters as Array<Omit<Chapter, "id" | "status" | "scenes" | "locked"> & {
          scenes: Array<Omit<Scene, "id" | "text" | "status" | "wordCount">>;
        }>).map((chapter) => {
          if (!Number.isInteger(chapter.number) || !expectedNumbers.has(chapter.number) || returnedNumbers.has(chapter.number)) {
            throw new Error("AI_OUTLINE_INVALID_NUMBERS");
          }
          returnedNumbers.add(chapter.number);
          return {
            ...chapter,
            id: crypto.randomUUID(),
            locked: false,
            status: "planned" as const,
            scenes: (chapter.scenes || []).map((scene) => ({
              ...scene,
              id: crypto.randomUUID(),
              text: "",
              status: "planned" as const,
              wordCount: 0,
            })),
          } satisfies Chapter;
        });
        if (returnedNumbers.size !== count) throw new Error("AI_OUTLINE_INVALID_NUMBERS");

        for (const chapter of generated) {
          byNumber.set(chapter.number, chapter);
          newlyGeneratedIds.push(chapter.id);
        }

        // Save every batch with all protected chapters still present. If a
        // later AI request fails, already completed chapters remain available.
        const updated = {
          ...project,
          chapters: [...byNumber.values()].sort((a, b) => a.number - b.number),
          status: "planning" as const,
          updatedAt: new Date().toISOString(),
        };
        await saveProject(updated);
        setProject(updated);
        cursor += count;
      }

      setExpanded(newlyGeneratedIds[0] || preservedChapters[0]?.id || null);
      setDirty(false);
      if (preservedChapters.length) {
        setError("");
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : "OUTLINE_ERROR";
      setError(message === "GEMINI_API_KEY_MISSING"
        ? tr("Ajoutez GEMINI_API_KEY dans .env.local.", "Add GEMINI_API_KEY in .env.local.", "Добавьте GEMINI_API_KEY в .env.local.")
        : message === "AI_INVALID_JSON_AFTER_REPAIR"
          ? tr(
            "L'IA a renvoyé un plan dans un format illisible, même après une tentative de correction. Aucun chapitre existant n'a été supprimé. Tu peux relancer la génération.",
            "The AI returned an unreadable outline format, even after a repair attempt. No existing chapter was deleted. You can try generating again.",
            "ИИ вернул нечитаемый формат плана даже после попытки исправления. Существующие главы не удалены. Вы можете повторить генерацию.",
          )
          : message);
    } finally {
      setGenerating(false);
      setProgress("");
    }
  }

  function updateChapter(id: string, key: keyof Chapter, value: string | number) {
    if (!project) return;
    setProject({ ...project, chapters: project.chapters.map((c) => c.id === id ? { ...c, [key]: value } : c) });
    setDirty(true);
  }

  async function suggestNarrativeField(entity: "chapter" | "scene", chapter: Chapter, fieldKey: string, fieldLabel: string, scene?: Scene) {
    if (!project) return;
    const requestKey = `${entity}:${chapter.id}:${scene?.id || "chapter"}:${fieldKey}`;
    setBusyField(requestKey); setError("");
    try {
      const response = await fetch("/api/ai/suggest-narrative-field", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ entity, fieldKey, fieldLabel, project, chapter, scene, locale }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "AI_ERROR");
      if (entity === "chapter" && fieldKey === "wordTarget") {
        const suggestedTarget = Number(data.value);
        if (!Number.isFinite(suggestedTarget) || suggestedTarget < 0) throw new Error("AI_INVALID_NUMBER");
        updateChapter(chapter.id, "wordTarget", Math.round(suggestedTarget));
      } else if (entity === "chapter") updateChapter(chapter.id, fieldKey as keyof Chapter, String(data.value));
      else if (scene) updateScene(chapter.id, scene.id, fieldKey as keyof Scene, String(data.value));
    } catch (err) {
      const message = err instanceof Error ? err.message : "AI_ERROR";
      setError(message === "GEMINI_API_KEY_MISSING" ? tr("Ajoutez GEMINI_API_KEY dans .env.local.", "Add GEMINI_API_KEY to .env.local.", "Добавьте GEMINI_API_KEY в .env.local.") : message);
    } finally { setBusyField(null); }
  }

  function fieldAIButton(requestKey: string, onClick: () => void) {
    return <button type="button" className="field-ai-button" disabled={generating || busyField !== null} onClick={onClick}>{busyField === requestKey ? <LoaderCircle size={12} className="spin" /> : <Sparkles size={12} />}{tr("Proposer avec l'IA", "Suggest with AI", "Предложить с ИИ")}</button>;
  }

  function chapterField(chapter: Chapter, key: "title" | "wordTarget" | "summary" | "objective" | "turningPoint", label: string, multiline = false) {
    const requestKey = `chapter:${chapter.id}:chapter:${key}`;
    return <div className={`form-field ${multiline ? "field-full" : ""}`} key={key}><div className="field-heading"><label htmlFor={`chapter-${chapter.id}-${key}`}>{label}</label>{fieldAIButton(requestKey, () => suggestNarrativeField("chapter", chapter, key, label))}</div>{multiline ? <textarea id={`chapter-${chapter.id}-${key}`} rows={key === "summary" ? 3 : 2} value={String(chapter[key] ?? "")} onChange={(e) => updateChapter(chapter.id, key, e.target.value)} /> : <input id={`chapter-${chapter.id}-${key}`} type={key === "wordTarget" ? "number" : "text"} min={key === "wordTarget" ? 0 : undefined} value={String(chapter[key] ?? "")} onChange={(e) => updateChapter(chapter.id, key, key === "wordTarget" ? Number(e.target.value) : e.target.value)} />}</div>;
  }

  function sceneField(chapter: Chapter, scene: Scene, key: "title" | "objective" | "summary", label: string, multiline = false) {
    const requestKey = `scene:${chapter.id}:${scene.id}:${key}`;
    return <div className={`form-field ${multiline ? "field-full" : ""}`} key={key}><div className="field-heading"><label htmlFor={`scene-${scene.id}-${key}`}>{label}</label>{fieldAIButton(requestKey, () => suggestNarrativeField("scene", chapter, key, label, scene))}</div>{multiline ? <textarea id={`scene-${scene.id}-${key}`} rows={2} value={scene[key]} onChange={(e) => updateScene(chapter.id, scene.id, key, e.target.value)} /> : <input id={`scene-${scene.id}-${key}`} value={scene[key]} onChange={(e) => updateScene(chapter.id, scene.id, key, e.target.value)} />}</div>;
  }

  function addChapter() {
    if (!project) return;
    const number = project.chapters.length + 1;
    const chapter: Chapter = { id: crypto.randomUUID(), number, title: tr(`Chapitre ${number}`, `Chapter ${number}`, `Глава ${number}`), summary: "", objective: "", turningPoint: "", wordTarget: 2500, status: "planned", scenes: [] };
    const next = { ...project, chapters: [...project.chapters, chapter], status: "planning" as const };
    setProject(next); setExpanded(chapter.id); setDirty(true);
  }

  function addScene(chapterId: string) {
    if (!project) return;
    const scene: Scene = { id: crypto.randomUUID(), title: tr("Nouvelle scène", "New scene", "Новая сцена"), summary: "", objective: "", text: "", status: "planned", wordCount: 0 };
    const chapters = project.chapters.map((chapter) => chapter.id === chapterId ? { ...chapter, scenes: [...chapter.scenes, scene] } : chapter);
    setProject({ ...project, chapters }); setDirty(true);
  }

  function updateScene(chapterId: string, sceneId: string, key: keyof Scene, value: string | number) {
    if (!project) return;
    const chapters = project.chapters.map((chapter) => chapter.id !== chapterId ? chapter : {
      ...chapter,
      scenes: chapter.scenes.map((scene) => scene.id === sceneId ? { ...scene, [key]: value } : scene),
    });
    setProject({ ...project, chapters }); setDirty(true);
  }

  function deleteScene(chapterId: string, sceneId: string) {
    if (!project) return;
    const chapters = project.chapters.map((chapter) => chapter.id === chapterId ? { ...chapter, scenes: chapter.scenes.filter((scene) => scene.id !== sceneId) } : chapter);
    setProject({ ...project, chapters }); setDirty(true);
  }

  function deleteChapter(id: string) {
    if (!project || !window.confirm(tr("Supprimer ce chapitre et son plan de scènes ?", "Delete this chapter and its scene plan?", "Удалить эту главу и план сцен?"))) return;
    const chapters = project.chapters.filter((c) => c.id !== id).map((c, i) => ({ ...c, number: i + 1 }));
    setProject({ ...project, chapters }); setDirty(true);
  }

  function moveChapter(id: string, direction: -1 | 1) {
    if (!project) return;
    const chapters = [...project.chapters];
    const index = chapters.findIndex((c) => c.id === id);
    const nextIndex = index + direction;
    if (index < 0 || nextIndex < 0 || nextIndex >= chapters.length) return;
    [chapters[index], chapters[nextIndex]] = [chapters[nextIndex], chapters[index]];
    const renumbered = chapters.map((c, i) => ({ ...c, number: i + 1 }));
    setProject({ ...project, chapters: renumbered }); setDirty(true);
  }

  if (!loaded) return <div className="empty-state"><div className="loading-pulse" /></div>;
  if (!project) return <div className="empty-state"><h3>{tr("Projet introuvable", "Project not found", "Проект не найден")}</h3><Link href="/" className="button button-primary">{tr("Bibliothèque", "Library", "Библиотека")}</Link></div>;

  const totalWords = Number.parseInt(project.targetWords || "80000", 10) || 80000;

  return (
    <div className="project-page">
      <div className="page-topline"><Link href="/" className="back-link"><ArrowLeft size={15} /> {tr("Bibliothèque", "Library", "Библиотека")}</Link><span className="eyebrow">{project.title}</span></div>
      <ProjectTabs projectId={project.id} />
      <div className="project-page-heading">
        <div><div className="eyebrow">{tr("ARCHITECTURE NARRATIVE", "STORY ARCHITECTURE", "АРХИТЕКТУРА ИСТОРИИ")}</div><h1>{tr("Plan du roman", "Story plan", "План романа")}</h1><p>{tr("Organisez les chapitres et les scènes avant la rédaction. Le plan reste indépendant du manuscrit.", "Organize chapters and scenes before drafting. The outline stays independent from the manuscript.", "Организуйте главы и сцены до написания. План не изменяет рукопись.")}</p>
          <div className="plan-lock-guidance"><Lock size={13} /><span>{tr("Verrouille les chapitres que tu veux conserver. Les chapitres approuvés, contenant du texte, des annotations ou un historique de révision sont protégés automatiquement.", "Lock the chapters you want to keep. Approved chapters and chapters containing text, annotations or revision history are protected automatically.", "Заблокируйте главы, которые хотите сохранить. Утверждённые главы и главы с текстом, заметками или историей правок защищаются автоматически.")}</span></div>
        </div>
        <div className="plan-actions">
          <button className="button button-secondary" onClick={addChapter}><Plus size={15} /> {tr("Ajouter un chapitre", "Add chapter", "Добавить главу")}</button>
          <button className="button button-ai" onClick={generateOutline} disabled={generating}>{generating ? <LoaderCircle size={15} className="spin" /> : <Sparkles size={15} />}{generating ? tr("Génération du plan…", "Generating outline…", "Создание плана…") : tr("Générer / compléter le plan avec l'IA", "Generate / complete outline with AI", "Создать / дополнить план с ИИ")}</button>
        </div>
      </div>
      <div className="plan-summary-grid">
        <div><span>{tr("Chapitres", "Chapters", "Главы")}</span><strong>{project.chapters?.length || 0} / {project.targetChapters}</strong></div>
        <div><span>{tr("Objectif du livre", "Book target", "Объём книги")}</span><strong>{totalWords.toLocaleString()} {tr("mots", "words", "слов")}</strong></div>
        <div><span>{tr("Mots cibles / chapitre", "Target words / chapter", "Слов на главу")}</span><strong>{Math.round(totalWords / Math.max(1, Number.parseInt(project.targetChapters || "30", 10) || 30)).toLocaleString()}</strong></div>
      </div>
      {progress && <div className="generation-progress"><LoaderCircle className="spin" size={15} /> {progress}<span>{tr("Chaque lot est sauvegardé automatiquement.", "Each batch is saved automatically.", "Каждый пакет сохраняется автоматически.")}</span></div>}
      {error && <div className="message message-error">{error}</div>}
      <div className="chapter-list">
        {!project.chapters?.length ? (
          <div className="empty-state"><div className="empty-icon"><Sparkles size={24} /></div><h3>{tr("Votre histoire attend sa structure.", "Your story is waiting for its structure.", "Ваша история ждёт своей структуры.")}</h3><p>{tr("Laissez l'IA proposer un plan complet à partir de votre pitch, ou créez vos chapitres manuellement.", "Let AI propose a complete outline from your pitch, or create chapters manually.", "Попросите ИИ создать план по вашему замыслу или добавляйте главы вручную.")}</p></div>
        ) : project.chapters.map((chapter) => (
          <article className={`chapter-card ${expanded === chapter.id ? "expanded" : ""}`} key={chapter.id}>
            <div className="chapter-card-head">
              <button className="chapter-expand" onClick={() => setExpanded(expanded === chapter.id ? null : chapter.id)}>{expanded === chapter.id ? <ChevronDown size={17} /> : <ChevronRight size={17} />}</button>
              <div className="chapter-number">{String(chapter.number).padStart(2, "0")}</div>
              <div className="chapter-card-title">
                <div className="chapter-card-title-row">
                  <strong>{chapter.title || tr("Chapitre sans titre", "Untitled chapter", "Глава без названия")}</strong>
                  {chapter.locked
                    ? <small className="chapter-protection-badge"><Lock size={10} />{tr("Verrouillé", "Locked", "Заблокировано")}</small>
                    : chapterHasProtectedWork(chapter)
                      ? <small className="chapter-protection-badge automatic"><Lock size={10} />{tr("Protégé automatiquement", "Auto-protected", "Защищено автоматически")}</small>
                      : null}
                </div>
                <span>{chapter.scenes?.length || 0} {tr("scènes", "scenes", "сцен")} · {chapter.wordTarget.toLocaleString()} {tr("mots", "words", "слов")}</span>
              </div>
              <div className="chapter-card-actions">
                <button
                  type="button"
                  className={chapter.locked ? "chapter-lock-button is-locked" : "chapter-lock-button"}
                  title={chapter.locked
                    ? tr("Déverrouiller ce chapitre", "Unlock this chapter", "Разблокировать главу")
                    : chapterHasProtectedWork(chapter)
                      ? tr("Verrouiller durablement ce chapitre (déjà protégé par son contenu)", "Keep this chapter locked (it is already protected by its content)", "Закрепить блокировку главы (её содержимое уже защищено)")
                      : tr("Verrouiller ce chapitre", "Lock this chapter", "Заблокировать главу")}
                  aria-label={chapter.locked
                    ? tr(`Déverrouiller le chapitre ${chapter.number}`, `Unlock chapter ${chapter.number}`, `Разблокировать главу ${chapter.number}`)
                    : tr(`Verrouiller le chapitre ${chapter.number}`, `Lock chapter ${chapter.number}`, `Заблокировать главу ${chapter.number}`)}
                  onClick={() => void toggleChapterLock(chapter.id)}
                  disabled={generating}
                >
                  {chapter.locked ? <Lock size={14} /> : <Unlock size={14} />}
                </button>
                <button title={tr("Monter", "Move up", "Вверх")} onClick={() => moveChapter(chapter.id, -1)} disabled={generating}>↑</button>
                <button title={tr("Descendre", "Move down", "Вниз")} onClick={() => moveChapter(chapter.id, 1)} disabled={generating}>↓</button>
                <button title={tr("Supprimer", "Delete", "Удалить")} onClick={() => deleteChapter(chapter.id)} disabled={generating}><Trash2 size={14} /></button>
              </div>
            </div>
            {expanded === chapter.id && (
              <div className="chapter-editor">
                <div className="form-grid">
                  {chapterField(chapter, "title", tr("Titre", "Title", "Название"))}
                  {chapterField(chapter, "wordTarget", tr("Objectif de mots", "Word target", "Целевой объём"))}
                  {chapterField(chapter, "summary", tr("Résumé du chapitre", "Chapter summary", "Краткое содержание главы"), true)}
                  {chapterField(chapter, "objective", tr("Objectif narratif", "Narrative objective", "Нарративная задача"), true)}
                  {chapterField(chapter, "turningPoint", tr("Point de bascule", "Turning point", "Поворотный момент"), true)}
                </div>
                <div className="scene-outline"><div className="scene-outline-heading"><h4>{tr("Scènes prévues", "Planned scenes", "Запланированные сцены")}</h4><button className="button button-secondary" onClick={() => addScene(chapter.id)}><Plus size={13} />{tr("Ajouter une scène", "Add scene", "Добавить сцену")}</button></div>
                  {(chapter.scenes || []).map((scene, index) => <div className="scene-edit-card" key={scene.id}><div className="scene-edit-top"><span>{String(index + 1).padStart(2, "0")}</span><strong>{scene.title || tr("Scène sans titre", "Untitled scene", "Сцена без названия")}</strong><button title={tr("Supprimer la scène", "Delete scene", "Удалить сцену")} onClick={() => deleteScene(chapter.id, scene.id)}><Trash2 size={13} /></button></div><div className="form-grid">{sceneField(chapter, scene, "title", tr("Titre de scène", "Scene title", "Название сцены"))}{sceneField(chapter, scene, "objective", tr("Objectif", "Objective", "Цель"))}{sceneField(chapter, scene, "summary", tr("Résumé de la scène", "Scene summary", "Краткое содержание сцены"), true)}</div>{scene.text?.trim() && <small className="scene-written-note">{scene.wordCount.toLocaleString()} {tr("mots déjà rédigés", "words already written", "слов уже написано")}</small>}</div>)}
                  {!chapter.scenes.length && <p className="scene-empty-note">{tr("Ajoutez des scènes pour pouvoir lancer la rédaction de ce chapitre.", "Add scenes before generating this chapter.", "Добавьте сцены, прежде чем создавать эту главу.")}</p>}
                </div>
                <div className="chapter-editor-footer"><span>{tr("Les modifications du plan n'altèrent pas le manuscrit.", "Outline edits do not alter the manuscript.", "Изменения плана не затрагивают рукопись.")}</span><button className="button button-secondary" onClick={() => persist(project)}><Save size={14} /> {tr("Enregistrer le plan", "Save outline", "Сохранить план")}</button></div>
              </div>
            )}
          </article>
        ))}
      </div>
      {dirty && <div className="sticky-save"><span>{tr("Modifications non enregistrées", "Unsaved changes", "Есть несохранённые изменения")}</span><button className="button button-primary" onClick={() => persist(project)}><Save size={14} /> {tr("Enregistrer", "Save", "Сохранить")}</button></div>}
    </div>
  );
}
