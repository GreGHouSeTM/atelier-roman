"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { ArrowLeft, BookOpen, LoaderCircle, Save } from "lucide-react";
import { useLocale } from "@/components/Providers";
import { ProjectTabs } from "@/components/ProjectTabs";
import { getProject, saveProject } from "@/lib/storage";
import { EMPTY_DRAFT, type BookDraft, type BookProject } from "@/lib/types";
import { getCharacterFullName, synchronizeCharacterRename } from "@/lib/characters";

type BriefForm = BookDraft & { originalIdea: string; creationInstruction: string };

function projectToBrief(project: BookProject): BriefForm {
  return {
    title: project.title || EMPTY_DRAFT.title,
    subtitle: project.subtitle || EMPTY_DRAFT.subtitle,
    pitch: project.pitch || EMPTY_DRAFT.pitch,
    synopsis: project.synopsis || EMPTY_DRAFT.synopsis,
    genre: project.genre || EMPTY_DRAFT.genre,
    subgenre: project.subgenre || EMPTY_DRAFT.subgenre,
    themes: project.themes || EMPTY_DRAFT.themes,
    tone: project.tone || EMPTY_DRAFT.tone,
    pointOfView: project.pointOfView || EMPTY_DRAFT.pointOfView,
    tense: project.tense || EMPTY_DRAFT.tense,
    setting: project.setting || EMPTY_DRAFT.setting,
    era: project.era || EMPTY_DRAFT.era,
    targetAudience: project.targetAudience || EMPTY_DRAFT.targetAudience,
    protagonistName: project.protagonistName || EMPTY_DRAFT.protagonistName,
    protagonistAge: project.protagonistAge || EMPTY_DRAFT.protagonistAge,
    protagonistProfession: project.protagonistProfession || EMPTY_DRAFT.protagonistProfession,
    centralConflict: project.centralConflict || EMPTY_DRAFT.centralConflict,
    ending: project.ending || EMPTY_DRAFT.ending,
    styleNotes: project.styleNotes || EMPTY_DRAFT.styleNotes,
    targetWords: project.targetWords ?? EMPTY_DRAFT.targetWords,
    targetChapters: project.targetChapters ?? EMPTY_DRAFT.targetChapters,
    storyLanguage: project.storyLanguage || EMPTY_DRAFT.storyLanguage,
    originalIdea: project.originalIdea || "",
    creationInstruction: project.creationInstruction || "",
  };
}

