export type Locale = "fr" | "en" | "ru";
export type CreationMode = "simple" | "advanced";

export type BookDraft = {
  title: string;
  subtitle: string;
  pitch: string;
  synopsis: string;
  genre: string;
  subgenre: string;
  themes: string;
  tone: string;
  pointOfView: string;
  tense: string;
  setting: string;
  era: string;
  targetAudience: string;
  protagonistName: string;
  protagonistAge: string;
  protagonistProfession: string;
  centralConflict: string;
  ending: string;
  styleNotes: string;
  targetWords: string;
  targetChapters: string;
  storyLanguage: string;
};

export type SceneStatus = "planned" | "draft" | "approved";

export type SceneAnnotation = {
  id: string;
  createdAt: string;
  start: number;
  end: number;
  quote: string;
  prefix: string;
  suffix: string;
  note: string;
  status: "open" | "applied" | "orphaned";
};

export type SceneRevision = {
  id: string;
  createdAt: string;
  originalText: string;
  revisedText: string;
  authorNotes: string;
  preserveNotes: string;
  intensity: "light" | "deep" | "bold";
  length: "shorter" | "similar" | "longer";
  /**
   * What produced this version: a chapter revision ("rewrite"), an annotation-driven rewrite, a restore,
   * an accepted assistant proposal, automatic drafting ("generation") or a manual snapshot.
   */
  action: "rewrite" | "restore" | "annotation" | "assistant" | "generation" | "manual";
  appliedAnnotationIds?: string[];
  /** Annotation anchor/status snapshot for the originalText version. */
  annotationState?: Array<{ id: string; start: number; end: number; status: "open" | "applied" | "orphaned" }>;
};

/**
 * Novel memory for one written scene. `sourceHash` is `hashText(scene.text)` at the time the digest
 * was produced: when it no longer matches, the memory is stale and gets refreshed in the background.
 */
export type SceneMemory = {
  summary: string;
  /** Short factual statements the text establishes (who knows what, injuries, dates, objects, promises…). */
  facts: string[];
  sourceHash: string;
  /** Length of the text the digest describes: tells a light retouch from a real rewrite. */
  sourceLength?: number;
  updatedAt: string;
};

export type SceneGenerationMeta = {
  provider: string;
  model: string;
  generatedAt: string;
};

export type Scene = {
  id: string;
  title: string;
  summary: string;
  objective: string;
  text: string;
  status: SceneStatus;
  wordCount: number;
  /** A small local history that makes accepted AI rewrites reversible. */
  revisionHistory?: SceneRevision[];
  /** Author comments anchored to exact text passages in this scene. */
  annotations?: SceneAnnotation[];
  /** Novel memory: a factual digest of what the written text establishes, kept in sync automatically. */
  memory?: SceneMemory;
  /** Provider/model that produced the current scene text. Optional for older projects. */
  generation?: SceneGenerationMeta;
};

/**
 * One observation of the Révision screen: an editor's remark on a chapter (Chapitre tab)
 * or on the whole book (Roman tab). Every observation can be turned into a reviewable correction.
 */
export type ReviewObservation = {
  id: string;
  /** high = important, medium = à améliorer, low = détail. */
  severity: "high" | "medium" | "low";
  /**
   * Chapter review: rhythm, dialogue, show, clarity, pov, repetition, continuity, style.
   * Book review: structure, pacing, arc, thread, promise, synopsis.
   */
  category: string;
  title: string;
  /** What does not work and why, for the reader. */
  explanation: string;
  /** A concrete direction for the correction. */
  suggestion?: string;
  /** Scene the observation is anchored to (chapter review). */
  sceneId?: string;
  /** Chapter concerned (book review). */
  chapterId?: string;
  /** Exact passage of the scene text, verified when the analysis was received. */
  quote?: string;
  /** ouverte / corrigée / ignorée. */
  status: "open" | "corrected" | "ignored";
};

/** Last editorial diagnosis of a chapter, kept until the next analysis. */
export type ChapterReview = {
  analyzedAt: string;
  /** hashText of the chapter text when it was analysed: a different hash means the analysis is out of date. */
  textHash: string;
  /** Short editorial assessment, strengths first. */
  assessment: string;
  strengths: string[];
  observations: ReviewObservation[];
  /** Some scenes were too long for the AI quota and were read only in part (opening and end). */
  partialRead?: boolean;
};

