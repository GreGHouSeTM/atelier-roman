"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, BookOpen, Check, ChevronDown, Eye, LoaderCircle, Save, Sparkles, Type } from "lucide-react";
import { useLocale } from "@/components/Providers";
import { ProjectTabs } from "@/components/ProjectTabs";
import { getProject, saveProject } from "@/lib/storage";
import type { BookProject } from "@/lib/types";

const MANUSCRIPT_KEY = "__manuscript__";

export default function ProjectStudioPage() {
  const params = useParams<{ id: string }>();
  const { locale } = useLocale();
  const [project, setProject] = useState<BookProject | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [view, setView] = useState<"write" | "book">("write");
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(true);
  const [error, setError] = useState("");
  const [instruction, setInstruction] = useState("");
  const [rewriteProposal, setRewriteProposal] = useState<{ start: number; end: number; original: string; text: string; baseText: string; documentId: string } | null>(null);
  const [selectedSceneId, setSelectedSceneId] = useState(MANUSCRIPT_KEY);
  const manuscriptRef = useRef<HTMLTextAreaElement>(null);
  const tr = (fr: string, en: string, ru: string) => locale === "fr" ? fr : locale === "ru" ? ru : en;

  useEffect(() => {
    getProject(params.id).then((value) => {
      if (!value) { setProject(null); return; }
      setProject(value);
      const firstWritten = value.chapters?.flatMap((chapter) => chapter.scenes).find((scene) => scene.text?.trim());
      const firstPlanned = value.chapters?.flatMap((chapter) => chapter.scenes)[0];
      if (firstWritten || firstPlanned) setSelectedSceneId((firstWritten || firstPlanned)!.id);
    }).finally(() => setLoaded(true));
  }, [params.id]);

  const activeChapter = project?.chapters?.find((chapter) => chapter.scenes.some((scene) => scene.id === selectedSceneId));
  const activeScene = activeChapter?.scenes.find((scene) => scene.id === selectedSceneId);
  const currentText = selectedSceneId === MANUSCRIPT_KEY ? (project?.manuscript || "") : (activeScene?.text || "");
  const totalWords = useMemo(() => {
    if (!project) return 0;
    const sceneText = (project.chapters || []).flatMap((chapter) => chapter.scenes).map((scene) => scene.text || "").join(" ");
    return [project.manuscript || "", sceneText].join(" ").trim().split(/\s+/).filter(Boolean).length;
  }, [project]);
  const currentWords = currentText.trim().split(/\s+/).filter(Boolean).length;

  useEffect(() => {
    if (!loaded || saved || !project) return;
    const timer = window.setTimeout(async () => {
      try {
        await saveProject({ ...project, wordCount: totalWords, updatedAt: new Date().toISOString() });
        setSaved(true);
      } catch {
        setError(tr("La sauvegarde automatique a échoué. Cliquez sur Enregistrer.", "Automatic saving failed. Click Save.", "Автосохранение не удалось. Нажмите «Сохранить»."));
      }
    }, 900);
    return () => window.clearTimeout(timer);
  }, [project, saved, loaded, totalWords, locale]);

  function update<K extends keyof BookProject>(key: K, value: BookProject[K]) {
    setProject((current) => current ? { ...current, [key]: value, updatedAt: new Date().toISOString() } : current);
    setSaved(false);
  }

  function updateCurrentText(text: string) {
    if (!project) return;
    setRewriteProposal(null);
    if (selectedSceneId === MANUSCRIPT_KEY) {
      update("manuscript", text);
      return;
    }
    const chapters = project.chapters.map((chapter) => ({
      ...chapter,
      scenes: chapter.scenes.map((scene) => scene.id === selectedSceneId ? {
        ...scene, text, status: text.trim() ? "draft" as const : "planned" as const,
        wordCount: text.trim().split(/\s+/).filter(Boolean).length,
      } : scene),
    }));
    update("chapters", chapters);
  }

  async function save() {
    if (!project) return;
    try {
      await saveProject({ ...project, wordCount: totalWords, status: totalWords > 0 ? "writing" : project.status, updatedAt: new Date().toISOString() });
      setSaved(true); setError("");
    } catch {
      setError(tr("Impossible d'enregistrer le manuscrit localement.", "Could not save the manuscript locally.", "Не удалось сохранить рукопись локально."));
    }
  }

  async function continueWithAI() {
    if (!project) return;
    setBusy(true); setError("");
    try {
      const context = activeChapter
        ? activeChapter.scenes.filter((scene) => scene.id !== selectedSceneId && scene.text).map((scene) => scene.text).join("\n\n")
        : project.manuscript;
      const response = await fetch("/api/ai/continue-text", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ project, excerpt: `${context}\n\n${currentText}`.slice(-12000), instruction: `${activeScene ? `Current scene: ${activeScene.title}. ${activeScene.objective}. ` : ""}${instruction || "Continue naturally for approximately 350 words."}`, locale }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "AI_ERROR");
      updateCurrentText(`${currentText}${currentText ? "\n\n" : ""}${data.text}`);
    } catch (err) {
      const message = err instanceof Error ? err.message : "AI_ERROR";
      setError(message === "GEMINI_API_KEY_MISSING" ? tr("Ajoutez GEMINI_API_KEY dans .env.local.", "Add GEMINI_API_KEY to .env.local.", "Добавьте GEMINI_API_KEY в .env.local.") : message);
    } finally { setBusy(false); }
  }

  async function rewriteSelection() {
    if (!project || view !== "write" || !manuscriptRef.current) return;
    const editor = manuscriptRef.current;
    const start = editor.selectionStart;
    const end = editor.selectionEnd;
    if (end <= start) {
      setError(tr("Sélectionnez d'abord un passage dans le manuscrit.", "Select a passage in the manuscript first.", "Сначала выделите фрагмент рукописи."));
      return;
    }
    const selectedText = currentText.slice(start, end);
    setBusy(true); setError(""); setRewriteProposal(null);
    try {
      const response = await fetch("/api/ai/rewrite-selection", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          project,
          selectedText,
          before: currentText.slice(Math.max(0, start - 3500), start),
          after: currentText.slice(end, end + 3500),
          instruction: instruction || undefined,
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "REWRITE_ERROR");
      setRewriteProposal({ start, end, original: selectedText, text: String(data.text || "").trim(), baseText: currentText, documentId: selectedSceneId });
    } catch (err) {
      const message = err instanceof Error ? err.message : "REWRITE_ERROR";
      setError(message === "GEMINI_API_KEY_MISSING" ? tr("Ajoutez GEMINI_API_KEY dans .env.local.", "Add GEMINI_API_KEY to .env.local.", "Добавьте GEMINI_API_KEY в .env.local.") : message);
    } finally { setBusy(false); }
  }

  function applyRewrite() {
    if (!rewriteProposal) return;
    if (selectedSceneId !== rewriteProposal.documentId || currentText !== rewriteProposal.baseText || currentText.slice(rewriteProposal.start, rewriteProposal.end) !== rewriteProposal.original) {
      setError(tr("Le texte a changé depuis la sélection. Relancez la réécriture pour éviter de remplacer le mauvais passage.", "The text changed after the selection. Run the rewrite again to avoid replacing the wrong passage.", "Текст изменился после выделения. Запустите переписывание ещё раз, чтобы не заменить не тот фрагмент."));
      setRewriteProposal(null);
      return;
    }
    const nextText = currentText.slice(0, rewriteProposal.start) + rewriteProposal.text + currentText.slice(rewriteProposal.end);
    updateCurrentText(nextText);
    setRewriteProposal(null);
    setError("");
  }

  if (!loaded) return <div className="empty-state"><div className="loading-pulse" /></div>;
  if (!project) return <div className="empty-state"><h3>{tr("Projet introuvable", "Project not found", "Проект не найден")}</h3><Link href="/" className="button button-primary">{tr("Retour", "Back", "Назад")}</Link></div>;

  return (
    <div className="studio-page">
      <ProjectTabs projectId={project.id} />
      <div className="studio-topline">
        <Link href="/" className="back-link"><ArrowLeft size={15} /> {tr("Bibliothèque", "Library", "Библиотека")}</Link>
        <div className="studio-save-state">{saved ? <><Check size={14} /> {tr("Enregistré automatiquement", "Saved automatically", "Автоматически сохранено")}</> : <span className="unsaved-dot">● {tr("Sauvegarde en cours…", "Saving…", "Сохранение…")}</span>}</div>
      </div>
      <div className="studio-project-heading">
        <div>
          <div className="eyebrow">{project.genre || tr("NOUVEAU PROJET", "NEW PROJECT", "НОВЫЙ ПРОЕКТ")}</div>
          <input className="studio-title-input" value={project.title} onChange={(e) => update("title", e.target.value)} aria-label={tr("Titre du roman", "Novel title", "Название романа")} />
          <div className="studio-subtitle">{project.pitch}</div>
        </div>
        <button className="button button-primary" onClick={save}><Save size={15} /> {tr("Enregistrer", "Save", "Сохранить")}</button>
      </div>

      <div className="studio-document-picker">
        <label><span>{tr("Document en cours", "Current document", "Текущий документ")}</span><select value={selectedSceneId} disabled={busy} onChange={(e) => { setSelectedSceneId(e.target.value); setRewriteProposal(null); }}>
          <option value={MANUSCRIPT_KEY}>{tr("Manuscrit libre", "Free manuscript", "Свободная рукопись")}</option>
          {(project.chapters || []).map((chapter) => <optgroup key={chapter.id} label={`${String(chapter.number).padStart(2, "0")} · ${chapter.title}`}>
            {chapter.scenes.map((scene) => <option key={scene.id} value={scene.id}>{scene.title}{scene.text?.trim() ? ` · ${tr("rédigée", "written", "написано")}` : ` · ${tr("à rédiger", "to write", "не написано")}`}</option>)}
          </optgroup>)}
        </select></label>
        {activeScene && <div className="studio-active-scene"><strong>{activeChapter?.title}</strong><span>{activeScene.summary}</span></div>}
        <Link className="text-link" href={`/projects/${project.id}/generate`}>{tr("Ouvrir le moteur de génération", "Open the generation engine", "Открыть генератор")}</Link>
      </div>

      <div className="studio-toolbar">
        <div className="view-switch">
          <button className={view === "write" ? "active" : ""} onClick={() => setView("write")}><Type size={15} /> {tr("Manuscrit", "Manuscript", "Рукопись")}</button>
          <button className={view === "book" ? "active" : ""} onClick={() => setView("book")}><Eye size={15} /> {tr("Vue livre", "Book view", "Вид книги")}</button>
        </div>
        <div className="word-counter"><BookOpen size={14} /> {currentWords.toLocaleString(locale === "fr" ? "fr-FR" : locale === "ru" ? "ru-RU" : "en-US")} {tr("mots dans ce document", "words in this document", "слов в документе")} · {totalWords.toLocaleString()} {tr("au total", "total", "всего")}</div>
      </div>

      <div className={`manuscript-stage ${view === "book" ? "book-preview-stage" : ""}`}>
        {view === "write" ? (
          <textarea ref={manuscriptRef} className="manuscript-textarea" value={currentText} readOnly={busy} onChange={(e) => updateCurrentText(e.target.value)} placeholder={tr("Votre histoire commence ici… Écrivez librement ou demandez à l'IA de continuer.", "Your story begins here… Write freely or ask AI to continue.", "Ваша история начинается здесь… Пишите сами или попросите ИИ продолжить.")} />
        ) : (
          <article className="book-preview">
            <div className="book-chapter-label">{activeChapter ? `${tr("CHAPITRE", "CHAPTER", "ГЛАВА")} ${activeChapter.number}` : tr("MANUSCRIT", "MANUSCRIPT", "РУКОПИСЬ")}</div>
            <h2>{activeChapter?.title || project.title}</h2>
            {activeScene && <h3>{activeScene.title}</h3>}
            {!activeChapter && project.subtitle && <h3>{project.subtitle}</h3>}
            <div className="book-preview-rule" />
            <div className="book-preview-text">{currentText || tr("Le texte de votre roman apparaîtra ici.", "Your novel text will appear here.", "Здесь появится текст вашего романа.")}</div>
          </article>
        )}
      </div>

      <section className="ai-writing-bar">
        <div className="ai-writing-icon"><Sparkles size={18} /></div>
        <div className="ai-writing-fields">
          <strong>{tr("Assistant d'écriture", "Writing assistant", "Помощник писателя")}</strong>
          <input value={instruction} onChange={(e) => setInstruction(e.target.value)} placeholder={tr("Ex. : continue sur 500 mots, avec une tension plus forte…", "e.g. Continue for 500 words, building more tension…", "Например: продолжи на 500 слов, усиливая напряжение…")} />
        </div>
        <div className="ai-writing-actions">
          <button className="button button-secondary" onClick={rewriteSelection} disabled={busy || view !== "write"}>{busy ? <LoaderCircle size={15} className="spin" /> : <Sparkles size={15} />}{tr("Réécrire la sélection", "Rewrite selection", "Переписать выделенное")}</button>
          <button className="button button-ai" onClick={continueWithAI} disabled={busy}>{busy ? <LoaderCircle size={15} className="spin" /> : <Sparkles size={15} />}{busy ? tr("Génération…", "Generating…", "Генерация…") : tr("Continuer avec l'IA", "Continue with AI", "Продолжить с ИИ")}</button>
        </div>
      </section>
      {rewriteProposal && <section className="rewrite-proposal"><div className="rewrite-proposal-heading"><div><span className="eyebrow">{tr("PROPOSITION DE RÉÉCRITURE", "REWRITE PROPOSAL", "ПРЕДЛОЖЕНИЕ ПЕРЕПИСЫВАНИЯ")}</span><h3>{tr("Comparer avant de remplacer", "Compare before replacing", "Сравните перед заменой")}</h3></div><button className="icon-button" onClick={() => setRewriteProposal(null)} aria-label={tr("Fermer", "Close", "Закрыть")}>×</button></div><div className="rewrite-comparison"><div><span>{tr("ORIGINAL", "ORIGINAL", "ОРИГИНАЛ")}</span><p>{rewriteProposal.original}</p></div><div><span>{tr("PROPOSITION DE L'IA", "AI PROPOSAL", "ПРЕДЛОЖЕНИЕ ИИ")}</span><p>{rewriteProposal.text}</p></div></div><div className="rewrite-proposal-actions"><button className="button button-secondary" onClick={() => setRewriteProposal(null)}>{tr("Garder l'original", "Keep original", "Оставить оригинал")}</button><button className="button button-primary" onClick={applyRewrite}>{tr("Remplacer uniquement la sélection", "Replace selected passage only", "Заменить только выделенный фрагмент")}</button></div></section>}
      {error && <div className="message message-error">{error}</div>}
      <div className="studio-footnote">{tr("Les modifications sont sauvegardées automatiquement dans ce navigateur.", "Changes are automatically saved in this browser.", "Изменения автоматически сохраняются в этом браузере.")}</div>
    </div>
  );
}
