import { EMPTY_DRAFT, type BookDraft, type BookProject, type Chapter, type Character, type Location, type PlotThread, type Scene, type TimelineEvent } from "@/lib/types";
import { countWords, totalWordCount } from "@/lib/text";
import { normalizeProject } from "@/lib/storage";
import { isSceneBreakLine } from "@/lib/export/markup";

/**
 * Everything that brings novels into Atelier Roman:
 * - plain text, Markdown and Word (.docx) manuscripts, with chapter and scene detection;
 * - Atelier Roman files (one novel, a full export, or a disk backup);
 * - the structured hand-off produced by an external AI ("atelier-roman-import" format).
 *
 * Nothing here writes to storage: the import screen shows a preview first and saves on request.
 */

type JsonObject = Record<string, unknown>;

const asObject = (value: unknown): JsonObject =>
  value && typeof value === "object" && !Array.isArray(value) ? value as JsonObject : {};
const asArray = (value: unknown): unknown[] => Array.isArray(value) ? value : [];
const asText = (value: unknown, fallback = ""): string => typeof value === "string" ? value : value == null ? fallback : String(value);
const newId = () => crypto.randomUUID();

/** Identifiers must be usable as backup folder names (see /api/backup). */
export const SAFE_PROJECT_ID = /^[A-Za-z0-9_-]{1,80}$/;

export const MAX_IMPORT_BYTES = 25 * 1024 * 1024;

/* -------------------------------------------------------------------------- */
/* Book languages                                                             */
/* -------------------------------------------------------------------------- */

/** Values written to project.storyLanguage (native names, as on the brief screen). */
export const BOOK_LANGUAGES = ["Français", "English", "Español", "Deutsch", "Italiano", "Português", "Русский"] as const;
export type BookLanguage = (typeof BOOK_LANGUAGES)[number];

const STOPWORDS: Record<Exclude<BookLanguage, "Русский">, string[]> = {
  Français: ["le", "la", "les", "de", "des", "et", "est", "une", "que", "qui", "dans", "pour", "pas", "ne", "elle", "il", "du", "au", "sur", "avec"],
  English: ["the", "and", "of", "to", "in", "is", "was", "he", "she", "that", "it", "his", "her", "with", "you", "had", "for", "on", "at", "but"],
  Español: ["el", "los", "las", "y", "que", "en", "una", "por", "con", "no", "se", "su", "del", "lo", "como", "pero", "para", "más", "le", "ella"],
  Deutsch: ["der", "die", "das", "und", "ist", "nicht", "ein", "eine", "zu", "den", "mit", "sich", "auf", "sie", "er", "es", "dem", "war", "ich", "auch"],
  Italiano: ["il", "che", "di", "e", "un", "una", "non", "per", "con", "è", "del", "della", "lo", "gli", "si", "le", "ma", "come", "era", "sono"],
  Português: ["o", "os", "as", "que", "não", "um", "uma", "em", "com", "do", "da", "se", "por", "mais", "ele", "ela", "foi", "na", "no", "mas"],
};

/** Best guess of the language of a manuscript, from its most frequent short words. */
export function detectLanguage(text: string): BookLanguage {
  const sample = text.slice(0, 40_000);
  const letters = sample.match(/\p{L}/gu)?.length || 0;
  const cyrillic = sample.match(/\p{Script=Cyrillic}/gu)?.length || 0;
  if (letters && cyrillic / letters > 0.3) return "Русский";
  const words = sample.toLowerCase().match(/\p{L}+/gu) || [];
  const frequency = new Map<string, number>();
  for (const word of words) frequency.set(word, (frequency.get(word) || 0) + 1);
  let best: BookLanguage = "Français";
  let bestScore = 0;
  for (const [language, list] of Object.entries(STOPWORDS) as Array<[BookLanguage, string[]]>) {
    const score = list.reduce((sum, word) => sum + (frequency.get(word) || 0), 0);
    if (score > bestScore) {
      best = language;
      bestScore = score;
    }
  }
  return best;
}

const SCENE_WORD: Record<BookLanguage, string> = {
  Français: "Scène", English: "Scene", Español: "Escena", Deutsch: "Szene", Italiano: "Scena", Português: "Cena", Русский: "Сцена",
};

/* -------------------------------------------------------------------------- */
/* Reading files                                                              */
/* -------------------------------------------------------------------------- */

/** Text files written on Windows are often not UTF-8: sniff the BOM, try strict UTF-8, then fall back to Windows-1252. */
export function decodeText(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) return new TextDecoder("utf-8").decode(bytes.subarray(3));
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder("utf-16le").decode(bytes.subarray(2));
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder("utf-16be").decode(bytes.subarray(2));
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

const W_NS = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";

function wAttr(element: Element | null | undefined, name: string): string {
  if (!element) return "";
  return element.getAttributeNS(W_NS, name) || element.getAttribute(`w:${name}`) || "";
}

