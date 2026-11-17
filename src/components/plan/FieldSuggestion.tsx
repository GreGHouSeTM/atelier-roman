"use client";

import Link from "@/components/AppLink";
import { useEffect, useRef, useState } from "react";
import { Check, Sparkles, X } from "lucide-react";
import { useLocale } from "@/components/Providers";
import { usePlan } from "@/components/plan/PlanContext";
import { Spinner } from "@/components/ui";
import { aiErrorMessage, isCancelled, needsAISetup, postAI } from "@/lib/ai-client";
import styles from "@/components/plan/Plan.module.css";

export type SuggestionTarget = { entity: "chapter" | "scene"; fieldKey: string; chapterId: string; sceneId?: string };

/**
 * A field of the plan with an AI suggestion: the small violet button asks for a proposal,
 * which is previewed under the field and only applied when the author accepts it.
 */
export function FieldSuggestion({ label, target, current, onAccept, children }: {
  label: string;
  target: SuggestionTarget;
  current: string;
  onAccept: (value: string) => void;
  children: React.ReactNode;
}) {
  const { tr, locale } = useLocale();
  const { getProject } = usePlan();
  const [busy, setBusy] = useState(false);
  const [proposal, setProposal] = useState("");
  const [error, setError] = useState<{ message: string; setup: boolean } | null>(null);
  const controller = useRef<AbortController | null>(null);

  useEffect(() => () => controller.current?.abort(), []);

  async function suggest() {
    controller.current?.abort();
    const next = new AbortController();
    controller.current = next;
    setBusy(true);
    setError(null);
    setProposal("");
    try {
      const result = await postAI<{ value: string }>("/api/ai/suggest-narrative-field", { project: getProject(), locale, ...target }, { signal: next.signal });
      setProposal(result.value);
    } catch (caught) {
      if (!isCancelled(caught)) setError({ message: aiErrorMessage(caught, locale), setup: needsAISetup(caught) });
    } finally {
      if (controller.current === next) setBusy(false);
    }
  }

  return (
    <div className={styles.field}>
      <div className={styles.fieldHead}>
        <span className={styles.fieldLabel}>{label}</span>
        <button
          type="button"
          className={styles.suggest}
          onClick={busy ? () => controller.current?.abort() : suggest}
          aria-label={busy ? tr("Arrêter la suggestion", "Stop the suggestion", "Остановить") : tr(`Suggérer : ${label}`, `Suggest: ${label}`, `Предложить: ${label}`)}
          title={busy ? tr("Arrêter", "Stop", "Остановить") : tr("Suggérer avec l’IA", "Suggest with AI", "Предложить с ИИ")}
        >
          {busy ? <Spinner size={12} /> : <Sparkles size={12} aria-hidden="true" />}
          <span>{busy ? tr("Réflexion…", "Thinking…", "Думаю…") : tr("Suggérer", "Suggest", "Предложить")}</span>
        </button>
      </div>
      {children}
      {proposal && (
        <div className={styles.proposal} role="region" aria-label={tr("Proposition de l’IA", "AI proposal", "Предложение ИИ")}>
          <p>{proposal}</p>
          <div className={styles.proposalActions}>
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => setProposal("")}>
              <X size={13} aria-hidden="true" />{tr("Ignorer", "Dismiss", "Отклонить")}
            </button>
            <button type="button" className="btn btn-sm btn-ai" onClick={() => { onAccept(proposal); setProposal(""); }}>
              <Check size={13} aria-hidden="true" />{current.trim() ? tr("Remplacer", "Replace", "Заменить") : tr("Utiliser", "Use", "Использовать")}
            </button>
          </div>
        </div>
      )}
      {error && (
        <p className={styles.fieldError} role="alert">
          {error.message}{" "}
          {error.setup && <Link href="/settings#ai" className="link">{tr("Ouvrir les Réglages", "Open Settings", "Открыть настройки")}</Link>}
        </p>
      )}
    </div>
  );
}
