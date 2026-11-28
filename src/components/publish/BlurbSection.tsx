"use client";

import Link from "@/components/AppLink";
import { useRef, useState } from "react";
import { useLocale } from "@/components/Providers";
import { AIButton, AutoTextarea, Banner, Field } from "@/components/ui";
import { aiErrorMessage, isCancelled, needsAISetup, postAI } from "@/lib/ai-client";
import type { BookProject } from "@/lib/types";
import type { PublishBlurbResponse } from "@/app/api/ai/publish-blurb/route";
import { SettingsSection } from "./SettingsSections";
import { usePublication } from "./usePublication";
import styles from "./publish.module.css";

/** The AI route only needs the text of the novel: the cover image would make the request heavy for nothing. */
function withoutCoverImage(project: BookProject): BookProject {
  const cover = project.publication?.cover;
  if (!cover?.imageDataUrl) return project;
  return { ...project, publication: { ...project.publication, cover: { ...cover, imageDataUrl: undefined } } };
}

export function BlurbSection() {
  const { tr, locale } = useLocale();
  const { project, publication, set } = usePublication();
  const [busy, setBusy] = useState(false);
  const [proposal, setProposal] = useState<PublishBlurbResponse | null>(null);
  const [error, setError] = useState("");
  const [setupNeeded, setSetupNeeded] = useState(false);
  const controller = useRef<AbortController | null>(null);
  const current = (publication.description || "").trim();

  async function generate() {
    controller.current?.abort();
    const abort = new AbortController();
    controller.current = abort;
    setBusy(true);
    setError("");
    setSetupNeeded(false);
    try {
      const result = await postAI<PublishBlurbResponse>("/api/ai/publish-blurb", { project: withoutCoverImage(project) }, { signal: abort.signal });
      setProposal(result);
    } catch (failure) {
      if (isCancelled(failure)) return;
      setError(aiErrorMessage(failure, locale));
      setSetupNeeded(needsAISetup(failure));
    } finally {
      if (controller.current === abort) controller.current = null;
      setBusy(false);
    }
  }

  function accept() {
    if (!proposal) return;
    set({ description: proposal.description, ...(publication.keywords?.trim() || !proposal.keywords.length ? {} : { keywords: proposal.keywords.join(", ") }) });
    setProposal(null);
  }

  return (
    <SettingsSection id="blurb" title={tr("Quatrième de couverture", "Back-cover copy", "Аннотация")} description={tr("Le texte qui donne envie de lire le livre. Il sert aussi de description dans les librairies en ligne.", "The text that makes people want to read the book. It is also the description in online bookshops.", "Текст, который вызывает желание прочесть книгу. Он же — описание в интернет-магазинах.")}>
      {/* Not a <Field>: its accessory sits inside the <label>, which would rename the AI button "Texte". */}
      <div className="field">
        <div className="field-label">
          <label htmlFor="publish-description">{tr("Texte", "Text", "Текст")}</label>
          {busy
            ? <button type="button" className="btn btn-ghost btn-sm" onClick={() => controller.current?.abort()}>{tr("Arrêter", "Stop", "Остановить")}</button>
            : <AIButton size="sm" onClick={() => void generate()}>{tr("Rédiger avec l’IA", "Write with AI", "Написать с ИИ")}</AIButton>}
        </div>
        <AutoTextarea id="publish-description" minRows={4} value={publication.description || ""} onChange={(event) => set({ description: event.target.value })} placeholder={tr("Port-Brume, Bretagne. Dix ans après…", "A small harbour town. Ten years after…", "Маленький порт. Десять лет спустя…")} aria-busy={busy} />
      </div>
      {busy && <p className="caption" aria-live="polite">{tr("L’IA relit le roman et rédige une proposition…", "The AI is reading the novel and drafting a proposal…", "ИИ перечитывает роман и пишет предложение…")}</p>}
      {error && (
        <Banner tone="error" actions={setupNeeded ? <Link href="/settings#ai" className="btn btn-secondary btn-sm">{tr("Ouvrir les réglages", "Open settings", "Открыть настройки")}</Link> : undefined}>{error}</Banner>
      )}
      {proposal && (
        <div className={styles.proposal} role="region" aria-label={tr("Proposition de l’IA", "AI proposal", "Предложение ИИ")}>
          <div className="eyebrow">{tr("Proposition", "Proposal", "Предложение")}</div>
          {current && (
            <details className={styles.previousText}>
              <summary>{tr("Voir le texte actuel", "Show the current text", "Показать текущий текст")}</summary>
              <p className="serif">{current}</p>
            </details>
          )}
          <div className={`serif ${styles.proposalText}`}>{proposal.description.split(/\n\s*\n/).map((paragraph, index) => <p key={index}>{paragraph}</p>)}</div>
          {proposal.keywords.length > 0 && (
            <div className="row row-wrap">
              {proposal.keywords.map((keyword) => <span key={keyword} className="badge badge-ai">{keyword}</span>)}
            </div>
          )}
          <div className="row row-wrap">
            <button type="button" className="btn btn-primary btn-sm" onClick={accept}>{current ? tr("Remplacer le texte", "Replace the text", "Заменить текст") : tr("Utiliser ce texte", "Use this text", "Использовать текст")}</button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setProposal(null)}>{tr("Ignorer", "Dismiss", "Отклонить")}</button>
            <AIButton size="sm" onClick={() => void generate()}>{tr("Autre proposition", "Another proposal", "Другой вариант")}</AIButton>
          </div>
        </div>
      )}
      <Field label={tr("Mots-clés", "Keywords", "Ключевые слова")} hint={tr("Séparés par des virgules : genre, lieu, thèmes.", "Comma-separated: genre, setting, themes.", "Через запятую: жанр, место, темы.")}>
        <input className="input" value={publication.keywords || ""} onChange={(event) => set({ keywords: event.target.value })} placeholder={tr("thriller, Bretagne, secret de famille", "thriller, Brittany, family secret", "триллер, Бретань, семейная тайна")} />
      </Field>
    </SettingsSection>
  );
}
