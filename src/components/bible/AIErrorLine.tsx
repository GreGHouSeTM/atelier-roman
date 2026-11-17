"use client";

import Link from "@/components/AppLink";
import { useLocale } from "@/components/Providers";
import type { AIErrorState } from "@/components/bible/useAIRequest";
import styles from "@/components/bible/bible.module.css";

/** The short, actionable error shown under a field or a dialog when the AI could not answer. */
export function AIErrorLine({ error }: { error: AIErrorState | null }) {
  const { tr } = useLocale();
  if (!error) return null;
  return (
    <p className={styles.aiError} role="alert">
      {error.message}{" "}
      {error.setup && <Link href="/settings#ai" className="link">{tr("Ouvrir les Réglages", "Open Settings", "Открыть настройки")}</Link>}
    </p>
  );
}
