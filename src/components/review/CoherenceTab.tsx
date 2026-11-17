"use client";

import Link from "@/components/AppLink";
import { useCallback, useRef, useState } from "react";
import { Check, CircleAlert, MoreHorizontal, RefreshCw, ShieldCheck, Sparkles } from "lucide-react";
import { useLocale } from "@/components/Providers";
import { useProject } from "@/components/project/ProjectProvider";
import { AIButton, Banner, EmptyState, Menu, Spinner } from "@/components/ui";
import { postAI } from "@/lib/ai-client";
import { allScenes, findScene, formatDate } from "@/lib/text";
import type { CoherenceIssue, CoherenceReport } from "@/lib/types";
import { askAbout, categoryLabel, plural, severityLabel, statusOf, writeHref, type ItemStatus } from "@/components/review/model";
import { ItemActions, ObservationCard, StatusFilter, type Evidence } from "@/components/review/ObservationCard";
import { ProposalView } from "@/components/review/ProposalView";
import { COHERENCE_CATEGORIES, carryCoherenceStates, mergeCoherenceIssues, type CoherenceResponse, type Severity } from "@/components/review/shared";
import { RunError, RunProgress, useAIRun } from "@/components/review/useAIRun";
import { usePassageFixes } from "@/components/review/usePassageFixes";
import styles from "./Review.module.css";

const SEVERITIES: Severity[] = ["high", "medium", "low"];

