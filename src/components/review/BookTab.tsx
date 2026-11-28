"use client";

import Link from "@/components/AppLink";
import { useCallback, useMemo, useRef, useState } from "react";
import { BookOpenCheck, CircleAlert, MoreHorizontal, Sparkles, Undo2 } from "lucide-react";
import { useLocale } from "@/components/Providers";
import { useProject } from "@/components/project/ProjectProvider";
import { AIButton, EmptyState, Menu, useToast } from "@/components/ui";
import { postAI } from "@/lib/ai-client";
import {
  applyEditorialChanges,
  editorialChangeTarget,
  recordEditorialApplication,
  undoEditorialApplication,
  validateEditorialChange,
  type EditorialChange,
  type EditorialProposal,
} from "@/lib/editorial-changes";
import { formatDate } from "@/lib/text";
import type { BookProject, BookReview, ReviewObservation } from "@/lib/types";
import { categoryLabel, plural, statusOf, type ItemStatus, type Tr } from "@/components/review/model";
import { ItemActions, ObservationCard, StatusFilter } from "@/components/review/ObservationCard";
import { DiffText, DiffToggle } from "@/components/review/ProposalView";
import type { BookAnalysisResponse } from "@/components/review/shared";
import { RunError, RunProgress, useAIRun } from "@/components/review/useAIRun";
import styles from "./Review.module.css";

/** Where a change lands, in the author's words: "Chapitre 3", "Personnage · Camille Dumas"… */
function targetLabel(tr: Tr, project: BookProject, change: EditorialChange): string {
  if (change.kind === "append") {
    return change.collection === "chapters" ? tr("Ajout au plan", "Added to the plan", "Добавление в план")
      : change.collection === "locations" ? tr("Ajout à l’univers", "Added to the world", "Добавление в мир")
        : change.collection === "plotThreads" ? tr("Nouveau fil d’intrigue", "New plot thread", "Новая сюжетная линия")
          : tr("Ajout à la chronologie", "Added to the timeline", "Добавление в хронологию");
  }
  const id = change.entityId;
  if (change.collection === "project") return tr("Brief", "Brief", "Бриф");
  if (change.collection === "characters") return `${tr("Personnage", "Character", "Персонаж")} · ${project.characters.find((item) => item.id === id)?.name || ""}`;
  if (change.collection === "chapters") return `${tr("Chapitre", "Chapter", "Глава")} ${project.chapters.find((item) => item.id === id)?.number ?? ""}`;
  if (change.collection === "scenes") {
    const chapter = project.chapters.find((item) => item.scenes.some((scene) => scene.id === id));
    return `${tr("Chapitre", "Chapter", "Глава")} ${chapter?.number ?? ""} › ${chapter?.scenes.find((scene) => scene.id === id)?.title || ""}`;
  }
  if (change.collection === "locations") return `${tr("Lieu", "Place", "Место")} · ${project.locations.find((item) => item.id === id)?.name || ""}`;
  if (change.collection === "plotThreads") return `${tr("Fil d’intrigue", "Plot thread", "Сюжетная линия")} · ${project.plotThreads.find((item) => item.id === id)?.title || ""}`;
  return `${tr("Chronologie", "Timeline", "Хронология")} · ${project.timelineEvents.find((item) => item.id === id)?.label || ""}`;
}

function addedLine(item: Record<string, unknown>): string {
  const title = String(item.title || item.name || item.label || "");
  const detail = String(item.summary || item.description || "");
  return detail ? `${title} — ${detail}` : title;
}

