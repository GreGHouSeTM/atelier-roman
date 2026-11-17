/**
 * Pure helpers of the Révision screen, shared by the browser and the AI routes
 * (`/api/ai/review-chapter`, `review-propose-fix`, `rewrite-annotations`, `check-coherence`…).
 * No React here: route handlers import this file too.
 */
import { locatePassage } from "@/lib/chat";
import { hashText } from "@/lib/text";
import type { Chapter, CoherenceIssue, ReviewObservation } from "@/lib/types";

export type Severity = ReviewObservation["severity"];

export const CHAPTER_CATEGORIES = ["rhythm", "dialogue", "show", "clarity", "pov", "repetition", "continuity", "style"] as const;
export const BOOK_CATEGORIES = ["structure", "pacing", "arc", "thread", "promise", "synopsis"] as const;
export const COHERENCE_CATEGORIES = ["character", "timeline", "plot", "world", "continuity", "style"] as const;

/** The written text of a chapter, scene after scene. The single source for `ChapterReview.textHash`. */
export function chapterText(chapter: Pick<Chapter, "scenes">): string {
  return (chapter.scenes || []).map((scene) => (scene.text || "").trim()).filter(Boolean).join("\n\n");
}

export function chapterTextHash(chapter: Pick<Chapter, "scenes">): string {
  return hashText(chapterText(chapter));
}

/**
 * Finds `quote` in `text` (exact first, then tolerant to typography) and returns the passage
 * exactly as it is written in the text, or null when it is not there.
 */
export function anchorQuote(text: string, quote: string | undefined | null): string | null {
  const needle = (quote || "").trim().replace(/^[«"“\s]+|[»"”\s]+$/g, "");
  if (needle.length < 6 || !text) return null;
  const found = locatePassage(text, needle);
  return found ? text.slice(found.start, found.end) : null;
}

export function cleanText(value: unknown, max = 2000): string {
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, max) : "";
}

/** Keeps the paragraphs of a prose passage (model answers often carry stray spaces around them). */
export function cleanProse(value: unknown, max = 60_000): string {
  if (typeof value !== "string") return "";
  return value.replace(/\r\n?/g, "\n").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim().slice(0, max);
}

export function cleanSeverity(value: unknown): Severity {
  const raw = typeof value === "string" ? value.toLowerCase() : "";
  if (["high", "important", "priority", "major", "critical"].includes(raw)) return "high";
  if (["low", "detail", "minor", "optional", "suggestion"].includes(raw)) return "low";
  return "medium";
}

export function cleanCategory<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  const raw = typeof value === "string" ? value.toLowerCase().trim() : "";
  return (allowed as readonly string[]).includes(raw) ? (raw as T) : fallback;
}

export function cleanList(value: unknown, max: number, chars = 400): string[] {
  return Array.isArray(value) ? value.map((item) => cleanText(item, chars)).filter(Boolean).slice(0, max) : [];
}

const SEVERITY_ORDER: Record<Severity, number> = { high: 0, medium: 1, low: 2 };
export function bySeverity<T extends { severity: Severity }>(a: T, b: T): number {
  return SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity];
}

