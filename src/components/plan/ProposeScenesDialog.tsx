"use client";

import Link from "@/components/AppLink";
import { useEffect, useRef, useState } from "react";
import { useLocale } from "@/components/Providers";
import { useProject } from "@/components/project/ProjectProvider";
import { AIButton, Banner, Dialog, Field, Spinner, useToast } from "@/components/ui";
import { aiErrorMessage, isCancelled, needsAISetup, postAI } from "@/lib/ai-client";
import { newScene } from "@/components/plan/outline";
import type { Chapter } from "@/lib/types";
import styles from "@/components/plan/Plan.module.css";

type Idea = { title: string; summary: string; objective: string };

/** "Proposer des scènes" for one chapter: ask, preview, pick, add. */
export function ProposeScenesDialog({ chapter, onClose }: { chapter: Chapter | null; onClose: () => void }) {
  const { tr } = useLocale();
  return (
    <Dialog
      open={Boolean(chapter)}
      onClose={onClose}
      size="lg"
      title={tr("Proposer des scènes", "Suggest scenes", "Предложить сцены")}
      description={chapter ? tr(
        `Pour le chapitre ${chapter.number}${chapter.title ? ` · ${chapter.title}` : ""}. Choisissez celles à ajouter au plan.`,
        `For chapter ${chapter.number}${chapter.title ? ` · ${chapter.title}` : ""}. Pick the ones to add to the outline.`,
        `Для главы ${chapter.number}${chapter.title ? ` · ${chapter.title}` : ""}. Выберите, какие добавить в план.`,
      ) : undefined}
    >
      {chapter && <ProposeForm chapter={chapter} onClose={onClose} />}
    </Dialog>
  );
}

function ProposeForm({ chapter, onClose }: { chapter: Chapter; onClose: () => void }) {
  const { tr, locale } = useLocale();
  const { project, update } = useProject();
  const { toast } = useToast();
  const [count, setCount] = useState(chapter.scenes.length ? "2" : "3");
  const [instruction, setInstruction] = useState("");
  const [ideas, setIdeas] = useState<Idea[]>([]);
  const [picked, setPicked] = useState<boolean[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ message: string; setup: boolean } | null>(null);
  const controller = useRef<AbortController | null>(null);

  useEffect(() => () => controller.current?.abort(), []);

  async function propose() {
    const next = new AbortController();
    controller.current = next;
    setBusy(true);
    setError(null);
    try {
      const result = await postAI<{ scenes: Idea[] }>("/api/ai/plan-scenes", { project, chapterId: chapter.id, count: Number(count), instruction, locale }, { signal: next.signal });
      setIdeas(result.scenes);
      setPicked(result.scenes.map(() => true));
    } catch (caught) {
      if (!isCancelled(caught)) setError({ message: aiErrorMessage(caught, locale), setup: needsAISetup(caught) });
    } finally {
      setBusy(false);
    }
  }

  function add() {
    const chosen = ideas.filter((_, index) => picked[index]);
    if (!chosen.length) return;
    update((current) => ({
      ...current,
      chapters: current.chapters.map((item) => (item.id === chapter.id ? { ...item, scenes: [...item.scenes, ...chosen.map((idea) => newScene(idea))] } : item)),
    }));
    toast(tr(
      `${chosen.length} scène${chosen.length > 1 ? "s" : ""} ajoutée${chosen.length > 1 ? "s" : ""} au chapitre ${chapter.number}`,
      `${chosen.length} ${chosen.length === 1 ? "scene" : "scenes"} added to chapter ${chapter.number}`,
      `Сцен добавлено в главу ${chapter.number}: ${chosen.length}`,
    ), { tone: "success" });
    onClose();
  }

  const chosenCount = picked.filter(Boolean).length;

  return (
    <div className="stack">
      <div className={styles.proposeForm}>
        <Field label={tr("Nombre", "How many", "Сколько")}>
          <select className="select" value={count} onChange={(event) => setCount(event.target.value)} disabled={busy}>
            {[1, 2, 3, 4, 5].map((value) => <option key={value} value={value}>{value}</option>)}
          </select>
        </Field>
        <Field label={tr("Direction (facultatif)", "Direction (optional)", "Пожелания (необязательно)")}>
          <input className="input" value={instruction} onChange={(event) => setInstruction(event.target.value)} disabled={busy} placeholder={tr("Une scène de dialogue tendue…", "A tense dialogue scene…", "Напряжённый диалог…")} />
        </Field>
        <AIButton onClick={propose} busy={busy}>{ideas.length ? tr("Proposer d’autres scènes", "Suggest others", "Предложить другие") : tr("Proposer", "Suggest", "Предложить")}</AIButton>
      </div>

      {error && (
        <Banner tone="error" actions={error.setup ? <Link href="/settings#ai" className="btn btn-sm btn-secondary">{tr("Ouvrir les Réglages", "Open Settings", "Открыть настройки")}</Link> : undefined}>
          {error.message}
        </Banner>
      )}

      {busy && !ideas.length && <div className={styles.thinking}><Spinner size={15} />{tr("L’IA imagine des scènes pour ce chapitre…", "The AI is imagining scenes for this chapter…", "ИИ придумывает сцены…")}</div>}

      {ideas.length > 0 && (
        <ul className={styles.ideas} aria-label={tr("Scènes proposées", "Suggested scenes", "Предложенные сцены")}>
          {ideas.map((idea, index) => (
            <li key={`${idea.title}-${index}`}>
              <label className={`${styles.idea} ${picked[index] ? styles.ideaPicked : ""}`}>
                <input type="checkbox" className={styles.ideaCheck} checked={Boolean(picked[index])} onChange={(event) => setPicked((current) => current.map((value, position) => (position === index ? event.target.checked : value)))} />
                <span className={styles.ideaBody}>
                  <strong>{idea.title}</strong>
                  <span>{idea.summary}</span>
                  {idea.objective && <span className="faint">{idea.objective}</span>}
                </span>
              </label>
            </li>
          ))}
        </ul>
      )}

      <div className={styles.dialogActions}>
        <button type="button" className="btn btn-secondary" onClick={onClose}>{tr("Annuler", "Cancel", "Отмена")}</button>
        <button type="button" className="btn btn-primary" onClick={add} disabled={!chosenCount || busy}>
          {chosenCount > 1
            ? tr(`Ajouter ${chosenCount} scènes`, `Add ${chosenCount} scenes`, `Добавить сцены (${chosenCount})`)
            : tr("Ajouter la scène", "Add the scene", "Добавить сцену")}
        </button>
      </div>
    </div>
  );
}