/** Last whole-book analysis (structure, pacing, arcs, threads, promises, synopsis). */
export type BookReview = {
  analyzedAt: string;
  assessment: string;
  observations: ReviewObservation[];
};

export type Chapter = {
  id: string;
  /** When true, this chapter is never replaced by AI outline generation. */
  locked?: boolean;
  number: number;
  title: string;
  summary: string;
  objective: string;
  turningPoint: string;
  wordTarget: number;
  status: SceneStatus;
  scenes: Scene[];
  /** Last editorial diagnosis of this chapter (Révision › Chapitre). */
  review?: ChapterReview;
};

export type Character = {
  id: string;
  /** Full display name kept for compatibility with existing project data and prompts. */
  name: string;
  /** New split name fields; optional so older browser-saved projects remain readable. */
  firstName?: string;
  lastName?: string;
  /** Previous names retained to repair and keep older text references synchronized after repeated renames. */
  nameHistory?: Array<{ firstName: string; lastName: string; fullName: string }>;
  role: string;
  age: string;
  gender: string;
  profession: string;
  appearance: string;
  personality: string;
  motivation: string;
  fear: string;
  flaw: string;
  secret: string;
  arc: string;
  voice: string;
  notes: string;
};

export type Location = {
  id: string;
  name: string;
  type: string;
  description: string;
  atmosphere: string;
  history: string;
  rules: string;
  notes: string;
};

export type PlotThread = {
  id: string;
  title: string;
  description: string;
  startChapter: number | null;
  targetResolution: string;
  status: "open" | "resolved" | "paused";
};

export type TimelineEvent = {
  id: string;
  label: string;
  date: string;
  description: string;
  chapterId: string | null;
  characterIds: string[];
};

export type EditorialUndoOperation =
  | {
      id: string;
      kind: "replace";
      collection: "project" | "characters" | "chapters" | "scenes" | "locations" | "plotThreads" | "timelineEvents";
      entityId?: string;
      field: string;
      before: string;
      after: string;
    }
  | {
      id: string;
      kind: "append";
      collection: "chapters" | "locations" | "plotThreads" | "timelineEvents";
      items: Array<Record<string, unknown>>;
    };

export type EditorialHistoryEntry = {
  id: string;
  createdAt: string;
  summary: string;
  operations: EditorialUndoOperation[];
};

export type CoverSettings = {
  /** "generated" draws a typographic cover from the title; "image" uses the author's own picture. */
  mode: "generated" | "image";
  /** Data URL (JPEG/PNG) of the uploaded cover, already resized for e-readers. */
  imageDataUrl?: string;
  /** Identifier of the generated-cover template. */
  template?: string;
  /** Identifier of the generated-cover colour palette. */
  palette?: string;
};

/** Everything needed to turn the manuscript into a finished book. Edited on the Publish page. */
export type PublicationSettings = {
  author?: string;
  publisher?: string;
  isbn?: string;
  /** Back-cover copy, also written to the EPUB metadata description. */
  description?: string;
  keywords?: string;
  /** Rights line, e.g. "© 2026 Jeanne Martin. Tous droits réservés." */
  rights?: string;
  publicationYear?: string;
  dedication?: string;
  epigraph?: string;
  epigraphSource?: string;
  acknowledgements?: string;
  aboutAuthor?: string;
  cover?: CoverSettings;
  /** Whether the free draft (project.manuscript) is exported in addition to the chapters. */
  includeFreeDraft?: boolean;
  /** How chapter headings are rendered: "Chapitre 1" + title, title only, or number only. */
  chapterHeading?: "number-title" | "title" | "number";
  /** Typographic theme identifier of the e-book. */
  theme?: string;
  /** Apply typographic polish (non-breaking spaces, quotes, dashes) at export time. */
  smartTypography?: boolean;
  /** Show a human-readable table of contents page after the front matter (default true). */
  tableOfContents?: boolean;
  print?: { paper?: string; font?: string; fontSize?: string; lineHeight?: string };
};

export type WritingGoals = {
  /** Words the author wants to write per day. 0 or undefined disables the daily goal. */
  dailyWords?: number;
  /** ISO date (YYYY-MM-DD) by which the first draft should be finished. */
  deadline?: string;
};

