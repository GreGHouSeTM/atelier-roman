"use client";

import { useMemo } from "react";
import { Check, X } from "lucide-react";
import { useLocale } from "@/components/Providers";
import { diffWords } from "@/lib/chat";
import styles from "@/components/bible/bible.module.css";

/**
 * An AI proposal for one field. When the field already has text, the change is shown word by word
 * (removed / added); nothing is written until the author accepts.
 */
export function ProposalPreview({ label, current, proposal, onAccept, onRefuse }: {
  label: string;
  current: string;
  proposal: string;
  onAccept: () => void;
  onRefuse: () => void;
}) {
  const { tr } = useLocale();
  const before = current.trim();
  const parts = useMemo(() => (before ? diffWords(before, proposal) : null), [before, proposal]);
  const unchanged = before === proposal.trim();

  return (
    <div className={styles.proposal} role="region" aria-label={tr(`Proposition de l’IA : ${label}`, `AI proposal: ${label}`, `Предложение ИИ: ${label}`)}>
      <div className={styles.proposalHead}>
        <span className="badge badge-ai">{tr("Proposition", "Proposal", "Предложение")}</span>
        {parts && !unchanged && <span className="caption">{tr("Texte retiré barré, texte ajouté surligné", "Removed text struck through, added text highlighted", "Удалённое зачёркнуто, добавленное выделено")}</span>}
      </div>
      <p className={styles.proposalText}>
        {parts
          ? parts.map((part, index) => (
            part.type === "same" ? <span key={index}>{part.text}</span>
              : part.type === "added" ? <ins key={index} className="diff-added">{part.text}</ins>
                : <del key={index} className="diff-removed">{part.text}</del>
          ))
          : proposal}
      </p>
      <div className={styles.proposalActions}>
        <button type="button" className="btn btn-sm btn-ghost" onClick={onRefuse}>
          <X size={14} aria-hidden="true" />{tr("Refuser", "Refuse", "Отклонить")}
        </button>
        <button type="button" className="btn btn-sm btn-ai" onClick={onAccept} disabled={unchanged}>
          <Check size={14} aria-hidden="true" />{tr("Accepter", "Accept", "Принять")}
        </button>
      </div>
    </div>
  );
}
