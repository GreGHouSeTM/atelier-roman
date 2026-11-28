"use client";

import Link from "@/components/AppLink";
import { useCallback, useMemo, useRef, useState } from "react";
import { Check, CircleAlert, MoreHorizontal, PenLine, RotateCcw, ScrollText, SpellCheck, Sparkles } from "lucide-react";
import { useLocale } from "@/components/Providers";
import { useProject } from "@/components/project/ProjectProvider";
import { AIButton, Banner, EmptyState, Menu, useToast } from "@/components/ui";
import { postAI } from "@/lib/ai-client";
import { formatDate } from "@/lib/text";
import { resolveAnnotationRange } from "@/lib/text-annotations";
import type { ChapterReview, ReviewObservation, SceneStatus } from "@/lib/types";
import { askAbout, categoryLabel, chapterStateLabel, chapterTracking, plural, statusOf, writeHref, type ItemStatus } from "@/components/review/model";
import { ItemActions, ObservationCard, StatusFilter } from "@/components/review/ObservationCard";
import { ProposalView } from "@/components/review/ProposalView";
import { RewriteSceneDialog } from "@/components/review/RewriteSceneDialog";
import { bySeverity, chapterTextHash, type ChapterReviewResponse, type FixRequestItem } from "@/components/review/shared";
import { RunError, RunProgress, useAIRun } from "@/components/review/useAIRun";
import { usePassageFixes, type NoteRequest } from "@/components/review/usePassageFixes";
import styles from "./Review.module.css";

type ReviewAnswer = ChapterReviewResponse | { groups: string[][] };

