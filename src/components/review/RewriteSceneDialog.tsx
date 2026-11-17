"use client";

import { useEffect, useRef, useState } from "react";
import { Check } from "lucide-react";
import { useLocale } from "@/components/Providers";
import { useProject } from "@/components/project/ProjectProvider";
import { AIButton, AutoTextarea, Dialog, Field, Segmented, useToast } from "@/components/ui";
import { postAI } from "@/lib/ai-client";
import { countWords, formatNumber } from "@/lib/text";
import type { Chapter } from "@/lib/types";
import { DiffText } from "@/components/review/ProposalView";
import { RunError, RunProgress, useAIRun } from "@/components/review/useAIRun";
import { useSceneWriter } from "@/components/review/useSceneWriter";
import styles from "./Review.module.css";

type Intensity = "light" | "deep" | "bold";
type Length = "shorter" | "similar" | "longer";
type Answer = { text: string } | { parts: Array<{ start: number; end: number }> };

/** "Réécrire une scène entière…": options, then a full before/after comparison. Nothing changes until the author accepts. */
export function RewriteSceneDialog({ open, onClose, chapter }: { open: boolean; onClose: () => void; chapter: Chapter }) {
  const { tr, locale } = useLocale();
  const { project } = useProject();
  const { toast } = useToast();
  const writer = useSceneWriter();
  const ai = useAIRun();
  const written = chapter.scenes.filter((scene) => scene.text?.trim());
  const [sceneId, setSceneId] = useState("");
  const [notes, setNotes] = useState("");
  const [intensity, setIntensity] = useState<Intensity>("deep");
  const [length, setLength] = useState<Length>("similar");
  const [result, setResult] = useState<{ sceneId: string; original: string; text: string } | null>(null);
  const [view, setView] = useState<"side" | "diff">("side");
  const writtenRef = useRef(written);
  writtenRef.current = written;
  const projectRef = useRef(project);
  projectRef.current = project;

  useEffect(() => {
    if (!open) return;
    setResult(null);
    setSceneId((current) => (writtenRef.current.some((scene) => scene.id === current) ? current : writtenRef.current[0]?.id || ""));
  }, [open, chapter.id]);

  const scene = written.find((item) => item.id === sceneId);
  const stale = Boolean(result) && scene?.text !== result?.original;

  const generate = () => {
    if (!scene) return;
    const label = tr("Réécriture de la scène…", "Rewriting the scene…", "Переписываю сцену…");
    void ai.run(label, async (signal, report) => {
      const original = scene.text;
      const body = {
        project: projectRef.current, sceneId: scene.id, authorNotes: notes, intensity, length,
        observations: (chapter.review?.observations || []).filter((item) => item.status === "open" && item.sceneId === scene.id).map(({ title, explanation, suggestion }) => ({ title, explanation, suggestion })),
      };
      const first = await postAI<Answer>("/api/ai/rewrite-chapter-scene", body, { signal });
      if ("text" in first) {
        setResult({ sceneId: scene.id, original, text: first.text });
        return;
      }
      // A scene too long for one request is rewritten part by part, each continuing the previous one.
      const pieces: string[] = [];
      for (const [index, range] of first.parts.entries()) {
        report({ label, done: index, total: first.parts.length });
        const part = await postAI<{ text: string }>("/api/ai/rewrite-chapter-scene", { ...body, range, previousTail: pieces.length ? pieces[pieces.length - 1].slice(-500) : "" }, { signal });
        pieces.push(part.text);
      }
      setResult({ sceneId: scene.id, original, text: pieces.join("\n\n") });
    });
  };

  const accept = () => {
    if (!result) return;
    const change = writer.replaceScene(result.sceneId, result.original, result.text, { authorNotes: notes, intensity, length });
    if (!change) {
      toast(tr("La scène a changé depuis cette proposition : rien n’a été modifié.", "The scene changed since this proposal: nothing was modified.", "Сцена изменилась после предложения: ничего не изменено."), { tone: "error" });
      return;
    }
    onClose();
    toast(tr("Scène réécrite", "Scene rewritten", "Сцена переписана"), {
      tone: "success",
      description: tr("L’ancienne version reste dans l’historique de la scène.", "The previous version stays in the scene history.", "Прежняя версия осталась в истории сцены."),
      action: {
        label: tr("Annuler", "Undo", "Отменить"),
        onClick: () => {
          if (!writer.undo(change)) toast(tr("Impossible d’annuler : la scène a été retravaillée depuis. Son historique permet de revenir en arrière.", "Cannot undo: the scene was reworked since. Its history lets you go back.", "Нельзя отменить: сцена с тех пор изменена. Вернуться можно через её историю."), { tone: "error" });
        },
      },
    });
  };

  const words = (text: string) => `${formatNumber(countWords(text), locale)} ${tr("mots", "words", "слов")}`;

  return (
    <Dialog
      open={open}
      onClose={() => { ai.stop(); onClose(); }}
      size={result ? "xl" : "md"}
      title={result ? tr("Comparer la réécriture", "Compare the rewrite", "Сравнить переписанное") : tr("Réécrire une scène entière", "Rewrite a whole scene", "Переписать сцену целиком")}
      description={result
        ? tr("Rien n’est modifié tant que vous n’acceptez pas.", "Nothing changes until you accept.", "Ничего не меняется, пока вы не примете.")
        : tr("Pour une retouche précise, préférez une correction sur une observation : elle coûte beaucoup moins.", "For a precise retouch, prefer a correction on an observation: it costs much less.", "Для точечной правки лучше исправление по замечанию: оно обходится гораздо дешевле.")}
      footer={result ? (
        <>
          <button type="button" className="btn btn-ghost" onClick={() => setResult(null)}>{tr("Refuser", "Decline", "Отклонить")}</button>
          <button type="button" className="btn btn-primary" disabled={stale} onClick={accept}><Check size={15} />{tr("Accepter la réécriture", "Accept the rewrite", "Принять переписанное")}</button>
        </>
      ) : (
        <>
          <button type="button" className="btn btn-secondary" onClick={() => { ai.stop(); onClose(); }}>{tr("Annuler", "Cancel", "Отмена")}</button>
          <AIButton variant="solid" busy={ai.busy} disabled={!scene} onClick={generate}>{tr("Proposer une réécriture", "Propose a rewrite", "Предложить вариант")}</AIButton>
        </>
      )}
    >
      {result ? (
        <div>
          <div className={styles.compareHead}>
            <Segmented
              size="sm"
              label={tr("Affichage", "Display", "Вид")}
              value={view}
              onChange={setView}
              options={[{ value: "side", label: tr("Côte à côte", "Side by side", "Рядом") }, { value: "diff", label: tr("Différences", "Changes", "Различия") }]}
            />
            <span className="caption tabular">{words(result.original)} → {words(result.text)}</span>
          </div>
          {stale && <p className={styles.proposalWarning}>{tr("La scène a changé depuis cette proposition : demandez-en une nouvelle.", "The scene changed since this proposal: ask for a new one.", "Сцена изменилась после предложения: запросите новое.")}</p>}
          {view === "side" ? (
            <div className={styles.compare}>
              <div className={styles.compareColumn}><div className="eyebrow">{tr("Avant", "Before", "До")}</div><div className={styles.compareText}>{result.original}</div></div>
              <div className={styles.compareColumn}><div className="eyebrow">{tr("Après", "After", "После")}</div><div className={styles.compareText}>{result.text}</div></div>
            </div>
          ) : (
            <div className={styles.compareColumn}>
              <DiffText before={result.original} after={result.text} view="diff" />
            </div>
          )}
        </div>
      ) : !written.length ? (
        <p className="muted">{tr("Ce chapitre n’a pas encore de scène rédigée.", "This chapter has no written scene yet.", "В этой главе пока нет написанных сцен.")}</p>
      ) : (
        <div className={styles.rewriteForm}>
          <Field label={tr("Scène", "Scene", "Сцена")}>
            <select className="select" value={sceneId} onChange={(event) => setSceneId(event.target.value)}>
              {written.map((item) => <option key={item.id} value={item.id}>{item.title} · {words(item.text)}</option>)}
            </select>
          </Field>
          <Field label={tr("Ce que vous voulez changer", "What you want to change", "Что вы хотите изменить")} hint={tr("Facultatif. Sans consigne, l’assistant améliore seulement ce qui en a besoin.", "Optional. Without instructions, the assistant only improves what needs it.", "Необязательно. Без указаний помощник улучшит только то, что требует этого.")}>
            <AutoTextarea value={notes} onChange={(event) => setNotes(event.target.value)} minRows={2} maxHeight={200} />
          </Field>
          <div className={styles.optionRow}>
            <span>{tr("Intensité", "Intensity", "Интенсивность")}</span>
            <Segmented
              label={tr("Intensité", "Intensity", "Интенсивность")}
              value={intensity}
              onChange={setIntensity}
              options={[{ value: "light", label: tr("Légère", "Light", "Лёгкая") }, { value: "deep", label: tr("Approfondie", "Thorough", "Глубокая") }, { value: "bold", label: tr("Audacieuse", "Bold", "Смелая") }]}
            />
          </div>
          <div className={styles.optionRow}>
            <span>{tr("Longueur", "Length", "Длина")}</span>
            <Segmented
              label={tr("Longueur", "Length", "Длина")}
              value={length}
              onChange={setLength}
              options={[{ value: "shorter", label: tr("Plus court", "Shorter", "Короче") }, { value: "similar", label: tr("Similaire", "Similar", "Такая же") }, { value: "longer", label: tr("Plus long", "Longer", "Длиннее") }]}
            />
          </div>
          {ai.progress && <RunProgress progress={ai.progress} onStop={ai.stop} />}
          {ai.error && <RunError error={ai.error} onDismiss={ai.clearError} />}
        </div>
      )}
    </Dialog>
  );
}
