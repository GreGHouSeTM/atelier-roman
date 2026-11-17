"use client";

import { apiFetch } from "@/lib/api";
import Link from "@/components/AppLink";
import { useEffect, useMemo, useRef, useState } from "react";
import { CheckCircle2, Languages } from "lucide-react";
import { useProject } from "@/components/project/ProjectProvider";
import { useLocale } from "@/components/Providers";
import { Banner, Dialog, Field, ProgressBar, Segmented, useToast } from "@/components/ui";
import { aiErrorMessage, isCancelled, needsAISetup, postAI } from "@/lib/ai-client";
import { languageTag } from "@/lib/export/language";
import { assembleTranslatedCopy, buildTranslationUnits, translationBatches } from "@/lib/export/translate";
import { saveProject } from "@/lib/storage";
import type { TranslateTextResponse } from "@/app/api/ai/translate-text/route";
import styles from "./publish.module.css";

type Target = "fr" | "en" | "ru" | "other";

/** Language label stored in the copy (storyLanguage) and the name sent to the AI. */
const TARGETS: Record<Exclude<Target, "other">, { label: string; ai: string }> = {
  fr: { label: "Français", ai: "French" },
  en: { label: "English", ai: "English" },
  ru: { label: "Русский", ai: "Russian" },
};

type Phase = { kind: "idle" } | { kind: "running"; done: number; total: number } | { kind: "done"; id: string; title: string } | { kind: "stopped" } | { kind: "error"; message: string; setup: boolean };

/**
 * "Traduire le livre…": creates an independent translated copy of the novel in the library.
 * The original stays untouched; a stopped or failed run leaves no partial copy.
 */