function wChild(element: Element | null | undefined, name: string): Element | null {
  if (!element) return null;
  for (const child of Array.from(element.children)) if (child.localName === name) return child;
  return null;
}

function isOn(element: Element | null): boolean {
  if (!element) return false;
  const value = wAttr(element, "val").toLowerCase();
  return value !== "0" && value !== "false" && value !== "off" && value !== "none";
}

/** Heading level (1–6) of each paragraph style, 0 for the document title. Works for localized Word (Titre 1, Überschrift 1…). */
function styleLevels(stylesXml: string | null): Map<string, number> {
  const levels = new Map<string, number>();
  if (!stylesXml) return levels;
  const doc = new DOMParser().parseFromString(stylesXml, "application/xml");
  for (const style of Array.from(doc.getElementsByTagNameNS(W_NS, "style"))) {
    const id = wAttr(style, "styleId");
    if (!id) continue;
    const name = wAttr(wChild(style, "name"), "val").toLowerCase();
    const outline = wChild(wChild(style, "pPr"), "outlineLvl");
    const heading = /^heading\s*(\d)$/.exec(name);
    if (name === "title") levels.set(id, 0);
    else if (heading) levels.set(id, Math.min(6, Number(heading[1])));
    else if (outline && Number(wAttr(outline, "val")) < 6) levels.set(id, Number(wAttr(outline, "val")) + 1);
  }
  return levels;
}

function fallbackStyleLevel(styleId: string): number | null {
  if (/^(title|titre)$/i.test(styleId)) return 0;
  const match = /^(?:heading|titre|berschrift|überschrift|заголовок|titolo|ttulo|título)\s*(\d)$/i.exec(styleId);
  return match ? Math.min(6, Number(match[1])) : null;
}

/** Text of one paragraph, italics as *…* (adjacent italic runs merged, spaces kept outside the markers). */
function paragraphText(paragraph: Element): string {
  const segments: Array<{ text: string; italic: boolean }> = [];
  for (const run of Array.from(paragraph.getElementsByTagNameNS(W_NS, "r"))) {
    if (run.parentElement?.localName === "del") continue;
    const properties = wChild(run, "rPr");
    const italic = isOn(wChild(properties, "i")) || isOn(wChild(properties, "iCs"));
    let text = "";
    for (const child of Array.from(run.children)) {
      if (child.localName === "t") text += child.textContent || "";
      else if (child.localName === "tab") text += " ";
      else if (child.localName === "br" || child.localName === "cr") text += "\n";
      else if (child.localName === "noBreakHyphen") text += "-";
    }
    if (!text) continue;
    const last = segments[segments.length - 1];
    if (last && last.italic === italic) last.text += text;
    else segments.push({ text, italic });
  }
  return segments.map(({ text, italic }) => {
    if (!italic || !text.trim()) return text;
    const [, before, core, after] = /^(\s*)([\s\S]*?)(\s*)$/.exec(text) || ["", "", text, ""];
    return `${before}*${core}*${after}`;
  }).join("");
}

export type DocxContent = { text: string; title: string };

/** Reads word/document.xml: paragraphs, headings (as Markdown #) and italics. */
export async function readDocx(buffer: ArrayBuffer): Promise<DocxContent> {
  const { default: JSZip } = await import("jszip");
  let zip: Awaited<ReturnType<typeof JSZip.loadAsync>>;
  try {
    zip = await JSZip.loadAsync(buffer);
  } catch {
    throw new Error("IMPORT_DOCX_UNREADABLE");
  }
  const documentXml = await zip.file("word/document.xml")?.async("string");
  if (!documentXml) throw new Error("IMPORT_DOCX_UNREADABLE");
  const levels = styleLevels((await zip.file("word/styles.xml")?.async("string")) || null);
  const doc = new DOMParser().parseFromString(documentXml, "application/xml");
  if (doc.getElementsByTagName("parsererror").length) throw new Error("IMPORT_DOCX_UNREADABLE");
  const body = doc.getElementsByTagNameNS(W_NS, "body")[0];
  if (!body) throw new Error("IMPORT_DOCX_UNREADABLE");

  const blocks: string[] = [];
  let title = "";
  for (const paragraph of Array.from(body.getElementsByTagNameNS(W_NS, "p"))) {
    const text = paragraphText(paragraph).replace(/[ \t]+\n/g, "\n").trim();
    if (!text) continue;
    const properties = wChild(paragraph, "pPr");
    const styleId = wAttr(wChild(properties, "pStyle"), "val");
    const outline = wChild(properties, "outlineLvl");
    let level: number | null = styleId ? (levels.get(styleId) ?? fallbackStyleLevel(styleId)) : null;
    if (level === null && outline && Number(wAttr(outline, "val")) < 6) level = Number(wAttr(outline, "val")) + 1;
    const plain = text.replace(/\*/g, "").replace(/\s+/g, " ").trim();
    if (level === 0 && !title && !blocks.length) {
      title = plain;
      continue;
    }
    if (level !== null && plain.length <= 160) blocks.push(`${"#".repeat(Math.max(1, level))} ${plain}`);
    else blocks.push(text);
  }
  return { text: blocks.join("\n\n"), title };
}

