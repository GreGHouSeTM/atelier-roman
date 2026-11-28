"use client";

import { useMemo, useState } from "react";
import { Check, CircleAlert, Pencil, RotateCcw } from "lucide-react";
import { useLocale } from "@/components/Providers";
import { AutoTextarea } from "@/components/ui";
import { diffWords, type DiffPart } from "@/lib/chat";
import styles from "./Review.module.css";

/**
 * Word diff made readable: changes separated only by a space are shown as one removed run followed by one
 * added run, and a passage rewritten almost entirely is shown as "all removed, all added" instead of confetti.
 */
function readableDiff(before: string, after: string): DiffPart[] {
  const parts = diffWords(before, after);
  const kept = parts.filter((part) => part.type === "same").reduce((sum, part) => sum + part.text.replace(/\s/g, "").length, 0);
  if (kept < before.replace(/\s/g, "").length * 0.4) return [{ type: "removed", text: before }, { type: "same", text: " " }, { type: "added", text: after }];
  const out: DiffPart[] = [];
  let removed = "";
  let added = "";
  const flush = () => {
    if (removed) out.push({ type: "removed", text: removed });
    if (added) out.push({ type: "added", text: added });
    removed = "";
    added = "";
  };
  parts.forEach((part, index) => {
    if (part.type === "removed") removed += part.text;
    else if (part.type === "added") added += part.text;
    else if (!part.text.trim() && (removed || added) && parts[index + 1] && parts[index + 1].type !== "same") {
      // A lone space between two changed words belongs to the change.
      if (removed) removed += part.text;
      if (added) added += part.text;
    } else {
      flush();
      out.push(part);
    }
  });
  flush();
  return out;
}

/** Word-level before/after of a passage, with the Différences / Nouveau texte toggle used by every proposal. */
export function DiffText({ before, after, view }: { before: string; after: string; view: "diff" | "new" }) {
  const parts = useMemo(() => (view === "diff" ? readableDiff(before, after) : null), [view, before, after]);
  return (
    <div className={styles.proposalText}>
      {parts
        ? parts.map((part, index) => (part.type === "same"
          ? <span key={index}>{part.text}</span>
          : <span key={index} className={part.type === "added" ? "diff-added" : "diff-removed"}>{part.text}</span>))
        : after}
    </div>
  );
}

export function DiffToggle({ view, onChange }: { view: "diff" | "new"; onChange: (view: "diff" | "new") => void }) {
  const { tr } = useLocale();
  return (
    <div className={styles.toggle} role="group" aria-label={tr("Affichage", "Display", "Вид")}>
      <button type="button" className={view === "diff" ? styles.toggleOn : ""} aria-pressed={view === "diff"} onClick={() => onChange("diff")}>{tr("Différences", "Changes", "Различия")}</button>
      <button type="button" className={view === "new" ? styles.toggleOn : ""} aria-pressed={view === "new"} onClick={() => onChange("new")}>{tr("Nouveau texte", "New text", "Новый текст")}</button>
    </div>
  );
}

type ProposalViewProps = {
  original: string;
  replacement: string;
  rationale?: string;
  stale: boolean;
  overlaps: boolean;
  busy: boolean;
  onAccept: (edited?: string) => void;
  onReject: () => void;
  onAskAgain: () => void;
};

/** A correction proposal on a passage: before/after, then Accepter / Modifier / Refuser. Same gestures as in the manuscript's assistant. */
export function ProposalView({ original, replacement, rationale, stale, overlaps, busy, onAccept, onReject, onAskAgain }: ProposalViewProps) {
  const { tr } = useLocale();
  const [view, setView] = useState<"diff" | "new">("diff");
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");

  return (
    <article className={styles.proposal} data-state={stale ? "stale" : "ready"} aria-label={tr("Proposition de correction", "Correction proposal", "Предложение исправления")}>
      <header className={styles.proposalHead}>
        <span className={styles.proposalKind}>{tr("Proposition", "Proposal", "Предложение")}</span>
        {!editing && <DiffToggle view={view} onChange={setView} />}
      </header>

      {editing ? (
        <AutoTextarea
          className={`textarea ${styles.proposalEditor}`}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          aria-label={tr("Texte proposé", "Proposed text", "Предложенный текст")}
          maxHeight={360}
          minRows={3}
          autoFocus
        />
      ) : <DiffText before={original} after={replacement} view={view} />}

      {rationale && !editing && <p className={styles.rationale}>{rationale}</p>}
      {overlaps && !stale && (
        <p className={styles.proposalWarning}><CircleAlert size={14} />{tr("Chevauche une autre proposition : accepter l’une rendra l’autre caduque.", "Overlaps another proposal: accepting one will make the other obsolete.", "Пересекается с другим предложением: приняв одно, вы сделаете другое неактуальным.")}</p>
      )}

      {stale ? (
        <footer className={styles.proposalFoot}>
          <p className={styles.proposalWarning}><CircleAlert size={14} />{tr("Ce passage a changé depuis la proposition : elle ne peut plus être appliquée.", "This passage changed since the proposal: it can no longer be applied.", "Фрагмент изменился после предложения: его больше нельзя применить.")}</p>
          <div className={styles.actions}>
            <button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={onAskAgain}><RotateCcw size={14} />{tr("Redemander", "Ask again", "Запросить снова")}</button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={onReject}>{tr("Refuser", "Decline", "Отклонить")}</button>
          </div>
        </footer>
      ) : editing ? (
        <footer className={styles.actions}>
          <button type="button" className="btn btn-primary btn-sm" disabled={!draft.trim()} onClick={() => { onAccept(draft); setEditing(false); }}><Check size={14} />{tr("Accepter cette version", "Accept this version", "Принять эту версию")}</button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditing(false)}>{tr("Annuler", "Cancel", "Отмена")}</button>
        </footer>
      ) : (
        <footer className={styles.actions}>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => onAccept()}><Check size={14} />{tr("Accepter", "Accept", "Принять")}</button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setDraft(replacement); setEditing(true); }}><Pencil size={14} />{tr("Modifier", "Edit", "Изменить")}</button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onReject}>{tr("Refuser", "Decline", "Отклонить")}</button>
        </footer>
      )}
    </article>
  );
}
