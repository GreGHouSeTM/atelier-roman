"use client";

import Link from "@/components/AppLink";
import { useAppRouter } from "@/components/AppLink";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronRight, UserRound } from "lucide-react";
import { useLocale } from "@/components/Providers";
import { useProject } from "@/components/project/ProjectProvider";
import { AIButton, Field, PageHeader } from "@/components/ui";
import { Avatar } from "@/components/bible/Avatar";
import { Disclosure } from "@/components/bible/Disclosure";
import { FillEmptyDialog } from "@/components/bible/FillEmptyDialog";
import { SuggestField, type SuggestAction } from "@/components/bible/SuggestField";
import { WritingRulesEditor } from "@/components/bible/WritingRulesEditor";
import { BOOK_LANGUAGES, briefLabels } from "@/components/bible/briefFields";
import { emptyCharacter } from "@/components/bible/entities";
import { BRIEF_AI_FIELDS, type BriefAIField } from "@/components/bible/schema";
import type { SuggestFieldMode } from "@/app/api/ai/suggest-field/route";
import { findProtagonist, getCharacterFullName } from "@/lib/characters";
import { countWords, formatNumber } from "@/lib/text";
import type { BookProject } from "@/lib/types";
import styles from "@/components/bible/brief.module.css";

type SectionId = "story" | "frame" | "voice" | "stakes" | "goals";
type TextKey = BriefAIField | "originalIdea";

const OPEN_KEY = "atelier-roman-brief-sections";
const DEFAULT_OPEN: Record<SectionId, boolean> = { story: true, frame: false, voice: false, stakes: true, goals: false };
const SECTION_FIELDS: Record<SectionId, Array<keyof BookProject>> = {
  story: ["title", "pitch", "synopsis"],
  frame: ["genre", "subgenre", "era", "setting", "targetAudience"],
  voice: ["pointOfView", "tense", "tone", "styleNotes", "storyLanguage"],
  stakes: ["centralConflict", "themes", "ending"],
  goals: ["targetWords", "targetChapters"],
};

/**
 * Brief: what the novel is. Three texts with distinct jobs — the raw idea (the author's note, never rewritten),
 * the pitch (the promise) and the synopsis (the whole story, the AI's reference) — then the frame, the voice,
 * the stakes and the goals. Everything saves as you type.
 */
