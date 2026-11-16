import type { BookDraft, Character, Location, Locale } from "@/lib/types";

/**
 * Shared description of the bible fields (brief, character sheet, place sheet).
 * Pure data, imported both by the screens and by the AI routes, so that the fields the author
 * sees and the fields the AI is asked to write can never drift apart.
 */

/** Brief fields the AI may propose. The legacy protagonist* fields live on the character sheet now. */
export const BRIEF_AI_FIELDS = [
  "title", "subtitle", "pitch", "synopsis",
  "genre", "subgenre", "era", "setting", "targetAudience",
  "pointOfView", "tense", "tone", "styleNotes",
  "centralConflict", "themes", "ending",
  "targetWords", "targetChapters",
] as const satisfies ReadonlyArray<keyof BookDraft>;

export type BriefAIField = (typeof BRIEF_AI_FIELDS)[number];

/** How long and what kind of answer each brief field expects (English, for prompts). */
export const BRIEF_FIELD_GUIDE: Record<BriefAIField, string> = {
  title: "working title of the novel (1 to 6 words, evocative and specific, no quotation marks)",
  subtitle: "optional subtitle (a few words), or an empty string if the book does not need one",
  pitch: "pitch: the promise of the book in 2 or 3 sentences (40 to 70 words) — protagonist, situation, stakes; what you would say to make someone want to read it. No ending revealed",
  synopsis: "synopsis: the whole story from beginning to end, ending included, in 3 to 5 paragraphs (300 to 500 words): setup, inciting incident, escalation, midpoint, crisis, climax and resolution, with named characters and concrete events",
  genre: "main genre (one or two words)",
  subgenre: "subgenre (a few words)",
  era: "period in which the story takes place (a few words)",
  setting: "main setting (one sentence: place and what makes it distinctive)",
  targetAudience: "target audience (a few words)",
  pointOfView: "narrative point of view (one short sentence, e.g. close third person on one character)",
  tense: "narrative tense (a few words)",
  tone: "tone and atmosphere (3 to 6 words or one short sentence)",
  styleNotes: "style notes for the prose (2 or 3 short sentences: sentence rhythm, dialogue, imagery, what to avoid)",
  centralConflict: "central conflict (one or two sentences: what the protagonist wants, what stands in the way, what is at stake)",
  themes: "themes (3 or 4 words or short phrases, comma-separated)",
  ending: "intended ending (one or two sentences: how the main conflict resolves and what it costs)",
  targetWords: "target word count of the finished novel, as an integer in a string (e.g. \"80000\")",
  targetChapters: "target number of chapters, as an integer in a string (e.g. \"28\")",
};

export const CHARACTER_TEXT_FIELDS = [
  "role", "age", "gender", "profession", "appearance",
  "personality", "motivation", "fear", "flaw", "secret",
  "arc", "voice", "notes",
] as const satisfies ReadonlyArray<keyof Character>;

export type CharacterTextField = (typeof CHARACTER_TEXT_FIELDS)[number];
export type CharacterAIField = CharacterTextField | "firstName" | "lastName";

export const CHARACTER_FIELD_GUIDE: Record<CharacterAIField, string> = {
  firstName: "first name only (one word or a compound first name)",
  lastName: "family name only",
  role: "narrative role in this novel (a few words: protagonist, antagonist, ally, mentor, witness…)",
  age: "age (a number or a short phrase)",
  gender: "gender (one word)",
  profession: "profession or occupation (a few words)",
  appearance: "physical appearance (1 or 2 sentences of concrete, memorable details usable in scenes)",
  personality: "personality (1 or 2 sentences, with at least one contradiction)",
  motivation: "what the character wants in this story (one sentence, concrete)",
  fear: "deepest fear (one sentence)",
  flaw: "main flaw, the one that causes trouble in the plot (one sentence)",
  secret: "secret with story consequences if revealed (one or two sentences)",
  arc: "possible arc: who they are at the start, what changes them, who they may become (2 sentences)",
  voice: "voice: how they speak (rhythm, vocabulary, verbal habits), one or two sentences",
  notes: "useful notes for the writer (relationships, habits, objects), 1 to 3 short sentences",
};

export const LOCATION_TEXT_FIELDS = ["name", "type", "description", "atmosphere", "history", "rules", "notes"] as const satisfies ReadonlyArray<keyof Location>;
export type LocationTextField = (typeof LOCATION_TEXT_FIELDS)[number];

export const LOCATION_FIELD_GUIDE: Record<LocationTextField, string> = {
  name: "name of the place (a few words)",
  type: "type of place (a few words: house, harbour, forest, district…)",
  description: "description (2 or 3 sentences: what one sees and where it is)",
  atmosphere: "atmosphere (one sentence of sensory details: light, sounds, smells)",
  history: "history of the place relevant to the story (1 or 2 sentences)",
  rules: "rules or constraints of the place that matter for scenes (access, customs, dangers), 1 or 2 sentences",
  notes: "notes for the writer (1 or 2 short sentences)",
};

/** English name of the interface language, for "answer the author in…" instructions. */
export function interfaceLanguage(locale: Locale | undefined): string {
  return locale === "en" ? "English" : locale === "ru" ? "Russian" : "French";
}

export function bookLanguageFor(locale: Locale | undefined): string {
  return locale === "en" ? "English" : locale === "ru" ? "Русский" : "Français";
}

/** Trims a model string answer: no surrounding quotes, no "Label:" preamble, bounded length. */
export function cleanText(value: unknown, max = 4000): string {
  if (typeof value !== "string") return "";
  return value
    .replace(/^\s*["«“]+\s*|\s*["»”]+\s*$/g, "")
    .trim()
    .slice(0, max);
}

/** Digits only (word and chapter targets). */
export function cleanNumber(value: unknown): string {
  const digits = String(typeof value === "number" ? Math.round(value) : value ?? "").replace(/[^\d]/g, "");
  return digits ? String(Number(digits)) : "";
}
