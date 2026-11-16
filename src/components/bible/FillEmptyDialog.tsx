"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useLocale } from "@/components/Providers";
import { AIButton, Dialog, Spinner } from "@/components/ui";
import { AIErrorLine } from "@/components/bible/AIErrorLine";
import { briefLabels } from "@/components/bible/briefFields";
import { useAIRequest } from "@/components/bible/useAIRequest";
import type { BriefAIField } from "@/components/bible/schema";
import type { GenerateSetupResponse } from "@/app/api/ai/generate-setup/route";
import type { BookProject } from "@/lib/types";
import styles from "@/components/bible/brief.module.css";

/**
 * "Compléter les champs vides avec l'IA": proposals for every empty field of the brief,
 * each with its checkbox; only the ticked ones are written.
 */
export function FillEmptyDialog({ open, onClose, fields, getProject, onApply }: {
  open: boolean;
  onClose: () => void;
  fields: BriefAIField[];
  getProject: () => BookProject;
  onApply: (values: Partial<Record<BriefAIField, string>>) => void;
}) {
  const { tr } = useLocale();
  const labels = briefLabels(tr);
  const { busy, error, run, stop } = useAIRequest();
  const [values, setValues] = useState<Partial<Record<BriefAIField, string>>>({});
  const [chosen, setChosen] = useState<Set<BriefAIField>>(new Set());

  const started = useRef(false);

  const generate = useCallback(async () => {
    setValues({});
    const result = await run<GenerateSetupResponse>("fill", "/api/ai/generate-setup", { project: getProject(), fields });
    if (!result) return;
    setValues(result.values);
    setChosen(new Set(Object.keys(result.values) as BriefAIField[]));
  }, [run, getProject, fields]);

  // Ask as soon as the dialog opens: the author already said what they want.
  useEffect(() => {
    if (open && !started.current) {
      started.current = true;
      void generate();
    }
    if (!open && started.current) {
      started.current = false;
      stop();
      setValues({});
    }
  }, [open, generate, stop]);

  const proposed = fields.filter((key) => values[key]);
  const toggle = (key: BriefAIField) => setChosen((current) => {
    const next = new Set(current);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    return next;
  });
  const selected = proposed.filter((key) => chosen.has(key));

  return (
    <Dialog
      open={open}
      onClose={onClose}
      size="lg"
      title={tr("Compléter les champs vides", "Fill the empty fields", "Заполнить пустые поля")}
      description={tr("Propositions accordées à ce que vous avez déjà écrit. Cochez celles que vous gardez ; les champs remplis ne sont jamais touchés.", "Proposals that fit what you already wrote. Tick the ones you keep; filled fields are never touched.", "Предложения, согласованные с тем, что уже написано. Отметьте те, что оставляете; заполненные поля не меняются.")}
      footer={(
        <>
          <button type="button" className="btn btn-ghost" onClick={busy ? stop : onClose}>{busy ? tr("Arrêter", "Stop", "Остановить") : tr("Annuler", "Cancel", "Отмена")}</button>
          {(proposed.length > 0 || error) && <AIButton busy={Boolean(busy)} onClick={generate}>{tr("Proposer autre chose", "Try again", "Другие варианты")}</AIButton>}
          <button type="button" className="btn btn-primary" disabled={!selected.length || Boolean(busy)} onClick={() => { onApply(Object.fromEntries(selected.map((key) => [key, values[key]]))); onClose(); }}>
            {selected.length > 1 ? tr(`Appliquer ${selected.length} propositions`, `Apply ${selected.length} proposals`, `Применить (${selected.length})`) : tr("Appliquer", "Apply", "Применить")}
          </button>
        </>
      )}
    >
      {busy && !proposed.length ? (
        <p className={`row muted ${styles.fillWaiting}`} aria-live="polite"><Spinner />{tr("L’IA relit votre brief…", "The AI is reading your brief…", "ИИ читает ваш бриф…")}</p>
      ) : (
        <ul className={styles.fillList}>
          {proposed.map((key) => (
            <li key={key}>
              <label className={styles.fillItem}>
                <input type="checkbox" className={styles.fillCheck} checked={chosen.has(key)} onChange={() => toggle(key)} />
                <span className={styles.fillText}>
                  <strong>{labels[key]}</strong>
                  <span>{values[key]}</span>
                </span>
              </label>
            </li>
          ))}
        </ul>
      )}
      <AIErrorLine error={error} />
    </Dialog>
  );
}
