"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { ArrowLeft, BookOpen, LoaderCircle, Save } from "lucide-react";
import { useLocale } from "@/components/Providers";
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

      <header className="brief-page-header">
        <div className="eyebrow"><span className="eyebrow-line" /> {tr("FONDATIONS DU ROMAN", "NOVEL FOUNDATIONS", "ОСНОВА РОМАНА")}</div>
        <h1>{tr("Le brief de ton roman", "Your novel brief", "Описание вашего романа")}</h1>
        <p>{tr("Retrouve ici les informations du premier écran de création : ton idée d'origine, le pitch, le synopsis et les paramètres narratifs. Les modifier ne supprime ni les chapitres, ni les personnages, ni les textes déjà écrits.", "Edit everything from the first creation screen: your original idea, pitch, synopsis and narrative settings. Changes here will not delete chapters, characters or existing writing.", "Здесь можно изменить данные с первого экрана создания: исходную идею, краткое описание, синопсис и параметры повествования. Изменения не удалят главы, персонажей и уже написанные тексты.")}</p>
      </header>

      <form className="brief-form" onSubmit={saveBrief}>
        <section className="brief-section">
          <div className="brief-section-heading"><span>01</span><div><h2>{tr("L'idée et la présentation", "The idea and presentation", "Идея и представление")}</h2><p>{tr("Le point de départ que tu as écrit, puis la version développée pour présenter le roman.", "Your original starting point, followed by the developed presentation of the novel.", "Исходная идея и её расширенное представление.")}</p></div></div>
          <div className="brief-grid">
            {textField("title", tr("Titre du roman", "Novel title", "Название романа"))}
            {textField("subtitle", tr("Sous-titre", "Subtitle", "Подзаголовок"))}
            {textField("originalIdea", tr("Mon idée de départ", "My original idea", "Моя исходная идея"), { multiline: true, full: true, hint: tr("Le texte libre que tu avais saisi au tout début de la création.", "The free-form text you entered at the very beginning.", "Свободный текст, который вы ввели в самом начале создания.") })}
            {textField("creationInstruction", tr("Consigne particulière donnée à l'IA (facultatif)", "Additional direction given to AI (optional)", "Дополнительное указание для ИИ (необязательно)"), { multiline: true, full: true, hint: tr("La direction que tu avais saisie sur le premier écran. Elle est conservée ici comme repère modifiable.", "The direction you entered on the first screen. It is preserved here as an editable reference.", "Указание, введённое на первом экране. Оно сохранено здесь как изменяемая заметка.") })}
            {textField("pitch", tr("Pitch du roman", "Novel pitch", "Краткое описание романа"), { multiline: true, full: true, hint: tr("La présentation courte et accrocheuse de l'histoire.", "A short, engaging presentation of the story.", "Краткое и выразительное описание истории.") })}
            {textField("synopsis", tr("Synopsis", "Synopsis", "Синопсис"), { multiline: true, full: true })}
          </div>
        </section>

        <section className="brief-section">
          <div className="brief-section-heading"><span>02</span><div><h2>{tr("Genre et univers", "Genre and setting", "Жанр и мир")}</h2><p>{tr("L'identité littéraire et le cadre de ton histoire.", "The literary identity and setting of your story.", "Литературная основа и место действия вашей истории.")}</p></div></div>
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
        </section>

        <section className="brief-section">
          <div className="brief-section-heading"><span>03</span><div><h2>{tr("Personnage principal et narration", "Main character and narrative", "Главный герой и повествование")}</h2><p>{tr("Les paramètres qui guident la construction des scènes et des personnages.", "The settings that guide scene and character development.", "Настройки, направляющие развитие сцен и персонажей.")}</p></div></div>
          <div className="brief-grid">
            {textField("protagonistName", tr("Nom du protagoniste", "Protagonist name", "Имя главного героя"))}
            {textField("protagonistAge", tr("Âge du protagoniste", "Protagonist age", "Возраст главного героя"))}
            {textField("protagonistProfession", tr("Profession du protagoniste", "Protagonist profession", "Профессия главного героя"))}
            {textField("pointOfView", tr("Point de vue narratif", "Point of view", "Точка зрения"))}
            {textField("tense", tr("Temps du récit", "Narrative tense", "Время повествования"))}
            {textField("centralConflict", tr("Conflit central", "Central conflict", "Главный конфликт"), { multiline: true, full: true })}
            {textField("ending", tr("Type de conclusion", "Ending direction", "Тип финала"), { multiline: true, full: true })}
            {textField("styleNotes", tr("Consignes stylistiques", "Style notes", "Стилистические пожелания"), { multiline: true, full: true })}
          </div>
        </section>

        <section className="brief-section">
          <div className="brief-section-heading"><span>04</span><div><h2>{tr("Objectifs", "Targets", "Цели")}</h2><p>{tr("Les repères de longueur pour organiser ton projet.", "Length targets to help organize your project.", "Ориентиры по объёму для организации проекта.")}</p></div></div>
          <div className="brief-grid brief-grid-short">
            {textField("targetWords", tr("Nombre de mots souhaité", "Target word count", "Желаемое количество слов"))}
            {textField("targetChapters", tr("Nombre de chapitres indicatif", "Approximate chapter count", "Примерное количество глав"))}
          </div>
        </section>

        {error && <div className="message message-error">{error}</div>}
        {message && <div className="message message-success">{message}</div>}
        <div className="brief-form-footer">
          <Link href={`/projects/${project.id}/atelier`} className="button button-ghost">{tr("Annuler", "Cancel", "Отмена")}</Link>
          <button type="submit" className="button button-primary" disabled={saving}>
            {saving ? <LoaderCircle size={16} className="spin" /> : <Save size={16} />}
            {saving ? tr("Enregistrement…", "Saving…", "Сохранение…") : tr("Enregistrer les modifications", "Save changes", "Сохранить изменения")}
          </button>
        </div>
      </form>
    </div>
  );
}
