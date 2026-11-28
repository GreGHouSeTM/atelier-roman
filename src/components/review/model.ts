/** View helpers of the Révision screen: revision state of a chapter, labels, links to the manuscript. */
import { getOpenAnnotations } from "@/lib/text-annotations";
import type { BookProject, Chapter, CoherenceIssue, ReviewObservation } from "@/lib/types";
import { chapterTextHash, type Severity } from "@/components/review/shared";

export type Tr = (fr: string, en: string, ru: string) => string;
export type ReviewTab = "chapter" | "book" | "coherence";
export type ItemStatus = "open" | "done" | "ignored";

/** non rédigé · à réviser · observations ouvertes · révisé */
export type ChapterState = "unwritten" | "toReview" | "open" | "revised";

export type ChapterTracking = {
  state: ChapterState;
  written: number;
  openObservations: number;
  openNotes: number;
  /** The chapter was analysed at least once. */
  analyzed: boolean;
  /** The text changed since the analysis. */
  outdated: boolean;
};

export function chapterTracking(chapter: Chapter): ChapterTracking {
  const writtenScenes = chapter.scenes.filter((scene) => scene.text?.trim());
  const openObservations = (chapter.review?.observations || []).filter((item) => item.status === "open").length;
  const openNotes = chapter.scenes.reduce((sum, scene) => sum + getOpenAnnotations(scene.annotations).length, 0);
  const analyzed = Boolean(chapter.review);
  const outdated = analyzed && chapter.review?.textHash !== chapterTextHash(chapter);
  const state: ChapterState = !writtenScenes.length ? "unwritten"
    : writtenScenes.every((scene) => scene.status === "approved") ? "revised"
    : openObservations + openNotes > 0 ? "open"
    : "toReview";
  return { state, written: writtenScenes.length, openObservations, openNotes, analyzed, outdated };
}

export function chapterStateLabel(tr: Tr, tracking: ChapterTracking): string {
  const open = tracking.openObservations + tracking.openNotes;
  if (tracking.state === "unwritten") return tr("non rédigé", "not written", "не написана");
  if (tracking.state === "revised") return tr("révisé", "revised", "отредактирована");
  if (tracking.outdated) return tr("analyse dépassée", "analysis out of date", "анализ устарел");
  if (open > 0) return tr(`${open} ${open > 1 ? "observations ouvertes" : "observation ouverte"}`, `${open} open ${open > 1 ? "observations" : "observation"}`, `открытых замечаний: ${open}`);
  if (!tracking.analyzed) return tr("jamais révisé", "never reviewed", "ещё не редактировалась");
  return tr("à valider", "ready to approve", "можно утвердить");
}

export function reviewTotals(project: BookProject): { observations: number; notes: number; issues: number } {
  const perChapter = project.chapters.map(chapterTracking);
  return {
    observations: perChapter.reduce((sum, item) => sum + item.openObservations, 0) + (project.bookReview?.observations || []).filter((item) => item.status === "open").length,
    notes: perChapter.reduce((sum, item) => sum + item.openNotes, 0),
    issues: (project.coherence?.issues || []).filter((issue) => issue.status === "open").length,
  };
}

export function severityLabel(tr: Tr, severity: Severity): string {
  if (severity === "high") return tr("Important", "Important", "Важно");
  if (severity === "low") return tr("Détail", "Detail", "Мелочь");
  return tr("À améliorer", "To improve", "Улучшить");
}

const CATEGORY_LABELS: Record<string, [string, string, string]> = {
  rhythm: ["Rythme", "Rhythm", "Ритм"],
  dialogue: ["Dialogue", "Dialogue", "Диалог"],
  show: ["Montrer plutôt que dire", "Show, don't tell", "Показывать, а не рассказывать"],
  clarity: ["Clarté", "Clarity", "Ясность"],
  pov: ["Point de vue et temps", "Point of view and tense", "Точка зрения и время"],
  repetition: ["Répétition", "Repetition", "Повтор"],
  continuity: ["Continuité", "Continuity", "Непрерывность"],
  style: ["Style", "Style", "Стиль"],
  structure: ["Structure", "Structure", "Структура"],
  pacing: ["Rythme d’ensemble", "Pacing", "Темп"],
  arc: ["Arc de personnage", "Character arc", "Арка персонажа"],
  thread: ["Fil d’intrigue", "Plot thread", "Сюжетная линия"],
  promise: ["Promesse au lecteur", "Promise to the reader", "Обещание читателю"],
  synopsis: ["Synopsis", "Synopsis", "Синопсис"],
  character: ["Personnages", "Characters", "Персонажи"],
  timeline: ["Chronologie", "Timeline", "Хронология"],
  plot: ["Événements et objets", "Events and objects", "События и предметы"],
  world: ["Univers", "World", "Мир"],
  note: ["Note de l’auteur", "Author’s note", "Заметка автора"],
};

export function categoryLabel(tr: Tr, category: string): string {
  const entry = CATEGORY_LABELS[category];
  return entry ? tr(entry[0], entry[1], entry[2]) : category;
}

export function statusOf(item: Pick<ReviewObservation, "status"> | Pick<CoherenceIssue, "status">): ItemStatus {
  return item.status === "open" ? "open" : item.status === "ignored" ? "ignored" : "done";
}

export function writeHref(projectId: string, sceneId: string, ask?: string): string {
  return `/projects/${projectId}/write?scene=${encodeURIComponent(sceneId)}${ask ? `&ask=${encodeURIComponent(ask)}` : ""}`;
}

/** The request pre-filled in the assistant when the author wants to discuss an observation. */
export function askAbout(tr: Tr, title: string, explanation: string, quote?: string): string {
  const passage = quote ? tr(` Passage : « ${quote} ».`, ` Passage: “${quote}”.`, ` Фрагмент: «${quote}».`) : "";
  return tr(
    `À propos de cette observation de révision : « ${title} ». ${explanation}${passage} Qu’en penses-tu, et que proposes-tu ?`,
    `About this revision observation: “${title}”. ${explanation}${passage} What do you think, and what do you suggest?`,
    `По поводу замечания редактуры: «${title}». ${explanation}${passage} Что ты думаешь и что предлагаешь?`,
  ).slice(0, 900);
}

export function plural(count: number, one: string, many: string): string {
  return `${count} ${count > 1 ? many : one}`;
}
