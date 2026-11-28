"use client";

import Link from "@/components/AppLink";
import { useEffect, useMemo, useRef, useState } from "react";
import { CheckCircle2, Circle, ListTree, Pause, Play, Square } from "lucide-react";
import { useLocale } from "@/components/Providers";
import { useProject } from "@/components/project/ProjectProvider";
import { AIButton, Banner, EmptyState, PageHeader, ProgressBar, Segmented, Spinner, useConfirm } from "@/components/ui";
import { countWords, findScene, formatNumber } from "@/lib/text";
import type { BookProject } from "@/lib/types";
import { isSceneInFlight, useDrafting, type DraftRun } from "./useDrafting";
import styles from "./Draft.module.css";

type Scope = "all" | "chapter" | "pick";

/** Same estimate as the server: the chapter's word target spread over its scenes. */
function sceneTarget(project: BookProject, sceneId: string): number {
  const found = findScene(project, sceneId);
  if (!found) return 0;
  return Math.max(350, Math.min(3000, Math.round((found.chapter.wordTarget || 2400) / Math.max(1, found.chapter.scenes.length))));
}

export default function DraftPage() {
  const { tr } = useLocale();
  const { project } = useProject();
  const drafting = useDrafting();
  const { run } = drafting;
  const base = `/projects/${project.id}`;
  const busy = run?.phase === "running" || run?.phase === "pausing";

  // Leaving while the AI writes: warn (the current scene is still finished and saved).
  useEffect(() => {
    if (!busy) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [busy]);

  const scenes = project.chapters.flatMap((chapter) => chapter.scenes);

  return (
    <div className="page">
      <PageHeader
        back={{ href: `${base}/plan`, label: tr("Plan", "Outline", "План") }}
        title={tr("Rédaction automatique", "Automatic drafting", "Автоматическое написание")}
        subtitle={tr(
          "L’IA écrit les scènes prévues l’une après l’autre, en suivant votre plan, votre brief et ce que le manuscrit établit déjà.",
          "The AI writes the planned scenes one after another, following your outline, your brief and what the manuscript already establishes.",
          "ИИ пишет запланированные сцены одну за другой, следуя плану, замыслу и уже написанному тексту.",
        )}
      />
      {!scenes.length ? (
        <div className="card">
          <EmptyState
            icon={<ListTree size={26} />}
            title={tr("Aucune scène à rédiger", "No scene to draft", "Нет сцен для написания")}
            description={tr("La rédaction automatique écrit les scènes de votre plan. Commencez par construire le plan.", "Automatic drafting writes the scenes of your outline. Start by building the outline.", "Автонаписание пишет сцены из плана. Сначала постройте план.")}
            actions={<Link href={`${base}/plan`} className="btn btn-primary">{tr("Construire le plan", "Build the outline", "Построить план")}</Link>}
          />
        </div>
      ) : run ? (
        run.phase === "finished" ? <Summary run={run} onAgain={drafting.reset} /> : <Running run={run} drafting={drafting} />
      ) : (
        <Setup onStart={drafting.start} />
      )}
    </div>
  );
}

function Setup({ onStart }: { onStart: (queue: string[], rewrite: boolean) => void }) {
  const { tr, locale } = useLocale();
  const { project } = useProject();
  const { confirm } = useConfirm();
  const [scope, setScope] = useState<Scope>("all");
  const [chapterId, setChapterId] = useState(project.chapters.find((chapter) => chapter.scenes.length)?.id || "");
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [rewrite, setRewrite] = useState(false);

  // ?chapter=<id> preselects that chapter, once, when the page opens.
  const urlRead = useRef(false);
  useEffect(() => {
    if (urlRead.current) return;
    urlRead.current = true;
    const requested = new URLSearchParams(window.location.search).get("chapter");
    if (requested && project.chapters.some((chapter) => chapter.id === requested)) {
      setScope("chapter");
      setChapterId(requested);
    }
  }, [project.chapters]);

  const queue = useMemo(() => {
    const candidates = scope === "all"
      ? project.chapters.flatMap((chapter) => chapter.scenes)
      : scope === "chapter"
        ? project.chapters.find((chapter) => chapter.id === chapterId)?.scenes || []
        : project.chapters.flatMap((chapter) => chapter.scenes).filter((scene) => picked.has(scene.id));
    return candidates.filter((scene) => !isSceneInFlight(scene.id) && ((scope !== "all" && rewrite) || !scene.text?.trim()));
  }, [scope, chapterId, picked, rewrite, project.chapters]);

  const rewritten = queue.filter((scene) => scene.text?.trim());
  const estimate = queue.reduce((sum, scene) => sum + sceneTarget(project, scene.id), 0);
  const unwrittenTotal = project.chapters.flatMap((chapter) => chapter.scenes).filter((scene) => !scene.text?.trim() && !isSceneInFlight(scene.id)).length;
  const background = project.chapters.flatMap((chapter) => chapter.scenes).find((scene) => isSceneInFlight(scene.id));

  async function launch() {
    if (!queue.length) return;
    if (rewritten.length) {
      const words = rewritten.reduce((sum, scene) => sum + countWords(scene.text), 0);
      const ok = await confirm({
        title: tr(
          `Réécrire ${rewritten.length} scène${rewritten.length > 1 ? "s" : ""} déjà rédigée${rewritten.length > 1 ? "s" : ""} ?`,
          `Rewrite ${rewritten.length} already written ${rewritten.length === 1 ? "scene" : "scenes"}?`,
          `Переписать написанные сцены (${rewritten.length})?`,
        ),
        description: tr(
          `Leur texte actuel (${formatNumber(words, locale)} mots) sera remplacé. Chaque ancienne version reste dans l’historique de la scène et peut être restaurée depuis le manuscrit.`,
          `Their current text (${formatNumber(words, locale)} words) will be replaced. Each previous version stays in the scene’s history and can be restored from the manuscript.`,
          `Текущий текст (${formatNumber(words, locale)} слов) будет заменён. Прежние версии останутся в истории сцены.`,
        ),
        confirmLabel: tr("Réécrire", "Rewrite", "Переписать"),
        destructive: true,
      });
      if (!ok) return;
    }
    onStart(queue.map((scene) => scene.id), rewrite && scope !== "all");
  }

  const togglePick = (ids: string[], on: boolean) => setPicked((current) => {
    const next = new Set(current);
    for (const id of ids) { if (on) next.add(id); else next.delete(id); }
    return next;
  });

  return (
    <section className={`card ${styles.setup}`} aria-labelledby="scope-title">
      <div className={styles.setupHead}>
        <h2 id="scope-title" className={styles.cardTitle}>{tr("Que faut-il écrire ?", "What should be written?", "Что написать?")}</h2>
        <Segmented
          label={tr("Portée", "Scope", "Объём")}
          value={scope}
          onChange={setScope}
          options={[
            { value: "all", label: tr("Tout le plan", "Whole outline", "Весь план") },
            { value: "chapter", label: tr("Un chapitre", "One chapter", "Одна глава") },
            { value: "pick", label: tr("Au choix", "Pick scenes", "Выбрать") },
          ]}
        />
      </div>

      {background && (
        <Banner tone="ai" icon={<Spinner size={15} />}>
          {tr(
            `« ${background.title || "Scène sans titre"} » est encore en cours d’écriture ; elle sera enregistrée dans un instant.`,
            `“${background.title || "Untitled scene"}” is still being written; it will be saved in a moment.`,
            `«${background.title || "Сцена без названия"}» ещё пишется и скоро сохранится.`,
          )}
        </Banner>
      )}

      {scope === "all" && (
        <p className="muted">
          {unwrittenTotal
            ? tr(
              `Les ${unwrittenTotal} scène${unwrittenTotal > 1 ? "s" : ""} encore vide${unwrittenTotal > 1 ? "s" : ""}, dans l’ordre du livre. Les scènes déjà rédigées ne sont pas touchées.`,
              `The ${unwrittenTotal} still empty ${unwrittenTotal === 1 ? "scene" : "scenes"}, in book order. Scenes already written are left alone.`,
              `Пустые сцены (${unwrittenTotal}) по порядку книги. Написанные сцены не затрагиваются.`,
            )
            : tr("Toutes les scènes du plan sont déjà rédigées. Choisissez un chapitre ou des scènes pour les réécrire.", "Every scene of the outline is already written. Choose a chapter or scenes to rewrite them.", "Все сцены уже написаны. Выберите главу или сцены, чтобы переписать их.")}
        </p>
      )}

      {scope === "chapter" && (
        <label className={styles.chapterSelect}>
          <span className="field-label">{tr("Chapitre", "Chapter", "Глава")}</span>
          <select className="select" value={chapterId} onChange={(event) => setChapterId(event.target.value)}>
            {project.chapters.map((chapter) => (
              <option key={chapter.id} value={chapter.id} disabled={!chapter.scenes.length}>
                {chapter.number}. {chapter.title || tr("Sans titre", "Untitled", "Без названия")} ({chapter.scenes.filter((scene) => !scene.text?.trim()).length}/{chapter.scenes.length})
              </option>
            ))}
          </select>
        </label>
      )}

      {scope === "pick" && (
        <div className={styles.pickList}>
          {project.chapters.filter((chapter) => chapter.scenes.length).map((chapter) => {
            const ids = chapter.scenes.map((scene) => scene.id);
            const all = ids.every((id) => picked.has(id));
            const some = ids.some((id) => picked.has(id));
            return (
              <fieldset key={chapter.id} className={styles.pickGroup}>
                <legend className="sr-only">{tr(`Chapitre ${chapter.number}`, `Chapter ${chapter.number}`, `Глава ${chapter.number}`)}</legend>
                <label className={`checkbox ${styles.pickChapter}`}>
                  <input
                    type="checkbox"
                    checked={all}
                    ref={(element) => { if (element) element.indeterminate = some && !all; }}
                    onChange={(event) => togglePick(ids, event.target.checked)}
                  />
                  <strong className="truncate">{chapter.number}. {chapter.title || tr("Sans titre", "Untitled", "Без названия")}</strong>
                </label>
                {chapter.scenes.map((scene) => {
                  const words = countWords(scene.text);
                  return (
                    <label key={scene.id} className={`checkbox ${styles.pickScene}`}>
                      <input type="checkbox" checked={picked.has(scene.id)} onChange={(event) => togglePick([scene.id], event.target.checked)} />
                      <span className="truncate grow">{scene.title || tr("Scène sans titre", "Untitled scene", "Сцена без названия")}</span>
                      <span className="caption tabular">{words ? tr(`${formatNumber(words, locale)} mots`, `${formatNumber(words, locale)} words`, `${formatNumber(words, locale)} сл.`) : tr("vide", "empty", "пусто")}</span>
                    </label>
                  );
                })}
              </fieldset>
            );
          })}
        </div>
      )}

      {scope !== "all" && (
        <label className="checkbox">
          <input type="checkbox" checked={rewrite} onChange={(event) => setRewrite(event.target.checked)} />
          <span>{tr("Réécrire aussi les scènes déjà rédigées", "Also rewrite scenes already written", "Переписать и уже написанные сцены")}</span>
        </label>
      )}

      <div className={styles.launch}>
        <div className={styles.estimate} aria-live="polite">
          <strong className="tabular">
            {tr(`${queue.length} scène${queue.length > 1 ? "s" : ""}`, `${queue.length} ${queue.length === 1 ? "scene" : "scenes"}`, `Сцен: ${queue.length}`)}
          </strong>
          {queue.length > 0 && (
            <span className="muted tabular">
              {tr(`environ ${formatNumber(Math.round(estimate / 100) * 100, locale)} mots`, `about ${formatNumber(Math.round(estimate / 100) * 100, locale)} words`, `около ${formatNumber(Math.round(estimate / 100) * 100, locale)} слов`)}
              {rewritten.length > 0 && tr(` · ${rewritten.length} à réécrire`, ` · ${rewritten.length} to rewrite`, ` · переписать: ${rewritten.length}`)}
            </span>
          )}
        </div>
        <AIButton variant="solid" size="md" onClick={launch} disabled={!queue.length}>{tr("Lancer la rédaction", "Start drafting", "Начать написание")}</AIButton>
      </div>
      <p className="caption">
        {tr(
          "Chaque scène est enregistrée dès qu’elle est écrite. Vous pouvez mettre en pause ou arrêter à tout moment sans rien perdre.",
          "Each scene is saved as soon as it is written. You can pause or stop at any time without losing anything.",
          "Каждая сцена сохраняется сразу. Можно приостановить или остановить в любой момент без потерь.",
        )}
      </p>
    </section>
  );
}

function Running({ run, drafting }: { run: DraftRun; drafting: ReturnType<typeof useDrafting> }) {
  const { tr, locale } = useLocale();
  const { project } = useProject();
  const liveRef = useRef<HTMLDivElement>(null);
  const sceneId = run.queue[Math.min(run.index, run.queue.length - 1)];
  const current = findScene(project, sceneId);
  const produced = run.results.reduce((sum, result) => sum + result.words, 0) + countWords(run.live);
  const doneIds = new Set(run.results.map((result) => result.sceneId));
  const paragraphs = run.live.split(/\n\s*\n/).map((part) => part.trim()).filter(Boolean);
  const active = run.phase === "running" || run.phase === "pausing";

  useEffect(() => {
    const element = liveRef.current;
    if (element) element.scrollTop = element.scrollHeight;
  }, [run.live]);

  const position = Math.min(run.index + 1, run.queue.length);
  const status = run.phase === "paused"
    ? tr("En pause", "Paused", "Пауза")
    : run.phase === "pausing"
      ? tr("Pause à la fin de cette scène…", "Pausing after this scene…", "Пауза после этой сцены…")
      : run.phase === "error"
        ? tr("Interrompu", "Interrupted", "Прервано")
        : tr("Rédaction en cours", "Writing", "Пишется");

  return (
    <div className={styles.running}>
      <section className={`card ${styles.progressCard}`} aria-live="polite">
        <div className={styles.progressHead}>
          <div className={styles.progressText}>
            <span className="eyebrow">{status} · {tr(`Scène ${position} sur ${run.queue.length}`, `Scene ${position} of ${run.queue.length}`, `Сцена ${position} из ${run.queue.length}`)}</span>
            <h2 className={styles.currentTitle}>
              {current
                ? `${tr(`Chapitre ${current.chapter.number}`, `Chapter ${current.chapter.number}`, `Глава ${current.chapter.number}`)} · ${current.scene.title || tr("Scène sans titre", "Untitled scene", "Сцена без названия")}`
                : "—"}
            </h2>
            <span className="caption tabular">{tr(`${formatNumber(produced, locale)} mots écrits`, `${formatNumber(produced, locale)} words written`, `Написано слов: ${formatNumber(produced, locale)}`)}</span>
          </div>
          <div className={styles.controls}>
            {run.phase === "running" && (
              <button type="button" className="btn btn-secondary" onClick={drafting.pause}><Pause size={15} aria-hidden="true" />{tr("Mettre en pause", "Pause", "Пауза")}</button>
            )}
            {(run.phase === "paused" || run.phase === "pausing") && (
              <button type="button" className="btn btn-secondary" onClick={drafting.resume}><Play size={15} aria-hidden="true" />{tr("Reprendre", "Resume", "Продолжить")}</button>
            )}
            <button type="button" className="btn btn-danger-ghost" onClick={drafting.stop}><Square size={14} aria-hidden="true" />{tr("Arrêter", "Stop", "Остановить")}</button>
          </div>
        </div>
        <ProgressBar value={(run.results.length + run.skipped) / Math.max(1, run.queue.length)} tone="ai" label={tr("Progression", "Progress", "Прогресс")} />
      </section>

      {run.phase === "error" && run.error && (
        <Banner
          tone="error"
          title={tr("Cette scène n’a pas pu être écrite", "This scene could not be written", "Не удалось написать сцену")}
          actions={(
            <>
              {run.error.setup && <Link href="/settings#ai" className="btn btn-secondary btn-sm">{tr("Ouvrir les Réglages", "Open Settings", "Открыть настройки")}</Link>}
              <button type="button" className="btn btn-primary btn-sm" onClick={drafting.resume}>{tr("Réessayer", "Try again", "Повторить")}</button>
            </>
          )}
        >
          {run.error.message} {tr("Les scènes déjà écrites sont enregistrées.", "Scenes already written are saved.", "Уже написанные сцены сохранены.")}
        </Banner>
      )}

      {active && (
        <p className={`caption ${styles.leaveHint}`}>
          {tr(
            "Vous pouvez quitter cette page : la scène en cours sera terminée et enregistrée, puis la rédaction s’arrêtera. Relancez-la plus tard, les scènes écrites seront sautées.",
            "You can leave this page: the current scene will be finished and saved, then drafting stops. Start it again later; written scenes are skipped.",
            "Можно уйти со страницы: текущая сцена будет дописана и сохранена, затем написание остановится.",
          )}
        </p>
      )}

      <div className={styles.workspace}>
        <div ref={liveRef} className={`${styles.live} ${paragraphs.length ? "" : styles.liveEmpty} prose`} aria-label={tr("Texte en cours d’écriture", "Text being written", "Текст в процессе")}>
          {paragraphs.length
            ? paragraphs.map((paragraph, index) => <p key={index}>{paragraph}</p>)
            : (
              <div className={styles.liveWaiting}>
                {active ? <><Spinner size={16} />{tr("L’IA relit le plan et la scène précédente…", "The AI is reading the outline and the previous scene…", "ИИ читает план и предыдущую сцену…")}</> : tr("La rédaction reprendra ici.", "Drafting will resume here.", "Написание продолжится здесь.")}
              </div>
            )}
        </div>
        <ol className={styles.queue} aria-label={tr("Scènes à écrire", "Scenes to write", "Сцены к написанию")}>
          {run.queue.map((id, index) => {
            const found = findScene(project, id);
            const done = doneIds.has(id);
            const isCurrent = index === run.index && !done;
            const result = run.results.find((item) => item.sceneId === id);
            return (
              <li key={id} className={`${styles.queueItem} ${isCurrent ? styles.queueCurrent : ""} ${done ? styles.queueDone : ""}`}>
                <span className={styles.queueIcon} aria-hidden="true">
                  {done ? <CheckCircle2 size={15} /> : isCurrent && active ? <Spinner size={14} /> : <Circle size={14} />}
                </span>
                <span className={styles.queueText}>
                  <span className="truncate">{found ? found.scene.title || tr("Scène sans titre", "Untitled scene", "Сцена без названия") : tr("Scène supprimée", "Deleted scene", "Сцена удалена")}</span>
                  <span className="caption">{found ? tr(`Chapitre ${found.chapter.number}`, `Chapter ${found.chapter.number}`, `Глава ${found.chapter.number}`) : ""}{result ? ` · ${formatNumber(result.words, locale)} ${tr("mots", "words", "сл.")}` : ""}</span>
                </span>
              </li>
            );
          })}
        </ol>
      </div>
    </div>
  );
}

function Summary({ run, onAgain }: { run: DraftRun; onAgain: () => void }) {
  const { tr, locale } = useLocale();
  const { project } = useProject();
  const base = `/projects/${project.id}`;
  const words = run.results.reduce((sum, result) => sum + result.words, 0);
  const first = run.results[0]?.sceneId;
  const count = run.results.length;
  const remaining = run.queue.length - run.index;

  return (
    <section className={`card ${styles.summary}`} aria-labelledby="summary-title">
      <div className={styles.summaryIcon} aria-hidden="true"><CheckCircle2 size={26} /></div>
      <h2 id="summary-title" className={styles.summaryTitle}>
        {count === 0
          ? tr("Aucune scène n’a été écrite", "No scene was written", "Ни одна сцена не написана")
          : run.stopped
            ? tr("Rédaction arrêtée", "Drafting stopped", "Написание остановлено")
            : tr("Rédaction terminée", "Drafting finished", "Написание завершено")}
      </h2>
      <p className="muted">
        {tr(
          `${count} scène${count > 1 ? "s" : ""} rédigée${count > 1 ? "s" : ""} · ${formatNumber(words, locale)} mots`,
          `${count} ${count === 1 ? "scene" : "scenes"} written · ${formatNumber(words, locale)} words`,
          `Написано сцен: ${count} · ${formatNumber(words, locale)} слов`,
        )}
        {run.stopped && remaining > 0 && tr(` · ${remaining} restante${remaining > 1 ? "s" : ""}`, ` · ${remaining} left`, ` · осталось ${remaining}`)}
      </p>
      {count > 0 && (
        <ul className={`list ${styles.summaryList}`}>
          {run.results.map((result) => {
            const found = findScene(project, result.sceneId);
            if (!found) return null;
            return (
              <li key={result.sceneId}>
                <Link href={`${base}/write?scene=${result.sceneId}`} className="list-row">
                  <span className="list-row-main">
                    <strong className="truncate">{found.scene.title || tr("Scène sans titre", "Untitled scene", "Сцена без названия")}</strong>
                    <span>{tr(`Chapitre ${found.chapter.number}`, `Chapter ${found.chapter.number}`, `Глава ${found.chapter.number}`)} · {formatNumber(result.words, locale)} {tr("mots", "words", "слов")}</span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      <div className={styles.summaryActions}>
        {first && <Link href={`${base}/write?scene=${first}`} className="btn btn-primary">{tr("Lire dans le manuscrit", "Read in the manuscript", "Читать в рукописи")}</Link>}
        {first && <Link href={`${base}/review`} className="btn btn-secondary">{tr("Réviser", "Revise", "Редактировать")}</Link>}
        <button type="button" className="btn btn-ghost" onClick={onAgain}>{tr("Rédiger d’autres scènes", "Draft other scenes", "Написать другие сцены")}</button>
      </div>
    </section>
  );
}
