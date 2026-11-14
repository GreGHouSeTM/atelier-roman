"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import {
  AlertCircle, AlertTriangle, ArrowLeft, Check, CheckCircle2, LoaderCircle,
  Search, Sparkles, X,
} from "lucide-react";
import { useLocale } from "@/components/Providers";
import { ProjectTabs } from "@/components/ProjectTabs";
import { getProject, saveProject } from "@/lib/storage";
import type { BookProject } from "@/lib/types";
import {
  applyEditorialChanges,
  type EditorialChange,
  type EditorialProposal,
} from "@/lib/editorial-changes";

type Issue = {
  severity: "high" | "medium" | "suggestion";
  title: string;
  detail: string;
  chapterNumber: number | null;
  recommendation: string;
};

function addedItemLabel(change: EditorialChange, item: Record<string, unknown>): string {
  if (change.kind !== "append") return "";
  const title = String(item.title || item.name || item.label || "Nouvel élément");
  const description = String(item.summary || item.description || item.objective || "");
  return description ? title + " — " + description : title;
}

export default function EditorialPage() {
  const params = useParams<{ id: string }>();
  const { locale } = useLocale();
  const [project, setProject] = useState<BookProject | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [issues, setIssues] = useState<Issue[]>([]);
  const [proposals, setProposals] = useState<Record<number, EditorialProposal>>({});
  const [proposalBusy, setProposalBusy] = useState<number | null>(null);
  const [applying, setApplying] = useState(false);
  const [error, setError] = useState("");
  const [proposalErrors, setProposalErrors] = useState<Record<number, string>>({});
  const [notice, setNotice] = useState("");
  const tr = (fr: string, en: string, ru: string) => locale === "fr" ? fr : locale === "ru" ? ru : en;

  useEffect(() => {
    getProject(params.id).then((p) => setProject(p ?? null)).finally(() => setLoaded(true));
  }, [params.id]);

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
    setBusy(true);
    setError("");
    setNotice("");
    setIssues([]);
    setProposals({});
    setProposalErrors({});
    try {
      const response = await fetch("/api/ai/analyze-project", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ project }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "ANALYSIS_ERROR");
      setIssues(Array.isArray(data.issues) ? data.issues : []);
    } catch (err) {
      const message = err instanceof Error ? err.message : "ANALYSIS_ERROR";
      setError(message === "GEMINI_API_KEY_MISSING"
        ? tr("Configurez une clé API dans .env.local.", "Configure an API key in .env.local.", "Настройте API-ключ в .env.local.")
        : message);
    } finally {
      setBusy(false);
    }
  }

  async function proposeCorrection(index: number) {
    if (!project || !issues[index]) return;
    setProposalBusy(index);
    setError("");
    setNotice("");
    setProposalErrors((current) => ({ ...current, [index]: "" }));
    try {
      const response = await fetch("/api/ai/propose-editorial-fix", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ project, issue: issues[index] }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "PROPOSAL_ERROR");
      setProposals((current) => ({
        ...current,
        [index]: {
          summary: String(data.summary || ""),
          changes: Array.isArray(data.changes) ? data.changes as EditorialChange[] : [],
          rejectedChangeCount: Number(data.rejectedChangeCount) || 0,
        },
      }));
      if (!data.changes?.length) {
        setProposalErrors((current) => ({
          ...current,
          [index]: tr(
            "L'IA n'a pas trouvé de modification sûre à proposer. La décision nécessaire est expliquée ci-dessus.",
            "The AI could not identify a safe change to propose. The decision needed is explained above.",
            "ИИ не смог предложить безопасное изменение. Необходимое решение описано выше.",
          ),
        }));
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : "PROPOSAL_ERROR";
      setProposalErrors((current) => ({ ...current, [index]: message }));
    } finally {
      setProposalBusy(null);
    }
  }

  async function applyChanges(index: number, selected: EditorialChange[]) {
    if (!project || !selected.length || applying) return;
    setApplying(true);
    setError("");
    setNotice("");
    try {
      const result = applyEditorialChanges(project, selected);
      if (!result.applied.length) {
        setProposalErrors((current) => ({
          ...current,
          [index]: tr(
            "Aucun changement appliqué : le projet a changé depuis la proposition. Demande une nouvelle proposition.",
            "Nothing was applied: the project changed after this proposal. Request a fresh proposal.",
            "Изменения не применены: проект изменился после предложения. Запросите новое предложение.",
          ),
        }));
        return;
      }
      const updated = { ...result.project, updatedAt: new Date().toISOString() };
      await saveProject(updated);
      setProject(updated);
      setProposals((current) => {
        const proposal = current[index];
        if (!proposal) return current;
        const remaining = proposal.changes.filter((change) => !result.applied.includes(change.id));
        return { ...current, [index]: { ...proposal, changes: remaining } };
      });
      setNotice(tr(
        result.applied.length + " modification(s) enregistrée(s).",
        result.applied.length + " change(s) saved.",
        "Сохранено изменений: " + result.applied.length + ".",
      ));
      if (result.skipped.length) {
        setProposalErrors((current) => ({
          ...current,
          [index]: tr(
            result.skipped.length + " changement(s) ignoré(s), car leur valeur d'origine ne correspondait plus au projet.",
            result.skipped.length + " change(s) skipped because their original value no longer matched the project.",
            "Пропущено изменений: " + result.skipped.length + ", так как исходное значение больше не совпадало с проектом.",
          ),
        }));
      } else {
        setProposalErrors((current) => ({ ...current, [index]: "" }));
      }
    } catch (err) {
      setProposalErrors((current) => ({
        ...current,
        [index]: err instanceof Error ? err.message : "SAVE_ERROR",
      }));
    } finally {
      setApplying(false);
    }
  }

  function dismissProposal(index: number) {
    setProposals((current) => {
      const next = { ...current };
      delete next[index];
      return next;
    });
    setProposalErrors((current) => ({ ...current, [index]: "" }));
  }

  if (!loaded) return <div className="empty-state"><div className="loading-pulse" /></div>;
  if (!project) return <div className="empty-state"><h3>{tr("Projet introuvable", "Project not found", "Проект не найден")}</h3><Link href="/" className="button button-primary">{tr("Bibliothèque", "Library", "Библиотека")}</Link></div>;

  return (
    <div className="project-page">
      <div className="page-topline"><Link href="/" className="back-link"><ArrowLeft size={15} /> {tr("Bibliothèque", "Library", "Библиотека")}</Link><span className="eyebrow">{project.title}</span></div>
      <ProjectTabs projectId={project.id} />
      <div className="project-page-heading">
        <div>
          <div className="eyebrow">{tr("CONTRÔLE ÉDITORIAL", "EDITORIAL REVIEW", "РЕДАКТОРСКАЯ ПРОВЕРКА")}</div>
          <h1>{tr("Analyse du roman", "Novel analysis", "Анализ романа")}</h1>
          <p>{tr("Repère les incohérences, puis prépare des corrections que tu peux examiner et accepter avant toute sauvegarde.", "Find inconsistencies, then prepare corrections you can review and approve before anything is saved.", "Найдите несоответствия, затем подготовьте исправления для проверки и подтверждения перед сохранением.")}</p>
        </div>
        <button className="button button-ai" onClick={analyze} disabled={busy || proposalBusy !== null || applying}>
          {busy ? <LoaderCircle size={15} className="spin" /> : <Sparkles size={15} />}
          {busy ? tr("Analyse en cours…", "Analyzing…", "Анализ…") : tr("Analyser avec l'IA", "Analyze with AI", "Анализировать с ИИ")}
        </button>
      </div>

      <div className="analysis-stats">
        {[[tr("Mots rédigés", "Words written", "Написано слов"), stats.words.toLocaleString()], [tr("Chapitres", "Chapters", "Главы"), stats.chapters], [tr("Scènes planifiées", "Planned scenes", "Запланированные сцены"), stats.scenes], [tr("Personnages", "Characters", "Персонажи"), stats.characters]].map(([label, value]) => <div key={label}><span>{label}</span><strong>{value}</strong></div>)}
      </div>

      <section className="quality-checks">
        <h2>{tr("Vérifications structurelles", "Structural checks", "Структурные проверки")}</h2>
        <div className="quality-row"><CheckCircle2 size={16} /><span>{tr("Chapitres avec résumé", "Chapters with summaries", "Главы с кратким содержанием")}</span><strong>{stats.chapters - stats.noSummary} / {stats.chapters}</strong></div>
        <div className={"quality-row " + (stats.noSummary ? "needs-attention" : "")}><AlertTriangle size={16} /><span>{tr("Chapitres sans résumé", "Chapters without summaries", "Главы без краткого содержания")}</span><strong>{stats.noSummary}</strong></div>
        <div className={"quality-row " + (stats.noScene ? "needs-attention" : "")}><AlertCircle size={16} /><span>{tr("Chapitres sans scènes prévues", "Chapters without planned scenes", "Главы без запланированных сцен")}</span><strong>{stats.noScene}</strong></div>
      </section>

      {error && <div className="message message-error">{error}</div>}
      {notice && <div className="message message-success">{notice}</div>}

      <section className="analysis-results">
        <div className="analysis-results-heading">
          <h2>{tr("Observations de l'IA", "AI observations", "Наблюдения ИИ")}</h2>
          <span>{issues.length} {tr("élément(s)", "item(s)", "пунктов")}</span>
        </div>
        {!issues.length && !busy && <div className="analysis-empty"><Search size={20} /><p>{tr("Aucune analyse IA n'a encore été lancée.", "No AI review has been run yet.", "Анализ ИИ ещё не запускался.")}</p></div>}

        {issues.map((issue, index) => {
          const proposal = proposals[index];
          const issueBusy = proposalBusy === index;
          return (
            <article className={"issue-card severity-" + issue.severity} key={issue.title + "-" + index}>
              <div className="issue-severity">{issue.severity === "high" ? tr("À examiner", "Review", "Проверить") : issue.severity === "medium" ? tr("À vérifier", "Check", "Проверить") : tr("Suggestion", "Suggestion", "Предложение")}</div>
              <div className="issue-content">
                <h3>{issue.title}</h3>
                <p>{issue.detail}</p>
                {issue.chapterNumber && <small>{tr("Chapitre", "Chapter", "Глава")} {issue.chapterNumber}</small>}
                <div className="issue-recommendation">
                  <strong>{tr("Piste de résolution", "Possible next step", "Возможное решение")}</strong>
                  <span>{issue.recommendation}</span>
                </div>

                {!proposal && (
                  <button className="button button-secondary issue-propose-button" onClick={() => proposeCorrection(index)} disabled={proposalBusy !== null || applying || busy}>
                    {issueBusy ? <LoaderCircle size={14} className="spin" /> : <Sparkles size={14} />}
                    {issueBusy ? tr("Préparation de la correction…", "Preparing correction…", "Подготовка исправления…") : tr("Proposer une correction", "Propose a correction", "Предложить исправление")}
                  </button>
                )}

                {proposal && (
                  <div className="editorial-proposal">
                    <div className="editorial-proposal-heading">
                      <strong>{tr("Proposition à valider", "Proposed changes to review", "Предлагаемые изменения для проверки")}</strong>
                      <span>{proposal.changes.length} {tr("modification(s)", "change(s)", "изменений")}</span>
                    </div>
                    <p className="editorial-proposal-summary">{proposal.summary}</p>
                    {Boolean(proposal.rejectedChangeCount) && <p className="editorial-proposal-warning">{proposal.rejectedChangeCount} {tr("modification(s) proposée(s) par l’IA ont été écartées, car leur cible ou leur valeur ne correspondait pas exactement au projet.", "AI-suggested change(s) were discarded because their target or original value did not exactly match the project.", "Предложения ИИ были отклонены, так как их цель или исходное значение не совпадали с проектом.")}</p>}

                    {proposal.changes.length > 0 && proposal.changes.map((change) => (
                      <div className="editorial-change" key={change.id}>
                        <div className="editorial-change-top">
                          <strong>{change.label}</strong>
                          <span>{change.kind === "append" ? tr("Ajout", "Addition", "Добавление") : tr("Remplacement", "Replacement", "Замена")}</span>
                        </div>
                        <p>{change.reason}</p>
                        {change.kind === "replace" ? (
                          <div className="editorial-diff">
                            <div><small>{tr("AVANT", "BEFORE", "ДО")}</small><p>{change.before || tr("(vide)", "(empty)", "(пусто)")}</p></div>
                            <div><small>{tr("PROPOSITION", "PROPOSED", "ПРЕДЛОЖЕНО")}</small><p>{change.after}</p></div>
                          </div>
                        ) : (
                          <div className="editorial-additions">
                            <small>{tr("ÉLÉMENTS QUI SERONT AJOUTÉS", "ITEMS TO BE ADDED", "БУДУТ ДОБАВЛЕНЫ")}</small>
                            {change.items.map((item, itemIndex) => <p key={itemIndex}>{addedItemLabel(change, item)}</p>)}
                          </div>
                        )}
                        <button className="button button-secondary editorial-accept-one" onClick={() => applyChanges(index, [change])} disabled={applying || proposalBusy !== null}>
                          <Check size={14} /> {tr("Accepter ce changement", "Accept this change", "Принять это изменение")}
                        </button>
                      </div>
                    ))}

                    {proposal.changes.length > 1 && (
                      <button className="button button-primary editorial-accept-all" onClick={() => applyChanges(index, proposal.changes)} disabled={applying || proposalBusy !== null}>
                        {applying ? <LoaderCircle size={14} className="spin" /> : <CheckCircle2 size={14} />}
                        {tr("Tout accepter et enregistrer", "Accept all and save", "Принять всё и сохранить")}
                      </button>
                    )}
                    {proposal.changes.length === 0 && <p className="editorial-no-change">{tr("Aucun changement automatique n'est proposé pour cette observation.", "No automatic change is proposed for this observation.", "Для этого наблюдения не предлагается автоматических изменений.")}</p>}
                    <button className="editorial-dismiss" onClick={() => dismissProposal(index)} disabled={applying}><X size={13} /> {tr("Refuser cette proposition", "Dismiss proposal", "Отклонить предложение")}</button>
                  </div>
                )}
                {proposalErrors[index] && <div className="message message-error editorial-inline-error">{proposalErrors[index]}</div>}
              </div>
            </article>
          );
        })}
      </section>
    </div>
  );
}
