"use client";

import Link from "@/components/AppLink";
import { useEffect } from "react";
import { CheckCircle2, Sparkles } from "lucide-react";
import { useLocale } from "@/components/Providers";
import { Banner, ProgressBar, Spinner, useToast } from "@/components/ui";
import type { useOutlineGeneration } from "@/components/plan/useOutlineGeneration";
import styles from "@/components/plan/Plan.module.css";

/** Progress, stop, error and resume of an AI outline generation, shown above the plan. */
export function GenerationBanner({ generation }: { generation: ReturnType<typeof useOutlineGeneration> }) {
  const { tr } = useLocale();
  const { toast } = useToast();
  const { state, stop, resume, dismiss } = generation;

  useEffect(() => {
    if (state.status !== "done") return;
    toast(tr(
      `Plan généré : ${state.generated} chapitre${state.generated > 1 ? "s" : ""}`,
      `Outline generated: ${state.generated} ${state.generated === 1 ? "chapter" : "chapters"}`,
      `План создан: глав ${state.generated}`,
    ), { tone: "success" });
    dismiss();
  }, [state, toast, tr, dismiss]);

  if (state.status === "running") {
    return (
      <div className={`banner banner-ai ${styles.generation}`} role="status" aria-live="polite">
        <span className="banner-icon"><Spinner size={16} /></span>
        <div className="banner-body">
          <strong>{tr(`Chapitres ${state.from}–${state.to} sur ${state.total}`, `Chapters ${state.from}–${state.to} of ${state.total}`, `Главы ${state.from}–${state.to} из ${state.total}`)}</strong>
          <span className="caption">{tr("L’IA construit le plan. Chaque groupe de chapitres est enregistré dès qu’il arrive.", "The AI is building the outline. Each group of chapters is saved as soon as it arrives.", "ИИ строит план. Каждая группа глав сохраняется сразу.")}</span>
          <ProgressBar value={state.done / Math.max(1, state.total)} tone="ai" size="sm" label={tr("Progression de la génération", "Generation progress", "Прогресс")} />
        </div>
        <div className="banner-actions">
          <button type="button" className="btn btn-secondary btn-sm" onClick={stop}>{tr("Arrêter", "Stop", "Остановить")}</button>
        </div>
      </div>
    );
  }

  if (state.status === "stopped" || state.status === "error") {
    const isError = state.status === "error";
    return (
      <Banner
        tone={isError ? "error" : "info"}
        icon={isError ? undefined : <CheckCircle2 size={16} />}
        title={isError
          ? tr("La génération du plan s’est interrompue", "Outline generation stopped", "Создание плана прервано")
          : tr("Génération arrêtée", "Generation stopped", "Создание остановлено")}
        actions={(
          <>
            {state.needsSetup && <Link href="/settings#ai" className="btn btn-secondary btn-sm">{tr("Ouvrir les Réglages", "Open Settings", "Открыть настройки")}</Link>}
            <button type="button" className="btn btn-ghost btn-sm" onClick={dismiss}>{tr("Fermer", "Close", "Закрыть")}</button>
            <button type="button" className="btn btn-ai btn-sm" onClick={resume}>
              <Sparkles size={13} aria-hidden="true" />
              {tr("Reprendre", "Resume", "Продолжить")}
            </button>
          </>
        )}
      >
        {isError && state.message ? `${state.message} ` : ""}
        {tr(
          `${state.remaining} chapitre${state.remaining > 1 ? "s" : ""} reste${state.remaining > 1 ? "nt" : ""} à générer. Les chapitres déjà reçus sont enregistrés ; « Reprendre » continue à partir de là.`,
          `${state.remaining} ${state.remaining === 1 ? "chapter" : "chapters"} left to generate. The chapters already received are saved; “Resume” continues from there.`,
          `Осталось создать глав: ${state.remaining}. Полученные главы сохранены; «Продолжить» продолжит с этого места.`,
        )}
      </Banner>
    );
  }

  return null;
}
