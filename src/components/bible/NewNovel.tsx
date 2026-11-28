"use client";

import Link from "@/components/AppLink";
import { useAppRouter } from "@/components/AppLink";
import { useEffect, useRef, useState } from "react";
import { ArrowRight } from "lucide-react";
import { useLocale } from "@/components/Providers";
import { AIButton, AutoTextarea, Banner, Field, PageHeader, Spinner } from "@/components/ui";
import { BOOK_LANGUAGES, briefLabels } from "@/components/bible/briefFields";
import { emptyCharacter } from "@/components/bible/entities";
import { bookLanguageFor, type BriefAIField } from "@/components/bible/schema";
import { useAIRequest } from "@/components/bible/useAIRequest";
import type { GenerateSetupResponse, SetupProtagonist, SetupValues } from "@/app/api/ai/generate-setup/route";
import { getCharacterNameParts } from "@/lib/characters";
import { saveProject } from "@/lib/storage";
import { countWords } from "@/lib/text";
import { EMPTY_DRAFT, type BookProject } from "@/lib/types";
import styles from "@/components/bible/newNovel.module.css";

const EMPTY_PROTAGONIST: SetupProtagonist = { firstName: "", lastName: "", age: "", profession: "", role: "" };

/**
 * Nouveau roman: from a blank page to a project in under a minute.
 * The idea is kept as the author wrote it (`originalIdea`); the AI's development is an editable preview.
 */