/** Révision › Roman: whole-book analysis, field-level corrections applied reversibly, and their history. */
export function BookTab({ onOpenChapter }: { onOpenChapter: (id: string) => void }) {
  const { tr, locale } = useLocale();
  const { project, update } = useProject();
  const { toast } = useToast();
  const analysis = useAIRun();
  const proposing = useAIRun();
  const [filter, setFilter] = useState<ItemStatus>("open");
  const [picked, setPicked] = useState<string[]>([]);
  const [proposals, setProposals] = useState<Record<string, EditorialProposal>>({});
  const [checked, setChecked] = useState<string[]>([]);
  const [requested, setRequested] = useState<string[]>([]);
  const [view, setView] = useState<"diff" | "new">("diff");
  const projectRef = useRef(project);
  projectRef.current = project;

  const review = project.bookReview;
  const observations = useMemo(() => review?.observations || [], [review]);
  const history = project.editorialHistory || [];
  const hasPlan = project.chapters.length > 0;

  const setStatus = useCallback((ids: string[], status: ReviewObservation["status"]) => update((current) => (current.bookReview
    ? { ...current, bookReview: { ...current.bookReview, observations: current.bookReview.observations.map((item) => (ids.includes(item.id) ? { ...item, status } : item)) } }
    : current)), [update]);

  const analyze = () => void analysis.run(tr("Analyse du roman…", "Analysing the novel…", "Анализ романа…"), async (signal) => {
    const result = await postAI<BookAnalysisResponse>("/api/ai/analyze-project", { project: projectRef.current, locale }, { signal });
    const ignored = observations.filter((item) => item.status === "ignored");
    const next: BookReview = {
      analyzedAt: new Date().toISOString(),
      assessment: result.assessment,
      observations: result.observations.map((item) => (ignored.some((old) => old.title === item.title) ? { ...item, status: "ignored" as const } : item)),
    };
    update((current) => ({ ...current, bookReview: next }));
    setProposals({});
    setChecked([]);
    setPicked([]);
    setFilter("open");
  });

  /** Every proposed change with its owner; two changes of the same field are in conflict: one at most can be applied. */
  const changes = useMemo(() => {
    const flat = Object.entries(proposals).flatMap(([observationId, proposal]) => proposal.changes.map((change) => ({ observationId, change, target: editorialChangeTarget(change) })));
    return flat.map((entry) => ({
      ...entry,
      conflict: flat.some((other) => other !== entry && other.target === entry.target),
      stale: !validateEditorialChange(project, entry.change),
    }));
  }, [proposals, project]);
  const selected = changes.filter((entry) => checked.includes(entry.change.id) && !entry.stale);

  /** One request per observation (each needs its own fields); new changes are pre-selected unless they conflict with a selected one. */
  const propose = (targets: ReviewObservation[]) => {
    if (!targets.length) return;
    setRequested(targets.map((item) => item.id));
    setPicked([]);
    const label = targets.length > 1 ? tr("Préparation des corrections…", "Preparing the corrections…", "Готовлю исправления…") : tr("Préparation de la correction…", "Preparing the correction…", "Готовлю исправление…");
    void proposing.run(label, async (signal, report) => {
      for (const [index, observation] of targets.entries()) {
        report({ label, done: index, total: targets.length });
        const raw = await postAI<EditorialProposal>("/api/ai/propose-editorial-fix", { project: projectRef.current, observation, locale }, { signal });
        // Change ids are only unique inside one answer: prefix them with their observation.
        const proposal: EditorialProposal = { ...raw, changes: raw.changes.map((change) => ({ ...change, id: `${observation.id}:${change.id}` })) };
        setProposals((current) => {
          const next = { ...current, [observation.id]: proposal };
          setChecked((selection) => {
            const kept = selection.filter((id) => !id.startsWith(`${observation.id}:`));
            const taken = new Set(Object.values(next).flatMap((item) => item.changes).filter((change) => kept.includes(change.id)).map(editorialChangeTarget));
            for (const change of proposal.changes) {
              const target = editorialChangeTarget(change);
              if (taken.has(target)) continue;
              taken.add(target);
              kept.push(change.id);
            }
            return kept;
          });
          return next;
        });
        setRequested((current) => current.filter((id) => id !== observation.id));
      }
    }).finally(() => setRequested([]));
  };

  const toggleChange = (change: EditorialChange, on: boolean) => setChecked((current) => {
    const target = editorialChangeTarget(change);
    // Choosing a change deselects the ones that would write the same field.
    const rivals = on ? changes.filter((entry) => entry.target === target).map((entry) => entry.change.id) : [];
    const next = current.filter((id) => id !== change.id && !rivals.includes(id));
    return on ? [...next, change.id] : next;
  });

  const discard = (observationId: string) => {
    setProposals((current) => Object.fromEntries(Object.entries(current).filter(([id]) => id !== observationId)));
    setChecked((current) => current.filter((id) => !id.startsWith(`${observationId}:`)));
  };

  const undo = (entryId: string) => {
    const out = { undone: 0, kept: 0 };
    update((current) => {
      const result = undoEditorialApplication(current, entryId);
      out.undone = result.undone.length;
      out.kept = result.skipped.length;
      return result.undone.length ? result.project : current;
    });
    if (!out.undone) {
      toast(tr("Rien à annuler : ces éléments ont été modifiés depuis, vos changements sont conservés.", "Nothing to undo: these items were edited since, your changes are kept.", "Отменять нечего: эти элементы с тех пор изменены, ваши правки сохранены."), { tone: "error" });
      return;
    }
    toast(tr(`${plural(out.undone, "modification annulée", "modifications annulées")}`, `${plural(out.undone, "change undone", "changes undone")}`, `Отменено изменений: ${out.undone}`), {
      tone: "success",
      description: out.kept ? tr(`${plural(out.kept, "élément modifié depuis a été conservé", "éléments modifiés depuis ont été conservés")}.`, `${plural(out.kept, "item edited since was kept", "items edited since were kept")}.`, `Изменённые позже элементы сохранены: ${out.kept}.`) : undefined,
    });
  };

  const apply = () => {
    const wanted = selected.map((entry) => entry.change);
    const out: { applied: string[]; entryId: string | null } = { applied: [], entryId: null };
    const owners = new Set(selected.map((entry) => entry.observationId));
    update((current) => {
      const result = applyEditorialChanges(current, wanted);
      if (!result.applied.length) return current;
      const count = result.applied.length;
      const recorded = recordEditorialApplication(
        result.project,
        tr(plural(count, "modification appliquée", "modifications appliquées"), plural(count, "change applied", "changes applied"), `Применено изменений: ${count}`),
        result.inverseOperations,
      );
      out.applied = result.applied;
      out.entryId = recorded.entryId;
      const corrected = selected.filter((entry) => result.applied.includes(entry.change.id)).map((entry) => entry.observationId);
      return recorded.project.bookReview
        ? { ...recorded.project, bookReview: { ...recorded.project.bookReview, observations: recorded.project.bookReview.observations.map((item) => (corrected.includes(item.id) ? { ...item, status: "corrected" as const } : item)) } }
        : recorded.project;
    });
    if (!out.applied.length) {
      toast(tr("Rien n’a été appliqué : ces éléments ont changé depuis la proposition. Redemandez une correction.", "Nothing was applied: these items changed since the proposal. Ask for a correction again.", "Ничего не применено: элементы изменились после предложения. Запросите исправление снова."), { tone: "error" });
      return;
    }
    // The proposals of the corrected observations are done with, including the conflicting alternatives.
    setProposals((current) => Object.fromEntries(Object.entries(current).filter(([id]) => !owners.has(id))));
    setChecked((current) => current.filter((id) => ![...owners].some((owner) => id.startsWith(`${owner}:`))));
    const entryId = out.entryId;
    toast(tr(`${plural(out.applied.length, "modification enregistrée", "modifications enregistrées")}`, `${plural(out.applied.length, "change saved", "changes saved")}`, `Сохранено изменений: ${out.applied.length}`), {
      tone: "success",
      description: tr("Vous pouvez l’annuler à tout moment dans l’historique des corrections.", "You can undo it at any time in the corrections history.", "Отменить можно в любой момент в истории исправлений."),
      action: entryId ? { label: tr("Annuler", "Undo", "Отменить"), onClick: () => { undo(entryId); setStatus([...owners], "open"); } } : undefined,
    });
  };

  const counts: Record<ItemStatus, number> = { open: 0, done: 0, ignored: 0 };
  for (const item of observations) counts[statusOf(item)] += 1;
  const shown = observations.filter((item) => statusOf(item) === filter);
  const busy = analysis.busy || proposing.busy;
  const pickable = observations.filter((item) => item.status === "open" && !proposals[item.id]);
  const chosen = picked.filter((id) => pickable.some((item) => item.id === id));

  return (
    <section className="section" aria-label={tr("Analyse du roman", "Novel analysis", "Анализ романа")}>
      <div className={styles.tabHead}>
        <div className={styles.tabHeadMain}>
          <h2>{tr("Le roman dans son ensemble", "The novel as a whole", "Роман в целом")}</h2>
          {review && <span className={styles.meta}>{tr("Analysé le", "Analysed on", "Анализ от")} {formatDate(review.analyzedAt, locale)}</span>}
        </div>
        {review && (
          <div className={styles.tabHeadActions}>
            <Menu
              label={tr("Autres actions de l’analyse", "More analysis actions", "Другие действия анализа")}
              trigger={<MoreHorizontal size={18} />}
              items={[{ label: tr("Analyser à nouveau", "Analyse again", "Проанализировать снова"), icon: <Sparkles size={15} />, disabled: busy, onSelect: analyze }]}
            />
          </div>
        )}
      </div>

      {analysis.progress && <RunProgress progress={analysis.progress} onStop={analysis.stop} />}
      {analysis.error && <RunError error={analysis.error} onDismiss={analysis.clearError} />}
      {proposing.progress && <RunProgress progress={proposing.progress} onStop={proposing.stop} />}
      {proposing.error && <RunError error={proposing.error} onDismiss={proposing.clearError} />}

      {!review ? (
        <EmptyState
          icon={<BookOpenCheck size={26} />}
          title={tr("Analysez le roman dans son ensemble", "Analyse the novel as a whole", "Проанализируйте роман целиком")}
          description={hasPlan
            ? tr("Structure, rythme, arcs des personnages, fils laissés ouverts, promesses non tenues, écarts avec le synopsis. Chaque observation peut devenir une correction du brief, du plan ou des fiches, toujours réversible.", "Structure, pacing, character arcs, threads left open, unpaid promises, gaps with the synopsis. Each observation can become a correction of the brief, the plan or the sheets, always reversible.", "Структура, темп, арки персонажей, незакрытые линии, невыполненные обещания, расхождения с синопсисом. Каждое замечание можно превратить в обратимую правку брифа, плана или карточек.")
            : tr("L’analyse s’appuie sur le plan du roman. Créez d’abord quelques chapitres.", "The analysis works on the plan of the novel. Create a few chapters first.", "Анализ опирается на план романа. Сначала создайте несколько глав.")}
          actions={hasPlan
            ? <AIButton variant="solid" busy={analysis.busy} disabled={busy} onClick={analyze}>{tr("Analyser le roman", "Analyse the novel", "Проанализировать роман")}</AIButton>
            : <Link href={`/projects/${project.id}/plan`} className="btn btn-primary">{tr("Ouvrir le plan", "Open the plan", "Открыть план")}</Link>}
        />
      ) : (
        <>
          {review.assessment && (
            <div className={`card ${styles.assessment}`}>
              <div className="eyebrow">{tr("Diagnostic", "Diagnosis", "Диагноз")}</div>
              <p>{review.assessment}</p>
            </div>
          )}

          <div className={styles.listHead}>
            <h3>{tr("À examiner", "To look at", "К рассмотрению")}</h3>
            <StatusFilter value={filter} onChange={setFilter} counts={counts} doneLabel={tr("Corrigées", "Corrected", "Исправленные")} />
          </div>
          {!shown.length && (
            <p className="muted">{filter === "open"
              ? tr("Aucune observation ouverte : la structure du roman tient.", "No open observation: the structure of the novel holds.", "Открытых замечаний нет: структура романа держится.")
              : tr("Rien dans cette liste.", "Nothing in this list.", "В этом списке пусто.")}</p>
          )}

          <ul className={styles.items}>
            {shown.map((observation) => {
              const chapter = project.chapters.find((item) => item.id === observation.chapterId);
              const proposal = proposals[observation.id];
              const own = changes.filter((entry) => entry.observationId === observation.id);
              return (
                <ObservationCard
                  key={observation.id}
                  severity={observation.severity}
                  category={categoryLabel(tr, observation.category)}
                  title={observation.title}
                  explanation={observation.explanation}
                  suggestion={observation.suggestion}
                  location={chapter ? { label: `${tr("Chapitre", "Chapter", "Глава")} ${chapter.number} · ${chapter.title}`, href: `/projects/${project.id}/plan?chapter=${chapter.id}` } : undefined}
                  status={statusOf(observation)}
                  doneLabel={tr("Corrigée", "Corrected", "Исправлено")}
                  select={!proposal ? { checked: chosen.includes(observation.id), disabled: busy, onChange: (on) => setPicked((current) => (on ? [...current, observation.id] : current.filter((id) => id !== observation.id))) } : undefined}
                  onReopen={() => setStatus([observation.id], "open")}
                  actions={(
                    <ItemActions
                      onPropose={() => propose([observation])}
                      busy={requested.includes(observation.id)}
                      disabled={busy}
                      onIgnore={() => setStatus([observation.id], "ignored")}
                      extra={chapter && chapter.scenes.some((scene) => scene.text?.trim())
                        ? <button type="button" className="btn btn-ghost btn-sm" onClick={() => onOpenChapter(chapter.id)}>{tr("Réviser ce chapitre", "Revise this chapter", "Редактировать главу")}</button>
                        : undefined}
                    />
                  )}
                >
                  {proposal && (
                    <div className={styles.changes}>
                      <div className={styles.changesHead}>
                        <p className={styles.rationale}>{proposal.summary}</p>
                        {own.some((entry) => entry.change.kind === "replace") && <DiffToggle view={view} onChange={setView} />}
                      </div>
                      {!own.length && (
                        <p className={styles.proposalWarning}><CircleAlert size={14} />{tr("Aucune modification sûre n’a pu être proposée : cette observation demande une décision de votre part.", "No safe change could be proposed: this observation needs a decision from you.", "Безопасных изменений предложить не удалось: здесь нужно ваше решение.")}</p>
                      )}
                      {own.map(({ change, conflict, stale }) => (
                        <div key={change.id} className={styles.change} data-conflict={conflict}>
                          <label className={styles.cardSelect}>
                            <input type="checkbox" checked={checked.includes(change.id) && !stale} disabled={stale} onChange={(event) => toggleChange(change, event.target.checked)} aria-label={tr(`Sélectionner : ${change.label}`, `Select: ${change.label}`, `Выбрать: ${change.label}`)} />
                          </label>
                          <div className={styles.changeBody}>
                            <div><span className={styles.changeLabel}>{change.label}</span> <span className={styles.changeTarget}>· {targetLabel(tr, project, change)}</span></div>
                            {change.kind === "replace"
                              ? <DiffText before={change.before} after={change.after} view={view} />
                              : <ul className={styles.added}>{change.items.map((item) => <li key={String(item.id)}>{addedLine(item)}</li>)}</ul>}
                            <p className={styles.rationale}>{change.reason}</p>
                            {stale
                              ? <p className={styles.proposalWarning}><CircleAlert size={14} />{tr("Cet élément a changé depuis la proposition : elle ne peut plus être appliquée.", "This item changed since the proposal: it can no longer be applied.", "Элемент изменился после предложения: его больше нельзя применить.")}</p>
                              : conflict && <p className={styles.proposalWarning}><CircleAlert size={14} />{tr("En conflit avec une autre proposition sur le même champ : une seule peut être appliquée.", "Conflicts with another proposal on the same field: only one can be applied.", "Конфликтует с другим предложением по тому же полю: применить можно только одно.")}</p>}
                          </div>
                        </div>
                      ))}
                      <div className={styles.actions}>
                        {own.some((entry) => entry.stale) && <button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={() => { discard(observation.id); propose([observation]); }}>{tr("Redemander", "Ask again", "Запросить снова")}</button>}
                        <button type="button" className="btn btn-ghost btn-sm" onClick={() => discard(observation.id)}>{tr("Refuser la proposition", "Decline the proposal", "Отклонить предложение")}</button>
                      </div>
                    </div>
                  )}
                </ObservationCard>
              );
            })}
          </ul>

          {(selected.length > 0 || chosen.length > 0) && (
            <div className={styles.selectionBar}>
              <span>{selected.length > 0
                ? plural(selected.length, tr("modification sélectionnée", "change selected", "изменение выбрано"), tr("modifications sélectionnées", "changes selected", "изменений выбрано"))
                : plural(chosen.length, tr("observation sélectionnée", "observation selected", "замечание выбрано"), tr("observations sélectionnées", "observations selected", "замечаний выбрано"))}</span>
              <div className={styles.actions}>
                {chosen.length > 0 && <AIButton size="sm" variant={selected.length ? "soft" : "solid"} busy={proposing.busy} disabled={busy} onClick={() => propose(pickable.filter((item) => chosen.includes(item.id)))}>{tr("Corriger les observations sélectionnées", "Correct the selected observations", "Исправить выбранные замечания")}</AIButton>}
                {selected.length > 0 && <button type="button" className="btn btn-primary btn-sm" onClick={apply}>{tr(`Appliquer ${plural(selected.length, "modification", "modifications")}`, `Apply ${plural(selected.length, "change", "changes")}`, `Применить изменений: ${selected.length}`)}</button>}
              </div>
            </div>
          )}
        </>
      )}

      {history.length > 0 && (
        <section className="section" aria-label={tr("Historique des corrections", "Corrections history", "История исправлений")}>
          <div className={styles.listHead}><h3>{tr("Historique des corrections", "Corrections history", "История исправлений")}</h3></div>
          <div className={`list ${styles.history}`}>
            {[...history].reverse().map((entry) => (
              <div key={entry.id} className={`list-row ${styles.historyRow}`}>
                <div className="list-row-main">
                  <strong>{entry.summary}</strong>
                  <span>{formatDate(entry.createdAt, locale, { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" })}</span>
                </div>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => undo(entry.id)}><Undo2 size={14} />{tr("Annuler cette correction", "Undo this correction", "Отменить это исправление")}</button>
              </div>
            ))}
          </div>
        </section>
      )}
    </section>
  );
}