export default function ProjectBriefPage() {
  const params = useParams<{ id: string }>();
  const projectId = params.id;
  const { locale } = useLocale();
  const [project, setProject] = useState<BookProject | null>(null);
  const [draft, setDraft] = useState<BriefForm | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const tr = (fr: string, en: string, ru: string) => locale === "fr" ? fr : locale === "ru" ? ru : en;

  useEffect(() => {
    let active = true;
    getProject(projectId)
      .then((value) => {
        if (!active) return;
        if (!value) {
          setProject(null);
          setDraft(null);
          return;
        }
        setProject(value);
        setDraft(projectToBrief(value));
      })
      .catch(() => {
        if (active) setError(tr("Impossible de charger ce projet depuis le navigateur.", "Could not load this project from the browser.", "Не удалось загрузить проект из браузера."));
      })
      .finally(() => {
        if (active) setLoaded(true);
      });
    return () => {
      active = false;
    };
  }, [projectId]);

  function updateField<K extends keyof BriefForm>(key: K, value: BriefForm[K]) {
    setDraft((current) => current ? { ...current, [key]: value } : current);
    setMessage("");
    setError("");
  }

  async function saveBrief(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!project || !draft || saving) return;

    setSaving(true);
    setMessage("");
    setError("");

    try {
      const oldProtagonistName = (project.protagonistName || "").trim().replace(/\s+/g, " ");
      const newProtagonistName = draft.protagonistName.trim().replace(/\s+/g, " ");
      const updatedAt = new Date().toISOString();
      const baseProject: BookProject = {
        ...project,
        ...draft,
        originalIdea: draft.originalIdea,
        creationInstruction: draft.creationInstruction,
        updatedAt,
      };

      let nextProject = baseProject;

      // Use the same rename synchronizer as the character editor. This keeps the
      // protagonist sheet, pitch, synopsis, chapter text and manuscript references coherent.
      if (newProtagonistName) {
        const protagonist = (project.characters || []).find((character) => {
          const knownNames = [
            getCharacterFullName(character),
            character.name,
            ...(character.nameHistory || []).map((entry) => entry.fullName),
          ].map((name) => String(name || "").trim().replace(/\s+/g, " "));
          const role = String(character.role || "").normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
          const isMarkedAsProtagonist = /protagonist|personnage principal|heroine|heros|main character/.test(role);
          return (oldProtagonistName && knownNames.includes(oldProtagonistName)) || isMarkedAsProtagonist;
        });

        if (protagonist) {
          const parts = newProtagonistName.split(/\s+/).filter(Boolean);
          const renamedCharacter = {
            ...protagonist,
            name: newProtagonistName,
            firstName: parts[0] || "",
            lastName: parts.slice(1).join(" "),
            age: draft.protagonistAge,
            profession: draft.protagonistProfession,
          };
          const projectForRename = {
            ...baseProject,
            protagonistName: oldProtagonistName || baseProject.protagonistName,
          };
          const synchronized = synchronizeCharacterRename(projectForRename, protagonist, renamedCharacter);
          nextProject = {
            ...synchronized.project,
            protagonistName: newProtagonistName,
            protagonistAge: draft.protagonistAge,
            protagonistProfession: draft.protagonistProfession,
            originalIdea: draft.originalIdea,
            creationInstruction: draft.creationInstruction,
            updatedAt,
          };
        }
      }

      await saveProject(nextProject);
      setProject(nextProject);
      setDraft(projectToBrief(nextProject));
      setMessage(tr("Brief du roman enregistré. Les autres éléments du projet ont été conservés.", "Novel brief saved. The rest of the project has been preserved.", "Описание романа сохранено. Остальные данные проекта не изменены."));
    } catch {
      setError(tr("Impossible d'enregistrer les modifications. Vérifie le stockage du navigateur et réessaie.", "Could not save the changes. Check browser storage and try again.", "Не удалось сохранить изменения. Проверьте хранилище браузера и повторите попытку."));
    } finally {
      setSaving(false);
    }
  }

  function textField(key: keyof BriefForm, label: string, options?: { multiline?: boolean; hint?: string; full?: boolean }) {
    if (!draft) return null;
    const id = `brief-${key}`;
    return (
      <div className={`brief-field ${options?.full ? "brief-field-full" : ""}`} key={key}>
        <label htmlFor={id}>{label}</label>
        {options?.multiline ? (
          <textarea id={id} value={draft[key]} onChange={(event) => updateField(key, event.target.value)} rows={key === "originalIdea" || key === "pitch" || key === "synopsis" ? 5 : 3} />
        ) : (
          <input id={id} type="text" value={draft[key]} onChange={(event) => updateField(key, event.target.value)} />
        )}
        {options?.hint && <small>{options.hint}</small>}
      </div>
    );
  }

  if (!loaded) {
    return <div className="empty-state"><div className="loading-pulse" /><span>{tr("Chargement du brief…", "Loading brief…", "Загрузка описания…")}</span></div>;
  }

  if (!project || !draft) {
    return (
      <div className="empty-state">
        <BookOpen size={28} />
        <h3>{tr("Projet introuvable", "Project not found", "Проект не найден")}</h3>
        <Link href="/" className="button button-primary">{tr("Retour à la bibliothèque", "Back to library", "Вернуться в библиотеку")}</Link>
      </div>
    );
  }

  return (
    <div className="page-shell brief-page">
      <div className="brief-topline">
        <Link href={`/projects/${project.id}/atelier`} className="back-link"><ArrowLeft size={15} /> {tr("Retour à l'atelier", "Back to workshop", "Вернуться в мастерскую")}</Link>
        <span className="brief-save-hint">{tr("Ces informations restent modifiables à tout moment.", "You can edit these details at any time.", "Эти данные можно изменить в любое время.")}</span>
      </div>
      <ProjectTabs projectId={project.id} />

      <header className="brief-page-header">
        <div className="eyebrow"><span className="eyebrow-line" /> {tr("FONDATIONS DU ROMAN", "NOVEL FOUNDATIONS", "ОСНОВА РОМАНА")}</div>
        <h1>{tr("Le brief de ton roman", "Your novel brief", "Описание вашего романа")}</h1>
        <p>{tr("Garde ici le cap de ton histoire. Commence par le résumé ; les autres repères pourront se préciser au fil de l'écriture. Rien ne t'oblige à tout remplir maintenant.", "Keep the direction of your story here. Start with the summary; the other details can take shape as you write. You do not need to complete everything now.", "Здесь можно сохранить направление истории. Начните с краткого изложения; остальные детали можно уточнять по мере написания. Необязательно заполнять всё сразу.")}</p>
      </header>

      <form className="brief-form brief-form-redesigned" onSubmit={saveBrief}>
        <section className="brief-core-card">
          <div className="brief-core-heading">
            <div>
              <span className="brief-section-kicker">{tr("L'ESSENTIEL", "THE ESSENTIALS", "ГЛАВНОЕ")}</span>
              <h2>{tr("Le cœur de ton histoire", "The heart of your story", "Суть вашей истории")}</h2>
              <p>{tr("Un titre et un résumé clair suffisent pour commencer.", "A title and a clear summary are enough to get started.", "Для начала достаточно названия и ясного краткого изложения.")}</p>
            </div>
          </div>

          <div className="brief-primary-grid">
            {textField("title", tr("Titre du roman", "Novel title", "Название романа"))}
            {textField("subtitle", tr("Sous-titre (facultatif)", "Subtitle (optional)", "Подзаголовок (необязательно)"))}
            <div className="brief-summary-field">
              {textField("synopsis", tr("Synopsis — le résumé complet", "Synopsis — the complete story summary", "Синопсис — полный пересказ истории"), { multiline: true, full: true, hint: tr("Raconte l'histoire du début à la fin, y compris son dénouement. C'est la référence principale pour garder l'IA et les outils de planification cohérents.", "Describe the story from beginning to end, including its ending. This is the main reference for keeping AI and planning tools consistent.", "Опишите историю от начала до конца, включая развязку. Это основной ориентир для согласованной работы ИИ и инструментов планирования.") })}
            </div>
          </div>

          <div className="brief-secondary-fields">
            <details className="brief-details">
              <summary className="brief-details-summary">
                <span><strong>{tr("Mon idée de départ", "My original idea", "Моя исходная идея")}</strong><small>{tr("La note spontanée qui a lancé le projet.", "The unpolished note that started the project.", "Первоначальная заметка, с которой начался проект.")}</small></span>
                <em>{draft.originalIdea.trim() ? tr("Déjà renseignée", "Saved", "Сохранено") : tr("Facultatif", "Optional", "Необязательно")}</em>
              </summary>
              <div className="brief-details-content">
                {textField("originalIdea", tr("Idée d'origine", "Original idea", "Исходная идея"), { multiline: true, full: true, hint: tr("Conserve ici tes premières pensées. Tu n'as pas besoin de les transformer en texte propre.", "Keep your first thoughts here. You do not need to polish them.", "Сохраните здесь первые мысли. Необязательно превращать их в готовый текст.") })}
              </div>
            </details>

            <details className="brief-details">
              <summary className="brief-details-summary">
                <span><strong>{tr("Présentation courte", "Short presentation", "Краткая презентация")}</strong><small>{tr("Un texte bref pour donner envie de découvrir le roman.", "A short hook that makes someone want to discover the novel.", "Короткий текст, вызывающий желание прочитать роман.")}</small></span>
                <em>{draft.pitch.trim() ? tr("Déjà renseignée", "Saved", "Сохранено") : tr("Facultatif", "Optional", "Необязательно")}</em>
              </summary>
              <div className="brief-details-content">
                {textField("pitch", tr("Pitch du roman", "Novel pitch", "Краткое описание романа"), { multiline: true, full: true, hint: tr("Quelques phrases qui présentent le personnage, la situation et l'enjeu, sans raconter toute l'histoire.", "A few sentences introducing the character, situation and stakes without telling the whole story.", "Несколько предложений о герое, ситуации и конфликте, не раскрывая всю историю.") })}
              </div>
            </details>
          </div>
        </section>

        <section className="brief-advanced-section">
          <div className="brief-advanced-heading">
            <div>
              <span className="brief-section-kicker">{tr("POUR ALLER PLUS LOIN", "WHEN YOU'RE READY", "ДОПОЛНИТЕЛЬНО")}</span>
              <h2>{tr("Les autres repères", "Additional details", "Дополнительные ориентиры")}</h2>
              <p>{tr("Ces informations sont utiles pour affiner le travail, mais tu peux les compléter plus tard.", "These details help refine the work, but you can add them later.", "Эти сведения помогают уточнить работу, но их можно добавить позже.")}</p>
            </div>
          </div>

          <details className="brief-details brief-advanced-card">
            <summary className="brief-details-summary">
              <span><strong>{tr("Genre et univers", "Genre and setting", "Жанр и мир")}</strong><small>{tr("Le genre, l'ambiance et le cadre de ton histoire.", "Genre, atmosphere and setting.", "Жанр, атмосфера и место действия.")}</small></span>
              <em>{tr("Détails", "Details", "Подробности")}</em>
            </summary>
            <div className="brief-details-content">
              <div className="brief-grid">
                {textField("genre", tr("Genre", "Genre", "Жанр"))}
                {textField("subgenre", tr("Sous-genre", "Subgenre", "Поджанр"))}
                {textField("themes", tr("Thèmes principaux", "Main themes", "Основные темы"), { multiline: true })}
                {textField("tone", tr("Ambiance et tonalité", "Mood and tone", "Настроение и тон"), { multiline: true })}
                {textField("setting", tr("Lieu principal / univers", "Main setting / world", "Основное место / мир"))}
                {textField("era", tr("Époque", "Period", "Эпоха"))}
                {textField("targetAudience", tr("Public cible", "Target audience", "Целевая аудитория"))}
                <div className="brief-field">
                  <label htmlFor="brief-storyLanguage">{tr("Langue du roman", "Novel language", "Язык романа")}</label>
                  <select id="brief-storyLanguage" value={draft.storyLanguage} onChange={(event) => updateField("storyLanguage", event.target.value)}>
                    <option value="Français">Français</option>
                    <option value="English">English</option>
                    <option value="Русский">Русский</option>
                  </select>
                </div>
              </div>
            </div>
          </details>

          <details className="brief-details brief-advanced-card">
            <summary className="brief-details-summary">
              <span><strong>{tr("Personnage et narration", "Character and narration", "Персонаж и повествование")}</strong><small>{tr("Les éléments qui donnent sa direction au récit.", "The elements that shape the narrative.", "Элементы, определяющие направление повествования.")}</small></span>
              <em>{tr("Détails", "Details", "Подробности")}</em>
            </summary>
            <div className="brief-details-content">
              <div className="brief-grid">
                {textField("protagonistName", tr("Nom du protagoniste", "Protagonist name", "Имя главного героя"))}
                {textField("protagonistAge", tr("Âge du protagoniste", "Protagonist age", "Возраст главного героя"))}
                {textField("protagonistProfession", tr("Profession du protagoniste", "Protagonist profession", "Профессия главного героя"))}
                {textField("pointOfView", tr("Point de vue narratif", "Point of view", "Точка зрения"))}
                {textField("tense", tr("Temps du récit", "Narrative tense", "Время повествования"))}
                {textField("centralConflict", tr("Conflit central", "Central conflict", "Главный конфликт"), { multiline: true, full: true })}
                {textField("ending", tr("Direction de la fin", "Ending direction", "Направление финала"), { multiline: true, full: true })}
                {textField("styleNotes", tr("Consignes stylistiques", "Style notes", "Стилистические пожелания"), { multiline: true, full: true })}
              </div>
            </div>
          </details>

          <details className="brief-details brief-advanced-card">
            <summary className="brief-details-summary">
              <span><strong>{tr("Objectifs et consignes", "Targets and instructions", "Цели и указания")}</strong><small>{tr("Les repères de longueur et les indications données à l'IA.", "Length targets and directions for AI.", "Целевой объём и указания для ИИ.")}</small></span>
              <em>{tr("Détails", "Details", "Подробности")}</em>
            </summary>
            <div className="brief-details-content">
              <div className="brief-grid">
                {textField("targetWords", tr("Nombre de mots souhaité", "Target word count", "Желаемое количество слов"))}
                {textField("targetChapters", tr("Nombre de chapitres indicatif", "Approximate chapter count", "Примерное количество глав"))}
                {textField("creationInstruction", tr("Consigne particulière donnée à l'IA", "Additional direction for AI", "Дополнительное указание для ИИ"), { multiline: true, full: true, hint: tr("Une préférence globale à garder en tête pendant le travail sur le roman.", "A general preference to keep in mind while working on the novel.", "Общее пожелание, которое следует учитывать при работе над романом.") })}
              </div>
            </div>
          </details>
        </section>

        {error && <div className="message message-error">{error}</div>}
        {message && <div className="message message-success">{message}</div>}
        <div className="brief-form-footer">
          <Link href={`/projects/${project.id}/atelier`} className="button button-ghost">{tr("Retour à l'atelier", "Back to overview", "Вернуться к обзору")}</Link>
          <button type="submit" className="button button-primary" disabled={saving}>
            {saving ? <LoaderCircle size={16} className="spin" /> : <Save size={16} />}
            {saving ? tr("Enregistrement…", "Saving…", "Сохранение…") : tr("Enregistrer le brief", "Save brief", "Сохранить описание")}
          </button>
        </div>
      </form>
    </div>
  );
}