/* -------------------------------------------------------------------------- */
/* Chapter and scene detection                                                */
/* -------------------------------------------------------------------------- */

export type ParsedScene = { title: string; text: string };
export type ParsedChapter = {
  title: string;
  /** Part heading met just before this chapter ("Partie 1 — L'hiver"), kept as the chapter summary. */
  summary: string;
  scenes: ParsedScene[];
};
export type HeadingKind = "markdown" | "keyword" | "numbered" | "none";
export type ParsedManuscript = {
  /** Book title found in the file (a single top # heading, or the Word "Title" paragraph). */
  title: string;
  /** Text found before the first chapter heading (title page, dedication…). Never dropped: it goes to the free draft. */
  preface: string;
  chapters: ParsedChapter[];
  headingKind: HeadingKind;
  sceneBreaks: number;
  /** The text without the detected title line, used for the "one chapter" and "free draft" structures. */
  body: string;
};

const CHAPTER_WORDS = "chapitre|chapter|глава|capítulo|capitulo|capitolo|kapitel|prologue|prolog|prólogo|prologo|пролог|épilogue|epilogue|epilog|epílogo|epilogo|эпилог|interlude|интерлюдия";
const PART_WORDS = "partie|part|часть|parte|teil|livre|book";
/** Spelled-out numbers accepted after "Chapitre", "Chapter", "Глава"… ("Chapitre premier", "Chapter One", "Глава первая"). */
const ORDINALS = "premier|première|premiere|un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|dernier|dernière|unique|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|first|second|third|last|final|первая|вторая|третья|четвёртая|четвертая|пятая|шестая|седьмая|восьмая|девятая|десятая|последняя|один|два|три|uno|dos|tres|eins|zwei|drei";
const KEYWORD_HEADING = new RegExp(`^\\s*(${CHAPTER_WORDS}|${PART_WORDS})(?:\\s+([0-9]{1,4}|[IVXLCDM]{1,8}|${ORDINALS}))?\\s*(?:(?:[.:)]|[—–-])\\s*(.*))?$`, "iu");
const STANDALONE_ROMAN = /^\s*([0-9]{1,3}|[IVXLCDM]{1,7})\s*[.)]?\s*$/;
const MARKDOWN_HEADING = /^\s{0,3}(#{1,6})\s+(.+?)\s*#*\s*$/;
const PROLOGUE_LIKE = /^(prologue|prolog|prólogo|prologo|пролог|épilogue|epilogue|epilog|epílogo|epilogo|эпилог|interlude|интерлюдия)$/iu;

type HeadingInfo = { kind: "chapter" | "scene" | "part" | "title"; title: string };

/** "Chapitre 12 — Le retour" → "Le retour"; "Chapitre 12" → ""; "Prologue" → "Prologue". */
function headingTitle(text: string): { matched: boolean; part: boolean; title: string } {
  const match = KEYWORD_HEADING.exec(text);
  if (!match) return { matched: false, part: false, title: text.trim() };
  const keyword = match[1];
  const token = match[2] || "";
  const rest = (match[3] || "").trim();
  const part = new RegExp(`^(${PART_WORDS})$`, "iu").test(keyword);
  // "Chapitre après chapitre, elle lisait." is prose, not a heading: the token must be a number, or the line short.
  if (!PROLOGUE_LIKE.test(keyword) && !token && !rest) return { matched: false, part, title: text.trim() };
  if (PROLOGUE_LIKE.test(keyword)) return { matched: true, part: false, title: rest ? `${capitalize(keyword)} — ${rest}` : capitalize(keyword) };
  return { matched: true, part, title: rest };
}

function capitalize(value: string): string {
  return value ? value.charAt(0).toLocaleUpperCase() + value.slice(1).toLocaleLowerCase() : value;
}

function looksLikeHeadingLine(line: string): boolean {
  const trimmed = line.trim();
  return trimmed.length > 0 && trimmed.length <= 90 && !/[,;]$/.test(trimmed);
}

function classifyHeadings(lines: string[]): { kind: HeadingKind; headings: Map<number, HeadingInfo> } {
  const headings = new Map<number, HeadingInfo>();
  const firstText = lines.findIndex((line) => line.trim());

  // 1. Markdown (also what Word headings become).
  const markdown: Array<{ index: number; level: number; text: string }> = [];
  lines.forEach((line, index) => {
    const match = MARKDOWN_HEADING.exec(line);
    if (match) markdown.push({ index, level: match[1].length, text: match[2] });
  });
  if (markdown.length) {
    let list = markdown;
    const countAt = (level: number) => list.filter((item) => item.level === level).length;
    if (list[0].index === firstText && (list.length === 1 || (countAt(list[0].level) === 1 && list.some((item) => item.level > list[0].level)))) {
      headings.set(list[0].index, { kind: "title", title: list[0].text });
      list = list.slice(1);
    }
    if (!list.length) return { kind: "none", headings };
    const chapterLevel = Math.min(...list.map((item) => item.level));
    for (const item of list) {
      if (item.level === chapterLevel) {
        const parsed = headingTitle(item.text);
        headings.set(item.index, parsed.part ? { kind: "part", title: item.text } : { kind: "chapter", title: parsed.matched ? parsed.title : item.text.trim() });
      } else {
        headings.set(item.index, { kind: "scene", title: item.text.trim() });
      }
    }
    // A document made only of parts: they are the chapters.
    if (![...headings.values()].some((item) => item.kind === "chapter")) {
      for (const [index, item] of headings) if (item.kind === "part") headings.set(index, { kind: "chapter", title: headingTitle(item.title).title });
    }
    return { kind: "markdown", headings };
  }

  // 2. "Chapitre 12", "CHAPITRE XII", "Chapter 3: …", "Глава 4", "Prologue"…
  lines.forEach((line, index) => {
    if (!looksLikeHeadingLine(line)) return;
    const parsed = headingTitle(line);
    if (parsed.matched) headings.set(index, parsed.part ? { kind: "part", title: line.trim() } : { kind: "chapter", title: parsed.title });
  });
  if ([...headings.values()].some((item) => item.kind === "chapter")) return { kind: "keyword", headings };
  if (headings.size >= 2) {
    for (const [index, item] of headings) headings.set(index, { kind: "chapter", title: headingTitle(item.title).title });
    return { kind: "keyword", headings };
  }
  headings.clear();

  // 3. Numbers standing alone on their line ("1", "XII.", "12)"), at least two of them.
  const numbered: number[] = [];
  lines.forEach((line, index) => {
    const before = index === 0 || !lines[index - 1].trim();
    if (before && STANDALONE_ROMAN.test(line)) numbered.push(index);
  });
  if (numbered.length >= 2) {
    for (const index of numbered) headings.set(index, { kind: "chapter", title: "" });
    return { kind: "numbered", headings };
  }
  return { kind: "none", headings };
}

/** Cleans a block of lines into scene text: trimmed, at most one blank line between paragraphs. */
function joinLines(lines: string[]): string {
  return lines.join("\n").replace(/[ \t]+$/gm, "").replace(/\n{3,}/g, "\n\n").trim();
}

/** Splits text at scene breaks (***, * * *, ---, ⁂). Empty pieces are dropped. */
export function splitScenes(lines: string[]): string[] {
  const pieces: string[] = [];
  let current: string[] = [];
  for (const line of lines) {
    if (isSceneBreakLine(line)) {
      pieces.push(joinLines(current));
      current = [];
    } else {
      current.push(line);
    }
  }
  pieces.push(joinLines(current));
  return pieces.filter((piece) => piece.trim());
}

/** Finds the book title, chapters (with their scenes) and the text before the first chapter. */
export function parseManuscript(source: string, knownTitle = ""): ParsedManuscript {
  const text = source.replace(/\r\n?/g, "\n").replace(/ /g, " ").replace(/\t/g, " ");
  const lines = text.split("\n");
  const { kind, headings } = classifyHeadings(lines);
  const sceneBreaks = lines.filter((line) => isSceneBreakLine(line)).length;

  let title = knownTitle;
  const bodyLines: string[] = [];
  lines.forEach((line, index) => {
    const heading = headings.get(index);
    if (heading?.kind === "title") {
      if (!title) title = heading.title;
      return;
    }
    bodyLines.push(line);
  });

  const chapters: ParsedChapter[] = [];
  const prefaceLines: string[] = [];
  let pendingPart = "";
  let chapter: { title: string; summary: string; blocks: Array<{ title: string; lines: string[] }> } | null = null;

  const flush = () => {
    if (!chapter) return;
    const scenes: ParsedScene[] = [];
    for (const block of chapter.blocks) {
      const pieces = splitScenes(block.lines);
      if (!pieces.length && block.title) scenes.push({ title: block.title, text: "" });
      pieces.forEach((piece, index) => scenes.push({ title: index === 0 ? block.title : "", text: piece }));
    }
    chapters.push({ title: chapter.title, summary: chapter.summary, scenes });
    chapter = null;
  };

  lines.forEach((line, index) => {
    const heading = headings.get(index);
    if (heading?.kind === "title") return;
    if (heading?.kind === "part") {
      flush();
      pendingPart = line.replace(/^\s*#+\s*/, "").trim();
      return;
    }
    if (heading?.kind === "chapter") {
      flush();
      chapter = { title: heading.title, summary: pendingPart, blocks: [{ title: "", lines: [] }] };
      pendingPart = "";
      return;
    }
    if (!chapter) {
      prefaceLines.push(line);
      return;
    }
    if (heading?.kind === "scene") {
      chapter.blocks.push({ title: heading.title, lines: [] });
      return;
    }
    chapter.blocks[chapter.blocks.length - 1].lines.push(line);
  });
  flush();

  // A part heading at the very end (no chapter after it) is kept as text rather than lost.
  if (pendingPart) prefaceLines.push(pendingPart);

  return {
    title,
    preface: chapters.length ? joinLines(prefaceLines) : "",
    chapters,
    headingKind: chapters.length ? kind : "none",
    sceneBreaks,
    body: joinLines(bodyLines),
  };
}

/* -------------------------------------------------------------------------- */
/* Building a project from a manuscript                                       */
/* -------------------------------------------------------------------------- */

/** How the text becomes a novel: the detected chapters, a single chapter (split at scene breaks), or the free draft. */
export type ImportStructure = "chapters" | "single" | "draft";

function makeScene(text: string, title: string): Scene {
  const wordCount = countWords(text);
  return { id: newId(), title, summary: "", objective: "", text, status: text.trim() ? "draft" : "planned", wordCount, revisionHistory: [], annotations: [] };
}

function makeChapter(index: number, title: string, summary: string, scenes: ParsedScene[], language: BookLanguage): Chapter {
  const sceneWord = SCENE_WORD[language];
  const built = scenes.map((scene, sceneIndex) => makeScene(scene.text, scene.title || `${sceneWord} ${sceneIndex + 1}`));
  const words = built.reduce((sum, scene) => sum + scene.wordCount, 0);
  return {
    id: newId(),
    number: index + 1,
    title,
    summary,
    objective: "",
    turningPoint: "",
    wordTarget: Math.max(1000, Math.round(words / 500) * 500),
    status: words > 0 ? "draft" : "planned",
    scenes: built,
  };
}

/** Counts shown in the preview, for the chosen structure. */
export function structureStats(parsed: ParsedManuscript, structure: ImportStructure) {
  if (structure === "draft") return { chapters: 0, scenes: 0, words: countWords(parsed.body) };
  if (structure === "single") {
    const scenes = splitScenes(parsed.body.split("\n"));
    return { chapters: 1, scenes: Math.max(1, scenes.length), words: countWords(parsed.body) };
  }
  const scenes = parsed.chapters.reduce((sum, chapter) => sum + chapter.scenes.length, 0);
  const words = parsed.chapters.reduce((sum, chapter) => sum + chapter.scenes.reduce((total, scene) => total + countWords(scene.text), 0), 0) + countWords(parsed.preface);
  return { chapters: parsed.chapters.length, scenes, words };
}

export function projectFromManuscript(parsed: ParsedManuscript, options: { title: string; language: BookLanguage; structure: ImportStructure }): BookProject {
  const now = new Date().toISOString();
  let chapters: Chapter[] = [];
  let manuscript = "";
  if (options.structure === "draft") {
    manuscript = parsed.body;
  } else if (options.structure === "single" || !parsed.chapters.length) {
    const pieces = splitScenes(parsed.body.split("\n")).map((text) => ({ title: "", text }));
    chapters = [makeChapter(0, "", "", pieces.length ? pieces : [{ title: "", text: "" }], options.language)];
  } else {
    chapters = parsed.chapters.map((chapter, index) => makeChapter(index, chapter.title, chapter.summary, chapter.scenes, options.language));
    manuscript = parsed.preface;
  }
  const project: BookProject = {
    ...EMPTY_DRAFT,
    title: options.title.trim() || EMPTY_DRAFT.title,
    storyLanguage: options.language,
    originalIdea: "",
    id: newId(),
    createdAt: now,
    updatedAt: now,
    mode: "advanced",
    wordCount: 0,
    status: "writing",
    manuscript,
    chapters,
    characters: [],
    locations: [],
    plotThreads: [],
    timelineEvents: [],
  };
  const words = totalWordCount(project);
  return {
    ...project,
    wordCount: words,
    status: words > 0 ? "writing" : "idea",
    targetWords: String(Math.max(80_000, Math.ceil(words / 10_000) * 10_000)),
    targetChapters: String(chapters.length > 1 ? chapters.length : 30),
  };
}

/* -------------------------------------------------------------------------- */
/* Atelier Roman files                                                        */
/* -------------------------------------------------------------------------- */

const STATUSES = ["idea", "planning", "writing", "editing", "finished"] as const;
const SCENE_STATUSES = ["planned", "draft", "approved"] as const;

function isoDate(value: unknown, fallback: string): string {
  return typeof value === "string" && !Number.isNaN(Date.parse(value)) ? value : fallback;
}

function sanitizeScene(value: unknown): Scene {
  const raw = asObject(value);
  const text = asText(raw.text);
  return {
    ...(raw as Partial<Scene>),
    id: typeof raw.id === "string" && raw.id ? raw.id : newId(),
    title: asText(raw.title),
    summary: asText(raw.summary),
    objective: asText(raw.objective),
    text,
    status: (SCENE_STATUSES as readonly string[]).includes(asText(raw.status)) ? raw.status as Scene["status"] : text.trim() ? "draft" : "planned",
    wordCount: countWords(text),
  };
}

function sanitizeChapter(value: unknown, index: number): Chapter {
  const raw = asObject(value);
  return {
    ...(raw as Partial<Chapter>),
    id: typeof raw.id === "string" && raw.id ? raw.id : newId(),
    number: Number.isFinite(Number(raw.number)) ? Number(raw.number) : index + 1,
    title: asText(raw.title),
    summary: asText(raw.summary),
    objective: asText(raw.objective),
    turningPoint: asText(raw.turningPoint),
    wordTarget: Number.isFinite(Number(raw.wordTarget)) ? Number(raw.wordTarget) : 2000,
    status: (SCENE_STATUSES as readonly string[]).includes(asText(raw.status)) ? raw.status as Chapter["status"] : "planned",
    scenes: asArray(raw.scenes).map(sanitizeScene),
  };
}

/**
 * Turns a novel read from a file or a disk backup into a valid BookProject, or null if it is not one.
 * Unknown fields are kept (newer versions), required fields are repaired, and an unusable id is replaced.
 */
export function sanitizeProject(value: unknown): BookProject | null {
  const raw = asObject(value);
  const looksLikeNovel = typeof raw.title === "string" && (Array.isArray(raw.chapters) || typeof raw.manuscript === "string" || typeof raw.pitch === "string");
  if (!looksLikeNovel) return null;
  const now = new Date().toISOString();
  const draft: BookDraft = { ...EMPTY_DRAFT };
  for (const key of Object.keys(EMPTY_DRAFT) as Array<keyof BookDraft>) {
    if (raw[key] != null) draft[key] = asText(raw[key]);
  }
  const project = normalizeProject({
    ...(raw as Partial<BookProject>),
    ...draft,
    id: typeof raw.id === "string" && SAFE_PROJECT_ID.test(raw.id) ? raw.id : newId(),
    createdAt: isoDate(raw.createdAt, now),
    updatedAt: isoDate(raw.updatedAt, now),
    mode: raw.mode === "simple" ? "simple" : "advanced",
    status: (STATUSES as readonly string[]).includes(asText(raw.status)) ? raw.status as BookProject["status"] : "writing",
    manuscript: asText(raw.manuscript),
    chapters: asArray(raw.chapters).map(sanitizeChapter),
    characters: asArray(raw.characters) as Character[],
    locations: asArray(raw.locations) as Location[],
    plotThreads: asArray(raw.plotThreads) as PlotThread[],
    timelineEvents: asArray(raw.timelineEvents) as TimelineEvent[],
    wordCount: 0,
  } as BookProject);
  return { ...project, wordCount: totalWordCount(project) };
}

/** The file format of "Exporter une copie" and "Tout exporter". */
export function exportEnvelope(projects: BookProject[]) {
  return { app: "atelier-roman", schemaVersion: 1, exportedAt: new Date().toISOString(), projects };
}

/** A copy of a novel under a new identity (duplicate, "importer comme copie", restore as a copy). */
export function copyOfProject(project: BookProject, title: string): BookProject {
  const now = new Date().toISOString();
  return { ...structuredClone(project), id: newId(), title, createdAt: now, updatedAt: now };
}

/* -------------------------------------------------------------------------- */
/* Structured hand-off from an external AI                                    */
/* -------------------------------------------------------------------------- */

function normalizeCharacter(value: unknown): Character {
  const raw = asObject(value);
  const firstName = asText(raw.firstName);
  const lastName = asText(raw.lastName);
  const name = asText(raw.name, [firstName, lastName].filter(Boolean).join(" ")).trim();
  const split = name.split(/\s+/);
  return {
    id: newId(),
    name,
    firstName: firstName || split[0] || "",
    lastName: lastName || split.slice(1).join(" "),
    role: asText(raw.role),
    age: asText(raw.age),
    gender: asText(raw.gender),
    profession: asText(raw.profession),
    appearance: asText(raw.appearance),
    personality: asText(raw.personality),
    motivation: asText(raw.motivation),
    fear: asText(raw.fear),
    flaw: asText(raw.flaw),
    secret: asText(raw.secret),
    arc: asText(raw.arc),
    voice: asText(raw.voice),
    notes: asText(raw.notes),
  };
}

function normalizeImportedScene(value: unknown): Scene {
  const raw = asObject(value);
  const text = asText(raw.text ?? raw.content);
  return {
    ...makeScene(text, asText(raw.title, "Scène sans titre")),
    summary: asText(raw.summary ?? raw.description),
    objective: asText(raw.objective),
    status: text.trim() ? "draft" : raw.status === "approved" ? "approved" : "planned",
  };
}

function normalizeImportedChapter(value: unknown, index: number, chapterIdMap: Map<string, string>): Chapter {
  const raw = asObject(value);
  const id = newId();
  if (raw.id != null) chapterIdMap.set(String(raw.id), id);
  const scenes = asArray(raw.scenes).map(normalizeImportedScene);
  const hasText = scenes.some((scene) => scene.text.trim());
  return {
    id,
    number: Number.isFinite(Number(raw.number)) && Number(raw.number) > 0 ? Math.round(Number(raw.number)) : index + 1,
    title: asText(raw.title, "Chapitre " + (index + 1)),
    summary: asText(raw.summary ?? raw.synopsis),
    objective: asText(raw.objective),
    turningPoint: asText(raw.turningPoint),
    wordTarget: Number.isFinite(Number(raw.wordTarget)) && Number(raw.wordTarget) > 0 ? Math.round(Number(raw.wordTarget)) : 2000,
    status: hasText ? "draft" : raw.status === "approved" ? "approved" : "planned",
    scenes,
  };
}

function normalizeLocation(value: unknown): Location {
  const raw = asObject(value);
  return {
    id: newId(),
    name: asText(raw.name, "Lieu sans nom"),
    type: asText(raw.type),
    description: asText(raw.description),
    atmosphere: asText(raw.atmosphere),
    history: asText(raw.history),
    rules: asText(raw.rules),
    notes: asText(raw.notes),
  };
}

function normalizePlotThread(value: unknown): PlotThread {
  const raw = asObject(value);
  const status = raw.status === "resolved" || raw.status === "paused" ? raw.status : "open";
  return {
    id: newId(),
    title: asText(raw.title, "Fil narratif sans titre"),
    description: asText(raw.description),
    startChapter: Number.isFinite(Number(raw.startChapter)) && Number(raw.startChapter) > 0 ? Math.round(Number(raw.startChapter)) : null,
    targetResolution: asText(raw.targetResolution),
    status,
  };
}

/**
 * Structured hand-off format:
 * {
 *   "format": "atelier-roman-import", "version": 1,
 *   "project": { ...BookDraft fields... },
 *   "characters": [], "locations": [], "plotThreads": [],
 *   "timelineEvents": [], "chapters": [], "manuscript": ""
 * }
 * Source IDs are replaced with fresh local IDs; timeline references are remapped.
 */
export function createBookProjectFromImport(payload: unknown, fileName = "Roman importé.json"): BookProject {
  const root = asObject(payload);
  if (root.format !== "atelier-roman-import" || Number(root.version) !== 1) throw new Error("FORMAT_NOT_SUPPORTED");

  const sourceProject = asObject(root.project);
  const draft: BookDraft = { ...EMPTY_DRAFT };
  for (const key of Object.keys(EMPTY_DRAFT) as Array<keyof BookDraft>) {
    if (sourceProject[key] != null) draft[key] = asText(sourceProject[key], EMPTY_DRAFT[key]);
  }

  const manuscript = asText(root.manuscript ?? sourceProject.manuscript);
  const characterIdMap = new Map<string, string>();
  const chapterIdMap = new Map<string, string>();

  const characters = asArray(root.characters ?? sourceProject.characters).slice(0, 300).map((item) => {
    const raw = asObject(item);
    const character = normalizeCharacter(raw);
    if (raw.id != null) characterIdMap.set(String(raw.id), character.id);
    return character;
  });
  const chapters = asArray(root.chapters ?? sourceProject.chapters).slice(0, 500).map((item, index) => normalizeImportedChapter(item, index, chapterIdMap));
  const locations = asArray(root.locations ?? sourceProject.locations).slice(0, 300).map(normalizeLocation);
  const plotThreads = asArray(root.plotThreads ?? sourceProject.plotThreads).slice(0, 500).map(normalizePlotThread);
  const timelineEvents: TimelineEvent[] = asArray(root.timelineEvents ?? sourceProject.timelineEvents).slice(0, 1000).map((item) => {
    const raw = asObject(item);
    const sourceChapterId = raw.chapterId == null ? "" : String(raw.chapterId);
    return {
      id: newId(),
      label: asText(raw.label, "Événement sans titre"),
      date: asText(raw.date),
      description: asText(raw.description),
      chapterId: chapterIdMap.get(sourceChapterId) || null,
      characterIds: asArray(raw.characterIds).map(String).map((id) => characterIdMap.get(id)).filter((id): id is string => Boolean(id)),
    };
  });

  const now = new Date().toISOString();
  const titleFromFile = fileName.replace(/\.(atelier\.)?json$/i, "").replace(/[-_]+/g, " ").trim();
  if (!draft.title.trim()) draft.title = titleFromFile || "Roman importé";
  if (!draft.pitch.trim() && !draft.synopsis.trim() && !manuscript.trim() && !chapters.length) throw new Error("IMPORT_HAS_NO_CONTENT");

  const project: BookProject = {
    ...draft,
    originalIdea: asText(root.originalIdea ?? sourceProject.originalIdea, draft.pitch),
    id: newId(),
    createdAt: now,
    updatedAt: now,
    mode: "advanced",
    wordCount: 0,
    status: "idea",
    manuscript,
    chapters,
    characters,
    locations,
    plotThreads,
    timelineEvents,
  };
  const wordCount = totalWordCount(project);
  return { ...project, wordCount, status: wordCount > 0 ? "writing" : chapters.length ? "planning" : "idea" };
}

/* -------------------------------------------------------------------------- */
/* Entry point                                                                */
/* -------------------------------------------------------------------------- */

export type ImportCandidate =
  | { kind: "manuscript"; fileName: string; format: "txt" | "md" | "docx"; parsed: ParsedManuscript; language: BookLanguage; suggestedTitle: string }
  | { kind: "structured"; fileName: string; project: BookProject }
  | { kind: "atelier"; fileName: string; projects: BookProject[] };

export const IMPORT_ACCEPT = ".txt,.md,.markdown,.docx,.json,text/plain,text/markdown,application/json,application/vnd.openxmlformats-officedocument.wordprocessingml.document";

function titleFromFileName(name: string): string {
  const title = name.replace(/\.(atelier\.)?(json|txt|md|markdown|docx)$/i, "").replace(/[-_]+/g, " ").replace(/\s+/g, " ").trim();
  return title.charAt(0).toLocaleUpperCase() + title.slice(1);
}

function atelierProjects(root: JsonObject): BookProject[] | null {
  let items: unknown[] | null = null;
  if (Array.isArray(root.projects)) items = root.projects;
  else if (root.project && typeof root.project === "object") items = [root.project];
  else if (typeof root.id === "string") items = [root];
  if (!items) return null;
  const projects = items.map(sanitizeProject).filter((item): item is BookProject => Boolean(item));
  if (!projects.length) throw new Error("IMPORT_NO_NOVEL_FOUND");
  return projects;
}

/** Reads a dropped or picked file. Throws an IMPORT_* code the screen turns into a sentence. */
export async function readImportFile(file: File): Promise<ImportCandidate> {
  if (file.size > MAX_IMPORT_BYTES) throw new Error("IMPORT_FILE_TOO_LARGE");
  if (file.size === 0) throw new Error("IMPORT_FILE_EMPTY");
  const name = file.name;
  const extension = (/\.([a-z0-9]+)$/i.exec(name)?.[1] || "").toLowerCase();
  const buffer = await file.arrayBuffer();

  if (extension === "docx") {
    const { text, title } = await readDocx(buffer);
    if (!text.trim()) throw new Error("IMPORT_FILE_EMPTY");
    const parsed = parseManuscript(text, title);
    return { kind: "manuscript", fileName: name, format: "docx", parsed, language: detectLanguage(parsed.body), suggestedTitle: parsed.title || titleFromFileName(name) };
  }
  if (extension === "doc" || extension === "odt" || extension === "pages" || extension === "rtf" || extension === "pdf") throw new Error("IMPORT_FORMAT_CONVERT");

  const text = decodeText(buffer);
  const trimmed = text.trim();
  if (!trimmed) throw new Error("IMPORT_FILE_EMPTY");

  if (extension === "json" || /^(```json\s*)?\{/i.test(trimmed)) {
    let payload: unknown;
    try {
      payload = JSON.parse(trimmed.replace(/^```json\s*/i, "").replace(/\s*```$/, ""));
    } catch {
      if (extension === "json") throw new Error("IMPORT_INVALID_JSON");
      payload = undefined;
    }
    if (payload !== undefined) {
      const root = asObject(payload);
      if (root.format === "atelier-roman-import") return { kind: "structured", fileName: name, project: createBookProjectFromImport(root, name) };
      const projects = atelierProjects(root);
      if (projects) return { kind: "atelier", fileName: name, projects };
      throw new Error("IMPORT_FORMAT_NOT_SUPPORTED");
    }
  }

  if (extension && !["txt", "md", "markdown", "text"].includes(extension)) throw new Error("IMPORT_FORMAT_NOT_SUPPORTED");
  const parsed = parseManuscript(text);
  return {
    kind: "manuscript",
    fileName: name,
    format: extension === "md" || extension === "markdown" ? "md" : "txt",
    parsed,
    language: detectLanguage(parsed.body),
    suggestedTitle: parsed.title || titleFromFileName(name),
  };
}
