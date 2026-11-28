import styles from "./settings.module.css";

export function SettingsSection({ id, icon, title, description, tone, children }: {
  id: string;
  icon: React.ReactNode;
  title: string;
  description?: string;
  /** "ai" tints the icon in violet (the AI section). */
  tone?: "ai";
  children: React.ReactNode;
}) {
  return (
    <section id={id} className={styles.section} aria-labelledby={`${id}-title`}>
      <header className={styles.sectionHeader}>
        <span className={`${styles.sectionIcon}${tone === "ai" ? ` ${styles.sectionIconAI}` : ""}`} aria-hidden="true">{icon}</span>
        <div>
          <h2 id={`${id}-title`}>{title}</h2>
          {description && <p>{description}</p>}
        </div>
      </header>
      {children}
    </section>
  );
}

/** A rounded group of rows (inset grouped list). */
export function SettingsGroup({ children, label }: { children: React.ReactNode; label?: string }) {
  return <div className={styles.group} role="group" aria-label={label}>{children}</div>;
}

/** Label and explanation on the left, control on the right (stacked on phones). */
export function SettingsRow({ label, description, children, labelFor }: {
  label: React.ReactNode;
  description?: React.ReactNode;
  children?: React.ReactNode;
  /** id of the control, so the label is clickable. */
  labelFor?: string;
}) {
  return (
    <div className={styles.row}>
      <div className={styles.rowText}>
        {labelFor ? <label htmlFor={labelFor} className={styles.rowLabel}>{label}</label> : <span className={styles.rowLabel}>{label}</span>}
        {description && <span className={styles.rowDescription}>{description}</span>}
      </div>
      {children && <div className={styles.rowControl}>{children}</div>}
    </div>
  );
}

/** Full-width content inside a group. */
export function SettingsBlock({ children }: { children: React.ReactNode }) {
  return <div className={styles.block}>{children}</div>;
}
