"use client";

import { useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { AlertCircle, AlertTriangle, ArrowLeft, CheckCircle2, LoaderCircle, Search, Sparkles } from "lucide-react";
import { useLocale } from "@/components/Providers";
import { ProjectTabs } from "@/components/ProjectTabs";
import { getProject } from "@/lib/storage";
import type { BookProject } from "@/lib/types";

type Issue = { severity: "high" | "medium" | "suggestion"; title: string; detail: string; chapterNumber: number | null; recommendation: string };

export default function EditorialPage() {
  const params = useParams<{ id: string }>();
  const { locale } = useLocale();
  const [project, setProject] = useState<BookProject | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [issues, setIssues] = useState<Issue[]>([]);
  const [error, setError] = useState("");
  const tr = (fr: string, en: string, ru: string) => locale === "fr" ? fr : locale === "ru" ? ru : en;
  useEffect(() => { getProject(params.id).then((p) => setProject(p ?? null)).finally(() => setLoaded(true)); }, [params.id]);

  const stats = useMemo(() => {
    if (!project) return { words: 0, chapters: 0, scenes: 0, characters: 0, noSummary: 0, noScene: 0 };
    const chapters = project.chapters || [];
    const sceneText = chapters.flatMap((c) => c.scenes || []).map((s) => s.text).join(" ");
    const text = [project.manuscript, sceneText].filter(Boolean).join(" ");
    return {
      words: text.trim().split(/\s+/).filter(Boolean).length,
      chapters: chapters.length,
      scenes: chapters.reduce((sum, c) => sum + (c.scenes?.length || 0), 0),
      characters: project.characters?.length || 0,
      noSummary: chapters.filter((c) => !c.summary.trim()).length,
      noScene: chapters.filter((c) => !c.scenes?.length).length,
    };
  }, [project]);

  async function analyze() {
    if (!project) return;
    setBusy(true); setError(""); setIssues([]);
    try {
      const response = await fetch("/api/ai/analyze-project", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ project }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "ANALYSIS_ERROR");
      setIssues(data.issues || []);
    } catch (err) {
      const message = err instanceof Error ? err.message : "ANALYSIS_ERROR";
      setError(message === "GEMINI_API_KEY_MISSING" ? tr("Ajoutez GEMINI_API_KEY dans .env.local.", "Add GEMINI_API_KEY to .env.local.", "Добавьте GEMINI_API_KEY в .env.local.") : message);
    } finally { setBusy(false); }
  }

  if (!loaded) return <div className="empty-state"><div className="loading-pulse" /></div>;
  if (!project) return <div className="empty-state"><h3>{tr("Projet introuvable", "Project not found", "Проект не найден")}</h3><Link href="/" className="button button-primary">{tr("Bibliothèque", "Library", "Библиотека")}</Link></div>;

  return (
    <div className="project-page">
      <div className="page-topline"><Link href="/" className="back-link"><ArrowLeft size={15} /> {tr("Bibliothèque", "Library", "Библиотека")}</Link><span className="eyebrow">{project.title}</span></div>
      <ProjectTabs projectId={project.id} />
      <div className="project-page-heading"><div><div className="eyebrow">{tr("CONTRÔLE ÉDITORIAL", "EDITORIAL REVIEW", "РЕДАКТОРСКАЯ ПРОВЕРКА")}</div><h1>{tr("Analyse du roman", "Novel analysis", "Анализ романа")}</h1><p>{tr("Mesurez l'état du projet et demandez à l'IA de repérer les incohérences potentielles dans le plan.", "Review project health and ask AI to identify potential inconsistencies in the outline.", "Оцените состояние проекта и попросите ИИ найти возможные несоответствия в плане.")}</p></div><button className="button button-ai" onClick={analyze} disabled={busy}>{busy ? <LoaderCircle size={15} className="spin" /> : <Sparkles size={15} />}{busy ? tr("Analyse en cours…", "Analyzing…", "Анализ…") : tr("Analyser avec l'IA", "Analyze with AI", "Анализировать с ИИ")}</button></div>

      <div className="analysis-stats">
        {[[tr("Mots rédigés", "Words written", "Написано слов"), stats.words.toLocaleString()], [tr("Chapitres", "Chapters", "Главы"), stats.chapters], [tr("Scènes planifiées", "Planned scenes", "Запланированные сцены"), stats.scenes], [tr("Personnages", "Characters", "Персонажи"), stats.characters]].map(([label, value]) => <div key={label}><span>{label}</span><strong>{value}</strong></div>)}
      </div>

      <section className="quality-checks"><h2>{tr("Vérifications structurelles", "Structural checks", "Структурные проверки")}</h2>
        <div className="quality-row"><CheckCircle2 size={16} /><span>{tr("Chapitres avec résumé", "Chapters with summaries", "Главы с кратким содержанием")}</span><strong>{stats.chapters - stats.noSummary} / {stats.chapters}</strong></div>
        <div className={`quality-row ${stats.noSummary ? "needs-attention" : ""}`}><AlertTriangle size={16} /><span>{tr("Chapitres sans résumé", "Chapters without summaries", "Главы без краткого содержания")}</span><strong>{stats.noSummary}</strong></div>
        <div className={`quality-row ${stats.noScene ? "needs-attention" : ""}`}><AlertCircle size={16} /><span>{tr("Chapitres sans scènes prévues", "Chapters without planned scenes", "Главы без запланированных сцен")}</span><strong>{stats.noScene}</strong></div>
      </section>

      {error && <div className="message message-error">{error}</div>}
      <section className="analysis-results"><div className="analysis-results-heading"><h2>{tr("Observations de l'IA", "AI observations", "Наблюдения ИИ")}</h2><span>{issues.length} {tr("élément(s)", "item(s)", "пунктов")}</span></div>
        {!issues.length && !busy && <div className="analysis-empty"><Search size={20} /><p>{tr("Aucune analyse IA n'a encore été lancée.", "No AI review has been run yet.", "Анализ ИИ ещё не запускался.")}</p></div>}
        {issues.map((issue, index) => <article className={`issue-card severity-${issue.severity}`} key={`${issue.title}-${index}`}><div className="issue-severity">{issue.severity === "high" ? tr("À examiner", "Review", "Проверить") : issue.severity === "medium" ? tr("À vérifier", "Check", "Проверить") : tr("Suggestion", "Suggestion", "Предложение")}</div><div className="issue-content"><h3>{issue.title}</h3><p>{issue.detail}</p>{issue.chapterNumber && <small>{tr("Chapitre", "Chapter", "Глава")} {issue.chapterNumber}</small>}<div className="issue-recommendation"><strong>{tr("Piste de résolution", "Possible next step", "Возможное решение")}</strong><span>{issue.recommendation}</span></div></div></article>)}
      </section>
    </div>
  );
}
