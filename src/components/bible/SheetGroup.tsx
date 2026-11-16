import styles from "@/components/bible/bible.module.css";

/** A titled group of fields inside a character or place sheet (Identité, Psychologie…). */
export function SheetGroup({ title, description, children }: { title: string; description?: string; children: React.ReactNode }) {
  return (
    <section className={styles.group}>
      <header className={styles.groupHead}>
        <h3>{title}</h3>
        {description && <p>{description}</p>}
      </header>
      <div className={styles.groupBody}>{children}</div>
    </section>
  );
}
