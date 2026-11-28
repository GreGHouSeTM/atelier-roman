"use client";

import Link from "@/components/AppLink";
import { forwardRef, memo, useEffect, useMemo, useRef } from "react";
import { ArrowUp, CheckCheck, CircleAlert, Copy, FileText, Quote, RotateCcw, Sparkles, Square, X } from "lucide-react";
import { useLocale } from "@/components/Providers";
import { AutoTextarea, Banner, useToast } from "@/components/ui";
import { aiErrorMessage, needsAISetup } from "@/lib/ai-client";
import { parseAssistantMessage, type ChatMessage } from "@/lib/chat";
import { FREE_DRAFT_ID } from "@/lib/text";
import { MessageText } from "./MessageText";
import { ProposalCard, type Proposal, type ProposalState } from "./ProposalCard";
import type { AssistantState } from "./useAssistant";
import styles from "./Assistant.module.css";

export type ProposalHandlers = {
  stateOf: (message: ChatMessage, proposal: Proposal) => ProposalState;
  documentText: (documentId: string) => string;
  documentTitle: (documentId: string) => string;
  accept: (message: ChatMessage, indexes: number[], replacement?: string) => void;
  reject: (message: ChatMessage, index: number) => void;
  reopen: (message: ChatMessage, index: number) => void;
  openDocument: (documentId: string) => void;
  askAgain: () => void;
  reveal: (proposal: Proposal) => void;
};

type AssistantPanelProps = {
  assistant: AssistantState;
  handlers: ProposalHandlers;
  draft: string;
  onDraftChange: (value: string) => void;
  onSend: (content: string) => void;
  /** Title of the open document, shown as a context chip. */
  documentTitle: string | null;
  /** Passage attached to the next message. */
  attached: string | null;
  onDetach: () => void;
  suggestions: string[];
  /** Text of the open document and its id: the panel re-renders when they change, to update proposal states. */
  visibleText: string;
  documentId: string | null;
};

function plainAnswer(content: string): string {
  return parseAssistantMessage(content)
    .map((segment) => (segment.type === "text" ? segment.text : segment.replacement))
    .join("\n\n");
}

