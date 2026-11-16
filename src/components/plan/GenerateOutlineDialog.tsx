"use client";

import { useState } from "react";
import { useLocale } from "@/components/Providers";
import { useProject } from "@/components/project/ProjectProvider";
import { AIButton, Banner, Dialog, Field, useConfirm } from "@/components/ui";
import { chapterIsProtected } from "@/components/plan/outline";
import { planGeneration, type OutlineMode, type OutlineOptions } from "@/components/plan/useOutlineGeneration";
import styles from "@/components/plan/Plan.module.css";

/** Options of an AI outline generation: how many chapters, scenes per chapter, direction, and what to do with the existing plan. */
export function GenerateOutlineDialog({ open, onClose, onStart }: { open: boolean; onClose: () => void; onStart: (options: OutlineOptions) => void }) {
  const { tr } = useLocale();
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={tr("Générer le plan avec l’IA", "Generate the outline with AI", "Создать план с ИИ")}
      description={tr(
        "L’IA s’appuie sur votre brief, vos personnages et votre univers. Les chapitres arrivent par petits groupes et sont enregistrés au fur et à mesure.",
        "The AI builds on your brief, characters and world. Chapters arrive in small groups and are saved as they come.",
        "ИИ опирается на замысел, персонажей и мир. Главы приходят небольшими группами и сохраняются сразу.",
      )}
    >
      <GenerateForm onClose={onClose} onStart={onStart} />
    </Dialog>
  );
}

