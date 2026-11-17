"use client";

import { ChevronRight } from "lucide-react";
import styles from "@/components/bible/brief.module.css";

/** A titled section of the brief that folds; its open state is owned by the screen (and remembered there). */
export function Disclosure({ id, title, summary, progress, open, onToggle, children }: {
  id: string;
  title: string;
  /** One line under the title: what this section is for. */
  summary: string;
  /** Completion, e.g. "3 sur 5". */
  progress: { filled: number; total: number; label: string };
  open: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}) {
  const complete = progress.filled === progress.total;
  return (
    <section id={id} className={`${styles.section}${open ? ` ${styles.sectionOpen}` : ""}`} aria-labelledby={`${id}-title`}>
      <h2 className={styles.sectionTitle} id={`${id}-title`}>
        <button type="button" className={styles.sectionToggle} aria-expanded={open} aria-controls={`${id}-body`} onClick={onToggle}>
          <ChevronRight size={16} className={styles.sectionChevron} aria-hidden="true" />
          <span className={styles.sectionText}>
            <span className={styles.sectionName}>{title}</span>
            <span className={styles.sectionSummary}>{summary}</span>
          </span>
          <span className={`${styles.sectionProgress}${complete ? ` ${styles.sectionComplete}` : ""}`} title={progress.label}>
            <span className="sr-only">{progress.label}</span>
            <span aria-hidden="true" className="tabular">{progress.filled}/{progress.total}</span>
          </span>
        </button>
      </h2>
      {open && <div id={`${id}-body`} className={`${styles.sectionBody} fade-in`}>{children}</div>}
    </section>
  );
}