export function NewNovel() {
  const { tr, locale } = useLocale();
  const router = useAppRouter();
  const labels = briefLabels(tr);
  const { busy, error, run, stop } = useAIRequest();
  const [idea, setIdea] = useState("");
  const [language, setLanguage] = useState(bookLanguageFor(locale));
  const languageChosen = useRef(false);
  const [direction, setDirection] = useState("");
  const [values, setValues] = useState<SetupValues | null>(null);
  const [protagonist, setProtagonist] = useState<SetupProtagonist>(EMPTY_PROTAGONIST);
  const [manual, setManual] = useState(false);
  const [manualTitle, setManualTitle] = useState("");
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(false);
  const preview = useRef<HTMLElement>(null);

  // The interface language loads after the first render: follow it until the author picks a language.
  useEffect(() => {
    if (!languageChosen.current) setLanguage(bookLanguageFor(locale));
  }, [locale]);

  const hasIdea = Boolean(idea.trim());

  async function develop() {
    setManual(false);
    const result = await run<GenerateSetupResponse>("setup", "/api/ai/generate-setup", { idea: idea.trim(), instruction: direction.trim(), storyLanguage: language });
    if (!result) return;
    setValues(result.values);
    setProtagonist({ ...EMPTY_PROTAGONIST, ...result.protagonist });
    window.requestAnimationFrame(() => preview.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
  }

  async function create(useProposal: boolean) {
    setSaving(true);
    setSaveError(false);
    const now = new Date().toISOString();
    const proposal = useProposal && values ? values : {};
    // A full name typed (or proposed) in the first-name field alone is split like the character sheet does.
    const typed = [protagonist.firstName.trim(), protagonist.lastName.trim()].filter(Boolean).join(" ");
    const lead = useProposal && typed ? { ...protagonist, ...getCharacterNameParts({ name: typed }) } : null;
    const fallbackTitle = tr("Nouveau roman", "New novel", "Новый роман");
    const fullName = lead ? [lead.firstName.trim(), lead.lastName.trim()].filter(Boolean).join(" ") : "";
    const project: BookProject = {
      ...EMPTY_DRAFT,
      ...proposal,
      title: (useProposal ? proposal.title : manualTitle)?.trim() || fallbackTitle,
      storyLanguage: language,
      protagonistName: fullName,
      protagonistAge: lead?.age.trim() || "",
      protagonistProfession: lead?.profession.trim() || "",
      originalIdea: idea.trim(),
      creationInstruction: direction.trim(),
      id: crypto.randomUUID(),
      createdAt: now,
      updatedAt: now,
      // Kept for compatibility with older data; the interface no longer has modes.
      mode: "simple",
      wordCount: 0,
      status: "idea",
      manuscript: "",
      manuscriptAnnotations: [],
      chapters: [],
      characters: lead ? [emptyCharacter({
        firstName: lead.firstName.trim(),
        lastName: lead.lastName.trim(),
        name: fullName,
        age: lead.age.trim(),
        profession: lead.profession.trim(),
        role: lead.role.trim() || tr("Protagoniste", "Protagonist", "Главный герой"),
      })] : [],
      locations: [],
      plotThreads: [],
      timelineEvents: [],
    };
    try {
      await saveProject(project);
      router.push(`/projects/${project.id}`);
    } catch {
      setSaving(false);
      setSaveError(true);
    }
  }

  const setValue = (key: BriefAIField, value: string) => setValues((current) => ({ ...(current || {}), [key]: value }));
  const value = (key: BriefAIField) => values?.[key] || "";

  return (
    <div className={`page page-narrow ${styles.screen}`}>
      <PageHeader
        back={{ href: "/", label: tr("Bibliothèque", "Library", "Библиотека") }}
        title={tr("Nouveau roman", "New novel", "Новый роман")}
        subtitle={tr("Écrivez votre idée comme elle vient : une phrase ou une page. L’IA peut la développer en un premier brief, que vous ajusterez.", "Write your idea as it comes: a sentence or a page. The AI can develop it into a first brief that you then adjust.", "Запишите идею как есть — фразу или страницу. ИИ может развить её в первый бриф, который вы затем поправите.")}
      />

      <section className={styles.composer}>
        <label className={styles.ideaLabel} htmlFor="new-idea">{tr("Votre idée", "Your idea", "Ваша идея")}</label>
        <AutoTextarea
          id="new-idea"
          className={styles.idea}
          minRows={6}
          value={idea}
          autoFocus
          onChange={(event) => setIdea(event.target.value)}
          placeholder={tr("Une restauratrice de tableaux découvre, sous une peinture, un message qui décrit un meurtre qui n’a pas encore eu lieu…", "An art restorer finds, beneath a painting, a message describing a murder that has not happened yet…", "Реставратор находит под картиной послание, описывающее убийство, которое ещё не произошло…")}
        />
        <div className={styles.ideaFoot}>
          <span className="caption tabular">{hasIdea ? tr(`${countWords(idea)} mots`, `${countWords(idea)} words`, `${countWords(idea)} слов`) : tr("Enregistré seulement sur cet ordinateur", "Stored on this computer only", "Хранится только на этом компьютере")}</span>
        </div>
        <div className={styles.options}>
          <Field label={tr("Langue du livre", "Book language", "Язык книги")}>
            <select id="new-language" className="select" value={language} onChange={(event) => { languageChosen.current = true; setLanguage(event.target.value); }}>
              {BOOK_LANGUAGES.map((item) => <option key={item} value={item}>{item}</option>)}
            </select>
          </Field>
          <Field label={tr("Une direction ? (facultatif)", "A direction? (optional)", "Пожелание? (необязательно)")}>
            <input id="new-direction" className="input" value={direction} onChange={(event) => setDirection(event.target.value)} placeholder={tr("Sombre, réaliste, fin ouverte…", "Dark, realistic, open ending…", "Мрачно, реалистично, открытый финал…")} />
          </Field>
        </div>

        {error && (
          <Banner tone="error" title={tr("L’IA n’a pas pu développer l’idée", "The AI could not develop the idea", "ИИ не смог развить идею")} actions={error.setup ? <Link href="/settings#ai" className="btn btn-secondary btn-sm">{tr("Ouvrir les Réglages", "Open Settings", "Открыть настройки")}</Link> : undefined}>
            {error.message} {tr("Votre texte est conservé ; vous pouvez aussi commencer sans l’IA.", "Your text is kept; you can also start without AI.", "Ваш текст сохранён; можно начать и без ИИ.")}
          </Banner>
        )}

        <div className={styles.actions}>
          <button type="button" className="btn btn-ghost" disabled={!hasIdea || Boolean(busy) || saving} onClick={() => { setManual(true); setValues(null); }}>
            {tr("Commencer sans l’IA", "Start without AI", "Начать без ИИ")}
          </button>
          {busy ? (
            <button type="button" className="btn btn-secondary" onClick={stop}><Spinner size={15} />{tr("Arrêter", "Stop", "Остановить")}</button>
          ) : (
            <AIButton variant={values ? "soft" : "solid"} disabled={!hasIdea || saving} onClick={develop}>
              {values ? tr("Proposer autre chose", "Try another direction", "Другой вариант") : tr("Développer avec l’IA", "Develop with AI", "Развить с ИИ")}
            </AIButton>
          )}
        </div>
      </section>

      {busy && <p className={`row muted ${styles.waiting}`} aria-live="polite"><Spinner />{tr("L’IA imagine un titre, un pitch, un synopsis et un protagoniste…", "The AI is imagining a title, a pitch, a synopsis and a protagonist…", "ИИ придумывает название, питч, синопсис и героя…")}</p>}

      {manual && (
        <section className={`${styles.card} fade-in`} aria-label={tr("Commencer sans l’IA", "Start without AI", "Начать без ИИ")}>
          <Field label={tr("Titre provisoire", "Working title", "Рабочее название")} hint={tr("Vous pourrez le changer à tout moment.", "You can change it at any time.", "Его можно изменить в любой момент.")}>
            <input id="new-title" className="input input-lg" autoFocus value={manualTitle} onChange={(event) => setManualTitle(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") void create(false); }} placeholder={tr("Nouveau roman", "New novel", "Новый роман")} />
          </Field>
          <div className={styles.actions}>
            <button type="button" className="btn btn-primary" disabled={saving} onClick={() => create(false)}>
              {saving ? <Spinner size={15} /> : null}{tr("Créer le roman", "Create the novel", "Создать роман")}<ArrowRight size={16} aria-hidden="true" />
            </button>
          </div>
        </section>
      )}

      {values && !manual && (
        <section ref={preview} className={`${styles.card} fade-in`} aria-label={tr("Proposition de l’IA", "AI proposal", "Предложение ИИ")}>
          <header className={styles.cardHead}>
            <span className="badge badge-ai">{tr("Proposition", "Proposal", "Предложение")}</span>
            <p className="caption">{tr("Modifiez ce que vous voulez avant de créer le roman. Votre idée reste intacte, à part.", "Change anything you like before creating the novel. Your idea stays intact, on its own.", "Измените что угодно перед созданием романа. Ваша идея сохранится отдельно, без изменений.")}</p>
          </header>
          <input aria-label={labels.title} className={`input input-plain serif ${styles.titleInput}`} value={value("title")} onChange={(event) => setValue("title", event.target.value)} />
          <div className={styles.pair}>
            <Field label={labels.genre}><input className="input" value={value("genre")} onChange={(event) => setValue("genre", event.target.value)} /></Field>
            <Field label={labels.tone}><input className="input" value={value("tone")} onChange={(event) => setValue("tone", event.target.value)} /></Field>
          </div>
          <Field label={labels.pitch} hint={tr("La promesse du livre.", "The book’s promise.", "Обещание книги.")}>
            <AutoTextarea className={`textarea ${styles.area}`} minRows={2} value={value("pitch")} onChange={(event) => setValue("pitch", event.target.value)} />
          </Field>
          <Field label={labels.synopsis} hint={tr("Toute l’histoire, fin comprise : la référence de l’assistant.", "The whole story, ending included: the assistant’s reference.", "Вся история с финалом — опора для помощника.")}>
            <AutoTextarea className={`textarea serif ${styles.area} ${styles.synopsis}`} minRows={6} value={value("synopsis")} onChange={(event) => setValue("synopsis", event.target.value)} />
          </Field>
          <Field label={labels.pointOfView}><input className="input" value={value("pointOfView")} onChange={(event) => setValue("pointOfView", event.target.value)} /></Field>
          <fieldset className={styles.protagonist}>
            <legend>{tr("Protagoniste", "Protagonist", "Главный герой")}</legend>
            <div className={styles.pair}>
              <Field label={tr("Prénom", "First name", "Имя")}><input className="input" value={protagonist.firstName} onChange={(event) => setProtagonist({ ...protagonist, firstName: event.target.value })} /></Field>
              <Field label={tr("Nom de famille", "Last name", "Фамилия")}><input className="input" value={protagonist.lastName} onChange={(event) => setProtagonist({ ...protagonist, lastName: event.target.value })} /></Field>
              <Field label={tr("Âge", "Age", "Возраст")}><input className="input" value={protagonist.age} onChange={(event) => setProtagonist({ ...protagonist, age: event.target.value })} /></Field>
              <Field label={tr("Profession", "Occupation", "Профессия")}><input className="input" value={protagonist.profession} onChange={(event) => setProtagonist({ ...protagonist, profession: event.target.value })} /></Field>
            </div>
            <p className="caption">{tr("Sa fiche personnage sera créée avec le roman.", "Their character sheet is created with the novel.", "Карточка героя будет создана вместе с романом.")}</p>
          </fieldset>
          <p className="caption">{tr("Le cadre, la voix, les enjeux et les objectifs proposés sont aussi repris : vous les retrouverez dans le Brief.", "The proposed frame, voice, stakes and goals are kept too: you will find them in the Brief.", "Предложенные обстановка, голос, ставки и цели тоже сохранятся — они будут в брифе.")}</p>
          {saveError && <Banner tone="error">{tr("Le roman n’a pas pu être enregistré dans ce navigateur. Réessayez.", "The novel could not be saved in this browser. Try again.", "Не удалось сохранить роман в этом браузере. Повторите попытку.")}</Banner>}
          <div className={styles.actions}>
            <button type="button" className="btn btn-primary btn-lg" disabled={saving || Boolean(busy)} onClick={() => create(true)}>
              {saving ? <Spinner size={16} /> : null}{tr("Créer le roman", "Create the novel", "Создать роман")}<ArrowRight size={17} aria-hidden="true" />
            </button>
          </div>
        </section>
      )}
      {manual && saveError && <Banner tone="error">{tr("Le roman n’a pas pu être enregistré dans ce navigateur. Réessayez.", "The novel could not be saved in this browser. Try again.", "Не удалось сохранить роман в этом браузере. Повторите попытку.")}</Banner>}
    </div>
  );
}
