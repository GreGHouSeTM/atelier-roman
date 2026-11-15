"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import {
  AlertCircle, AlertTriangle, ArrowLeft, Check, CheckCircle2, LoaderCircle,
  Search, Sparkles, X, Undo2, ListChecks, SquareCheckBig,
} from "lucide-react";
import { useLocale } from "@/components/Providers";
import { ProjectTabs } from "@/components/ProjectTabs";
import { getProject, saveProject } from "@/lib/storage";
import type { BookProject, EditorialHistoryEntry } from "@/lib/types";
import {
  applyEditorialChanges,
  editorialChangeTarget,
  undoEditorialApplication,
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

type ProposedItem = {
  issueIndex: number;
  issue: Issue;
  change: EditorialChange;
  target: string;
  conflictCount: number;
};

function addedItemLabel(change: EditorialChange, item: Record<string, unknown>): string {
  if (change.kind !== "append") return "";
  const title = String(item.title || item.name || item.label || "Nouvel élément");
  const description = String(item.summary || item.description || item.objective || "");
  return description ? title + " — " + description : title;
}

function makeProposal(index: number, data: Record<string, unknown>): EditorialProposal {
  const rawChanges = Array.isArray(data.changes) ? data.changes as EditorialChange[] : [];
  return {
    summary: String(data.summary || ""),
    changes: rawChanges.map((change, changeIndex) => ({
      ...change,
      // A change-1 id is returned for each issue. Prefix it so a global
      // selection can safely distinguish proposals from different issues.
      id: "issue-" + index + "-" + (change.id || "change-" + (changeIndex + 1)),
    })),
    rejectedChangeCount: Number(data.rejectedChangeCount) || 0,
  };
}

export default function EditorialPage() {
  const params = useParams<{ id: string }>();
  const { locale } = useLocale();
  const [project, setProject] = useState<BookProject | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [issues, setIssues] = useState<Issue[]>([]);
  const [analysisCompleted, setAnalysisCompleted] = useState(false);
  const [proposals, setProposals] = useState<Record<number, EditorialProposal>>({});
  const [proposalBusy, setProposalBusy] = useState<number | null>(null);
  const [batchPreparing, setBatchPreparing] = useState(false);
  const [batchProgress, setBatchProgress] = useState({ done: 0, total: 0 });
  const [selectedChangeIds, setSelectedChangeIds] = useState<string[]>([]);
  const [applying, setApplying] = useState(false);
  const [undoing, setUndoing] = useState<string | null>(null);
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

  const proposedItems = useMemo<ProposedItem[]>(() => {
    const flat = Object.entries(proposals).flatMap(([indexText, proposal]) => {
      const issueIndex = Number(indexText);
      const issue = issues[issueIndex];
      if (!issue) return [];
      return proposal.changes.map((change) => ({
        issueIndex,
        issue,
        change,
        target: editorialChangeTarget(change),
        conflictCount: 1,
      }));
    });
    const counts = new Map<string, number>();
    for (const item of flat) counts.set(item.target, (counts.get(item.target) || 0) + 1);
    return flat.map((item) => ({ ...item, conflictCount: counts.get(item.target) || 1 }));
  }, [proposals, issues]);

  const selectedChanges = useMemo(
    () => proposedItems.filter((item) => selectedChangeIds.includes(item.change.id)).map((item) => item.change),
    [proposedItems, selectedChangeIds],
  );
  const conflictCount = proposedItems.filter((item) => item.conflictCount > 1).length;
  const history = project?.editorialHistory || [];

  async function analyze() {
    if (!project) return;
    setBusy(true);
    setAnalysisCompleted(false);
    setError("");
    setNotice("");
    setIssues([]);
    setProposals({});
    setProposalErrors({});
    setSelectedChangeIds([]);
    setBatchProgress({ done: 0, total: 0 });
    try {
      const response = await fetch("/api/ai/analyze-project", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ project }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "ANALYSIS_ERROR");
      setIssues(Array.isArray(data.issues) ? data.issues : []);
      setAnalysisCompleted(true);
    } catch (err) {
      const message = err instanceof Error ? err.message : "ANALYSIS_ERROR";
      setError(message === "GEMINI_API_KEY_MISSING"
        ? tr("Configurez une clé API dans .env.local.", "Configure an API key in .env.local.", "Настройте API-ключ в .env.local.")
        : message);
    } finally {
      setBusy(false);
    }
  }

  async function fetchProposal(index: number, snapshot: BookProject): Promise<EditorialProposal> {
    const response = await fetch("/api/ai/propose-editorial-fix", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ project: snapshot, issue: issues[index] }),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "PROPOSAL_ERROR");
    return makeProposal(index, data as Record<string, unknown>);
  }

  function selectWithoutConflicts(
    candidates: EditorialChange[],
    knownProposals: Record<number, EditorialProposal>,
    currentSelection: string[],
  ): string[] {
    const selected = new Set(currentSelection);
    const selectedTargets = new Set(
      Object.values(knownProposals).flatMap((proposal) => proposal.changes)
        .filter((change) => selected.has(change.id))
        .map(editorialChangeTarget),
    );
    for (const change of candidates) {
      const target = editorialChangeTarget(change);
      if (!selectedTargets.has(target)) {
        selected.add(change.id);
        selectedTargets.add(target);
      }
    }
    return [...selected];
  }

  async function proposeCorrection(index: number) {
    if (!project || !issues[index]) return;
    setProposalBusy(index);
    setError("");
    setNotice("");
    setProposalErrors((current) => ({ ...current, [index]: "" }));
    try {
      const proposal = await fetchProposal(index, project);
      const nextProposals = { ...proposals, [index]: proposal };
      setProposals(nextProposals);
      setSelectedChangeIds((current) => selectWithoutConflicts(proposal.changes, nextProposals, current));
      if (!proposal.changes.length) {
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

  async function prepareAllCorrections() {
    if (!project || batchPreparing || busy || applying) return;
    const missing = issues.map((_, index) => index).filter((index) => !proposals[index]);
    if (!missing.length) {
      setNotice(tr("Toutes les observations ont déjà une proposition. Tu peux les examiner ci-dessous.", "Every observation already has a proposal. Review them below.", "Для каждого наблюдения уже есть предложение. Проверьте их ниже."));
      return;
    }

    setBatchPreparing(true);
    setBatchProgress({ done: 0, total: missing.length });
    setError("");
    setNotice("");
    let nextProposals = { ...proposals };
    let nextSelection = [...selectedChangeIds];

    for (let position = 0; position < missing.length; position += 1) {
      const index = missing[position];
      try {
        const proposal = await fetchProposal(index, project);
        nextProposals = { ...nextProposals, [index]: proposal };
        nextSelection = selectWithoutConflicts(proposal.changes, nextProposals, nextSelection);
        setProposals(nextProposals);
        setSelectedChangeIds(nextSelection);
        if (!proposal.changes.length) {
          setProposalErrors((current) => ({
            ...current,
            [index]: tr("Aucune modification sûre n'a été proposée pour cette observation.", "No safe change was proposed for this observation.", "Для этого наблюдения не предложено безопасных изменений."),
          }));
        } else {
          setProposalErrors((current) => ({ ...current, [index]: "" }));
        }
      } catch (err) {
        setProposalErrors((current) => ({
          ...current,
          [index]: err instanceof Error ? err.message : "PROPOSAL_ERROR",
        }));
      }
      setBatchProgress({ done: position + 1, total: missing.length });
    }

    setBatchPreparing(false);
    setNotice(tr(
      "Préparation terminée : " + missing.length + " observation(s) traitée(s). Les propositions restent à valider.",
      "Preparation complete: " + missing.length + " observation(s) processed. Proposals still require your approval.",
      "Подготовка завершена: обработано наблюдений — " + missing.length + ". Предложения требуют подтверждения.",
    ));
  }

  function toggleChange(change: EditorialChange, checked: boolean) {
    setSelectedChangeIds((current) => {
      const next = new Set(current);
      const target = editorialChangeTarget(change);
      if (checked) {
        for (const item of proposedItems) {
          if (item.target === target && item.change.id !== change.id) next.delete(item.change.id);
        }
        next.add(change.id);
      } else {
        next.delete(change.id);
      }
      return [...next];
    });
  }

  function selectAllEligible() {
    const selected: string[] = [];
    const targets = new Set<string>();
    for (const item of proposedItems) {
      if (targets.has(item.target)) continue;
      targets.add(item.target);
      selected.push(item.change.id);
    }
    setSelectedChangeIds(selected);
  }

  async function applyChanges(changes: EditorialChange[]) {
    if (!project || !changes.length || applying) return;
    setApplying(true);
    setError("");
    setNotice("");
    try {
      const result = applyEditorialChanges(project, changes);
      if (!result.applied.length) {
        setError(tr(
          "Aucun changement appliqué : certaines valeurs ne correspondent plus au projet. Prépare une nouvelle proposition pour les éléments concernés.",
          "Nothing was applied: some values no longer match the project. Prepare a fresh proposal for the affected items.",
          "Изменения не применены: некоторые значения больше не совпадают с проектом. Подготовьте новые предложения.",
        ));
        return;
      }

      const historyEntry: EditorialHistoryEntry = {
        id: crypto.randomUUID(),
        createdAt: new Date().toISOString(),
        summary: tr(
          result.applied.length + " correction(s) éditoriale(s) appliquée(s)",
          result.applied.length + " editorial correction(s) applied",
          "Применено исправлений: " + result.applied.length,
        ),
        operations: result.inverseOperations,
      };
      const updated: BookProject = {
        ...result.project,
        editorialHistory: [...(project.editorialHistory || []), historyEntry].slice(-20),
        updatedAt: new Date().toISOString(),
      };
      await saveProject(updated);
      setProject(updated);
      setProposals((current) => Object.fromEntries(
        Object.entries(current).map(([index, proposal]) => [
          index,
          { ...proposal, changes: proposal.changes.filter((change) => !result.applied.includes(change.id)) },
        ]),
      ));
      setSelectedChangeIds((current) => current.filter((id) => !result.applied.includes(id)));
      setNotice(tr(
        result.applied.length + " modification(s) enregistrée(s). Une annulation est disponible dans l'historique ci-dessous.",
        result.applied.length + " change(s) saved. You can undo the application in the history below.",
        "Сохранено изменений: " + result.applied.length + ". Отменить применение можно в истории ниже.",
      ));
      if (result.skipped.length) {
        setError(tr(
          result.skipped.length + " changement(s) ignoré(s), car leur cible ou leur valeur d'origine ne correspondait plus au projet ou était en conflit.",
          result.skipped.length + " change(s) skipped because their target or original value was stale or conflicted.",
          "Пропущено изменений: " + result.skipped.length + ", так как цель или исходное значение устарели либо конфликтовали.",
        ));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "SAVE_ERROR");
    } finally {
      setApplying(false);
    }
  }

  function dismissProposal(index: number) {
    const proposal = proposals[index];
    setProposals((current) => {
      const next = { ...current };
      delete next[index];
      return next;
    });
    if (proposal) {
      const ids = new Set(proposal.changes.map((change) => change.id));
      setSelectedChangeIds((current) => current.filter((id) => !ids.has(id)));
    }
    setProposalErrors((current) => ({ ...current, [index]: "" }));
  }

  async function undoApplication(entryId: string) {
    if (!project || undoing) return;
    setUndoing(entryId);
    setError("");
    setNotice("");
    try {
      const result = undoEditorialApplication(project, entryId);
      if (!result.undone.length) {
        setError(tr(
          "Annulation impossible : les valeurs concernées ont été modifiées depuis l'application. Rien n'a été écrasé.",
          "Undo was blocked because the affected values have changed since application. Nothing was overwritten.",
          "Отмена заблокирована: затронутые значения изменились после применения. Ничего не перезаписано.",
        ));
        return;
      }
      const updated = { ...result.project, updatedAt: new Date().toISOString() };
      await saveProject(updated);
      setProject(updated);
      setNotice(tr(
        result.undone.length + " modification(s) annulée(s)." + (result.skipped.length ? " " + result.skipped.length + " élément(s) modifié(s) manuellement ont été conservés." : ""),
        result.undone.length + " change(s) undone." + (result.skipped.length ? " " + result.skipped.length + " manually edited item(s) were preserved." : ""),
        "Отменено изменений: " + result.undone.length + "." + (result.skipped.length ? " Вручную изменённые элементы сохранены: " + result.skipped.length + "." : ""),
      ));
    } catch (err) {
      setError(err instanceof Error ? err.message : "UNDO_ERROR");
    } finally {
      setUndoing(null);
    }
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
        <button className="button button-ai" onClick={analyze} disabled={busy || proposalBusy !== null || batchPreparing || applying}>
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
          <div className="editorial-results-tools">
            <span>{issues.length} {tr("élément(s)", "item(s)", "пунктов")}</span>
            {issues.length > 0 && (
              <button type="button" className="button button-secondary" onClick={prepareAllCorrections} disabled={busy || batchPreparing || proposalBusy !== null || applying || Object.keys(proposals).length === issues.length}>
                {batchPreparing ? <LoaderCircle size={14} className="spin" /> : <ListChecks size={14} />}
                {batchPreparing
                  ? tr("Préparation " + batchProgress.done + "/" + batchProgress.total + "…", "Preparing " + batchProgress.done + "/" + batchProgress.total + "…", "Подготовка " + batchProgress.done + "/" + batchProgress.total + "…")
                  : tr("Préparer toutes les corrections", "Prepare all corrections", "Подготовить все исправления")}
              </button>
            )}
          </div>
        </div>
        {!issues.length && !busy && <div className={"analysis-empty " + (analysisCompleted ? "analysis-empty-complete" : "")}><Search size={20} /><p>{analysisCompleted ? tr("Analyse terminée : aucune observation particulière à signaler.", "Analysis complete: no specific issues were found.", "Анализ завершён: особых замечаний не обнаружено.") : tr("Aucune analyse IA n'a encore été lancée.", "No AI review has been run yet.", "Анализ ИИ ещё не запускался.")}</p></div>}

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
                  <button className="button button-secondary issue-propose-button" onClick={() => proposeCorrection(index)} disabled={proposalBusy !== null || batchPreparing || applying || busy}>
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
                        <button className="button button-secondary editorial-accept-one" onClick={() => applyChanges([change])} disabled={applying || proposalBusy !== null || batchPreparing}>
                          <Check size={14} /> {tr("Accepter ce changement", "Accept this change", "Принять это изменение")}
                        </button>
                      </div>
                    ))}

                    {proposal.changes.length > 1 && (
                      <button className="button button-primary editorial-accept-all" onClick={() => applyChanges(proposal.changes)} disabled={applying || proposalBusy !== null || batchPreparing}>
                        {applying ? <LoaderCircle size={14} className="spin" /> : <CheckCircle2 size={14} />}
                        {tr("Tout accepter et enregistrer", "Accept all and save", "Принять всё и сохранить")}
                      </button>
                    )}
                    {proposal.changes.length === 0 && <p className="editorial-no-change">{tr("Aucun changement automatique n'est proposé pour cette observation.", "No automatic change is proposed for this observation.", "Для этого наблюдения не предлагается автоматических изменений.")}</p>}
                    <button className="editorial-dismiss" onClick={() => dismissProposal(index)} disabled={applying || batchPreparing}><X size={13} /> {tr("Refuser cette proposition", "Dismiss proposal", "Отклонить предложение")}</button>
                  </div>
                )}
                {proposalErrors[index] && <div className="message message-error editorial-inline-error">{proposalErrors[index]}</div>}
              </div>
            </article>
          );
        })}
      </section>

      {proposedItems.length > 0 && (
        <section className="editorial-batch-panel" aria-label={tr("Corrections regroupées", "Grouped corrections", "Сгруппированные исправления")}>
          <div className="editorial-batch-heading">
            <div>
              <div className="eyebrow">{tr("ESPACE DE VALIDATION", "REVIEW WORKSPACE", "ПРОВЕРКА ИЗМЕНЕНИЙ")}</div>
              <h2>{tr("Corrections à appliquer", "Corrections to apply", "Исправления для применения")}</h2>
              <p>{tr("Examine toutes les propositions au même endroit. Les conflits sont exclus mutuellement : une seule version d'un même champ peut être retenue.", "Review every proposal in one place. Conflicting changes are mutually exclusive: only one version of the same field can be selected.", "Проверяйте все предложения в одном месте. Конфликтующие изменения взаимоисключающие: можно выбрать только один вариант одного поля.")}</p>
            </div>
            <div className="editorial-batch-count"><strong>{selectedChanges.length}</strong><span>{tr("sélectionnée(s)", "selected", "выбрано")}</span></div>
          </div>

          <div className="editorial-batch-toolbar">
            <span>{proposedItems.length} {tr("modification(s) proposées", "proposed change(s)", "предложений")}{conflictCount ? " · " + conflictCount + " " + tr("en conflit", "in conflict", "в конфликте") : ""}</span>
            <div>
              <button type="button" className="button button-ghost" onClick={selectAllEligible} disabled={applying || batchPreparing}><SquareCheckBig size={14} /> {tr("Tout sélectionner (sans conflit)", "Select all (no conflicts)", "Выбрать всё (без конфликтов)")}</button>
              <button type="button" className="button button-ghost" onClick={() => setSelectedChangeIds([])} disabled={!selectedChangeIds.length || applying}><X size={14} /> {tr("Tout désélectionner", "Clear selection", "Снять выбор")}</button>
            </div>
          </div>

          <div className="editorial-batch-list">
            {proposedItems.map(({ issueIndex, issue, change, target, conflictCount: conflicts }) => {
              const checked = selectedChangeIds.includes(change.id);
              return (
                <article className={"editorial-batch-item" + (conflicts > 1 ? " has-conflict" : "")} key={change.id}>
                  <div className="editorial-batch-item-heading">
                    <label>
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(event) => toggleChange(change, event.target.checked)}
                        disabled={applying || batchPreparing}
                        aria-label={tr("Sélectionner ", "Select ", "Выбрать ") + change.label}
                      />
                      <strong>{change.label}</strong>
                    </label>
                    <div>
                      <span>{tr("Observation ", "Observation ", "Наблюдение ") + (issueIndex + 1) + " · " + issue.title}</span>
                      {conflicts > 1 && <em>{tr("Conflit · choisir une proposition", "Conflict · choose one proposal", "Конфликт · выберите один вариант")}</em>}
                    </div>
                  </div>
                  <p className="editorial-batch-reason">{change.reason}</p>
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
                  <span className="editorial-batch-target">{target.replaceAll(":", " · ")}</span>
                </article>
              );
            })}
          </div>

          <div className="editorial-batch-apply">
            <span>{tr("Rien n'est enregistré avant validation.", "Nothing is saved until you approve it.", "Ничего не сохраняется без подтверждения.")}</span>
            <button type="button" className="button button-primary" onClick={() => applyChanges(selectedChanges)} disabled={!selectedChanges.length || applying || batchPreparing}>
              {applying ? <LoaderCircle size={15} className="spin" /> : <CheckCircle2 size={15} />}
              {tr("Appliquer " + selectedChanges.length + " modification(s)", "Apply " + selectedChanges.length + " change(s)", "Применить изменений: " + selectedChanges.length)}
            </button>
          </div>
        </section>
      )}

      {history.length > 0 && (
        <section className="editorial-history-panel">
          <div className="editorial-history-heading">
            <div><div className="eyebrow">{tr("RETOUR EN ARRIÈRE", "UNDO HISTORY", "ИСТОРИЯ ОТМЕНЫ")}</div><h2>{tr("Applications récentes", "Recent applications", "Недавние применения")}</h2></div>
            <span>{history.length} / 20</span>
          </div>
          <p>{tr("Une annulation restaure uniquement les valeurs qui n'ont pas été retouchées depuis. Les éléments modifiés manuellement sont conservés.", "Undo restores only values that have not been edited since. Manually modified items are preserved.", "Отмена восстанавливает только значения, которые не редактировались после применения. Изменённые вручную элементы сохраняются.")}</p>
          {[...history].reverse().slice(0, 8).map((entry) => (
            <div className="editorial-history-entry" key={entry.id}>
              <div><strong>{entry.summary}</strong><small>{new Date(entry.createdAt).toLocaleString(locale === "fr" ? "fr-FR" : locale === "ru" ? "ru-RU" : "en-US")} · {entry.operations.length} {tr("opération(s) réversible(s)", "reversible operation(s)", "обратимых операций")}</small></div>
              <button type="button" className="button button-secondary" onClick={() => undoApplication(entry.id)} disabled={Boolean(undoing) || applying}>
                {undoing === entry.id ? <LoaderCircle size={14} className="spin" /> : <Undo2 size={14} />}
                {tr("Annuler l'application", "Undo application", "Отменить применение")}
              </button>
            </div>
          ))}
        </section>
      )}
    </div>
  );
}
