"use client";

import { useState } from "react";
import { ChevronLeft, RotateCcw } from "lucide-react";
import { useLocale } from "@/components/Providers";
import { AIButton, AutoTextarea, Dialog, Field } from "@/components/ui";
import { AIErrorLine } from "@/components/bible/AIErrorLine";
import { useAIRequest } from "@/components/bible/useAIRequest";
import styles from "@/components/bible/bible.module.css";

/**
 * "Créer avec l'IA": a one-line description → the AI drafts a complete sheet → preview → add.
 * Shared by characters and places; nothing is added until the author says so.
 */
export function CreateWithAIDialog<T>({ open, onClose, title, description, fieldLabel, placeholder, hint, path, body, pick, renderPreview, addLabel, onAdd }: {
  open: boolean;
  onClose: () => void;
  title: string;
  description: string;
  fieldLabel: string;
  placeholder: string;
  hint: string;
  path: string;
  body: (description: string) => unknown;
  pick: (data: unknown) => T | null;
  renderPreview: (value: T) => React.ReactNode;
  addLabel: string;
  onAdd: (value: T) => void;
}) {
  const { tr } = useLocale();
  const { busy, error, run, stop, clearError } = useAIRequest();
  const [text, setText] = useState("");
  const [proposal, setProposal] = useState<T | null>(null);

  function close() {
    stop();
    clearError();
    setProposal(null);
    setText("");
    onClose();
  }

  async function generate() {
    const data = await run<unknown>("create", path, body(text.trim()));
    if (data) setProposal(pick(data));
  }

  const footer = proposal ? (
    <>
      <AIButton busy={busy === "create"} onClick={generate}>{tr("Proposer autre chose", "Try something else", "Другой вариант")}</AIButton>
      <button type="button" className="btn btn-primary" disabled={Boolean(busy)} onClick={() => { onAdd(proposal); close(); }}>{addLabel}</button>
    </>
  ) : (
    <>
      <button type="button" className="btn btn-ghost" onClick={busy ? stop : close}>{busy ? tr("Arrêter", "Stop", "Остановить") : tr("Annuler", "Cancel", "Отмена")}</button>
      <AIButton variant="solid" busy={busy === "create"} onClick={generate}>{busy ? tr("Création…", "Creating…", "Создание…") : tr("Proposer", "Propose", "Предложить")}</AIButton>
    </>
  );

  return (
    <Dialog open={open} onClose={close} title={title} description={proposal ? undefined : description} size="md" footer={footer}>
      {proposal ? (
        <div className={`${styles.createPreview} fade-in`} aria-live="polite">
          <button type="button" className={`btn btn-ghost btn-sm ${styles.createBack}`} onClick={() => setProposal(null)}>
            <ChevronLeft size={15} aria-hidden="true" />{tr("Modifier la description", "Edit the description", "Изменить описание")}
          </button>
          {renderPreview(proposal)}
          {busy && <p className="caption row"><RotateCcw size={13} aria-hidden="true" />{tr("Nouvelle proposition en cours…", "New proposal on its way…", "Готовим новый вариант…")}</p>}
        </div>
      ) : (
        <Field label={fieldLabel} hint={hint}>
          <AutoTextarea
            className="textarea"
            minRows={2}
            value={text}
            autoFocus
            placeholder={placeholder}
            onChange={(event) => setText(event.target.value)}
            onKeyDown={(event) => { if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) void generate(); }}
          />
        </Field>
      )}
      <AIErrorLine error={error} />
    </Dialog>
  );
}
