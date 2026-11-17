import type { BriefAIField } from "@/components/bible/schema";

type Tr = (fr: string, en: string, ru: string) => string;

/** Interface labels of the brief fields (one place, used by the brief, the fill dialog and the new-novel preview). */
export function briefLabels(tr: Tr): Record<BriefAIField | "originalIdea" | "storyLanguage", string> {
  return {
    title: tr("Titre", "Title", "Название"),
    subtitle: tr("Sous-titre", "Subtitle", "Подзаголовок"),
    originalIdea: tr("Idée de départ", "Starting idea", "Исходная идея"),
    pitch: tr("Pitch", "Pitch", "Питч"),
    synopsis: tr("Synopsis", "Synopsis", "Синопсис"),
    genre: tr("Genre", "Genre", "Жанр"),
    subgenre: tr("Sous-genre", "Subgenre", "Поджанр"),
    era: tr("Époque", "Period", "Эпоха"),
    setting: tr("Lieu principal", "Main setting", "Основное место действия"),
    targetAudience: tr("Public", "Audience", "Аудитория"),
    pointOfView: tr("Point de vue", "Point of view", "Точка зрения"),
    tense: tr("Temps du récit", "Narrative tense", "Время повествования"),
    tone: tr("Ton", "Tone", "Тон"),
    styleNotes: tr("Notes de style", "Style notes", "Заметки о стиле"),
    storyLanguage: tr("Langue du livre", "Book language", "Язык книги"),
    centralConflict: tr("Conflit central", "Central conflict", "Центральный конфликт"),
    themes: tr("Thèmes", "Themes", "Темы"),
    ending: tr("Fin envisagée", "Intended ending", "Задуманный финал"),
    targetWords: tr("Nombre de mots visé", "Target word count", "Целевой объём (слов)"),
    targetChapters: tr("Nombre de chapitres visé", "Target chapter count", "Целевое число глав"),
  };
}

export const BOOK_LANGUAGES = ["Français", "English", "Русский", "Español", "Deutsch", "Italiano", "Português"];
