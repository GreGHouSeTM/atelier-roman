"use client";

import { useId, useState } from "react";
import { Square } from "lucide-react";
import { useLocale } from "@/components/Providers";
import { AIButton, AutoTextarea } from "@/components/ui";
import { AIErrorLine } from "@/components/bible/AIErrorLine";
import { ProposalPreview } from "@/components/bible/ProposalPreview";
import { useAIRequest } from "@/components/bible/useAIRequest";
import styles from "@/components/bible/bible.module.css";

export type SuggestAction = {
  key: string;
  /** Button text, e.g. "Suggérer", "Resserrer". */
  label: string;
  /** AI route answering `{ value: string }`. */
  path: string;
  /** Request body, built when the button is pressed (so it carries the latest project). */
  body: () => unknown;
  disabled?: boolean;
};

export type SuggestFieldProps = {
  label: string;
  value: string;
  onChange: (value: string) => void;
  hint?: React.ReactNode;
  placeholder?: string;
  /** "text" (single line), "long" (growing text area) or "number". */
  kind?: "text" | "long" | "number";
  minRows?: number;
  actions?: SuggestAction[];
  /** Extra element in the label row (counter, indicator). */
  extra?: React.ReactNode;
  id?: string;
  serif?: boolean;
};

/**
 * A bible field that saves as you type, with optional AI helpers in its label row.
 * A proposal is previewed under the field (before/after) and only written when accepted.
 */
export function SuggestField({ label, value, onChange, hint, placeholder, kind = "long", minRows = 1, actions = [], extra, id, serif }: SuggestFieldProps) {
  const { tr } = useLocale();
  const { busy, error, run, stop, clearError } = useAIRequest();
  const [proposal, setProposal] = useState("");
  const generatedId = useId();
  const fieldId = id || generatedId;

  async function ask(action: SuggestAction) {
    setProposal("");
    const result = await run<{ value: string }>(action.key, action.path, action.body());
    if (result?.value) setProposal(result.value);
  }

  const accessory = (actions.length > 0 || extra) ? (
    <span className={styles.fieldTools}>
      {extra}
      {busy ? (
        <button type="button" className="btn btn-sm btn-ghost" onClick={stop}>
          <Square size={12} aria-hidden="true" />{tr("Arrêter", "Stop", "Остановить")}
        </button>
      ) : null}
      {actions.map((action) => (
        <AIButton
          key={action.key}
          size="sm"
          busy={busy === action.key}
          disabled={Boolean(busy) || action.disabled}
          onClick={() => { void ask(action); }}
          aria-label={`${action.label} — ${label}`}
        >
          {action.label}
        </AIButton>
      ))}
    </span>
  ) : undefined;

  const control = kind === "long" ? (
    <AutoTextarea
      id={fieldId}
      className={`textarea ${styles.autoField}${serif ? ` ${styles.serifField}` : ""}`}
      minRows={minRows}
      value={value}
      placeholder={placeholder}
      onChange={(event) => { onChange(event.target.value); clearError(); }}
    />
  ) : (
    <input
      id={fieldId}
      className="input"
      value={value}
      placeholder={placeholder}
      inputMode={kind === "number" ? "numeric" : undefined}
      onChange={(event) => { onChange(kind === "number" ? event.target.value.replace(/[^\d]/g, "") : event.target.value); clearError(); }}
    />
  );

  return (
    <div className={`field ${styles.fieldBlock}`}>
      {/* Not the shared <Field>: it wraps everything in a <label>, so a click on the label text would press the first AI button. */}
      <div className="field-label">
        <label htmlFor={fieldId}>{label}</label>
        {accessory}
      </div>
      {control}
      {hint && !proposal && <div className="field-hint">{hint}</div>}
      {proposal && (
        <ProposalPreview
          label={label}
          current={value}
          proposal={proposal}
          onAccept={() => { onChange(proposal); setProposal(""); }}
          onRefuse={() => setProposal("")}
        />
      )}
      <AIErrorLine error={error} />
    </div>
  );
}