export type CoherenceIssue = {
  id: string;
  severity: "high" | "medium" | "low";
  category: "character" | "timeline" | "plot" | "world" | "continuity" | "style";
  title: string;
  /** What contradicts what, in plain language. */
  explanation: string;
  /** Scenes involved in the contradiction. */
  sceneIds: string[];
  /** Short verbatim quotes that evidence the problem (best effort). */
  evidence?: string[];
  /** A concrete way to resolve it. */
  suggestion: string;
  status: "open" | "resolved" | "ignored";
  /** Evidence side by side: verified quotes, each from a scene (or from the bible when sceneId is absent). */
  quotes?: Array<{ sceneId?: string; quote: string }>;
  /** Stable key (category, scenes, evidence) used to keep resolved / ignored states across checks. */
  signature?: string;
};

export type CoherenceReport = {
  checkedAt: string;
  issues: CoherenceIssue[];
  /** Number of written scenes that were compared. */
  sceneCount?: number;
};

/**
 * How the AI must write, so that its text stays close to the author's own hand.
 * Each "avoid" rule is both given to the AI and enforced on everything it returns.
 */
export type WritingRules = {
  /** No em dash or en dash (— –): typical of machine-written prose. Dialogue lines then open with a hyphen. */
  avoidEmDash?: boolean;
  /** No asterisks (* or **) for emphasis. */
  avoidAsterisk?: boolean;
  /** Three plain dots instead of the single ellipsis character (…). */
  avoidEllipsisChar?: boolean;
  /** No semicolons (;): replaced by a comma when the AI uses one anyway. */
  avoidSemicolon?: boolean;
  /** Free-form instructions: words, expressions or habits to avoid ("pas de « soudain »", "pas de listes de trois adjectifs"…). */
  instructions?: string;
};

export type BookProject = BookDraft & {
  /** The author's original free-form idea, kept separate from AI-polished pitch/synopsis. */
  originalIdea?: string;
  /** Optional direction the author entered on the first creation screen. */
  creationInstruction?: string;
  id: string;
  createdAt: string;
  updatedAt: string;
  mode: CreationMode;
  wordCount: number;
  status: "idea" | "planning" | "writing" | "editing" | "finished";
  manuscript: string;
  /** Author comments anchored to the free-manuscript document. */
  manuscriptAnnotations?: SceneAnnotation[];
  chapters: Chapter[];
  characters: Character[];
  locations: Location[];
  plotThreads: PlotThread[];
  timelineEvents: TimelineEvent[];
  /** Reversible applications made by the editorial correction workspace. */
  editorialHistory?: EditorialHistoryEntry[];
  /** Book production settings (metadata, cover, front/back matter, layout). */
  publication?: PublicationSettings;
  goals?: WritingGoals;
  /** Total manuscript word count at the end of each day the author worked (key: YYYY-MM-DD, local time). */
  writingLog?: Record<string, number>;
  /** How the AI must write (characters and habits to avoid). Edited in the Brief, section "La voix". */
  writingRules?: WritingRules;
  /** Last narrative-consistency report. */
  coherence?: CoherenceReport;
  /** Last whole-book analysis of the Révision screen (Roman tab). */
  bookReview?: BookReview;
};

export const EMPTY_DRAFT: BookDraft = {
  title: "",
  subtitle: "",
  pitch: "",
  synopsis: "",
  genre: "",
  subgenre: "",
  themes: "",
  tone: "",
  pointOfView: "",
  tense: "",
  setting: "",
  era: "",
  targetAudience: "",
  protagonistName: "",
  protagonistAge: "",
  protagonistProfession: "",
  centralConflict: "",
  ending: "",
  styleNotes: "",
  targetWords: "80000",
  targetChapters: "30",
  storyLanguage: "Français",
};

export const FIELD_LABELS: Record<keyof BookDraft, string> = {
  title: "Title",
  subtitle: "Subtitle",
  pitch: "Story pitch",
  synopsis: "Synopsis",
  genre: "Genre",
  subgenre: "Subgenre",
  themes: "Themes",
  tone: "Tone and atmosphere",
  pointOfView: "Point of view",
  tense: "Narrative tense",
  setting: "Main setting",
  era: "Period",
  targetAudience: "Target audience",
  protagonistName: "Protagonist name",
  protagonistAge: "Protagonist age",
  protagonistProfession: "Protagonist profession",
  centralConflict: "Central conflict",
  ending: "Ending direction",
  styleNotes: "Literary style notes",
  targetWords: "Target word count",
  targetChapters: "Target chapter count",
  storyLanguage: "Book language",
};