/** Memoized: it re-renders when the conversation or the (deferred) text changes, never on each keystroke. */
export const AssistantPanel = memo(forwardRef<HTMLTextAreaElement, AssistantPanelProps>(function AssistantPanel(
  { assistant, handlers, draft, onDraftChange, onSend, documentTitle, attached, onDetach, suggestions },
  inputRef,
) {
  const { tr, locale } = useLocale();
  const { toast } = useToast();
  const listRef = useRef<HTMLDivElement>(null);
  const stickRef = useRef(true);
  const { messages, streamingId, loaded } = assistant;
  const busy = Boolean(streamingId);

  // Follow the answer while it streams, unless the author scrolled up to read.
  const lastContent = messages[messages.length - 1]?.content;
  useEffect(() => {
    const list = listRef.current;
    if (list && stickRef.current) list.scrollTop = list.scrollHeight;
  }, [messages.length, lastContent]);

  const submit = () => {
    if (!draft.trim() || busy) return;
    stickRef.current = true;
    onSend(draft);
  };

  const copy = async (message: ChatMessage) => {
    try {
      await navigator.clipboard.writeText(plainAnswer(message.content));
      toast(tr("Réponse copiée", "Answer copied", "Ответ скопирован"), { tone: "success" });
    } catch {
      toast(tr("Impossible de copier la réponse", "Could not copy the answer", "Не удалось скопировать ответ"), { tone: "error" });
    }
  };

  return (
    <div className={styles.panel}>
      <div
        ref={listRef}
        className={styles.list}
        onScroll={(event) => {
          const list = event.currentTarget;
          stickRef.current = list.scrollHeight - list.scrollTop - list.clientHeight < 60;
        }}
        aria-live="polite"
        aria-busy={busy}
      >
        {loaded && !messages.length && (
          <div className={styles.empty}>
            <div className={styles.emptyIcon} aria-hidden="true"><Sparkles size={22} /></div>
            <h3>{tr("Votre partenaire éditorial", "Your editorial partner", "Ваш редактор-партнёр")}</h3>
            <p>{tr(
              "Il connaît tout le roman : personnages, univers, plan et scènes écrites. Il propose, vous décidez : rien ne change dans le manuscrit sans votre accord.",
              "It knows the whole novel: characters, world, outline and written scenes. It proposes, you decide: nothing changes in the manuscript without your approval.",
              "Он знает весь роман: персонажей, мир, план и написанные сцены. Он предлагает, вы решаете: без вашего согласия рукопись не меняется.",
            )}</p>
            {suggestions.length > 0 && (
              <div className={styles.suggestions}>
                {suggestions.map((suggestion) => (
                  <button key={suggestion} type="button" className={styles.suggestion} onClick={() => onSend(suggestion)}>{suggestion}</button>
                ))}
              </div>
            )}
          </div>
        )}
        {messages.map((message, index) => (
          <MessageView
            key={message.id}
            message={message}
            previous={messages.slice(0, index).reverse().find((item) => item.role === "user")}
            streaming={message.id === streamingId}
            busy={busy}
            handlers={handlers}
            onCopy={copy}
            onRetry={() => assistant.retry(message.id)}
            localeError={(code) => aiErrorMessage(code, locale)}
          />
        ))}
      </div>

      <div className={styles.composer}>
        <div className={styles.chips} aria-label={tr("Ce que voit l'assistant", "What the assistant sees", "Что видит помощник")}>
          {documentTitle && (
            <span className={styles.chip} title={tr("L'assistant voit le texte de ce document et connaît tout le roman", "The assistant sees this document and knows the whole novel", "Помощник видит этот документ и знает весь роман")}>
              <FileText size={12} /><span className="truncate">{documentTitle}</span>
            </span>
          )}
          {attached && (
            <span className={`${styles.chip} ${styles.chipSelection}`}>
              <Quote size={12} /><span className="truncate">{attached}</span>
              <button type="button" onClick={onDetach} aria-label={tr("Retirer le passage", "Remove the passage", "Убрать фрагмент")} title={tr("Retirer le passage", "Remove the passage", "Убрать фрагмент")}><X size={12} /></button>
            </span>
          )}
        </div>
        <div className={styles.inputRow}>
          <AutoTextarea
            ref={inputRef}
            className={styles.input}
            value={draft}
            minRows={1}
            maxHeight={200}
            disabled={busy}
            placeholder={attached
              ? tr("Que faire de ce passage ?", "What should be done with this passage?", "Что сделать с этим фрагментом?")
              : tr("Demandez à l'assistant…", "Ask the assistant…", "Спросите помощника…")}
            aria-label={tr("Message à l'assistant", "Message to the assistant", "Сообщение помощнику")}
            onChange={(event) => onDraftChange(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                event.preventDefault();
                submit();
              }
            }}
          />
          {busy ? (
            <button type="button" className={`btn btn-secondary btn-sm ${styles.sendButton}`} onClick={assistant.stop}>
              <Square size={12} fill="currentColor" />{tr("Arrêter", "Stop", "Стоп")}
            </button>
          ) : (
            <button type="button" className={`btn btn-icon btn-sm btn-ai-solid ${styles.sendButton}`} onClick={submit} disabled={!draft.trim()} aria-label={tr("Envoyer", "Send", "Отправить")} title={tr("Envoyer (Entrée)", "Send (Enter)", "Отправить (Enter)")}>
              <ArrowUp size={16} />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}));

type MessageViewProps = {
  message: ChatMessage;
  previous: ChatMessage | undefined;
  streaming: boolean;
  busy: boolean;
  handlers: ProposalHandlers;
  onCopy: (message: ChatMessage) => void;
  onRetry: () => void;
  localeError: (code: string) => string;
};

function MessageView({ message, previous, streaming, busy, handlers, onCopy, onRetry, localeError }: MessageViewProps) {
  const { tr } = useLocale();
  const segments = useMemo(() => (message.role === "assistant" ? parseAssistantMessage(message.content) : []), [message.role, message.content]);

  if (message.role === "user") {
    const documentId = message.context?.documentId;
    const showDocument = documentId && previous?.context?.documentId !== documentId;
    return (
      <div className={styles.userMessage}>
        {showDocument && <div className={styles.messageContext}><FileText size={12} />{message.context?.documentTitle}</div>}
        {message.context?.selection && <blockquote className={`${styles.messageQuote} clamp-3`}>{message.context.selection}</blockquote>}
        <div className={styles.userBubble}>{message.content}</div>
      </div>
    );
  }

  const documentId = message.context?.documentId || "";
  const proposals = segments.filter((segment): segment is Proposal => segment.type === "proposal");
  const undecided = (index: number) => {
    const decision = message.decisions?.[index];
    return !decision || decision === "pending";
  };
  const pendingReady = proposals.filter((proposal) => undecided(proposal.index) && handlers.stateOf(message, proposal) === "ready");
  const failed = Boolean(message.error) && message.error !== "AI_CANCELLED";

  return (
    <div className={styles.assistantMessage}>
      {!message.content && streaming && <div className={styles.typing} aria-label={tr("L'assistant réfléchit", "The assistant is thinking", "Помощник думает")}><span /><span /><span /></div>}
      {segments.map((segment, index) => segment.type === "text" ? (
        <MessageText key={index} text={segment.text} className={styles.answerText} />
      ) : (
        <ProposalCard
          key={index}
          proposal={segment}
          decision={message.decisions?.[segment.index]}
          state={streaming && !segment.complete ? "writing" : handlers.stateOf(message, segment)}
          documentText={handlers.documentText(documentId)}
          documentTitle={handlers.documentTitle(documentId)}
          isDraft={documentId === FREE_DRAFT_ID}
          conversationBusy={busy}
          onAccept={(replacement) => handlers.accept(message, [segment.index], replacement)}
          onReject={() => handlers.reject(message, segment.index)}
          onReopen={() => handlers.reopen(message, segment.index)}
          onOpenDocument={() => handlers.openDocument(documentId)}
          onAskAgain={handlers.askAgain}
          onRetry={onRetry}
          onReveal={() => handlers.reveal(segment)}
        />
      ))}
      {failed && (
        <Banner tone="error" icon={<CircleAlert size={16} />}>
          {localeError(message.error || "AI_ERROR")}
          <span className={styles.errorActions}>
            {needsAISetup(message.error) && <Link href="/settings#ai" className="btn btn-secondary btn-sm">{tr("Ouvrir les Réglages", "Open Settings", "Открыть настройки")}</Link>}
            <button type="button" className="btn btn-secondary btn-sm" onClick={onRetry} disabled={busy}><RotateCcw size={13} />{tr("Réessayer", "Try again", "Повторить")}</button>
          </span>
        </Banner>
      )}
      {!streaming && message.error === "AI_CANCELLED" && (
        <div className={styles.interrupted}>
          <span>{tr("Réponse interrompue.", "Answer interrupted.", "Ответ прерван.")}</span>
          <button type="button" className="link" onClick={onRetry} disabled={busy}>{tr("Relancer", "Run again", "Запустить снова")}</button>
        </div>
      )}
      {!streaming && message.content.trim() && (
        <div className={styles.messageActions}>
          {pendingReady.length > 1 && (
            <button type="button" className="btn btn-tinted btn-sm" onClick={() => handlers.accept(message, pendingReady.map((proposal) => proposal.index))}>
              <CheckCheck size={14} />{tr(`Tout accepter (${pendingReady.length})`, `Accept all (${pendingReady.length})`, `Принять всё (${pendingReady.length})`)}
            </button>
          )}
          <button type="button" className="btn btn-ghost btn-icon btn-sm" onClick={() => onCopy(message)} aria-label={tr("Copier la réponse", "Copy the answer", "Скопировать ответ")} title={tr("Copier la réponse", "Copy the answer", "Скопировать ответ")}>
            <Copy size={14} />
          </button>
        </div>
      )}
    </div>
  );
}
