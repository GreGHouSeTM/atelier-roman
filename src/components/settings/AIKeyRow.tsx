"use client";

import { useId, useState } from "react";
import { Check, ExternalLink, Eye, EyeOff, KeyRound } from "lucide-react";
import { useLocale } from "@/components/Providers";
import { Spinner } from "@/components/ui";
import type { AIProviderSettings } from "@/app/api/settings/ai/route";
import styles from "./settings.module.css";

export type AIKeyRowProps = {
  name: "Gemini" | "Groq" | "Mistral" | "OpenRouter" | "NVIDIA NIM";
  /** Short description of the provider's role. */
  role: string;
  helpUrl: string;
  helpLabel: string;
  settings: AIProviderSettings;
  onSave: (key: string) => Promise<boolean>;
  onRemove: () => void;
};

/** One provider key: masked when stored (Modifier / Supprimer), a password field otherwise. */
export function AIKeyRow({ name, role, helpUrl, helpLabel, settings, onSave, onRemove }: AIKeyRowProps) {
  const { tr } = useLocale();
  const inputId = useId();
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState("");
  const [visible, setVisible] = useState(false);
  const [saving, setSaving] = useState(false);
  const showForm = !settings.configured || editing;

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!value.trim()) return;
    setSaving(true);
    const ok = await onSave(value.trim());
    setSaving(false);
    if (ok) {
      setValue("");
      setVisible(false);
      setEditing(false);
    }
  }

  return (
    <div className={styles.block}>
      <div className="row row-between row-wrap">
        <div className={styles.rowText}>
          <span className={styles.providerTitle}>
            <label htmlFor={inputId} className={styles.rowLabel}>{tr(`Clé ${name}`, `${name} key`, `Ключ ${name}`)}</label>
            {settings.configured
              ? <span className="badge badge-success"><Check size={12} aria-hidden="true" />{tr("Enregistrée", "Saved", "Сохранён")}</span>
              : <span className="badge">{tr("Aucune clé", "No key", "Нет ключа")}</span>}
          </span>
          <span className={styles.rowDescription}>{role}</span>
        </div>
        <a className="link caption row" href={helpUrl} target="_blank" rel="noreferrer">
          {helpLabel}<ExternalLink size={12} aria-hidden="true" />
        </a>
      </div>

      {showForm ? (
        <form className={styles.keyForm} onSubmit={submit}>
          <div className={styles.keyInput}>
            <input
              id={inputId}
              className="input"
              type={visible ? "text" : "password"}
              autoComplete="off"
              spellCheck={false}
              placeholder={tr(`Collez ici votre clé ${name}`, `Paste your ${name} key here`, `Вставьте ключ ${name}`)}
              value={value}
              onChange={(event) => setValue(event.target.value)}
              disabled={saving}
            />
            <button
              type="button"
              className={`btn btn-icon btn-sm btn-ghost ${styles.reveal}`}
              onClick={() => setVisible((current) => !current)}
              aria-label={visible ? tr("Masquer la clé", "Hide key", "Скрыть ключ") : tr("Afficher la clé", "Show key", "Показать ключ")}
              title={visible ? tr("Masquer", "Hide", "Скрыть") : tr("Afficher", "Show", "Показать")}
            >
              {visible ? <EyeOff size={15} /> : <Eye size={15} />}
            </button>
          </div>
          {editing && (
            <button type="button" className="btn btn-ghost" onClick={() => { setEditing(false); setValue(""); }} disabled={saving}>
              {tr("Annuler", "Cancel", "Отмена")}
            </button>
          )}
          <button type="submit" className="btn btn-secondary" disabled={saving || !value.trim()}>
            {saving ? <Spinner size={15} /> : <KeyRound size={15} aria-hidden="true" />}
            {tr("Enregistrer la clé", "Save key", "Сохранить ключ")}
          </button>
        </form>
      ) : (
        <div className="row row-between row-wrap">
          <span className={styles.masked} aria-label={tr(`Clé se terminant par ${settings.masked.slice(-4)}`, `Key ending in ${settings.masked.slice(-4)}`, `Ключ, оканчивающийся на ${settings.masked.slice(-4)}`)}>{settings.masked}</span>
          <div className="row">
            <button type="button" className="btn btn-sm btn-secondary" onClick={() => setEditing(true)}>{tr("Modifier", "Change", "Изменить")}</button>
            <button type="button" className="btn btn-sm btn-danger-ghost" onClick={onRemove}>{tr("Supprimer", "Remove", "Удалить")}</button>
          </div>
        </div>
      )}
    </div>
  );
}
