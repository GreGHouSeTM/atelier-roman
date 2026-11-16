"use client";

import { useState } from "react";
import { ChevronDown, GitBranch, Plus, Trash2 } from "lucide-react";
import { useLocale } from "@/components/Providers";
import { useProject } from "@/components/project/ProjectProvider";
import { AutoTextarea, EmptyState, Field, Segmented, useToast } from "@/components/ui";
import { emptyThread } from "@/components/bible/entities";
import type { PlotThread } from "@/lib/types";
import styles from "@/components/bible/world.module.css";

/** Fils d'intrigue: the questions the story opens and must close. Compact rows that expand to edit. */
export function ThreadsEditor() {
  const { tr } = useLocale();
  const { project, update } = useProject();
  const { toast } = useToast();
  const [openId, setOpenId] = useState<string | null>(null);
  const threads = project.plotThreads;

  const statusLabel: Record<PlotThread["status"], string> = {
    open: tr("Ouvert", "Open", "Открыта"),
    paused: tr("En pause", "Paused", "На паузе"),
    resolved: tr("Résolu", "Resolved", "Решена"),
  };

  function change(id: string, fields: Partial<PlotThread>) {
    update((current) => ({ ...current, plotThreads: current.plotThreads.map((item) => (item.id === id ? { ...item, ...fields } : item)) }));
  }

  function add() {
    const thread = emptyThread();
    update((current) => ({ ...current, plotThreads: [...current.plotThreads, thread] }));
    setOpenId(thread.id);
  }

  function remove(thread: PlotThread) {
    const index = threads.findIndex((item) => item.id === thread.id);
    update((current) => ({ ...current, plotThreads: current.plotThreads.filter((item) => item.id !== thread.id) }));
    toast(tr("Fil d’intrigue supprimé", "Plot thread deleted", "Сюжетная линия удалена"), {
      action: {
        label: tr("Annuler", "Undo", "Отменить"),
        onClick: () => update((current) => {
          if (current.plotThreads.some((item) => item.id === thread.id)) return current;
          const plotThreads = [...current.plotThreads];
          plotThreads.splice(Math.min(index, plotThreads.length), 0, thread);
          return { ...current, plotThreads };
        }),
      },
    });
  }

  if (!threads.length) {
    return (
      <div className="card">
        <EmptyState
          icon={<GitBranch size={26} />}
          title={tr("Aucun fil d’intrigue", "No plot threads", "Сюжетных линий нет")}
          description={tr("Un fil, c’est une question que le roman ouvre et devra refermer : un mystère, une promesse, une relation. Les suivre évite d’en oublier en route.", "A thread is a question the novel opens and must close: a mystery, a promise, a relationship. Tracking them keeps you from dropping one along the way.", "Линия — это вопрос, который роман открывает и должен закрыть: тайна, обещание, отношения. Отслеживая их, вы ничего не потеряете.")}
          actions={<button type="button" className="btn btn-primary" onClick={add}>{tr("Ajouter un fil", "Add a thread", "Добавить линию")}</button>}
        />
      </div>
    );
  }

  return (
    <div className={`stack ${styles.column}`}>
      <div className="row row-between">
        <span className="caption">{threads.filter((item) => item.status === "open").length} {tr("ouverts", "open", "открыто")} · {threads.filter((item) => item.status === "resolved").length} {tr("résolus", "resolved", "решено")}</span>
        <button type="button" className="btn btn-secondary btn-sm" onClick={add}><Plus size={15} aria-hidden="true" />{tr("Ajouter un fil", "Add a thread", "Добавить линию")}</button>
      </div>
      <ul className={styles.rows}>
        {threads.map((thread) => {
          const open = openId === thread.id;
          return (
            <li key={thread.id} className={`${styles.rowItem}${open ? ` ${styles.rowOpen}` : ""}`}>
              <button type="button" className={styles.rowSummary} aria-expanded={open} onClick={() => setOpenId(open ? null : thread.id)}>
                <span className={`${styles.status} ${styles[`status-${thread.status}`]}`}>{statusLabel[thread.status]}</span>
                <span className={styles.rowText}>
                  <strong className="truncate">{thread.title || tr("Fil sans titre", "Untitled thread", "Линия без названия")}</strong>
                  {!open && thread.description && <span className="truncate">{thread.description}</span>}
                </span>
                {thread.startChapter ? <span className={`caption tabular ${styles.rowMeta}`}>{tr(`Ch. ${thread.startChapter}`, `Ch. ${thread.startChapter}`, `Гл. ${thread.startChapter}`)}</span> : null}
                <ChevronDown size={16} className={styles.chevron} aria-hidden="true" />
              </button>
              {open && (
                <div className={`${styles.rowEditor} fade-in`}>
                  <Field label={tr("Titre", "Title", "Название")}>
                    <input id={`thread-title-${thread.id}`} className="input" value={thread.title} autoFocus={!thread.title} placeholder={tr("Ex. : l’origine du signal", "e.g. where the signal comes from", "Например: источник сигнала")} onChange={(event) => change(thread.id, { title: event.target.value })} />
                  </Field>
                  <Field label={tr("La question posée", "The question it raises", "Поставленный вопрос")}>
                    <AutoTextarea className={`textarea ${styles.area}`} minRows={1} value={thread.description} onChange={(event) => change(thread.id, { description: event.target.value })} />
                  </Field>
                  <div className={styles.pair}>
                    <Field label={tr("Commence au chapitre", "Starts in chapter", "Начинается в главе")}>
                      <select className="select" value={thread.startChapter ?? ""} onChange={(event) => change(thread.id, { startChapter: event.target.value ? Number(event.target.value) : null })}>
                        <option value="">{tr("Non précisé", "Not set", "Не указано")}</option>
                        {project.chapters.map((chapter) => <option key={chapter.id} value={chapter.number}>{chapter.number}. {chapter.title || tr("Sans titre", "Untitled", "Без названия")}</option>)}
                        {thread.startChapter && !project.chapters.some((chapter) => chapter.number === thread.startChapter) && <option value={thread.startChapter}>{thread.startChapter}</option>}
                      </select>
                    </Field>
                    <div className={`field ${styles.segmentField}`}>
                      <span className="field-label">{tr("État", "Status", "Состояние")}</span>
                      <Segmented<PlotThread["status"]>
                        size="sm"
                        label={tr("État du fil", "Thread status", "Состояние линии")}
                        value={thread.status}
                        onChange={(status) => change(thread.id, { status })}
                        options={(["open", "paused", "resolved"] as const).map((value) => ({ value, label: statusLabel[value] }))}
                      />
                    </div>
                  </div>
                  <Field label={tr("Résolution prévue", "Intended resolution", "Планируемая развязка")}>
                    <AutoTextarea className={`textarea ${styles.area}`} minRows={1} value={thread.targetResolution} onChange={(event) => change(thread.id, { targetResolution: event.target.value })} />
                  </Field>
                  <div className="row row-between">
                    <button type="button" className="btn btn-danger-ghost btn-sm" onClick={() => remove(thread)}><Trash2 size={14} aria-hidden="true" />{tr("Supprimer", "Delete", "Удалить")}</button>
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOpenId(null)}>{tr("Fermer", "Close", "Закрыть")}</button>
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