function normalizeKey(value: string): string {
  return value.normalize("NFKD").replace(/\p{Diacritic}/gu, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

/** Same contradiction, whatever the wording: category, the scenes involved and the evidence quoted. */
export function coherenceSignature(issue: Pick<CoherenceIssue, "category" | "sceneIds" | "quotes" | "evidence">): string {
  const scenes = [...new Set(issue.sceneIds)].sort().join(",");
  const quotes = (issue.quotes?.map((item) => item.quote) || issue.evidence || [])
    .map((quote) => normalizeKey(quote).slice(0, 48))
    .filter(Boolean)
    .sort()
    .join("|");
  return `${issue.category}#${scenes}#${quotes}`;
}

/** The part of a signature that does not depend on the quotes chosen by the model. */
export function signatureScope(signature: string): string {
  return signature.split("#").slice(0, 2).join("#");
}

/** Two titles say the same thing when most of their meaningful words are shared. */
export function similarTitles(a: string, b: string): boolean {
  const words = (value: string) => new Set(normalizeKey(value).split(" ").filter((word) => word.length > 3));
  const left = words(a);
  const right = words(b);
  if (!left.size || !right.size) return false;
  let shared = 0;
  for (const word of left) if (right.has(word)) shared += 1;
  return shared / Math.min(left.size, right.size) >= 0.6;
}

/** Merges the issues of several passes: the same contradiction reported twice is kept once, with all its evidence. */
export function mergeCoherenceIssues(issues: CoherenceIssue[]): CoherenceIssue[] {
  const merged: CoherenceIssue[] = [];
  for (const issue of issues) {
    const signature = issue.signature || coherenceSignature(issue);
    const scenes = [...issue.sceneIds].sort().join(",");
    const twin = merged.find((other) => (other.signature || coherenceSignature(other)) === signature
      || ([...other.sceneIds].sort().join(",") === scenes && similarTitles(other.title, issue.title)));
    if (!twin) {
      merged.push(issue);
      continue;
    }
    const quotes = [...(twin.quotes || [])];
    for (const quote of issue.quotes || []) {
      if (!quotes.some((known) => known.sceneId === quote.sceneId && known.quote === quote.quote)) quotes.push(quote);
    }
    const index = merged.indexOf(twin);
    const strongest = bySeverity(issue, twin) < 0 ? issue.severity : twin.severity;
    const next: CoherenceIssue = { ...twin, severity: strongest, quotes, evidence: quotes.map((quote) => quote.quote) };
    merged[index] = { ...next, signature: coherenceSignature(next) };
  }
  return merged.sort(bySeverity);
}

/**
 * Carries the author's decisions over to a new check: an issue found again keeps its id and its
 * resolved / ignored state. Matching: same id (the model recognised it), same signature, then same
 * category and scenes with a similar title.
 */
export function carryCoherenceStates(previous: CoherenceIssue[], next: CoherenceIssue[]): CoherenceIssue[] {
  const used = new Set<string>();
  return next.map((issue) => {
    const signature = issue.signature || coherenceSignature(issue);
    const candidates = previous.filter((old) => !used.has(old.id));
    const match = candidates.find((old) => old.id === issue.id)
      || candidates.find((old) => (old.signature || coherenceSignature(old)) === signature)
      || candidates.find((old) => signatureScope(old.signature || coherenceSignature(old)) === signatureScope(signature) && similarTitles(old.title, issue.title));
    if (!match) return { ...issue, signature };
    used.add(match.id);
    return { ...issue, signature, id: match.id, status: match.status };
  });
}

/** Sentences of a prose text (used by realistic mocks that quote the real manuscript). */
export function sentencesOf(text: string): string[] {
  return (text.match(/[^.!?…\n]+[.!?…]+/g) || []).map((sentence) => sentence.trim()).filter((sentence) => sentence.length > 12);
}

const MOCK_REWRITES: Record<string, string> = {
  "Camille connaissait ce geste. Jonas faisait le même à quinze ans, quand il mentait à leur professeur de mathématiques.":
    "Camille connaissait ce geste : à quinze ans déjà, Jonas fixait la fenêtre de la classe chaque fois qu'il répondait au professeur de mathématiques.",
  "regarda la mer plutôt que de la regarder, elle": "fixa la mer pour ne pas croiser ses yeux",
  "Ton père est mort en mer. Ça ne changera pas.": "La mer rend rarement ce qu'elle prend, Camille.",
  "Le couloir était vide.": "L'escalier de pierre était vide.",
  "Camille s'approcha, effleura le cadran sans oser le tourner.": "Camille s'approcha, effleura le cadran sans oser le tourner, puis recopia les chiffres dans son carnet.",
  "Camille poussa la porte du phare un peu après minuit.": "Camille poussa la porte du phare un peu après minuit, à l'heure où la marée basse découvrait la digue.",
};

/** Deterministic, plausible rewrite of a passage, used by the mocks of the correction routes. */
export function mockRewrite(passage: string): string {
  const known = MOCK_REWRITES[passage.trim()];
  if (known) return known;
  let out = passage.replace(/\s+\p{L}+ment\b/u, "");
  if (out === passage) out = passage.replace(/,\s+(\p{Ll})/u, (_match, letter: string) => `. ${letter.toUpperCase()}`);
  if (out === passage) out = `${passage.replace(/\s*[.!?…]+$/, "")}, sans un mot.`;
  return out;
}

/** Request and answer shapes of the review routes. */
export type ChapterReviewResponse = {
  /** True when some scene text was cut to fit the AI quota (only its opening and end were read). */
  excerpted?: boolean;
  assessment: string;
  strengths: string[];
  observations: ReviewObservation[];
};

export type PassageFix = {
  /** Observation, coherence issue or note this fix answers. */
  sourceId: string;
  sceneId: string;
  /** Passage exactly as it is in the scene text. */
  original: string;
  replacement: string;
  /** One sentence: what changes and why. */
  rationale?: string;
};

export type PassageFixResponse = {
  fixes: PassageFix[];
  /** Sources for which no usable fix came back. */
  skipped: string[];
  /** Sources that did not fit this request: send them in the next one. */
  deferred: string[];
};

export type FixRequestItem = {
  id: string;
  sceneId: string;
  title: string;
  explanation: string;
  suggestion?: string;
  quote?: string;
};

export type BookAnalysisResponse = { assessment: string; observations: ReviewObservation[] };

export type CoherenceResponse = { issues: CoherenceIssue[]; sceneCount: number; passes: number };