export function TranslateDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { tr, locale } = useLocale();
  const { project, saveNow } = useProject();
  const { toast } = useToast();
  const sourceTag = languageTag(project.storyLanguage);
  const [target, setTarget] = useState<Target>(sourceTag === "fr" ? "en" : "fr");
  const [other, setOther] = useState("");
  const [phase, setPhase] = useState<Phase>({ kind: "idle" });
  const controller = useRef<AbortController | null>(null);
  const running = phase.kind === "running";

  const units = useMemo(() => (open ? buildTranslationUnits(project) : []), [open, project]);
  const [batchChars, setBatchChars] = useState<number | undefined>(undefined);
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    apiFetch("/api/ai/translate-text", { cache: "no-store" })
      .then((response) => (response.ok ? response.json() : null))
      .then((data: { batchChars?: number } | null) => { if (!cancelled && data && typeof data.batchChars === "number") setBatchChars(data.batchChars); })
      .catch(() => undefined);
    return () => { cancelled = true; };
  }, [open]);
  const batches = useMemo(() => translationBatches(units, batchChars), [units, batchChars]);
  const targetLabel = target === "other" ? other.trim() : TARGETS[target].label;
  const sameLanguage = target !== "other" && target === sourceTag;
  const canStart = !running && units.length > 0 && targetLabel.length >= 2 && !sameLanguage;

  async function start() {
    if (!canStart) return;
    const abort = new AbortController();
    controller.current = abort;
    setPhase({ kind: "running", done: 0, total: batches.length });
    try {
      await saveNow();
      const original = project;
      const translated = new Map<string, string>();
      const context = {
        title: original.title,
        genre: original.genre,
        synopsis: original.synopsis,
        names: [...original.characters.map((character) => character.name), ...original.locations.map((location) => location.name)].filter(Boolean),
      };
      const aiLanguage = target === "other" ? targetLabel : TARGETS[target].ai;
      for (let index = 0; index < batches.length; index += 1) {
        const result = await postAI<TranslateTextResponse>("/api/ai/translate-text", { targetLanguage: aiLanguage, context, items: batches[index] }, { signal: abort.signal });
        for (const item of result.items) translated.set(item.id, item.text);
        setPhase({ kind: "running", done: index + 1, total: batches.length });
      }
      const now = new Date().toISOString();
      const copy = assembleTranslatedCopy(original, units, translated, { label: targetLabel, id: crypto.randomUUID(), now });
      await saveProject(copy);
      setPhase({ kind: "done", id: copy.id, title: copy.title });
      toast(tr("Copie traduite créée", "Translated copy created", "Переведённая копия создана"), { tone: "success", description: copy.title });
    } catch (error) {
      if (isCancelled(error)) setPhase({ kind: "stopped" });
      else setPhase({ kind: "error", message: aiErrorMessage(error, locale), setup: needsAISetup(error) });
    } finally {
      controller.current = null;
    }
  }

  function close() {
    if (running) return;
    setPhase({ kind: "idle" });
    onClose();
  }

  const footer = phase.kind === "done" ? (
    <>
      <button type="button" className="btn btn-secondary" onClick={close}>{tr("Fermer", "Close", "Закрыть")}</button>
      <Link href={`/projects/${phase.id}`} className="btn btn-primary">{tr("Ouvrir la copie", "Open the copy", "Открыть копию")}</Link>
    </>
  ) : running ? (
    <button type="button" className="btn btn-secondary" onClick={() => controller.current?.abort()}>{tr("Arrêter", "Stop", "Остановить")}</button>
  ) : (
    <>
      <button type="button" className="btn btn-secondary" onClick={close}>{tr("Annuler", "Cancel", "Отмена")}</button>
      <button type="button" className="btn btn-primary" onClick={() => void start()} disabled={!canStart}>
        {phase.kind === "stopped" || phase.kind === "error" ? tr("Recommencer", "Start again", "Начать заново") : tr("Créer la copie traduite", "Create the translated copy", "Создать переведённую копию")}
      </button>
    </>
  );

  return (
    <Dialog
      open={open}
      onClose={close}
      locked={running}
      title={tr("Traduire le livre", "Translate the book", "Перевести книгу")}
      description={tr(
        "L’IA traduit tout le roman dans une copie indépendante, ajoutée à votre bibliothèque. L’original n’est pas modifié.",
        "The AI translates the whole novel into an independent copy added to your library. The original is not changed.",
        "ИИ переводит весь роман в отдельную копию в вашей библиотеке. Оригинал не меняется.",
      )}
      footer={footer}
    >
      {phase.kind === "done" ? (
        <div className={styles.translateDone} role="status">
          <CheckCircle2 size={28} aria-hidden="true" />
          <strong className="serif">{phase.title}</strong>
          <span className="caption">{tr(`Copie en ${targetLabel}, dans la bibliothèque. Les noms propres sont conservés ; les notes et l’historique restent dans l’original.`, `Copy in ${targetLabel}, in the library. Proper names are kept; notes and history stay with the original.`, `Копия (${targetLabel}) в библиотеке. Имена сохранены; заметки и история остаются в оригинале.`)}</span>
        </div>
      ) : (
        <>
          <div className={`field ${styles.segmentedField}`}>
            <span className="field-label">{tr("Traduire en", "Translate into", "Перевести на")}</span>
            <Segmented<Target>
              label={tr("Langue cible", "Target language", "Язык перевода")}
              value={target}
              disabled={running}
              onChange={setTarget}
              options={([
                { value: "fr", label: tr("Français", "French", "Французский") },
                { value: "en", label: tr("Anglais", "English", "Английский") },
                { value: "ru", label: tr("Russe", "Russian", "Русский") },
                { value: "other", label: tr("Autre…", "Other…", "Другой…") },
              ] as Array<{ value: Target; label: string }>).filter((option) => option.value !== sourceTag)}
            />
          </div>
          {target === "other" && (
            <Field label={tr("Langue", "Language", "Язык")} hint={tr("Écrivez-la comme vous voulez : Espagnol, Deutsch, Português do Brasil…", "Write it any way you like: Spanish, Deutsch, Brazilian Portuguese…", "Как угодно: испанский, Deutsch, Português…")}>
              <input className="input" value={other} maxLength={40} onChange={(event) => setOther(event.target.value)} disabled={running} autoFocus placeholder={tr("Espagnol", "Spanish", "Испанский")} />
            </Field>
          )}
          {sameLanguage && <p className="caption">{tr("Le livre est déjà dans cette langue.", "The book is already in this language.", "Книга уже на этом языке.")}</p>}
          {running ? (
            <div className="stack stack-sm" aria-live="polite">
              <ProgressBar value={phase.done / Math.max(1, phase.total)} tone="ai" label={tr("Progression de la traduction", "Translation progress", "Ход перевода")} />
              <span className="caption tabular">{tr(`Passage ${phase.done} sur ${phase.total}. Vous pouvez arrêter à tout moment : aucune copie partielle ne sera créée.`, `Batch ${phase.done} of ${phase.total}. You can stop at any time: no partial copy will be created.`, `Часть ${phase.done} из ${phase.total}. Можно остановить в любой момент: неполная копия не будет создана.`)}</span>
            </div>
          ) : (
            <p className={`caption ${styles.translateScope}`}>
              <Languages size={14} aria-hidden="true" />
              {tr(`Manuscrit, plan, personnages, univers et pages du livre : ${batches.length} envoi${batches.length > 1 ? "s" : ""} à l’IA.`, `Manuscript, plan, characters, world and book pages: ${batches.length} request${batches.length > 1 ? "s" : ""} to the AI.`, `Рукопись, план, персонажи, мир и страницы книги: запросов к ИИ — ${batches.length}.`)}
            </p>
          )}
          {phase.kind === "stopped" && <Banner tone="info">{tr("Traduction arrêtée. Aucune copie n’a été créée ; l’original est intact.", "Translation stopped. No copy was created; the original is intact.", "Перевод остановлен. Копия не создана, оригинал не изменён.")}</Banner>}
          {phase.kind === "error" && (
            <Banner tone="error" actions={phase.setup ? <Link href="/settings#ai" className="btn btn-secondary btn-sm">{tr("Ouvrir les réglages", "Open settings", "Открыть настройки")}</Link> : undefined}>
              {phase.message} {tr("Aucune copie n’a été créée.", "No copy was created.", "Копия не создана.")}
            </Banner>
          )}
        </>
      )}
    </Dialog>
  );
}
