import { countWords, hashText } from "@/lib/text";
import type { BookProject, PublicationSettings } from "@/lib/types";
import { bookWords, languageTag, type BookWords } from "./language";
import { joinWithBreaks, parseText, type Block } from "./markup";
import { isbnDisplay, normalizeIsbn } from "./metadata";
import { smartTypography, type TypographyOptions } from "./typography";

/**
 * collectBook: the finished book as every exporter sees it — ordered, cleaned, typographically
 * polished content plus metadata and the list of things the author may want to check first.
 * Pure: no DOM, no React. Same input → same output.
 */

export type ChapterHeadingStyle = NonNullable<PublicationSettings["chapterHeading"]>;
export type BookThemeId = "classique" | "moderne" | "epure";

export const BOOK_THEMES: BookThemeId[] = ["classique", "moderne", "epure"];

export type BookSection = {
  id: string;
  /** Sequential number among the numbered sections, or null (untitled free draft, prologue). */
  number: number | null;
  /** Small line above the title ("Chapitre 1"), empty when not shown. */
  eyebrow: string;
  /** Main heading line, empty for an untitled section. */
  title: string;
  /** Plain label used in the table of contents. */
  navLabel: string;
  blocks: Block[];
  words: number;
  source: { kind: "chapter"; chapterId: string } | { kind: "free-draft" };
};

export type BookWarning =
  | { kind: "unwritten-scenes"; count: number; chapters: Array<{ id: string; title: string; scenes: number }> }
  | { kind: "empty-chapters"; count: number; chapters: Array<{ id: string; title: string }> }
  | { kind: "missing-author" }
  | { kind: "missing-description" }
  | { kind: "invalid-isbn" }
  | { kind: "open-notes"; count: number }
  | { kind: "open-coherence"; count: number };

/** One line per planned chapter, for the "Contenu" summary of the Publish screen. */
export type ChapterSummary = {
  id: string;
  number: number;
  title: string;
  words: number;
  scenes: number;
  writtenScenes: number;
  included: boolean;
};

export type BookMeta = {
  title: string;
  subtitle: string;
  author: string;
  publisher: string;
  year: string;
  /** Digits only (ISBN-13), empty when absent or invalid. */
  isbn: string;
  /** Hyphenated form printed on the copyright page. */
  isbnDisplay: string;
  identifier: string;
  description: string;
  keywords: string[];
  rights: string;
};

export type Book = {
  lang: string;
  words: BookWords;
  meta: BookMeta;
  theme: BookThemeId;
  chapterHeading: ChapterHeadingStyle;
  showToc: boolean;
  typography: boolean;
  front: { dedication: Block[]; epigraph: Block[]; epigraphSource: string };
  sections: BookSection[];
  back: { acknowledgements: Block[]; aboutAuthor: Block[] };
  chapters: ChapterSummary[];
  hasFreeDraft: boolean;
  /** Whether the free draft is part of the book (always, when the novel has no chapters). */
  freeDraftIncluded: boolean;
  warnings: BookWarning[];
  totalWords: number;
};

export function resolveTheme(value: string | undefined): BookThemeId {
  return BOOK_THEMES.includes(value as BookThemeId) ? (value as BookThemeId) : "classique";
}

/** Defaults applied everywhere a setting is unset. */
export function publicationDefaults(publication: PublicationSettings | undefined) {
  const value = publication || {};
  return {
    theme: resolveTheme(value.theme),
    chapterHeading: (value.chapterHeading || "number-title") as ChapterHeadingStyle,
    showToc: value.tableOfContents !== false,
    typography: value.smartTypography !== false,
  };
}

/** "© 2026 Jeanne Martin. Tous droits réservés." in the book's language. */
export function defaultRights(year: string, author: string, words: BookWords): string {
  return `© ${year}${author ? ` ${author}` : ""}. ${words.allRights}`;
}