/** Révision › Cohérence: contradictions between scenes and with the bible, found from the novel memory. */
export function CoherenceTab() {
  const { tr, locale } = useLocale();
  const { project, update, memory } = useProject();
  const check = useAIRun();
  const [filter, setFilter] = useState<ItemStatus>("open");
  const [category, setCategory] = useState<string>("all");
  const projectRef = useRef(project);
  projectRef.current = project;
  /** Passes already done on a long manuscript, so that a retry after an error does not pay for them twice. */
  const resume = useRef<{ passes: number; done: number; issues: CoherenceIssue[] } | null>(null);

  const report = project.coherence;
  const issues = report?.issues || [];
  const writtenCount = allScenes(project).filter((scene) => scene.text?.trim()).length;

  const setStatus = useCallback((id: string, status: CoherenceIssue["status"]) => update((current) => (current.coherence
    ? { ...current, coherence: { ...current.coherence, issues: current.coherence.issues.map((issue) => (issue.id === id ? { ...issue, status } : issue)) } }
    : current)), [update]);

  const fixes = usePassageFixes({
    // An accepted fix carries the issue id suffixed with the scene it corrects.
    onAccepted: (sourceId) => setStatus(sourceId.split("@")[0], "resolved"),
    onUndone: (sourceId) => setStatus(sourceId.split("@")[0], "open"),
  });

  const run = () => {
    const label = tr("Vérification de la cohérence…", "Checking coherence…", "Проверка связности…");
    void check.run(label, async (signal, progress) => {
      const current = projectRef.current;
      const previous = (current.coherence?.issues || []).map(({ id, title }) => ({ id, title }));
      const state = resume.current || (resume.current = { passes: 1, done: 0, issues: [] });
      let sceneCount = writtenCount;
      while (state.done < state.passes) {
        progress({ label, done: state.done, total: state.passes });
        const answer = await postAI<CoherenceResponse>("/api/ai/check-coherence", { project: current, previous, pass: state.done, locale }, { signal });
        state.issues = mergeCoherenceIssues([...state.issues, ...answer.issues]);
        state.passes = answer.passes;
        state.done += 1;
        sceneCount = answer.sceneCount;
      }
      resume.current = null;
      const found = state.issues;
      // What the author already resolved or ignored stays so when the same contradiction is found again.
      update((latest) => {
        const next: CoherenceReport = { checkedAt: new Date().toISOString(), sceneCount, issues: carryCoherenceStates(latest.coherence?.issues || [], found) };
        return { ...latest, coherence: next };
      });
      setFilter("open");
    });
  };

  const counts: Record<ItemStatus, number> = { open: 0, done: 0, ignored: 0 };
  for (const issue of issues) counts[statusOf(issue)] += 1;
  const shown = issues.filter((issue) => statusOf(issue) === filter && (category === "all" || issue.category === category));
  const usedCategories = COHERENCE_CATEGORIES.filter((item) => issues.some((issue) => issue.category === item));
  const busy = check.busy || fixes.busy;
  const sceneLabel = (sceneId: string) => {
    const found = findScene(project, sceneId);
    return found ? `${tr("Chapitre", "Chapter", "Глава")} ${found.chapter.number} › ${found.scene.title}` : "";
  };

  const proposeFor = (issue: CoherenceIssue, sceneId: string) => void fixes.request([{
    id: `${issue.id}@${sceneId}`,
    sceneId,
    title: issue.title,
    explanation: issue.explanation,
    suggestion: issue.suggestion,
    quote: issue.quotes?.find((quote) => quote.sceneId === sceneId)?.quote,
  }]);

  return (
    <section className="section" aria-label={tr("Cohérence narrative", "Narrative coherence", "Связность повествования")}>
      <div className={styles.tabHead}>
        <div className={styles.tabHeadMain}>
          <h2>{tr("Cohérence narrative", "Narrative coherence", "Связность повествования")}</h2>
          {report && <span className={styles.meta}>{tr("Vérifiée le", "Checked on", "Проверено")} {formatDate(report.checkedAt, locale)}{report.sceneCount ? ` · ${plural(report.sceneCount, tr("scène", "scene", "сцена"), tr("scènes", "scenes", "сцен"))}` : ""}</span>}
        </div>
        {report && writtenCount >= 2 && (
          <div className={styles.tabHeadActions}>
            <Menu
              label={tr("Autres actions de la vérification", "More check actions", "Другие действия проверки")}
              trigger={<MoreHorizontal size={18} />}
              items={[{ label: tr("Vérifier à nouveau", "Check again", "Проверить снова"), icon: <Sparkles size={15} />, disabled: busy, onSelect: run }]}
            />
          </div>
        )}
      </div>

      {writtenCount >= 2 && memory.pending > 0 && (
        <Banner
          tone="warning"
          icon={<CircleAlert size={17} />}
          title={tr("La mémoire du roman n’est pas à jour", "The novel memory is not up to date", "Память романа не обновлена")}
          actions={<button type="button" className="btn btn-secondary btn-sm" disabled={memory.running} onClick={memory.refreshNow}>{memory.running ? <Spinner size={13} /> : <RefreshCw size={13} />}{tr("Mettre à jour la mémoire", "Update the memory", "Обновить память")}</button>}
        >
          {tr(
            `La vérification lit ce que la mémoire a retenu de chaque scène. ${plural(memory.pending, "scène a changé", "scènes ont changé")} depuis : mettez la mémoire à jour pour un résultat fiable.`,
            `The check reads what the memory recorded for each scene. ${plural(memory.pending, "scene has", "scenes have")} changed since: update the memory for a reliable result.`,
            `Проверка читает то, что память сохранила о каждой сцене. Изменилось сцен: ${memory.pending}. Обновите память для надёжного результата.`,
          )}
        </Banner>
      )}

      {check.progress && <RunProgress progress={check.progress} onStop={check.stop} />}
      {check.error && <RunError error={check.error} onDismiss={check.clearError} />}
      {fixes.progress && <RunProgress progress={fixes.progress} onStop={fixes.stop} />}
      {fixes.error && <RunError error={fixes.error} onDismiss={fixes.clearError} />}

      {writtenCount < 2 ? (
        <EmptyState
          icon={<ShieldCheck size={26} />}
          title={tr("Pas encore assez de texte à comparer", "Not enough text to compare yet", "Пока недостаточно текста для сравнения")}
          description={tr("La cohérence se vérifie entre les scènes rédigées : il en faut au moins deux. Les contradictions sur les personnages, la chronologie, les événements et l’univers apparaîtront ici.", "Coherence is checked between written scenes: at least two are needed. Contradictions about characters, chronology, events and the world will appear here.", "Связность проверяется между написанными сценами: нужно хотя бы две. Здесь появятся противоречия о персонажах, хронологии, событиях и мире.")}
          actions={<Link href={`/projects/${project.id}/write`} className="btn btn-primary">{tr("Ouvrir le manuscrit", "Open the manuscript", "Открыть рукопись")}</Link>}
        />
      ) : !report ? (
        <EmptyState
          icon={<ShieldCheck size={26} />}
          title={tr("Vérifiez la cohérence du roman", "Check the novel’s coherence", "Проверьте связность романа")}
          description={tr("L’assistant compare ce que chaque scène établit avec les autres scènes et avec vos fiches : âges, apparences, ce que chacun sait, dates, objets, blessures, règles de l’univers.", "The assistant compares what each scene establishes with the other scenes and with your sheets: ages, appearances, what each one knows, dates, objects, injuries, world rules.", "Помощник сравнивает то, что устанавливает каждая сцена, с другими сценами и карточками: возраст, внешность, кто что знает, даты, предметы, травмы, правила мира.")}
          actions={<AIButton variant="solid" busy={check.busy} disabled={busy} onClick={run}>{tr("Vérifier la cohérence", "Check coherence", "Проверить связность")}</AIButton>}
        />
      ) : !issues.length ? (
        <EmptyState
          icon={<Check size={26} />}
          title={tr("Aucune contradiction détectée", "No contradiction detected", "Противоречий не найдено")}
          description={tr(`Vérification du ${formatDate(report.checkedAt, locale)}. Relancez-la après avoir écrit ou modifié des scènes.`, `Checked on ${formatDate(report.checkedAt, locale)}. Run it again after writing or changing scenes.`, `Проверка от ${formatDate(report.checkedAt, locale)}. Запустите снова после изменения сцен.`)}
          actions={<AIButton busy={check.busy} disabled={busy} onClick={run}>{tr("Vérifier à nouveau", "Check again", "Проверить снова")}</AIButton>}
        />
      ) : (
        <>
          <div className={styles.listHead}>
            <h3>{tr("À examiner", "To look at", "К рассмотрению")}</h3>
            <div className={styles.filters}>
              {usedCategories.length > 1 && (
                <select className="select" value={category} onChange={(event) => setCategory(event.target.value)} aria-label={tr("Filtrer par catégorie", "Filter by category", "Фильтр по категории")}>
                  <option value="all">{tr("Toutes les catégories", "All categories", "Все категории")}</option>
                  {usedCategories.map((item) => <option key={item} value={item}>{categoryLabel(tr, item)}</option>)}
                </select>
              )}
              <StatusFilter value={filter} onChange={setFilter} counts={counts} doneLabel={tr("Résolues", "Resolved", "Решённые")} />
            </div>
          </div>
          {!shown.length && (
            <p className="muted">{filter === "open" && category === "all"
              ? tr("Toutes les contradictions sont traitées.", "Every contradiction is handled.", "Все противоречия разобраны.")
              : tr("Rien dans cette liste.", "Nothing in this list.", "В этом списке пусто.")}</p>
          )}

          {SEVERITIES.filter((severity) => shown.some((issue) => issue.severity === severity)).map((severity) => (
            <div key={severity} className="section">
              <div className={`eyebrow ${styles.groupLabel}`}>{severityLabel(tr, severity)}</div>
              <ul className={styles.items}>
                {shown.filter((issue) => issue.severity === severity).map((issue) => {
                  const scenes = issue.sceneIds.filter((id) => findScene(project, id)?.scene.text?.trim());
                  const quotes: Evidence[] = (issue.quotes || []).map((quote) => (quote.sceneId
                    ? { quote: quote.quote, source: sceneLabel(quote.sceneId), href: writeHref(project.id, quote.sceneId) }
                    : { quote: quote.quote, source: tr("Vos fiches (brief, personnages, univers)", "Your sheets (brief, characters, world)", "Ваши карточки (бриф, персонажи, мир)") }));
                  const fixId = scenes.map((id) => `${issue.id}@${id}`).find((id) => fixes.fixes[id]);
                  const fix = fixId ? fixes.fixes[fixId] : undefined;
                  const requesting = scenes.some((id) => fixes.requested.includes(`${issue.id}@${id}`));
                  const failed = scenes.some((id) => fixes.failed[`${issue.id}@${id}`]);
                  return (
                    <ObservationCard
                      key={issue.id}
                      category={categoryLabel(tr, issue.category)}
                      title={issue.title}
                      explanation={issue.explanation}
                      suggestion={issue.suggestion}
                      quotes={quotes}
                      status={statusOf(issue)}
                      doneLabel={tr("Résolue", "Resolved", "Решено")}
                      onReopen={() => setStatus(issue.id, "open")}
                      notice={failed ? <><CircleAlert size={14} />{tr("Aucune correction sûre n’a pu être proposée pour cette scène. Essayez l’autre scène, ou discutez-en avec l’assistant.", "No safe correction could be proposed for this scene. Try the other scene, or discuss it with the assistant.", "Для этой сцены не удалось предложить безопасное исправление. Попробуйте другую сцену или обсудите с помощником.")}</> : undefined}
                      actions={(
                        <>
                          {scenes.length === 1 && <AIButton size="sm" busy={requesting} disabled={busy} onClick={() => proposeFor(issue, scenes[0])}>{tr("Proposer une correction", "Propose a correction", "Предложить исправление")}</AIButton>}
                          {scenes.length > 1 && (
                            <Menu
                              align="start"
                              label={tr("Proposer une correction", "Propose a correction", "Предложить исправление")}
                              trigger={<>{requesting ? <Spinner size={13} /> : <Sparkles size={13} />}{tr("Proposer une correction", "Propose a correction", "Предложить исправление")}</>}
                              triggerClassName="btn btn-ai btn-sm"
                              disabled={busy}
                              items={scenes.map((id) => ({ label: tr(`Corriger « ${findScene(project, id)?.scene.title} »`, `Correct “${findScene(project, id)?.scene.title}”`, `Исправить «${findScene(project, id)?.scene.title}»`), onSelect: () => proposeFor(issue, id) }))}
                            />
                          )}
                          <ItemActions
                            extra={<button type="button" className="btn btn-ghost btn-sm" onClick={() => setStatus(issue.id, "resolved")}><Check size={13} />{tr("Marquer résolue", "Mark resolved", "Отметить решённым")}</button>}
                            onIgnore={() => setStatus(issue.id, "ignored")}
                            openHref={scenes[0] ? writeHref(project.id, scenes[0]) : undefined}
                            discussHref={scenes[0] ? writeHref(project.id, scenes[0], askAbout(tr, issue.title, issue.explanation)) : undefined}
                          />
                        </>
                      )}
                    >
                      {fix && fixId && (
                        <>
                          <p className={styles.meta}>{tr("Correction proposée dans", "Correction proposed in", "Исправление предложено в")} {sceneLabel(fix.sceneId)}</p>
                          <ProposalView {...fix} busy={busy} onAccept={(edited) => fixes.accept(fixId, edited)} onReject={() => fixes.reject(fixId)} onAskAgain={() => { fixes.reject(fixId); proposeFor(issue, fix.sceneId); }} />
                        </>
                      )}
                    </ObservationCard>
                  );
                })}
              </ul>
            </div>
          ))}
        </>
      )}
    </section>
  );
}
