"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, CheckCircle2, Circle, LoaderCircle, Pause, Play, RefreshCw, Sparkles } from "lucide-react";
import { useLocale } from "@/components/Providers";
import { ProjectTabs } from "@/components/ProjectTabs";
import { getProject, saveProject } from "@/lib/storage";
import type { BookProject, Chapter, Scene } from "@/lib/types";

type Target = { chapterId: string; sceneId: string };

export default function GenerationPage() {
  const params = useParams<{ id: string }>();
  const { locale } = useLocale();
  const [project, setProject] = useState<BookProject | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [running, setRunning] = useState(false);
  const [paused, setPaused] = useState(false);
  const [active, setActive] = useState<Target | null>(null);
  const [error, setError] = useState("");
  const [progressLabel, setProgressLabel] = useState("");
  const stopRef = useRef(false);
  const busyRef = useRef(false);
  const tr = (fr: string, en: string, ru: string) => locale === "fr" ? fr : locale === "ru" ? ru : en;

  useEffect(() => { getProject(params.id).then((value) => setProject(value ?? null)).finally(() => setLoaded(true)); }, [params.id]);

  const allScenes = useMemo(() => (project?.chapters || []).flatMap((chapter) => chapter.scenes.map((scene) => ({ chapter, scene }))), [project]);
  const written = allScenes.filter(({ scene }) => Boolean(scene.text?.trim())).length;
  const total = allScenes.length;
  const words = allScenes.reduce((sum, { scene }) => sum + (scene.text?.trim() ? scene.text.trim().split(/\s+/).length : 0), 0);
  const progress = total ? Math.round((written / total) * 100) : 0;

  async function persist(next: BookProject) {
    const sceneText = (next.chapters || []).flatMap((chapter) => chapter.scenes || []).map((scene) => scene.text || "").join(" ");
    const wordCount = [next.manuscript || "", sceneText].join(" ").trim().split(/\s+/).filter(Boolean).length;
    const updated = { ...next, wordCount, updatedAt: new Date().toISOString(), status: "writing" as const };
    await saveProject(updated);
    setProject(updated);
    return updated;
  }

  function requestPause() {
    stopRef.current = true;
    setPaused(true);
  }

  async function run(targetChapterId?: string) {
    if (!project || busyRef.current) return;
    busyRef.current = true;
    stopRef.current = false;
    setPaused(false);
    setRunning(true);
    setError("");
    let working = project;
    try {
      const queue = working.chapters
        .filter((chapter) => !targetChapterId || chapter.id === targetChapterId)
        .flatMap((chapter) => chapter.scenes.map((scene) => ({ chapterId: chapter.id, sceneId: scene.id })));

      for (let index = 0; index < queue.length; index += 1) {
        if (stopRef.current) break;
        const target = queue[index];
        const chapter = working.chapters.find((item) => item.id === target.chapterId);
        const scene = chapter?.scenes.find((item) => item.id === target.sceneId);
        if (!chapter || !scene || scene.text?.trim()) continue;

        setActive(target);
        setProgressLabel(`${tr("Scène", "Scene", "Сцена")} ${index + 1} / ${queue.length} · ${chapter.title} — ${scene.title}`);
        const previousText = [
          working.manuscript || "",
          ...working.chapters.filter((item) => item.number <= chapter.number).flatMap((item) => item.scenes.filter((s) => s.text?.trim()).map((s) => s.text)),
        ].filter(Boolean).join("\n\n").slice(-10000);

        const response = await fetch("/api/ai/write-scene", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ project: working, chapter, scene, previousText }),
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "SCENE_GENERATION_ERROR");
        const generatedText = String(data.text || "").trim();
        if (!generatedText) throw new Error("EMPTY_SCENE_RESPONSE");

        working = {
          ...working,
          chapters: working.chapters.map((item) => item.id !== chapter.id ? item : {
            ...item,
            status: "draft" as const,
            scenes: item.scenes.map((s) => s.id !== scene.id ? s : {
              ...s, text: generatedText, status: "draft" as const,
              wordCount: generatedText.split(/\s+/).filter(Boolean).length,
            }),
          }),
        };
        await persist(working);
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : "SCENE_GENERATION_ERROR";
      setError(message === "GEMINI_API_KEY_MISSING"
        ? tr("Ajoutez GEMINI_API_KEY dans .env.local.", "Add GEMINI_API_KEY to .env.local.", "Добавьте GEMINI_API_KEY в .env.local.")
        : message);
    } finally {
      setActive(null);
      setRunning(false);
      setProgressLabel("");
      busyRef.current = false;
      if (!stopRef.current) setPaused(false);
    }
  }

  if (!loaded) return <div className="empty-state"><div className="loading-pulse" /></div>;
  if (!project) return <div className="empty-state"><h3>{tr("Projet introuvable", "Project not found", "Проект не найден")}</h3><Link href="/" className="button button-primary">{tr("Bibliothèque", "Library", "Библиотека")}</Link></div>;

  return (
    <div className="project-page">
      <div className="page-topline"><Link href="/" className="back-link"><ArrowLeft size={15} /> {tr("Bibliothèque", "Library", "Библиотека")}</Link><span className="eyebrow">{project.title}</span></div>
      <ProjectTabs projectId={project.id} />
      <div className="project-page-heading">
        <div><div className="eyebrow">{tr("MOTEUR DE RÉDACTION", "WRITING ENGINE", "ДВИЖОК НАПИСАНИЯ")}</div><h1>{tr("Générer le roman", "Generate the novel", "Создание романа")}</h1><p>{tr("Rédigez scène par scène. Chaque résultat est sauvegardé avant de passer au suivant.", "Write scene by scene. Every result is saved before moving to the next one.", "Пишите сцену за сценой. Каждый результат сохраняется перед переходом к следующему.")}</p></div>
      </div>

      <section className="generation-overview">
        <div className="generation-overview-top"><div><span>{tr("Progression du manuscrit", "Manuscript progress", "Прогресс рукописи")}</span><strong>{progress}%</strong></div><div className="generation-overview-meta">{written} / {total} {tr("scènes rédigées", "scenes written", "сцен написано")} · {words.toLocaleString()} {tr("mots", "words", "слов")}</div></div>
        <div className="progress-track"><div style={{ width: `${progress}%` }} /></div>
        <div className="generation-controls">
          {!running ? <button className="button button-ai" onClick={() => run()} disabled={!total || written === total}><Play size={15} />{tr("Générer / reprendre tout le roman", "Generate / resume entire novel", "Создать / продолжить весь роман")}</button> : <button className="button button-secondary" onClick={requestPause}><Pause size={15} />{tr("Mettre en pause", "Pause generation", "Приостановить")}</button>}
          <span>{tr("Les scènes déjà rédigées sont ignorées lors de la reprise.", "Already written scenes are skipped when resuming.", "При возобновлении уже написанные сцены пропускаются.")}</span>
        </div>
      </section>

      {running && <div className="generation-progress"><LoaderCircle size={15} className="spin" />{progressLabel}<span>{tr("Sauvegarde automatique après chaque scène", "Automatically saved after each scene", "Автосохранение после каждой сцены")}</span></div>}
      {paused && <div className="message message-success"><CheckCircle2 size={16} />{tr("Génération mise en pause. Les scènes terminées sont conservées.", "Generation paused. Completed scenes are saved.", "Генерация приостановлена. Завершённые сцены сохранены.")}</div>}
      {error && <div className="message message-error">{error}</div>}

      <div className="generation-chapters">
        {(project.chapters || []).map((chapter) => {
          const chapterWritten = chapter.scenes.filter((scene) => Boolean(scene.text?.trim())).length;
          const chapterTotal = chapter.scenes.length;
          const chapterDone = chapterTotal > 0 && chapterWritten === chapterTotal;
          return <article className="generation-chapter" key={chapter.id}>
            <div className="generation-chapter-heading"><div><span>{tr("CHAPITRE", "CHAPTER", "ГЛАВА")} {String(chapter.number).padStart(2, "0")}</span><h2>{chapter.title}</h2><p>{chapter.summary}</p></div><div className="generation-chapter-side"><strong>{chapterWritten}/{chapterTotal}</strong>{chapterDone ? <CheckCircle2 size={17} /> : <Circle size={17} />}</div></div>
            <div className="generation-scene-list">
              {chapter.scenes.map((scene) => {
                const isActive = active?.sceneId === scene.id;
                const done = Boolean(scene.text?.trim());
                return <div className="generation-scene" key={scene.id}><div className="generation-scene-icon">{isActive ? <LoaderCircle size={16} className="spin" /> : done ? <CheckCircle2 size={16} /> : <Circle size={16} />}</div><div className="generation-scene-copy"><strong>{scene.title}</strong><span>{scene.summary}</span>{done && <small>{scene.wordCount.toLocaleString()} {tr("mots", "words", "слов")}</small>}</div></div>;
              })}
            </div>
            <div className="generation-chapter-footer"><span>{tr("Rédaction sauvegardée scène par scène", "Saved scene by scene", "Сохранение каждой сцены")}</span><button className="button button-secondary" disabled={running || chapterDone || !chapterTotal} onClick={() => run(chapter.id)}><Sparkles size={14} />{tr("Générer ce chapitre", "Generate this chapter", "Создать эту главу")}</button></div>
          </article>;
        })}
      </div>
      {!total && <div className="empty-state"><h3>{tr("Aucune scène à rédiger", "No scenes to write", "Нет сцен для написания")}</h3><p>{tr("Commencez par créer un plan dans l'onglet Plan du roman.", "Create an outline in the Story plan tab first.", "Сначала создайте план во вкладке «План романа».")}</p><Link className="button button-primary" href={`/projects/${project.id}/planning`}>{tr("Ouvrir le plan", "Open story plan", "Открыть план")}</Link></div>}
    </div>
  );
}