export function BriefScreen() {
  const { tr, locale } = useLocale();
  const { project, patch, update } = useProject();
  const router = useAppRouter();
  const labels = briefLabels(tr);
  const latest = useRef(project);
  latest.current = project;
  const getProject = useCallback(() => latest.current, []);
  const [open, setOpen] = useState<Record<SectionId, boolean>>(DEFAULT_OPEN);
  const [filling, setFilling] = useState(false);

  useEffect(() => {
    try {
      const stored = JSON.parse(window.localStorage.getItem(OPEN_KEY) || "null") as Partial<Record<SectionId, boolean>> | null;
      if (stored) setOpen({ ...DEFAULT_OPEN, ...stored });
    } catch { /* storage unavailable: defaults */ }
  }, []);

  function toggle(id: SectionId, value?: boolean) {
    setOpen((current) => {
      const next = { ...current, [id]: value ?? !current[id] };
      try { window.localStorage.setItem(OPEN_KEY, JSON.stringify(next)); } catch { /* ignore */ }
      return next;
    });
  }

  const emptyFields = useMemo(() => BRIEF_AI_FIELDS.filter((key) => key !== "subtitle" && !String(project[key] ?? "").trim()), [project]);

  function progress(id: SectionId) {
    const keys = SECTION_FIELDS[id];
    const filled = keys.filter((key) => String(project[key] ?? "").trim()).length;
    return { filled, total: keys.length, label: tr(`${filled} champ(s) rempli(s) sur ${keys.length}`, `${filled} of ${keys.length} fields filled`, `Заполнено ${filled} из ${keys.length}`) };
  }

  const action = (key: string, label: string, fieldKey: BriefAIField, mode: SuggestFieldMode = "suggest", disabled = false): SuggestAction => ({
    key,
    label,
    path: "/api/ai/suggest-field",
    body: () => ({ project: latest.current, fieldKey, mode }),
    disabled,
  });
  const suggest = (fieldKey: BriefAIField) => [action(fieldKey, tr("Suggérer", "Suggest", "Предложить"), fieldKey)];

  const text = (key: TextKey, options: { kind?: "text" | "long" | "number"; hint?: React.ReactNode; placeholder?: string; actions?: SuggestAction[]; minRows?: number; serif?: boolean; extra?: React.ReactNode } = {}) => (
    <SuggestField
      id={`brief-${key}`}
      label={labels[key]}
      value={String(project[key] ?? "")}
      onChange={(value) => patch({ [key]: value })}
      kind={options.kind}
      hint={options.hint}
      placeholder={options.placeholder}
      actions={options.actions ?? (key === "originalIdea" ? [] : suggest(key))}
      minRows={options.minRows}
      serif={options.serif}
      extra={options.extra}
    />
  );

  const synopsisWords = countWords(project.synopsis);
  const sections: Array<{ id: SectionId; title: string }> = [
    { id: "story", title: tr("L’histoire", "The story", "История") },
    { id: "frame", title: tr("Le cadre", "The frame", "Обстановка") },
    { id: "voice", title: tr("La voix", "The voice", "Голос") },
    { id: "stakes", title: tr("Les enjeux", "The stakes", "Ставки") },
    { id: "goals", title: tr("Objectifs", "Goals", "Цели") },
  ];

  function jump(id: SectionId) {
    toggle(id, true);
    window.requestAnimationFrame(() => document.getElementById(`brief-section-${id}`)?.scrollIntoView({ behavior: "smooth", block: "start" }));
  }

  const languages = BOOK_LANGUAGES.includes(project.storyLanguage) || !project.storyLanguage ? BOOK_LANGUAGES : [project.storyLanguage, ...BOOK_LANGUAGES];

  return (
    <div className={`page ${styles.layout}`}>
      <nav className={styles.toc} aria-label={tr("Sections du brief", "Brief sections", "Разделы брифа")}>
        <span className="eyebrow">{tr("Brief", "Brief", "Бриф")}</span>
        {sections.map((section) => {
          const state = progress(section.id);
          return (
            <button key={section.id} type="button" className={styles.tocLink} onClick={() => jump(section.id)}>
              <span>{section.title}</span>
              <span className={`${styles.tocDot}${state.filled === state.total ? ` ${styles.tocDotDone}` : state.filled ? ` ${styles.tocDotSome}` : ""}`} title={state.label} aria-label={state.label} />
            </button>
          );
        })}
      </nav>

      <div className={styles.column}>
        <PageHeader
          title={tr("Brief", "Brief", "Бриф")}
          subtitle={tr("Ce qu’est votre roman, en quelques champs. L’assistant s’y réfère pour planifier et pour écrire.", "What your novel is, in a few fields. The assistant refers to it to plan and to write.", "Что такое ваш роман — в нескольких полях. Помощник опирается на него при планировании и письме.")}
          actions={(
            <AIButton onClick={() => setFilling(true)} disabled={!emptyFields.length} title={emptyFields.length ? undefined : tr("Tous les champs sont remplis", "Every field is filled", "Все поля заполнены")}>
              {tr("Compléter les champs vides", "Fill the empty fields", "Заполнить пустые поля")}
            </AIButton>
          )}
        />

        <Disclosure
          id="brief-section-story"
          title={tr("L’histoire", "The story", "История")}
          summary={tr("De votre idée brute à l’histoire complète.", "From your raw idea to the whole story.", "От исходной идеи до полной истории.")}
          progress={progress("story")}
          open={open.story}
          onToggle={() => toggle("story")}
        >
          <div className={styles.pair}>
            {text("title", { kind: "text" })}
            {text("subtitle", { kind: "text", placeholder: tr("Facultatif", "Optional", "Необязательно") })}
          </div>

          <div className={styles.chain}>
            <div className={styles.step}>
              <span className={styles.stepMark} aria-hidden="true">1</span>
              {text("originalIdea", {
                hint: tr("Votre note brute, telle que vous l’avez écrite. Facultative ; l’IA ne la réécrit jamais.", "Your raw note, as you wrote it. Optional; the AI never rewrites it.", "Ваша черновая заметка как есть. Необязательна; ИИ её никогда не переписывает."),
                placeholder: tr("Une phrase, une image, une question…", "A sentence, an image, a question…", "Фраза, образ, вопрос…"),
              })}
            </div>
            <div className={styles.step}>
              <span className={styles.stepMark} aria-hidden="true">2</span>
              {text("pitch", {
                hint: tr("La promesse du livre en 2 ou 3 phrases : ce que vous diriez pour donner envie de le lire. Sans la fin.", "The book’s promise in 2 or 3 sentences: what you would say to make someone want to read it. Without the ending.", "Обещание книги в 2–3 предложениях: что вы сказали бы, чтобы её захотели прочитать. Без финала."),
                actions: [
                  action("pitch", tr("Proposer un pitch", "Propose a pitch", "Предложить питч"), "pitch", "suggest", !project.originalIdea?.trim() && !project.synopsis.trim()),
                  action("pitch-tight", tr("Resserrer", "Tighten", "Сжать"), "pitch", "tighten", !project.pitch.trim()),
                ],
              })}
            </div>
            <div className={styles.step}>
              <span className={styles.stepMark} aria-hidden="true">3</span>
              {text("synopsis", {
                minRows: 5,
                serif: true,
                hint: (
                  <span className={styles.synopsisHint}>
                    <span>{tr("Toute l’histoire, du début à la fin, fin comprise. C’est la référence que l’assistant utilise pour construire le plan et écrire les scènes.", "The whole story, from beginning to end, ending included. It is the reference the assistant uses to build the outline and write the scenes.", "Вся история от начала до конца, включая финал. На неё помощник опирается, строя план и сцены.")}</span>
                    <SynopsisLength words={synopsisWords} locale={locale} tr={tr} />
                  </span>
                ),
                actions: [
                  action("synopsis", tr("Développer le synopsis", "Develop the synopsis", "Развить синопсис"), "synopsis", "develop"),
                  action("synopsis-tight", tr("Resserrer", "Tighten", "Сжать"), "synopsis", "tighten", !project.synopsis.trim()),
                ],
              })}
            </div>
          </div>

          <Protagonist project={project} onCreate={() => {
            const character = emptyCharacter({
              ...splitName(project.protagonistName),
              name: project.protagonistName.trim(),
              age: project.protagonistAge,
              profession: project.protagonistProfession,
              role: tr("Protagoniste", "Protagonist", "Главный герой"),
            });
            update((current) => ({ ...current, characters: [character, ...current.characters] }));
            router.push(`/projects/${project.id}/characters?character=${character.id}`);
          }} />
        </Disclosure>

        <Disclosure
          id="brief-section-frame"
          title={tr("Le cadre", "The frame", "Обстановка")}
          summary={tr("Genre, époque, lieu, public.", "Genre, period, place, audience.", "Жанр, эпоха, место, аудитория.")}
          progress={progress("frame")}
          open={open.frame}
          onToggle={() => toggle("frame")}
        >
          <div className={styles.pair}>
            {text("genre", { kind: "text" })}
            {text("subgenre", { kind: "text" })}
          </div>
          <div className={styles.pair}>
            {text("era", { kind: "text" })}
            {text("targetAudience", { kind: "text" })}
          </div>
          {text("setting")}
        </Disclosure>

        <Disclosure
          id="brief-section-voice"
          title={tr("La voix", "The voice", "Голос")}
          summary={tr("Comment le livre est raconté.", "How the book is told.", "Как рассказана книга.")}
          progress={progress("voice")}
          open={open.voice}
          onToggle={() => toggle("voice")}
        >
          <div className={styles.pair}>
            {text("pointOfView", { kind: "text" })}
            {text("tense", { kind: "text" })}
          </div>
          {text("tone", { kind: "text" })}
          {text("styleNotes", { hint: tr("L’assistant les applique à chaque scène qu’il écrit.", "The assistant applies them to every scene it writes.", "Помощник применяет их к каждой написанной сцене.") })}
          <Field label={labels.storyLanguage} hint={tr("La langue dans laquelle le roman est écrit, indépendante de celle de l’interface.", "The language the novel is written in, independent of the interface language.", "Язык, на котором написан роман, независимо от языка интерфейса.")}>
            <select id="brief-storyLanguage" className="select" value={project.storyLanguage} onChange={(event) => patch({ storyLanguage: event.target.value })}>
              {languages.map((language) => <option key={language} value={language}>{language}</option>)}
            </select>
          </Field>
          <WritingRulesEditor />
        </Disclosure>

        <Disclosure
          id="brief-section-stakes"
          title={tr("Les enjeux", "The stakes", "Ставки")}
          summary={tr("Ce qui est en jeu et où l’histoire mène.", "What is at stake and where the story leads.", "Что поставлено на карту и куда ведёт история.")}
          progress={progress("stakes")}
          open={open.stakes}
          onToggle={() => toggle("stakes")}
        >
          {text("centralConflict", { hint: tr("Ce que veut le protagoniste, ce qui l’en empêche, ce qu’il risque.", "What the protagonist wants, what stands in the way, what they risk.", "Чего хочет герой, что ему мешает, чем он рискует.") })}
          {text("themes", { kind: "text" })}
          {text("ending")}
        </Disclosure>

        <Disclosure
          id="brief-section-goals"
          title={tr("Objectifs", "Goals", "Цели")}
          summary={tr("La taille du livre fini.", "The size of the finished book.", "Объём готовой книги.")}
          progress={progress("goals")}
          open={open.goals}
          onToggle={() => toggle("goals")}
        >
          <div className={styles.pair}>
            {text("targetWords", { kind: "number", actions: [], hint: project.targetWords ? tr(`Environ ${formatNumber(Math.round(Number(project.targetWords) / 250), locale)} pages`, `About ${formatNumber(Math.round(Number(project.targetWords) / 250), locale)} pages`, `Около ${formatNumber(Math.round(Number(project.targetWords) / 250), locale)} страниц`) : undefined })}
            {text("targetChapters", { kind: "number", actions: [] })}
          </div>
        </Disclosure>
      </div>

      <FillEmptyDialog
        open={filling}
        onClose={() => setFilling(false)}
        fields={emptyFields}
        getProject={getProject}
        onApply={(values) => patch(values)}
      />
    </div>
  );
}