/** Stable RFC 4122-shaped UUID derived from the project id, so the book keeps its identifier across exports. */
export function bookUuid(projectId: string): string {
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(projectId)) return projectId.toLowerCase();
  const hex = [0, 1, 2, 3].map((salt) => hashText(`${salt}:${projectId}`)).join("");
  const variant = ((parseInt(hex[16], 16) & 0x3) | 0x8).toString(16);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-${variant}${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

function splitKeywords(value: string | undefined): string[] {
  const seen = new Set<string>();
  return (value || "").split(/[,;\n]/).map((item) => item.trim()).filter((item) => {
    const key = item.toLowerCase();
    if (!item || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function heading(style: ChapterHeadingStyle, number: number, title: string, words: BookWords) {
  const label = `${words.chapter} ${number}`;
  const clean = title.trim();
  if (style === "number" || !clean) return { eyebrow: "", title: label, navLabel: label };
  if (style === "title") return { eyebrow: "", title: clean, navLabel: clean };
  return { eyebrow: label, title: clean, navLabel: `${number}. ${clean}` };
}

/** The free draft, cut into sections at Markdown-style headings ("# Title"). */
function freeDraftParts(text: string): Array<{ title: string; body: string }> {
  const parts: Array<{ title: string; body: string }> = [];
  let current = { title: "", body: [] as string[] };
  const push = () => {
    const body = current.body.join("\n");
    if (body.trim() || current.title) parts.push({ title: current.title, body });
  };
  for (const line of text.replace(/\r\n?/g, "\n").split("\n")) {
    const match = line.match(/^#{1,2}[ \t]+(.+?)[ \t#]*$/);
    if (match) {
      push();
      current = { title: match[1].trim(), body: [] };
    } else current.body.push(line);
  }
  push();
  return parts;
}

/**
 * The Book screen rebuilds the book on every keystroke of its settings: scenes that did not change are
 * not parsed again. Blocks are never mutated, so sharing them is safe.
 */
const PARSE_CACHE = new Map<string, Block[]>();
const PARSE_CACHE_LIMIT = 4000;

function cachedParse(text: string, lang: string, typography: boolean, typo: TypographyOptions = {}): Block[] {
  if (!text.trim()) return [];
  const key = `${lang}\u0000${typography ? 1 : 0}${typo.dashes === false ? "d" : ""}${typo.ellipsis === false ? "e" : ""}\u0000${text}`;
  const hit = PARSE_CACHE.get(key);
  if (hit) return hit;
  const blocks = parseText(text, { lang, typography, typographyOptions: typo });
  if (PARSE_CACHE.size >= PARSE_CACHE_LIMIT) PARSE_CACHE.delete(PARSE_CACHE.keys().next().value as string);
  PARSE_CACHE.set(key, blocks);
  return blocks;
}

export type CollectOptions = {
  /** Used for the default year. Defaults to now. */
  now?: Date;
};

export function collectBook(project: BookProject, options: CollectOptions = {}): Book {
  const publication = project.publication || {};
  const settings = publicationDefaults(publication);
  const lang = languageTag(project.storyLanguage);
  const words = bookWords(lang);
  // The author's writing rules also hold at export: no em dash or ellipsis character is added if they avoid them.
  const typo: TypographyOptions = { dashes: !project.writingRules?.avoidEmDash, ellipsis: !project.writingRules?.avoidEllipsisChar };
  const parse = (text: string | undefined) => cachedParse(text || "", lang, settings.typography, typo);

  const author = (publication.author || "").trim();
  const year = (publication.publicationYear || "").trim() || String((options.now || new Date()).getFullYear());
  const isbn = normalizeIsbn(publication.isbn || "");
  const meta: BookMeta = {
    title: (project.title || "").trim() || words.untitled,
    subtitle: (project.subtitle || "").trim(),
    author,
    publisher: (publication.publisher || "").trim(),
    year,
    isbn,
    isbnDisplay: isbn ? isbnDisplay(publication.isbn || "", isbn) : "",
    identifier: isbn ? `urn:isbn:${isbn}` : `urn:uuid:${bookUuid(project.id)}`,
    description: settings.typography ? smartTypography((publication.description || "").trim(), lang, typo) : (publication.description || "").trim(),
    keywords: splitKeywords(publication.keywords),
    rights: (publication.rights || "").trim() || defaultRights(year, author, words),
  };

  const sections: BookSection[] = [];
  const chapters: ChapterSummary[] = [];
  const hasFreeDraft = Boolean(project.manuscript?.trim());
  const freeDraftIncluded = hasFreeDraft && (project.chapters.length === 0 || Boolean(publication.includeFreeDraft));
  let number = 0;

  if (freeDraftIncluded) {
    const numbered = project.chapters.length === 0;
    freeDraftParts(project.manuscript).forEach((part, index) => {
      const blocks = parse(part.body);
      if (!blocks.length && !part.title) return;
      // Titled parts are numbered like chapters when the free draft is the whole book; otherwise they precede chapter 1 unnumbered.
      const sectionNumber = part.title && numbered ? (number += 1) : null;
      const head = sectionNumber
        ? heading(settings.chapterHeading, sectionNumber, part.title, words)
        : { eyebrow: "", title: part.title, navLabel: part.title || meta.title };
      sections.push({
        id: `draft-${index + 1}`,
        number: sectionNumber,
        eyebrow: head.eyebrow,
        title: smartTitle(head.title, lang, settings.typography, typo),
        navLabel: smartTitle(head.navLabel, lang, settings.typography, typo),
        blocks,
        words: countWords(part.body),
        source: { kind: "free-draft" },
      });
    });
  }

  const unwritten: Array<{ id: string; title: string; scenes: number }> = [];
  const empty: Array<{ id: string; title: string }> = [];
  project.chapters.forEach((chapter, index) => {
    const written = chapter.scenes.filter((scene) => scene.text?.trim());
    const chapterWords = written.reduce((sum, scene) => sum + countWords(scene.text), 0);
    const title = (chapter.title || "").trim();
    const blocks = joinWithBreaks(written.map((scene) => parse(scene.text)));
    const included = blocks.length > 0;
    chapters.push({ id: chapter.id, number: index + 1, title, words: chapterWords, scenes: chapter.scenes.length, writtenScenes: written.length, included });
    const missing = chapter.scenes.length - written.length;
    if (missing > 0) unwritten.push({ id: chapter.id, title: title || `${words.chapter} ${index + 1}`, scenes: missing });
    if (!included) {
      empty.push({ id: chapter.id, title: title || `${words.chapter} ${index + 1}` });
      return;
    }
    number += 1;
    const head = heading(settings.chapterHeading, number, title, words);
    sections.push({
      id: `chapter-${number}`,
      number,
      eyebrow: head.eyebrow,
      title: smartTitle(head.title, lang, settings.typography, typo),
      navLabel: smartTitle(head.navLabel, lang, settings.typography, typo),
      blocks,
      words: chapterWords,
      source: { kind: "chapter", chapterId: chapter.id },
    });
  });

  const warnings: BookWarning[] = [];
  const unwrittenCount = unwritten.reduce((sum, item) => sum + item.scenes, 0);
  if (unwrittenCount) warnings.push({ kind: "unwritten-scenes", count: unwrittenCount, chapters: unwritten });
  if (empty.length) warnings.push({ kind: "empty-chapters", count: empty.length, chapters: empty });
  if (!author) warnings.push({ kind: "missing-author" });
  if (!meta.description) warnings.push({ kind: "missing-description" });
  if ((publication.isbn || "").trim() && !isbn) warnings.push({ kind: "invalid-isbn" });
  const openNotes = project.chapters.flatMap((chapter) => chapter.scenes).reduce((sum, scene) => sum + (scene.annotations || []).filter((note) => note.status === "open").length, 0)
    + (project.manuscriptAnnotations || []).filter((note) => note.status === "open").length;
  if (openNotes) warnings.push({ kind: "open-notes", count: openNotes });
  const openIssues = (project.coherence?.issues || []).filter((issue) => issue.status === "open").length;
  if (openIssues) warnings.push({ kind: "open-coherence", count: openIssues });

  return {
    lang,
    words,
    meta: {
      ...meta,
      title: smartTitle(meta.title, lang, settings.typography, typo),
      subtitle: smartTitle(meta.subtitle, lang, settings.typography, typo),
      rights: smartTitle(meta.rights, lang, settings.typography, typo),
    },
    theme: settings.theme,
    chapterHeading: settings.chapterHeading,
    showToc: settings.showToc,
    typography: settings.typography,
    front: {
      dedication: parse(publication.dedication),
      epigraph: parse(publication.epigraph),
      epigraphSource: smartTitle((publication.epigraphSource || "").trim(), lang, settings.typography, typo),
    },
    sections,
    back: { acknowledgements: parse(publication.acknowledgements), aboutAuthor: parse(publication.aboutAuthor) },
    chapters,
    hasFreeDraft,
    freeDraftIncluded,
    warnings,
    totalWords: sections.reduce((sum, section) => sum + section.words, 0),
  };
}

/** Typographic polish for one-line strings (titles, labels). */
function smartTitle(value: string, lang: string, typography: boolean, typo: TypographyOptions = {}): string {
  if (!value || !typography) return value;
  const blocks = parseText(value, { lang, typography: true, typographyOptions: typo });
  const first = blocks[0];
  if (!first || first.type !== "paragraph") return value;
  return first.inlines.map((inline) => ("br" in inline ? " " : inline.text)).join("");
}
