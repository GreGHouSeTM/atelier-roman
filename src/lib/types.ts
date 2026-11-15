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
  action: "rewrite" | "restore" | "annotation";
  appliedAnnotationIds?: string[];
  /** Annotation anchor/status snapshot for the originalText version. */
  annotationState?: Array<{ id: string; start: number; end: number; status: "open" | "applied" | "orphaned" }>;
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
