"use client";

import Link from "@/components/AppLink";
import { useAppRouter } from "@/components/AppLink";
import { ArrowUpRight, Check, EyeOff, MessageCircle, MoreHorizontal, RotateCcw } from "lucide-react";
import { useLocale } from "@/components/Providers";
import { AIButton, Menu, Segmented } from "@/components/ui";
import type { Severity } from "@/components/review/shared";
import { severityLabel, type ItemStatus } from "@/components/review/model";
import styles from "./Review.module.css";

export type Evidence = { quote: string; source?: string; href?: string };

export type ObservationCardProps = {
  severity?: Severity;
  /** Category, already translated. */
  category: string;
  title: string;
  explanation?: string;
  suggestion?: string;
  /** Quoted passages. Two or more are shown side by side (coherence evidence). */
  quotes?: Evidence[];
  location?: { label: string; href: string };
  status: ItemStatus;
  /** Label of the "done" state: Corrigée, Résolue, Traitée. */
  doneLabel: string;
  select?: { checked: boolean; onChange: (checked: boolean) => void; disabled?: boolean };
  /** Buttons shown while the item is open. */
  actions?: React.ReactNode;
  onReopen?: () => void;
  /** Small message under the text (no proposal possible, passage not found…). */
  notice?: React.ReactNode;
  /** The correction proposal, when there is one. */
  children?: React.ReactNode;
};

/** One thing to look at: what, where, why — and what to do about it. */
export function ObservationCard({ severity, category, title, explanation, suggestion, quotes = [], location, status, doneLabel, select, actions, onReopen, notice, children }: ObservationCardProps) {
  const { tr } = useLocale();
  const open = status === "open";
  return (
    <li className={`${styles.card}${open ? "" : ` ${styles.cardClosed}`}`} data-status={status} data-severity={severity}>
      {select && open && (
        <label className={styles.cardSelect}>
          <input type="checkbox" checked={select.checked} disabled={select.disabled} onChange={(event) => select.onChange(event.target.checked)} aria-label={tr(`Sélectionner : ${title}`, `Select: ${title}`, `Выбрать: ${title}`)} />
        </label>
      )}
      <div className={styles.cardBody}>
        <div className={styles.cardMeta}>
          {severity && <span className={`${styles.severity} ${styles[`severity-${severity}`]}`}><span className={styles.severityDot} aria-hidden="true" />{severityLabel(tr, severity)}</span>}
          <span className={styles.category}>{category}</span>
          {location && <Link href={location.href} className={styles.location}>{location.label}<ArrowUpRight size={12} aria-hidden="true" /></Link>}
          {!open && <span className={`badge ${status === "done" ? "badge-success" : ""} ${styles.stateBadge}`}>{status === "done" ? <Check size={11} /> : <EyeOff size={11} />}{status === "done" ? doneLabel : tr("Ignorée", "Ignored", "Пропущено")}</span>}
        </div>
        <h3 className={styles.cardTitle}>{title}</h3>
        {explanation && <p className={styles.cardText}>{explanation}</p>}
        {quotes.length > 0 && (
          <div className={quotes.length > 1 ? styles.evidence : undefined}>
            {quotes.map((item, index) => (
              <figure key={index} className={styles.quote}>
                <blockquote>« {item.quote} »</blockquote>
                {item.source && (
                  <figcaption>
                    {item.href ? <Link href={item.href} className={styles.location}>{item.source}<ArrowUpRight size={12} aria-hidden="true" /></Link> : item.source}
                  </figcaption>
                )}
              </figure>
            ))}
          </div>
        )}
        {suggestion && open && <p className={styles.suggestion}><strong>{tr("Piste", "Direction", "Направление")}</strong> {suggestion}</p>}
        {notice && open && <p className={styles.notice}>{notice}</p>}
        {children}
        {open && !children && actions && <div className={styles.actions}>{actions}</div>}
        {!open && onReopen && (
          <div className={styles.actions}>
            <button type="button" className="btn btn-ghost btn-sm" onClick={onReopen}><RotateCcw size={13} />{tr("Rouvrir", "Reopen", "Открыть снова")}</button>
          </div>
        )}
      </div>
    </li>
  );
}

/** The standard actions of an open item: propose a correction, ignore, and a menu to open or discuss it in the manuscript. */
export function ItemActions({ onPropose, proposeLabel, busy, disabled, onIgnore, ignoreLabel, openHref, discussHref, extra }: {
  onPropose?: () => void;
  proposeLabel?: string;
  busy?: boolean;
  disabled?: boolean;
  onIgnore?: () => void;
  ignoreLabel?: string;
  openHref?: string;
  discussHref?: string;
  /** Additional buttons placed after the proposal button (e.g. Marquer résolue). */
  extra?: React.ReactNode;
}) {
  const { tr } = useLocale();
  const router = useAppRouter();
  return (
    <>
      {onPropose && <AIButton size="sm" busy={busy} disabled={disabled} onClick={onPropose}>{proposeLabel || tr("Proposer une correction", "Propose a correction", "Предложить исправление")}</AIButton>}
      {extra}
      {onIgnore && <button type="button" className="btn btn-ghost btn-sm" onClick={onIgnore}>{ignoreLabel || tr("Ignorer", "Ignore", "Пропустить")}</button>}
      {(openHref || discussHref) && (
        <Menu
          label={tr("Autres actions", "More actions", "Другие действия")}
          trigger={<MoreHorizontal size={16} />}
          triggerClassName="btn btn-icon btn-ghost btn-sm"
          items={[
            ...(openHref ? [{ label: tr("Ouvrir dans le manuscrit", "Open in the manuscript", "Открыть в рукописи"), icon: <ArrowUpRight size={15} />, onSelect: () => router.push(openHref) }] : []),
            ...(discussHref ? [{ label: tr("En discuter avec l’assistant", "Discuss with the assistant", "Обсудить с помощником"), icon: <MessageCircle size={15} />, onSelect: () => router.push(discussHref) }] : []),
          ]}
        />
      )}
    </>
  );
}

/** Ouvertes / done / Ignorées, with counts. */
export function StatusFilter({ value, onChange, counts, doneLabel }: { value: ItemStatus; onChange: (value: ItemStatus) => void; counts: Record<ItemStatus, number>; doneLabel: string }) {
  const { tr } = useLocale();
  return (
    <Segmented
      size="sm"
      label={tr("Filtrer par état", "Filter by state", "Фильтр по состоянию")}
      value={value}
      onChange={onChange}
      options={[
        { value: "open", label: `${tr("Ouvertes", "Open", "Открытые")} · ${counts.open}` },
        { value: "done", label: `${doneLabel} · ${counts.done}` },
        { value: "ignored", label: `${tr("Ignorées", "Ignored", "Пропущенные")} · ${counts.ignored}` },
      ]}
    />
  );
}
