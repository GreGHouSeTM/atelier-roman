"use client";

import { useDeferredValue, useMemo, useState } from "react";
import { ArrowUpRight, Check, CircleAlert, FilePlus2, Pencil, Replace, RotateCcw, ScrollText, X } from "lucide-react";
import { useLocale } from "@/components/Providers";
import { AutoTextarea, Spinner } from "@/components/ui";
import { diffWords, type MessageSegment, type ProposalStatus } from "@/lib/chat";
import styles from "./Assistant.module.css";

export type Proposal = Extract<MessageSegment, { type: "proposal" }>;

/**
 * ready: can be applied to the open document. stale: the original passage is not in the text.
 * elsewhere: the proposal is about another document than the one open. writing: still streaming.
 * incomplete: the answer stopped before the end of the block.
 */
export type ProposalState = "ready" | "stale" | "elsewhere" | "writing" | "incomplete";

type ProposalCardProps = {
  proposal: Proposal;
  decision: ProposalStatus | undefined;
  state: ProposalState;
  /** Current text of the document the proposal is about (to compare a full rewrite). */
  documentText: string;
  documentTitle: string;
  isDraft: boolean;
  conversationBusy: boolean;
  onAccept: (replacement?: string) => void;
  onReject: () => void;
  onReopen: () => void;
  onOpenDocument: () => void;
  onAskAgain: () => void;
  onRetry: () => void;
  onReveal: () => void;
};