function splitName(full: string): { firstName: string; lastName: string } {
  const parts = full.trim().split(/\s+/).filter(Boolean);
  return { firstName: parts.shift() || "", lastName: parts.join(" ") };
}

function SynopsisLength({ words, locale, tr }: { words: number; locale: "fr" | "en" | "ru"; tr: (fr: string, en: string, ru: string) => string }) {
  if (!words) return null;
  const count = formatNumber(words, locale);
  const message = words < 150
    ? tr(`${count} mots · encore court : racontez jusqu’à la fin`, `${count} words · still short: tell it to the end`, `${count} слов · пока коротко: доведите до финала`)
    : words > 1500
      ? tr(`${count} mots · long : « Resserrer » peut aider`, `${count} words · long: “Tighten” can help`, `${count} слов · длинно: поможет «Сжать»`)
      : tr(`${count} mots · bonne longueur`, `${count} words · good length`, `${count} слов · хорошая длина`);
  return <span className={`tabular ${styles.length}${words < 150 ? ` ${styles.lengthShort}` : ""}`}>{message}</span>;
}

function Protagonist({ project, onCreate }: { project: BookProject; onCreate: () => void }) {
  const { tr } = useLocale();
  const protagonist = findProtagonist(project);
  if (protagonist) {
    const name = getCharacterFullName(protagonist) || protagonist.name;
    return (
      <Link href={`/projects/${project.id}/characters?character=${protagonist.id}`} className={styles.protagonist}>
        <Avatar name={name} />
        <span className={styles.protagonistText}>
          <span className="caption">{tr("Protagoniste", "Protagonist", "Главный герой")}</span>
          <strong className="truncate">{name || tr("Sans nom", "Unnamed", "Без имени")}</strong>
        </span>
        <span className={styles.protagonistOpen}>{tr("Ouvrir la fiche", "Open the sheet", "Открыть карточку")}<ChevronRight size={15} aria-hidden="true" /></span>
      </Link>
    );
  }
  return (
    <div className={styles.protagonist}>
      <span className={styles.protagonistIcon}><UserRound size={18} aria-hidden="true" /></span>
      <span className={styles.protagonistText}>
        <span className="caption">{tr("Protagoniste", "Protagonist", "Главный герой")}</span>
        <strong className="truncate">{project.protagonistName.trim() || tr("Pas encore de fiche", "No sheet yet", "Карточки пока нет")}</strong>
      </span>
      <button type="button" className="btn btn-secondary btn-sm" onClick={onCreate}>{tr("Créer sa fiche", "Create the sheet", "Создать карточку")}</button>
    </div>
  );
}