function GenerateForm({ onClose, onStart }: { onClose: () => void; onStart: (options: OutlineOptions) => void }) {
  const { tr } = useLocale();
  const { confirm } = useConfirm();
  const { project } = useProject();
  const chapters = project.chapters;
  const protectedCount = chapters.filter(chapterIsProtected).length;
  const replaceable = chapters.length - protectedCount;
  const [total, setTotal] = useState(() => String(Math.max(chapters.length + (chapters.length ? 1 : 0), Number.parseInt(project.targetChapters || "0", 10) || 24)));
  const [scenes, setScenes] = useState("3");
  const [direction, setDirection] = useState("");
  const [mode, setMode] = useState<OutlineMode>("complete");

  const totalNumber = Math.max(1, Math.min(150, Number.parseInt(total, 10) || 0));
  const plan = planGeneration(chapters, { total: totalNumber, mode });
  const nothingToDo = plan.toGenerate === 0;

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (nothingToDo) return;
    if (mode === "replace" && plan.replaced.length) {
      const ok = await confirm({
        title: tr(
          `Remplacer ${plan.replaced.length} chapitre${plan.replaced.length > 1 ? "s" : ""} ?`,
          `Replace ${plan.replaced.length} ${plan.replaced.length === 1 ? "chapter" : "chapters"}?`,
          `Заменить главы (${plan.replaced.length})?`,
        ),
        description: tr(
          `Les chapitres non verrouillés et sans texte rédigé seront remplacés par le nouveau plan. ${protectedCount ? `Les ${protectedCount} chapitre${protectedCount > 1 ? "s" : ""} verrouillé${protectedCount > 1 ? "s" : ""} ou déjà rédigé${protectedCount > 1 ? "s" : ""} restent intacts.` : ""}`.trim(),
          `Unlocked chapters without written text will be replaced by the new outline.${protectedCount ? ` The ${protectedCount} locked or written chapters stay untouched.` : ""}`,
          `Незаблокированные главы без текста будут заменены новым планом.${protectedCount ? ` Заблокированные или написанные главы (${protectedCount}) останутся без изменений.` : ""}`,
        ),
        confirmLabel: tr("Remplacer et générer", "Replace and generate", "Заменить и создать"),
        destructive: true,
      });
      if (!ok) return;
    }
    onStart({ total: totalNumber, scenesPerChapter: Math.max(1, Math.min(8, Number.parseInt(scenes, 10) || 3)), direction: direction.trim(), mode });
    onClose();
  }

  return (
    <form className="stack" onSubmit={submit}>
      <div className="form-grid">
        <Field label={tr("Nombre de chapitres du livre", "Chapters in the book", "Глав в книге")}>
          <input className="input" inputMode="numeric" value={total} onChange={(event) => setTotal(event.target.value.replace(/[^\d]/g, "").slice(0, 3))} />
        </Field>
        <Field label={tr("Scènes par chapitre", "Scenes per chapter", "Сцен в главе")}>
          <select className="select" value={scenes} onChange={(event) => setScenes(event.target.value)}>
            {[1, 2, 3, 4, 5, 6].map((value) => <option key={value} value={value}>{value}</option>)}
          </select>
        </Field>
        <Field full label={tr("Direction (facultatif)", "Direction (optional)", "Пожелания (необязательно)")} hint={tr("Par exemple : « un rebondissement au milieu », « une fin ouverte ».", "For example: “a twist halfway through”, “an open ending”.", "Например: «поворот в середине», «открытый финал».")}>
          <input className="input" value={direction} onChange={(event) => setDirection(event.target.value)} maxLength={600} />
        </Field>
      </div>

      {chapters.length > 0 && (
        <fieldset className={styles.modeGroup}>
          <legend className="field-label">{tr("Votre plan compte déjà des chapitres", "Your outline already has chapters", "В плане уже есть главы")}</legend>
          <label className={`${styles.modeOption} ${mode === "complete" ? styles.modeActive : ""}`}>
            <input type="radio" name="mode" checked={mode === "complete"} onChange={() => setMode("complete")} />
            <span>
              <strong>{tr("Compléter le plan", "Complete the outline", "Дополнить план")}</strong>
              <span className="caption">
                {tr(
                  `Garder les ${chapters.length} chapitres actuels et ajouter la suite.`,
                  `Keep the ${chapters.length} current chapters and add what follows.`,
                  `Оставить текущие главы (${chapters.length}) и добавить продолжение.`,
                )}
              </span>
            </span>
          </label>
          <label className={`${styles.modeOption} ${mode === "replace" ? styles.modeActive : ""} ${replaceable === 0 ? styles.modeDisabled : ""}`}>
            <input type="radio" name="mode" checked={mode === "replace"} disabled={replaceable === 0} onChange={() => setMode("replace")} />
            <span>
              <strong>{tr("Refaire le plan", "Redo the outline", "Переделать план")}</strong>
              <span className="caption">
                {replaceable === 0
                  ? tr("Tous les chapitres sont verrouillés ou déjà rédigés : ils sont toujours conservés.", "Every chapter is locked or already written: they are always kept.", "Все главы заблокированы или написаны — они всегда сохраняются.")
                  : tr(
                    `${replaceable > 1 ? `Remplacer les ${replaceable} chapitres sans texte et non verrouillés.` : "Remplacer le chapitre sans texte et non verrouillé."}${protectedCount ? (protectedCount > 1 ? ` Les ${protectedCount} autres restent intacts.` : " L’autre reste intact.") : ""}`,
                    `Replace the ${replaceable} unlocked ${replaceable === 1 ? "chapter" : "chapters"} without text.${protectedCount ? ` The other ${protectedCount} stay untouched.` : ""}`,
                    `Заменить незаблокированные главы без текста (${replaceable}).${protectedCount ? ` Остальные (${protectedCount}) не изменятся.` : ""}`,
                  )}
              </span>
            </span>
          </label>
        </fieldset>
      )}

      {nothingToDo ? (
        <Banner tone="info">
          {tr(
            `Le plan compte déjà ${chapters.length} chapitres. Augmentez le nombre de chapitres pour en générer de nouveaux.`,
            `The outline already has ${chapters.length} chapters. Increase the number of chapters to generate new ones.`,
            `В плане уже ${chapters.length} глав. Увеличьте число глав, чтобы создать новые.`,
          )}
        </Banner>
      ) : (
        <p className="caption" aria-live="polite">
          {tr(
            `${plan.toGenerate} chapitre${plan.toGenerate > 1 ? "s" : ""} à générer, par groupes de 5.`,
            `${plan.toGenerate} ${plan.toGenerate === 1 ? "chapter" : "chapters"} to generate, in groups of 5.`,
            `Будет создано глав: ${plan.toGenerate}, группами по 5.`,
          )}
        </p>
      )}

      <div className={styles.dialogActions}>
        <button type="button" className="btn btn-secondary" onClick={onClose}>{tr("Annuler", "Cancel", "Отмена")}</button>
        <AIButton type="submit" variant="solid" disabled={nothingToDo}>{tr("Générer le plan", "Generate the outline", "Создать план")}</AIButton>
      </div>
    </form>
  );
}
