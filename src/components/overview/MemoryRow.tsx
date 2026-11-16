"use client";

import { Brain } from "lucide-react";
import { useLocale } from "@/components/Providers";
import { useProject } from "@/components/project/ProjectProvider";
import { Spinner } from "@/components/ui";
import styles from "@/components/overview/Overview.module.css";

/** One discreet row about the novel memory: state, switch, refresh now. */
export function MemoryRow() {
  const { tr } = useLocale();
  const { memory, stats } = useProject();

  const state = !memory.enabled
    ? tr("En pause", "Paused", "Приостановлена")
    : memory.running
    ? tr("Mise à jour en cours…", "Updating…", "Обновление…")
    : memory.pending > 0
      ? tr(`${memory.pending} scène${memory.pending > 1 ? "s" : ""} à mémoriser`, `${memory.pending} ${memory.pending === 1 ? "scene" : "scenes"} to memorise`, `Сцен к запоминанию: ${memory.pending}`)
      : stats.writtenScenes > 0
        ? tr("À jour", "Up to date", "Актуальна")
        : tr("Rien à mémoriser pour l’instant", "Nothing to memorise yet", "Пока нечего запоминать");

  return (
    <section className={`panel ${styles.memory}`} aria-labelledby="memory-title">
      <span className={styles.memoryIcon} aria-hidden="true"><Brain size={17} /></span>
      <div className={styles.memoryText}>
        <div className="row row-wrap">
          <strong id="memory-title">{tr("Mémoire du roman", "Novel memory", "Память романа")}</strong>
          <span className={`caption ${styles.memoryState}`} aria-live="polite">
            {memory.running && <Spinner size={12} />}
            {state}
          </span>
        </div>
        <p className="caption">
          {tr(
            "L’assistant garde un résumé de chaque scène écrite pour rester cohérent avec ce que dit vraiment votre manuscrit.",
            "The assistant keeps a digest of every written scene to stay consistent with what your manuscript really says.",
            "Помощник хранит краткое содержание каждой написанной сцены, чтобы не расходиться с рукописью.",
          )}
        </p>
      </div>
      <div className={styles.memoryActions}>
        {memory.enabled && memory.pending > 0 && !memory.running && (
          <button type="button" className="btn btn-secondary btn-sm" onClick={memory.refreshNow}>
            {tr("Mettre à jour maintenant", "Update now", "Обновить сейчас")}
          </button>
        )}
        <label className="switch" title={tr("Mise à jour automatique", "Automatic update", "Автообновление")}>
          <input type="checkbox" checked={memory.enabled} onChange={(event) => memory.setEnabled(event.target.checked)} />
          <span className="sr-only">{tr("Mise à jour automatique de la mémoire", "Automatic memory update", "Автообновление памяти")}</span>
        </label>
      </div>
    </section>
  );
}
