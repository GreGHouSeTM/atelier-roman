"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ArrowLeft, ArrowRight, BookOpen, Check, LoaderCircle, PenLine, Sparkles, WandSparkles } from "lucide-react";
import { useLocale } from "@/components/Providers";
import { EMPTY_DRAFT, type BookDraft, type BookProject, type CreationMode } from "@/lib/types";
import { saveProject } from "@/lib/storage";

type SetupProposal = Partial<BookDraft>;

export default function NewProjectPage() {
  const router = useRouter();
  const { locale } = useLocale();
  const [idea, setIdea] = useState("");
  const [language, setLanguage] = useState(locale === "ru" ? "Русский" : locale === "en" ? "English" : "Français");
  const [instruction, setInstruction] = useState("");
  const [proposal, setProposal] = useState<SetupProposal | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const tr = (fr: string, en: string, ru: string) => locale === "fr" ? fr : locale === "ru" ? ru : en;

  useEffect(() => {
    setLanguage(locale === "ru" ? "Русский" : locale === "en" ? "English" : "Français");
  }, [locale]);

  async function developIdea() {
    if (!idea.trim()) {
      setError(tr("Raconte-moi d'abord ton idée, même en quelques lignes.", "Start with a few lines about your idea.", "Сначала расскажите о своей идее, хотя бы в нескольких строках."));
      return;
    }
    setBusy(true);
    setError("");
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 115_000);
    try {
      const draft: BookDraft = { ...EMPTY_DRAFT, storyLanguage: language };
      const response = await fetch("/api/ai/generate-setup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idea: idea.trim(), draft, locale, mode: "simple", instruction }),
        signal: controller.signal,
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "AI_ERROR");
      const values = (data.values || {}) as SetupProposal;
      setProposal({
        ...EMPTY_DRAFT,
        ...values,
        storyLanguage: language,
        pitch: String(values.pitch || idea.trim()),
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : "AI_ERROR";
      if (err instanceof Error && err.name === "AbortError") {
        setError(tr(
          "La demande a dépassé le délai de 115 secondes. Vérifie ta connexion et les clés IA dans .env.local, puis réessaie.",
          "The request exceeded 115 seconds. Check your connection and AI keys in .env.local, then try again.",
          "Запрос превысил 115 секунд. Проверьте подключение и ключи ИИ в .env.local, затем повторите попытку."
        ));
      } else setError(message.startsWith("AI_KEYS_MISSING")
        ? tr("Aucune clé IA n'est configurée. Vérifie GEMINI_API_KEY ou GROQ_API_KEY dans .env.local.", "No AI key is configured. Check GEMINI_API_KEY or GROQ_API_KEY in .env.local.", "Ключ ИИ не настроен. Проверьте GEMINI_API_KEY или GROQ_API_KEY в .env.local.")
        : message);
    } finally {
      window.clearTimeout(timeoutId);
      setBusy(false);
    }
  }

  async function createProject(useProposal: boolean) {
    if (!idea.trim()) {
      setError(tr("Ajoute au moins quelques phrases pour poser le point de départ.", "Add at least a few sentences to establish the starting point.", "Добавьте хотя бы несколько предложений, чтобы задать отправную точку."));
      return;
    }
    setSaving(true);
    setError("");
    try {
      const base: BookDraft = {
        ...EMPTY_DRAFT,
        pitch: idea.trim(),
        storyLanguage: language,
      };
      const draft: BookDraft = useProposal && proposal
        ? { ...base, ...proposal, storyLanguage: language }
        : base;
      const now = new Date().toISOString();
      const project: BookProject = {
        ...draft,
        originalIdea: idea.trim(),
        creationInstruction: instruction.trim(),
        title: draft.title.trim() || (locale === "ru" ? "Новый роман" : locale === "en" ? "New novel" : "Nouveau roman"),
        id: crypto.randomUUID(),
        createdAt: now,
        updatedAt: now,
        mode: "simple" as CreationMode,
        wordCount: 0,
        status: "idea",
        manuscript: "",
        chapters: [],
        characters: draft.protagonistName.trim() ? [{
          id: crypto.randomUUID(),
          name: draft.protagonistName.trim(),
          firstName: draft.protagonistName.trim().split(/\s+/)[0] || "",
          lastName: draft.protagonistName.trim().split(/\s+/).slice(1).join(" "),
          role: locale === "ru" ? "Главный герой" : locale === "en" ? "Protagonist" : "Personnage principal",
          age: draft.protagonistAge,
          gender: "",
          profession: draft.protagonistProfession,
          appearance: "",
          personality: "",
          motivation: "",
          fear: "",
          flaw: "",
          secret: "",
          arc: "",
          voice: "",
          notes: "",
        }] : [],
        locations: [],
        plotThreads: [],
        timelineEvents: [],
      };
      await saveProject(project);
      router.push(`/projects/${project.id}/atelier`);
    } catch {
      setError(tr("Impossible d'enregistrer le projet dans le navigateur.", "Could not save the project in this browser.", "Не удалось сохранить проект в браузере."));
      setSaving(false);
    }
  }

  return (
    <div className="page-shell idea-page">
      <div className="idea-topline">
        <Link href="/" className="back-link"><ArrowLeft size={15} /> {tr("Bibliothèque", "Library", "Библиотека")}</Link>
        <span className="idea-step"><span>01</span> / 03 · {tr("POINT DE DÉPART", "STARTING POINT", "ОТПРАВНАЯ ТОЧКА")}</span>
      </div>

      <section className="idea-hero">
        <div className="idea-hero-glow" />
        <div className="idea-hero-copy">
          <div className="eyebrow"><span className="eyebrow-line" /> {tr("UN ESPACE POUR IMAGINER", "A SPACE TO IMAGINE", "ПРОСТРАНСТВО ДЛЯ ИДЕЙ")}</div>
          <h1>{tr("Tout commence par une idée.", "Every story starts with an idea.", "Каждая история начинается с идеи.")}</h1>
          <p>{tr("Pas besoin de connaître la structure d'un roman. Écris ce que tu as en tête, même si c'est encore flou. On construira le reste ensemble.", "You don't need to know how a novel is structured. Write what's on your mind, even if it's still vague. We'll build the rest together.", "Не нужно заранее знать структуру романа. Запишите то, что у вас в голове, даже если идея пока расплывчата. Остальное создадим вместе.")}</p>
        </div>
        <div className="idea-hero-art" aria-hidden="true">
          <div className="idea-orbit idea-orbit-a" />
          <div className="idea-orbit idea-orbit-b" />
          <div className="idea-open-book"><span /><i /><b /></div>
          <div className="idea-star idea-star-a">✦</div>
          <div className="idea-star idea-star-b">✧</div>
        </div>
      </section>

      <section className="idea-composer">
        <div className="idea-composer-heading">
          <div><span className="idea-kicker">01 / {tr("TON IDÉE", "YOUR IDEA", "ВАША ИДЕЯ")}</span><h2>{tr("Qu'est-ce qu'on raconte ?", "What story are we telling?", "Какую историю мы рассказываем?")}</h2></div>
          <div className="idea-privacy"><span /> {tr("Enregistré sur ce PC", "Stored on this PC", "Хранится на этом ПК")}</div>
        </div>
        <textarea
          className="idea-textarea"
          value={idea}
          onChange={(event) => { setIdea(event.target.value); setProposal(null); }}
          placeholder={tr("Ex. : Une restauratrice de tableaux découvre un message caché sous une peinture. Il semble décrire un meurtre qui n'a pas encore eu lieu…", "e.g. An art restorer discovers a hidden message beneath a painting. It appears to describe a murder that has not happened yet…", "Например: Реставратор картин обнаруживает под краской скрытое послание. Оно описывает убийство, которое ещё не произошло…")}
          rows={7}
        />
        <div className="idea-composer-bottom">
          <span>{tr("Une phrase, un personnage, une ambiance ou un scénario complet : tout est bienvenu.", "One sentence, a character, a mood or a complete premise: anything is welcome.", "Одно предложение, персонаж, атмосфера или полный сюжет — подойдёт всё.")}</span>
          <span>{idea.trim().split(/\s+/).filter(Boolean).length} {tr("mots", "words", "слов")}</span>
        </div>

        <div className="idea-settings">
          <label>
            <span>{tr("Langue du roman", "Novel language", "Язык романа")}</span>
            <select value={language} onChange={(event) => { setLanguage(event.target.value); setProposal(null); }}>
              <option value="Français">Français</option>
              <option value="English">English</option>
              <option value="Русский">Русский</option>
            </select>
          </label>
          <label className="idea-guidance">
            <span>{tr("Une direction particulière ? (facultatif)", "A particular direction? (optional)", "Особые пожелания? (необязательно)")}</span>
            <input value={instruction} onChange={(event) => setInstruction(event.target.value)} placeholder={tr("Ex. : réaliste, sombre, avec une fin ambiguë…", "e.g. Realistic, dark, with an ambiguous ending…", "Например: реалистично, мрачно, с неоднозначным финалом…")} />
          </label>
        </div>

        {error && <div className="message message-error">{error}</div>}

        <div className="idea-actions">
          <button className="button button-ghost" type="button" onClick={() => createProject(false)} disabled={saving || !idea.trim()}>
            <PenLine size={15} /> {tr("Créer sans IA", "Create without AI", "Создать без ИИ")}
          </button>
          <button className="button button-primary idea-main-action" type="button" onClick={developIdea} disabled={busy || saving || !idea.trim()}>
            {busy ? <LoaderCircle size={16} className="spin" /> : <WandSparkles size={16} />}
            {busy ? tr("L'IA développe ton idée…", "AI is developing your idea…", "ИИ развивает вашу идею…") : tr("Développer mon idée", "Develop my idea", "Развить мою идею")}
            {!busy && <ArrowRight size={16} />}
          </button>
        </div>
      </section>

      {proposal && (
        <section className="idea-proposal">
          <div className="idea-proposal-top">
            <div><span className="idea-kicker">02 / {tr("PREMIÈRE PROPOSITION", "FIRST PROPOSAL", "ПЕРВОЕ ПРЕДЛОЖЕНИЕ")}</span><h2>{tr("Voici une première direction.", "Here is a first direction.", "Вот первое направление.")}</h2><p>{tr("Ce n'est qu'une proposition. Tu pourras tout modifier, supprimer ou compléter dans ton atelier.", "This is only a proposal. You can edit, remove or expand everything in your workshop.", "Это только предложение. В мастерской вы сможете всё изменить, удалить или дополнить.")}</p></div>
            <div className="idea-ai-stamp"><Sparkles size={15} /> GEMINI → GROQ</div>
          </div>
          <div className="idea-preview-grid">
            <article><span>{tr("TITRE PROVISOIRE", "WORKING TITLE", "РАБОЧЕЕ НАЗВАНИЕ")}</span><h3>{proposal.title || tr("À définir", "To be defined", "Будет определено")}</h3></article>
            <article><span>{tr("GENRE", "GENRE", "ЖАНР")}</span><h3>{proposal.genre || tr("À définir", "To be defined", "Будет определено")}</h3></article>
            <article className="idea-preview-wide"><span>{tr("PITCH", "PITCH", "КРАТКОЕ ОПИСАНИЕ")}</span><p>{proposal.pitch || idea}</p></article>
            <article className="idea-preview-wide"><span>{tr("SYNOPSIS", "SYNOPSIS", "СИНОПСИС")}</span><p>{proposal.synopsis || tr("L'IA n'a pas proposé de synopsis. Tu pourras le compléter ensuite.", "The AI did not provide a synopsis. You can add one later.", "ИИ не предложил синопсис. Вы сможете добавить его позже.")}</p></article>
          </div>
          <div className="idea-proposal-footer">
            <button type="button" className="button button-ghost" onClick={developIdea} disabled={busy}><RefreshIcon /> {tr("Recommencer", "Try another direction", "Попробовать другое направление")}</button>
            <button type="button" className="button button-primary" onClick={() => createProject(true)} disabled={saving}>{saving ? <LoaderCircle size={15} className="spin" /> : <Check size={15} />}{tr("Garder cette direction et ouvrir l'atelier", "Keep this direction and open the workshop", "Сохранить направление и открыть мастерскую")}<ArrowRight size={15} /></button>
          </div>
        </section>
      )}

      <div className="idea-footnote"><BookOpen size={15} /><span>{tr("Ton projet reste modifiable. L'IA propose, tu décides.", "Your project stays editable. AI suggests; you decide.", "Проект остаётся редактируемым. ИИ предлагает — вы решаете.")}</span></div>
    </div>
  );
}

function RefreshIcon() {
  return <span aria-hidden="true" className="idea-refresh-symbol">↻</span>;
}