/** Révision › Chapitre: the editor's diagnosis of one chapter and the author's notes, each one click away from a correction. */
export function ChapterTab({ chapterId, onChapterChange }: { chapterId: string | null; onChapterChange: (id: string) => void }) {
  const { tr, locale } = useLocale();
  const { project, update } = useProject();
  const { toast } = useToast();
  const [filter, setFilter] = useState<ItemStatus>("open");
  const [selected, setSelected] = useState<string[]>([]);
  const [rewriteOpen, setRewriteOpen] = useState(false);
  const analysis = useAIRun();
  const projectRef = useRef(project);
  projectRef.current = project;
  /** Parts of a long chapter already analysed, so that a retry after an error does not pay for them twice. */
  const resume = useRef<{ key: string; groups: string[][] | null; parts: ChapterReviewResponse[] } | null>(null);

  const chapter = project.chapters.find((item) => item.id === chapterId) || null;
  const tracking = chapter ? chapterTracking(chapter) : null;
  const review = chapter?.review;
  const base = `/projects/${project.id}`;

  const setObservationStatus = useCallback((id: string, status: ReviewObservation["status"]) => update((current) => {
    const owner = current.chapters.find((item) => item.review?.observations.some((observation) => observation.id === id));
    if (!owner?.review) return current;
    const next: ChapterReview = { ...owner.review, observations: owner.review.observations.map((observation) => (observation.id === id ? { ...observation, status } : observation)) };
    return { ...current, chapters: current.chapters.map((item) => (item === owner ? { ...item, review: next } : item)) };
  }), [update]);

  const fixes = usePassageFixes({
    onAccepted: (id) => setObservationStatus(id, "corrected"),
    onUndone: (id) => setObservationStatus(id, "open"),
  });

  const analyze = () => {
    if (!chapter) return;
    const label = tr("Analyse du chapitre…", "Analysing the chapter…", "Анализ главы…");
    void analysis.run(label, async (signal, report) => {
      const current = projectRef.current;
      const target = current.chapters.find((item) => item.id === chapter.id);
      if (!target) return;
      const textHash = chapterTextHash(target);
      const key = `${target.id}:${textHash}`;
      if (resume.current?.key !== key) resume.current = { key, groups: null, parts: [] };
      const state = resume.current;
      const url = "/api/ai/review-chapter";
      if (!state.groups) {
        const first = await postAI<ReviewAnswer>(url, { project: current, chapterId: target.id, locale }, { signal });
        if ("groups" in first) state.groups = first.groups;
        else { state.groups = []; state.parts = [first]; }
      }
      // A chapter too long for one request is analysed group of scenes by group of scenes.
      for (let index = state.parts.length; index < state.groups.length; index += 1) {
        report({ label, done: index, total: state.groups.length });
        state.parts.push(await postAI<ChapterReviewResponse>(url, { project: current, chapterId: target.id, sceneIds: state.groups[index], locale }, { signal }));
      }
      const parts = state.parts;
      resume.current = null;
      const ignored = (target.review?.observations || []).filter((item) => item.status === "ignored");
      const observations = parts.flatMap((part) => part.observations).sort(bySeverity).map((item) => (
        ignored.some((old) => old.sceneId === item.sceneId && (old.quote ? old.quote === item.quote : old.title === item.title)) ? { ...item, status: "ignored" as const } : item
      ));
      const next: ChapterReview = {
        analyzedAt: new Date().toISOString(),
        textHash,
        assessment: parts.map((part) => part.assessment).filter(Boolean).join(" "),
        strengths: [...new Set(parts.flatMap((part) => part.strengths))].slice(0, 4),
        observations,
        ...(parts.some((part) => part.excerpted) ? { partialRead: true } : {}),
      };
      update((latest) => ({ ...latest, chapters: latest.chapters.map((item) => (item.id === target.id ? { ...item, review: next } : item)) }));
      setFilter("open");
      setSelected([]);
    });
  };

  const setApproval = (approved: boolean) => {
    if (!chapter) return;
    const previous = new Map<string, SceneStatus>(chapter.scenes.map((scene) => [scene.id, scene.status]));
    const previousChapter = chapter.status;
    const apply = (statusOf: (sceneId: string, current: SceneStatus, written: boolean) => SceneStatus, chapterStatus: SceneStatus) => update((current) => ({
      ...current,
      chapters: current.chapters.map((item) => (item.id !== chapter.id ? item : {
        ...item,
        status: chapterStatus,
        scenes: item.scenes.map((scene) => ({ ...scene, status: statusOf(scene.id, scene.status, Boolean(scene.text?.trim())) })),
      })),
    }));
    apply((_id, current, written) => (!written ? current : approved ? "approved" : "draft"), approved ? "approved" : "draft");
    toast(
      approved ? tr("Chapitre marqué comme révisé", "Chapter marked as revised", "Глава отмечена как отредактированная") : tr("Chapitre remis en révision", "Chapter back in revision", "Глава возвращена в редактуру"),
      { tone: "success", action: { label: tr("Annuler", "Undo", "Отменить"), onClick: () => apply((id, current) => previous.get(id) ?? current, previousChapter) } },
    );
  };

  const items = useMemo(() => {
    if (!chapter) return { notes: [], observations: [] };
    const notes = chapter.scenes.flatMap((scene) => (scene.annotations || []).map((note) => ({
      note,
      scene,
      status: (note.status === "applied" ? "done" : "open") as ItemStatus,
      located: note.status === "open" && Boolean(resolveAnnotationRange(scene.text || "", note)),
    })));
    return { notes, observations: chapter.review?.observations || [] };
  }, [chapter]);

  const counts: Record<ItemStatus, number> = { open: 0, done: 0, ignored: 0 };
  for (const item of items.notes) counts[item.status] += 1;
  for (const item of items.observations) counts[statusOf(item)] += 1;
  const shownNotes = items.notes.filter((item) => item.status === filter);
  const shownObservations = items.observations.filter((item) => statusOf(item) === filter);
  const hasItems = items.notes.length + items.observations.length > 0;

  const sceneOf = (sceneId?: string) => chapter?.scenes.find((scene) => scene.id === sceneId);
  const fixItem = (observation: ReviewObservation): FixRequestItem | null => (observation.sceneId && sceneOf(observation.sceneId)?.text?.trim()
    ? { id: observation.id, sceneId: observation.sceneId, title: observation.title, explanation: observation.explanation, suggestion: observation.suggestion, quote: observation.quote }
    : null);

  const selectable = new Set([
    ...items.observations.filter((item) => item.status === "open" && fixItem(item) && !fixes.fixes[item.id]).map((item) => item.id),
    ...items.notes.filter((item) => item.located && !fixes.fixes[item.note.id]).map((item) => item.note.id),
  ]);
  const chosen = selected.filter((id) => selectable.has(id));
  const chosenObservations = items.observations.filter((item) => chosen.includes(item.id));
  const chosenNotes = items.notes.filter((item) => chosen.includes(item.note.id));
  const toggle = (id: string, checked: boolean) => setSelected((current) => (checked ? [...current.filter((item) => item !== id), id] : current.filter((item) => item !== id)));

  const requestSelection = () => {
    const requests = chosenObservations.map(fixItem).filter((item): item is FixRequestItem => Boolean(item));
    const notes: NoteRequest[] = chosenNotes.map((item) => ({ sceneId: item.scene.id, annotationId: item.note.id }));
    setSelected([]);
    void fixes.request(requests, notes);
  };

  if (!project.chapters.length) {
    return (
      <EmptyState
        icon={<SpellCheck size={26} />}
        title={tr("Aucun chapitre à réviser", "No chapter to revise", "Нет глав для редактуры")}
        description={tr("La révision s’appuie sur les chapitres du plan. Créez-en un, écrivez ses scènes, puis revenez ici.", "Revision works on the chapters of the plan. Create one, write its scenes, then come back here.", "Редактура опирается на главы плана. Создайте главу, напишите сцены и возвращайтесь.")}
        actions={<Link href={`${base}/plan`} className="btn btn-primary">{tr("Ouvrir le plan", "Open the plan", "Открыть план")}</Link>}
      />
    );
  }

  const fresh = Boolean(review) && !tracking?.outdated;
  const written = Boolean(tracking?.written);
  const busy = analysis.busy || fixes.busy;
  const analyzeLabel = review ? tr("Analyser à nouveau", "Analyse again", "Проанализировать снова") : tr("Analyser le chapitre", "Analyse the chapter", "Проанализировать главу");
  const selectionLabel = chosenNotes.length && !chosenObservations.length
    ? tr("Traiter les notes sélectionnées", "Handle the selected notes", "Обработать выбранные заметки")
    : chosenObservations.length && !chosenNotes.length
      ? tr("Corriger les observations sélectionnées", "Correct the selected observations", "Исправить выбранные замечания")
      : tr("Corriger la sélection", "Correct the selection", "Исправить выбранное");

  return (
    <section className="section" aria-label={tr("Révision du chapitre", "Chapter revision", "Редактура главы")}>
      <div className={styles.tabHead}>
        <div className={styles.tabHeadMain}>
          <select className={`select ${styles.picker}`} value={chapter?.id || ""} onChange={(event) => { setSelected([]); onChapterChange(event.target.value); }} aria-label={tr("Chapitre à réviser", "Chapter to revise", "Глава для редактуры")}>
            {project.chapters.map((item) => (
              <option key={item.id} value={item.id}>{`${item.number}. ${item.title || tr(`Chapitre ${item.number}`, `Chapter ${item.number}`, `Глава ${item.number}`)} — ${chapterStateLabel(tr, chapterTracking(item))}`}</option>
            ))}
          </select>
          {review && <span className={styles.meta}>{tr("Analysé le", "Analysed on", "Анализ от")} {formatDate(review.analyzedAt, locale)}</span>}
        </div>
        {chapter && written && (
          <div className={styles.tabHeadActions}>
            {!fresh && hasItems && <AIButton variant="solid" busy={analysis.busy} disabled={busy} onClick={analyze}>{analyzeLabel}</AIButton>}
            {tracking?.state !== "revised"
              ? <button type="button" className="btn btn-secondary" onClick={() => setApproval(true)}><Check size={15} />{tr("Marquer le chapitre comme révisé", "Mark the chapter as revised", "Отметить главу отредактированной")}</button>
              : <span className="badge badge-success"><Check size={12} />{tr("Chapitre révisé", "Chapter revised", "Глава отредактирована")}</span>}
            <Menu
              label={tr("Autres actions du chapitre", "More chapter actions", "Другие действия с главой")}
              trigger={<MoreHorizontal size={18} />}
              items={[
                ...(fresh ? [{ label: tr("Analyser à nouveau", "Analyse again", "Проанализировать снова"), icon: <Sparkles size={15} />, disabled: busy, onSelect: analyze }] : []),
                { label: tr("Réécrire une scène entière…", "Rewrite a whole scene…", "Переписать сцену целиком…"), icon: <ScrollText size={15} />, onSelect: () => setRewriteOpen(true) },
                ...(tracking?.state === "revised" ? [{ label: tr("Remettre le chapitre en révision", "Put the chapter back in revision", "Вернуть главу в редактуру"), icon: <RotateCcw size={15} />, onSelect: () => setApproval(false) }] : []),
              ]}
            />
          </div>
        )}
      </div>

      {analysis.progress && <RunProgress progress={analysis.progress} onStop={analysis.stop} />}
      {analysis.error && <RunError error={analysis.error} onDismiss={analysis.clearError} />}
      {fixes.progress && <RunProgress progress={fixes.progress} onStop={fixes.stop} />}
      {fixes.error && <RunError error={fixes.error} onDismiss={fixes.clearError} />}

      {chapter && !written ? (
        <EmptyState
          icon={<PenLine size={26} />}
          title={tr("Ce chapitre n’est pas encore rédigé", "This chapter is not written yet", "Эта глава ещё не написана")}
          description={tr("La révision porte sur le texte écrit. Rédigez au moins une scène de ce chapitre pour obtenir un diagnostic.", "Revision works on written text. Write at least one scene of this chapter to get a diagnosis.", "Редактура работает с написанным текстом. Напишите хотя бы одну сцену этой главы.")}
          actions={chapter.scenes[0] && <Link href={writeHref(project.id, chapter.scenes[0].id)} className="btn btn-primary">{tr("Écrire ce chapitre", "Write this chapter", "Писать эту главу")}</Link>}
        />
      ) : chapter && (
        <>
          {review && tracking?.outdated && (
            <Banner tone="warning" icon={<CircleAlert size={17} />} title={tr("Analyse dépassée", "Analysis out of date", "Анализ устарел")}>
              {tr("Le texte du chapitre a changé depuis cette analyse. Les observations peuvent ne plus correspondre : relancez l’analyse quand vous le souhaitez.", "The chapter text changed since this analysis. Observations may no longer match: run the analysis again when you wish.", "Текст главы изменился после анализа. Замечания могут не совпадать: запустите анализ снова, когда захотите.")}
            </Banner>
          )}

          {review?.partialRead && (
            <Banner tone="info" title={tr("Lecture partielle", "Partial read", "Частичное чтение")}>
              {tr(
                "Certaines scènes étaient trop longues pour le quota de l’IA : seuls leur début et leur fin ont été lus. Les observations ne couvrent pas leur milieu. Pour une lecture complète, choisissez la consommation « Équilibrée » dans les Réglages ou utilisez Gemini.",
                "Some scenes were too long for the AI quota: only their opening and end were read. The observations do not cover their middle. For a full read, choose the “Balanced” consumption in Settings or use Gemini.",
                "Некоторые сцены оказались слишком длинными для квоты ИИ: прочитаны только начало и конец. Для полного чтения выберите «Баланс» в настройках или используйте Gemini.",
              )}
            </Banner>
          )}

          {review && (review.assessment || review.strengths.length > 0) && (
            <div className={`card ${styles.assessment}`}>
              <div className="eyebrow">{tr("Diagnostic", "Diagnosis", "Диагноз")}</div>
              {review.strengths.length > 0 && (
                <ul className={styles.strengths} aria-label={tr("Points forts", "Strengths", "Сильные стороны")}>
                  {review.strengths.map((strength) => <li key={strength}><Check size={14} aria-hidden="true" />{strength}</li>)}
                </ul>
              )}
              {review.assessment && <p>{review.assessment}</p>}
            </div>
          )}

          {!hasItems && !review ? (
            <EmptyState
              icon={<SpellCheck size={26} />}
              title={tr("Obtenez le diagnostic de ce chapitre", "Get this chapter’s diagnosis", "Получите диагноз этой главы")}
              description={tr("L’assistant relit le chapitre comme un éditeur : rythme, dialogues, clarté, répétitions, continuité. Chaque observation peut ensuite devenir une correction que vous acceptez ou refusez.", "The assistant reads the chapter like an editor: rhythm, dialogue, clarity, repetitions, continuity. Each observation can then become a correction you accept or decline.", "Помощник читает главу как редактор: ритм, диалоги, ясность, повторы, непрерывность. Каждое замечание можно превратить в правку, которую вы примете или отклоните.")}
              actions={<AIButton variant="solid" busy={analysis.busy} disabled={busy} onClick={analyze}>{analyzeLabel}</AIButton>}
            />
          ) : (
            <>
              <div className={styles.listHead}>
                <h3>{tr("À examiner", "To look at", "К рассмотрению")}</h3>
                <StatusFilter value={filter} onChange={setFilter} counts={counts} doneLabel={tr("Corrigées", "Corrected", "Исправленные")} />
              </div>

              {shownNotes.length + shownObservations.length === 0 && (
                <p className="muted">
                  {filter === "open"
                    ? !review
                      ? tr("Aucune note ouverte dans ce chapitre.", "No open note in this chapter.", "В этой главе нет открытых заметок.")
                      : tr("Tout est traité. Vous pouvez marquer le chapitre comme révisé.", "Everything is handled. You can mark the chapter as revised.", "Всё разобрано. Главу можно отметить отредактированной.")
                    : tr("Rien dans cette liste.", "Nothing in this list.", "В этом списке пусто.")}
                </p>
              )}

              {shownNotes.length > 0 && (
                <>
                  <div className={`eyebrow ${styles.groupLabel}`}>{tr("Notes de l’auteur", "Author’s notes", "Заметки автора")}</div>
                  <ul className={styles.items}>
                    {shownNotes.map(({ note, scene, status, located }) => {
                      const fix = fixes.fixes[note.id];
                      const request = () => void fixes.request([], [{ sceneId: scene.id, annotationId: note.id }]);
                      return (
                        <ObservationCard
                          key={note.id}
                          category={categoryLabel(tr, "note")}
                          title={note.note || tr("Note sans texte", "Empty note", "Пустая заметка")}
                          quotes={[{ quote: note.quote }]}
                          location={{ label: `${tr("Chapitre", "Chapter", "Глава")} ${chapter.number} › ${scene.title}`, href: writeHref(project.id, scene.id) }}
                          status={status}
                          doneLabel={tr("Traitée", "Handled", "Обработана")}
                          select={located && !fix ? { checked: chosen.includes(note.id), onChange: (checked) => toggle(note.id, checked), disabled: busy } : undefined}
                          notice={status === "open" && !located
                            ? <><CircleAlert size={14} />{tr("Le passage de cette note a changé et ne peut plus être retrouvé. Ouvrez-la dans le manuscrit pour la rattacher.", "The passage of this note changed and cannot be found. Open it in the manuscript to re-anchor it.", "Фрагмент этой заметки изменился и не найден. Откройте её в рукописи, чтобы привязать заново.")}</>
                            : fixes.failed[note.id] ? <><CircleAlert size={14} />{tr("Aucune correction sûre n’a pu être proposée pour cette note.", "No safe correction could be proposed for this note.", "Для этой заметки не удалось предложить безопасное исправление.")}</> : undefined}
                          actions={(
                            <ItemActions
                              onPropose={located ? request : undefined}
                              busy={fixes.requested.includes(note.id)}
                              disabled={busy}
                              openHref={writeHref(project.id, scene.id)}
                              discussHref={writeHref(project.id, scene.id, askAbout(tr, note.note, "", note.quote))}
                            />
                          )}
                        >
                          {fix && <ProposalView {...fix} busy={busy} onAccept={(edited) => fixes.accept(note.id, edited)} onReject={() => fixes.reject(note.id)} onAskAgain={() => { fixes.reject(note.id); request(); }} />}
                        </ObservationCard>
                      );
                    })}
                  </ul>
                </>
              )}

              {shownObservations.length > 0 && (
                <>
                  {shownNotes.length > 0 && <div className={`eyebrow ${styles.groupLabel}`}>{tr("Observations de l’analyse", "Observations from the analysis", "Замечания анализа")}</div>}
                  <ul className={styles.items}>
                    {shownObservations.map((observation) => {
                      const scene = sceneOf(observation.sceneId);
                      const request = fixItem(observation);
                      const fix = fixes.fixes[observation.id];
                      const ask = () => { if (request) void fixes.request([request]); };
                      return (
                        <ObservationCard
                          key={observation.id}
                          severity={observation.severity}
                          category={categoryLabel(tr, observation.category)}
                          title={observation.title}
                          explanation={observation.explanation}
                          suggestion={observation.suggestion}
                          quotes={observation.quote ? [{ quote: observation.quote }] : []}
                          location={scene ? { label: `${tr("Chapitre", "Chapter", "Глава")} ${chapter.number} › ${scene.title}`, href: writeHref(project.id, scene.id) } : undefined}
                          status={statusOf(observation)}
                          doneLabel={tr("Corrigée", "Corrected", "Исправлено")}
                          select={request && !fix ? { checked: chosen.includes(observation.id), onChange: (checked) => toggle(observation.id, checked), disabled: busy } : undefined}
                          onReopen={() => setObservationStatus(observation.id, "open")}
                          notice={fixes.failed[observation.id]
                            ? <><CircleAlert size={14} />{tr("Aucune correction sûre n’a pu être proposée. Redemandez-la, ou discutez-en avec l’assistant.", "No safe correction could be proposed. Ask again, or discuss it with the assistant.", "Безопасное исправление предложить не удалось. Запросите снова или обсудите с помощником.")}</>
                            : !request ? tr("Cette observation porte sur l’ensemble du chapitre : discutez-en avec l’assistant ou réécrivez la scène concernée.", "This observation is about the chapter as a whole: discuss it with the assistant or rewrite the scene concerned.", "Это замечание о главе в целом: обсудите его с помощником или перепишите нужную сцену.") : undefined}
                          actions={(
                            <ItemActions
                              onPropose={request ? ask : undefined}
                              busy={fixes.requested.includes(observation.id)}
                              disabled={busy}
                              onIgnore={() => { setObservationStatus(observation.id, "ignored"); toggle(observation.id, false); }}
                              openHref={scene ? writeHref(project.id, scene.id) : undefined}
                              discussHref={writeHref(project.id, (scene || chapter.scenes[0]).id, askAbout(tr, observation.title, observation.explanation, observation.quote))}
                            />
                          )}
                        >
                          {fix && <ProposalView {...fix} busy={busy} onAccept={(edited) => fixes.accept(observation.id, edited)} onReject={() => fixes.reject(observation.id)} onAskAgain={() => { fixes.reject(observation.id); ask(); }} />}
                        </ObservationCard>
                      );
                    })}
                  </ul>
                </>
              )}

              {chosen.length > 0 && (
                <div className={styles.selectionBar}>
                  <span>{plural(chosen.length, tr("élément sélectionné", "item selected", "выбран"), tr("éléments sélectionnés", "items selected", "выбрано"))}</span>
                  <div className={styles.actions}>
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => setSelected([])}>{tr("Tout désélectionner", "Clear selection", "Снять выбор")}</button>
                    <AIButton variant="solid" size="sm" busy={fixes.busy} disabled={busy} onClick={requestSelection}>{selectionLabel}</AIButton>
                  </div>
                </div>
              )}
            </>
          )}
        </>
      )}

      {chapter && <RewriteSceneDialog open={rewriteOpen} onClose={() => setRewriteOpen(false)} chapter={chapter} />}
    </section>
  );
}
