"use client";

import { useMemo, useState } from "react";
import { Check, X } from "lucide-react";
import { useLocale } from "@/components/Providers";
import { Segmented } from "@/components/ui";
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
  // A light edit reads best as a word diff; a rewrite reads best as clean text.
  const heavy = useMemo(() => {
    if (!parts) return false;
    const changed = parts.filter((part) => part.type !== "same").reduce((sum, part) => sum + part.text.length, 0);
    return changed > (before.length + proposal.length) * 0.45;
  }, [parts, before, proposal]);
  const [view, setView] = useState<"diff" | "new">(heavy ? "new" : "diff");
  const showDiff = parts && view === "diff";

  return (
    <div className={styles.proposal} role="region" aria-label={tr(`Proposition de l’IA : ${label}`, `AI proposal: ${label}`, `Предложение ИИ: ${label}`)}>
      <div className={styles.proposalHead}>
        <span className="badge badge-ai">{tr("Proposition", "Proposal", "Предложение")}</span>
        {parts && !unchanged && (
          <Segmented<"diff" | "new">
            size="sm"
            label={tr("Affichage de la proposition", "Proposal view", "Вид предложения")}
            value={view}
            onChange={setView}
            options={[
              { value: "new", label: tr("Nouveau texte", "New text", "Новый текст") },
              { value: "diff", label: tr("Modifications", "Changes", "Изменения") },
            ]}
          />
        )}
      </div>
      <p className={styles.proposalText}>
        {showDiff
          ? parts.map((part, index) => (
            part.type === "same" ? <span key={index}>{part.text}</span>
              : part.type === "added" ? <ins key={index} className="diff-added">{part.text}</ins>
                : <del key={index} className="diff-removed">{part.text}</del>
          ))
          : proposal}
      </p>
      {unchanged && <p className="caption">{tr("L’IA propose de garder le texte tel qu’il est.", "The AI suggests keeping the text as it is.", "ИИ предлагает оставить текст как есть.")}</p>}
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
