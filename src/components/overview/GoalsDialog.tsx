"use client";

import { useState } from "react";
import { useLocale } from "@/components/Providers";
import { useProject } from "@/components/project/ProjectProvider";
import { Dialog, Field, useToast } from "@/components/ui";
import { localDateKey } from "@/lib/text";

function digits(value: string): string {
  return value.replace(/[^\d]/g, "").slice(0, 7);
}

/** Edits the three writing goals: book length, daily words, deadline. */
export function GoalsDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { tr } = useLocale();
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={tr("Objectifs", "Goals", "Цели")}
      description={tr(
        "Des repères pour avancer à votre rythme. Laissez un champ vide pour ne pas l’utiliser.",
        "Landmarks to move forward at your own pace. Leave a field empty to skip it.",
        "Ориентиры, чтобы двигаться в своём ритме. Оставьте поле пустым, если оно не нужно.",
      )}
      size="sm"
      footer={(
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose}>{tr("Annuler", "Cancel", "Отмена")}</button>
          <button type="submit" form="goals-form" className="btn btn-primary">{tr("Enregistrer", "Save", "Сохранить")}</button>
        </>
      )}
    >
      <GoalsForm onDone={onClose} />
    </Dialog>
  );
}

/** Rendered only while the dialog is open, so the draft starts from the saved values each time. */
function GoalsForm({ onDone }: { onDone: () => void }) {
  const { tr } = useLocale();
  const { project, update } = useProject();
  const { toast } = useToast();
  const [targetWords, setTargetWords] = useState(project.targetWords || "");
  const [dailyWords, setDailyWords] = useState(project.goals?.dailyWords ? String(project.goals.dailyWords) : "");
  const [deadline, setDeadline] = useState(project.goals?.deadline || "");

  function save(event: React.FormEvent) {
    event.preventDefault();
    const daily = Number.parseInt(dailyWords, 10) || 0;
    update((current) => ({
      ...current,
      targetWords: String(Number.parseInt(targetWords, 10) || 0),
      goals: { ...current.goals, dailyWords: daily > 0 ? daily : undefined, deadline: deadline || undefined },
    }));
    toast(tr("Objectifs enregistrés", "Goals saved", "Цели сохранены"), { tone: "success" });
    onDone();
  }

  return (
      <form id="goals-form" className="stack" onSubmit={save}>
        <Field label={tr("Longueur visée du roman", "Target length of the novel", "Желаемый объём романа")} hint={tr("En mots. Un roman fait souvent 60 000 à 100 000 mots.", "In words. A novel is often 60,000 to 100,000 words.", "В словах. Обычно роман — 60–100 тысяч слов.")}>
          <input className="input" inputMode="numeric" value={targetWords} onChange={(event) => setTargetWords(digits(event.target.value))} placeholder="80000" />
        </Field>
        <Field label={tr("Objectif quotidien", "Daily goal", "Дневная цель")} hint={tr("Mots à écrire chaque jour.", "Words to write each day.", "Слов в день.")}>
          <input className="input" inputMode="numeric" value={dailyWords} onChange={(event) => setDailyWords(digits(event.target.value))} placeholder="500" />
        </Field>
        <Field label={tr("Échéance du premier jet", "First draft deadline", "Срок первого черновика")}>
          <input className="input" type="date" min={localDateKey()} value={deadline} onChange={(event) => setDeadline(event.target.value)} />
        </Field>
      </form>
  );
}