export function ProposalCard({
  proposal, decision, state, documentText, documentTitle, isDraft, conversationBusy,
  onAccept, onReject, onReopen, onOpenDocument, onAskAgain, onRetry, onReveal,
}: ProposalCardProps) {
  const { tr } = useLocale();
  const [view, setView] = useState<"diff" | "new">("diff");
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");

  // A full rewrite is compared with the live text: let typing take priority over that comparison.
  const liveText = useDeferredValue(documentText);
  const before = proposal.kind === "replace" ? proposal.original : proposal.kind === "rewrite" ? liveText : "";
  const decided = decision === "accepted" || decision === "rejected";
  // A decided full rewrite is not compared again: it would be diffed against a text that has moved on.
  const comparable = Boolean(before.trim()) && state !== "writing" && state !== "incomplete" && !(decided && proposal.kind === "rewrite");
  const parts = useMemo(
    () => (comparable && view === "diff" ? diffWords(before, proposal.replacement) : null),
    [comparable, view, before, proposal.replacement],
  );

  const label = proposal.kind === "replace"
    ? tr("Modification", "Edit", "Правка")
    : proposal.kind === "append"
      ? (isDraft ? tr("Ajout à la fin du brouillon", "Addition at the end of the draft", "Дополнение в конец черновика") : tr("Ajout à la fin de la scène", "Addition at the end of the scene", "Дополнение в конец сцены"))
      : (isDraft ? tr("Réécriture du brouillon", "Rewrite of the draft", "Переписанный черновик") : tr("Réécriture de la scène", "Rewrite of the scene", "Переписанная сцена"));
  const icon = proposal.kind === "replace" ? <Replace size={14} /> : proposal.kind === "append" ? <FilePlus2 size={14} /> : <ScrollText size={14} />;

  return (
    <article className={`${styles.proposal}${decided ? ` ${styles.proposalDecided}` : ""}`} data-state={decided ? decision : state} aria-label={label}>
      <header className={styles.proposalHead}>
        <span className={styles.proposalKind}>{icon}{label}</span>
        {comparable && !editing && !decided && (
          <div className={styles.proposalToggle} role="group" aria-label={tr("Affichage", "Display", "Вид")}>
            <button type="button" className={view === "diff" ? styles.toggleOn : ""} aria-pressed={view === "diff"} onClick={() => setView("diff")}>{tr("Différences", "Changes", "Различия")}</button>
            <button type="button" className={view === "new" ? styles.toggleOn : ""} aria-pressed={view === "new"} onClick={() => setView("new")}>{tr("Nouveau texte", "New text", "Новый текст")}</button>
          </div>
        )}
      </header>

      {editing ? (
        <div className={styles.proposalEdit}>
          <AutoTextarea
            className={`textarea ${styles.proposalEditor}`}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            aria-label={tr("Texte proposé", "Proposed text", "Предложенный текст")}
            maxHeight={360}
            minRows={3}
            autoFocus
          />
          <div className={styles.proposalActions}>
            <button type="button" className="btn btn-primary btn-sm" disabled={!draft.trim() || state !== "ready"} onClick={() => { onAccept(draft); setEditing(false); }}>
              <Check size={14} />{tr("Accepter cette version", "Accept this version", "Принять эту версию")}
            </button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditing(false)}>{tr("Annuler", "Cancel", "Отмена")}</button>
          </div>
        </div>
      ) : (
        <div className={`${styles.proposalText}${decided ? " clamp-3" : ""}`}>
          {parts
            ? parts.map((part, index) => part.type === "same"
              ? <span key={index}>{part.text}</span>
              : <span key={index} className={part.type === "added" ? "diff-added" : "diff-removed"}>{part.text}</span>)
            : proposal.replacement || "…"}
        </div>
      )}

      {!editing && (
        <footer className={styles.proposalFoot}>
          {state === "writing" ? (
            <span className={styles.proposalStatus}><Spinner size={13} />{tr("L'assistant écrit…", "The assistant is writing…", "Помощник пишет…")}</span>
          ) : decision === "accepted" ? (
            <>
              <span className={`badge badge-success ${styles.proposalBadge}`}><Check size={12} />{tr("Acceptée", "Accepted", "Принято")}</span>
              {state !== "elsewhere" && <button type="button" className="btn btn-ghost btn-sm" onClick={onReveal}>{tr("Voir dans le texte", "Show in the text", "Показать в тексте")}</button>}
            </>
          ) : decision === "rejected" ? (
            <>
              <span className={`badge ${styles.proposalBadge}`}><X size={12} />{tr("Refusée", "Declined", "Отклонено")}</span>
              <button type="button" className="btn btn-ghost btn-sm" onClick={onReopen}>{tr("Revoir", "Reconsider", "Пересмотреть")}</button>
            </>
          ) : state === "elsewhere" ? (
            <>
              <span className={styles.proposalNote}>{tr(`Concerne « ${documentTitle} ».`, `About “${documentTitle}”.`, `Относится к «${documentTitle}».`)}</span>
              <button type="button" className="btn btn-secondary btn-sm" onClick={onOpenDocument}><ArrowUpRight size={14} />{isDraft ? tr("Ouvrir le brouillon", "Open the draft", "Открыть черновик") : tr("Ouvrir la scène", "Open the scene", "Открыть сцену")}</button>
            </>
          ) : state === "incomplete" ? (
            <>
              <span className={`${styles.proposalNote} ${styles.proposalWarning}`}><CircleAlert size={14} />{tr("Proposition inachevée : la réponse a été interrompue.", "Unfinished proposal: the answer was interrupted.", "Предложение не завершено: ответ прерван.")}</span>
              <button type="button" className="btn btn-secondary btn-sm" disabled={conversationBusy} onClick={onRetry}><RotateCcw size={14} />{tr("Relancer", "Run again", "Запустить снова")}</button>
            </>
          ) : state === "stale" ? (
            <>
              <span className={`${styles.proposalNote} ${styles.proposalWarning}`}><CircleAlert size={14} />{tr("Ce passage est introuvable dans le texte actuel : la proposition ne peut pas être appliquée telle quelle.", "This passage cannot be found in the current text: the proposal cannot be applied as is.", "Этот фрагмент не найден в текущем тексте: предложение нельзя применить как есть.")}</span>
              <div className={styles.proposalActions}>
                <button type="button" className="btn btn-secondary btn-sm" disabled={conversationBusy} onClick={onAskAgain}><RotateCcw size={14} />{tr("Redemander", "Ask again", "Запросить снова")}</button>
                <button type="button" className="btn btn-ghost btn-sm" onClick={onReject}>{tr("Refuser", "Decline", "Отклонить")}</button>
              </div>
            </>
          ) : (
            <div className={styles.proposalActions}>
              <button type="button" className="btn btn-primary btn-sm" onClick={() => onAccept()}><Check size={14} />{tr("Accepter", "Accept", "Принять")}</button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setDraft(proposal.replacement); setEditing(true); }}><Pencil size={14} />{tr("Modifier", "Edit", "Изменить")}</button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={onReject}>{tr("Refuser", "Decline", "Отклонить")}</button>
            </div>
          )}
        </footer>
      )}
    </article>
  );
}
