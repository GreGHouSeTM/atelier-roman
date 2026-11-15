import type { BookProject, Chapter, Character, Scene } from "@/lib/types";
import { FREE_DRAFT_ID, findScene } from "@/lib/text";

/**
 * The novel's memory, as given to the AI.
 *
 * Every AI feature should describe the book through `buildNovelContext` instead of serializing the project
 * by hand: the model then always receives the same reliable, up-to-date picture —
 * the bible (brief, characters, world), the plan, and what the written scenes actually establish
 * (scene.memory digests, refreshed automatically when the text changes).
 */

export type NovelContextOptions = {
  /** Scene the author is working on (or FREE_DRAFT_ID). Its neighbours get more detail. */
  focusSceneId?: string | null;
  /** Include the full text of the focus scene. Default true. */
  includeFocusText?: boolean;
  /** Approximate size limit of the whole context, in characters. Default 60 000 (~15 000 tokens). */
  maxChars?: number;
  /** Leave out the bible (characters, world…) when the caller already provides it. */
  skipBible?: boolean;
};

function clip(value: string | undefined | null, max: number): string {
  const text = (value || "").replace(/\s+/g, " ").trim();
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
}

function line(label: string, value: string | undefined | null, max = 600): string {
  const text = clip(value, max);
  return text ? `- ${label}: ${text}\n` : "";
}

/** One paragraph with the invariants every generated sentence must respect. */
export function bookRules(project: Partial<BookProject>): string {
  const rules = [
    `Language of the novel: ${project.storyLanguage || "Français"}.`,
    project.pointOfView ? `Point of view: ${clip(project.pointOfView, 200)}.` : "",
    project.tense ? `Narrative tense: ${clip(project.tense, 200)}.` : "",
    project.tone ? `Tone: ${clip(project.tone, 300)}.` : "",
    project.styleNotes ? `Author's style notes: ${clip(project.styleNotes, 900)}` : "",
  ];
  return rules.filter(Boolean).join(" ");
}

export function briefSection(project: Partial<BookProject>): string {
  let out = "## BOOK\n";
  out += line("Title", project.title, 200);
  out += line("Subtitle", project.subtitle, 200);
  out += line("Genre", [project.genre, project.subgenre].filter(Boolean).join(" / "), 200);
  out += line("Language", project.storyLanguage, 60);
  out += line("Point of view", project.pointOfView, 200);
  out += line("Narrative tense", project.tense, 200);
  out += line("Tone and atmosphere", project.tone, 400);
  out += line("Themes", project.themes, 400);
  out += line("Setting", project.setting, 500);
  out += line("Period", project.era, 200);
  out += line("Audience", project.targetAudience, 200);
  out += line("Central conflict", project.centralConflict, 800);
  out += line("Intended ending", project.ending, 800);
  out += line("Style notes from the author", project.styleNotes, 1200);
  const synopsis = clip(project.synopsis, 6000) || clip(project.pitch, 1500) || clip(project.originalIdea, 2500);
  if (synopsis) out += `\n## SYNOPSIS\n${synopsis}\n`;
  return out;
}

export function characterLine(character: Partial<Character>, detail: "full" | "short" = "full"): string {
  const head = [character.name, character.role].filter(Boolean).join(" — ");
  const identity = [character.age && `${clip(character.age, 30)}`, character.gender && clip(character.gender, 30), character.profession && clip(character.profession, 80)].filter(Boolean).join(", ");
  if (detail === "short") return `- ${head}${identity ? ` (${identity})` : ""}${character.personality ? `. ${clip(character.personality, 160)}` : ""}\n`;
  const parts = [
    character.appearance && `Appearance: ${clip(character.appearance, 260)}`,
    character.personality && `Personality: ${clip(character.personality, 320)}`,
    character.motivation && `Wants: ${clip(character.motivation, 240)}`,
    character.fear && `Fears: ${clip(character.fear, 160)}`,
    character.flaw && `Flaw: ${clip(character.flaw, 160)}`,
    character.secret && `Secret: ${clip(character.secret, 240)}`,
    character.arc && `Arc: ${clip(character.arc, 280)}`,
    character.voice && `Voice: ${clip(character.voice, 240)}`,
    character.notes && `Notes: ${clip(character.notes, 240)}`,
  ].filter(Boolean);
  return `- ${head}${identity ? ` (${identity})` : ""}${parts.length ? `. ${parts.join(" · ")}` : ""}\n`;
}

export function bibleSection(project: Partial<BookProject>, detail: "full" | "short" = "full"): string {
  let out = "";
  const characters = project.characters || [];
  if (characters.length) {
    out += "\n## CHARACTERS\n";
    for (const character of characters) out += characterLine(character, detail);
  }
  const locations = project.locations || [];
  if (locations.length) {
    out += "\n## WORLD AND PLACES\n";
    for (const location of locations) {
      const parts = [
        location.type && clip(location.type, 60),
        location.description && clip(location.description, detail === "full" ? 320 : 140),
        detail === "full" && location.atmosphere && `Atmosphere: ${clip(location.atmosphere, 200)}`,
        detail === "full" && location.rules && `Rules: ${clip(location.rules, 300)}`,
        detail === "full" && location.history && `History: ${clip(location.history, 200)}`,
      ].filter(Boolean);
      out += `- ${location.name}${parts.length ? `: ${parts.join(" · ")}` : ""}\n`;
    }
  }
  const threads = project.plotThreads || [];
  if (threads.length) {
    out += "\n## PLOT THREADS\n";
    for (const thread of threads) {
      out += `- ${thread.title} [${thread.status}]: ${clip(thread.description, 260)}${thread.targetResolution ? ` → ${clip(thread.targetResolution, 160)}` : ""}\n`;
    }
  }
  const events = project.timelineEvents || [];
  if (events.length) {
    out += "\n## TIMELINE\n";
    for (const event of events) out += `- ${[event.date, event.label].filter(Boolean).join(" — ")}${event.description ? `: ${clip(event.description, 200)}` : ""}\n`;
  }
  return out;
}

function sceneDigest(scene: Scene, level: 0 | 1 | 2): string {
  const written = Boolean(scene.text?.trim());
  const summary = written ? scene.memory?.summary || scene.summary : scene.summary;
  let out = `  - ${written ? "[written]" : "[planned]"} ${scene.title || "Scene"}: ${clip(summary, level === 0 ? 700 : 300) || "(no summary)"}\n`;
  if (level === 0 && written && scene.memory?.facts?.length) {
    out += `    Facts: ${scene.memory.facts.slice(0, 8).map((fact) => clip(fact, 180)).join(" | ")}\n`;
  }
  return out;
}

function chapterDigest(chapter: Chapter, level: 0 | 1 | 2): string {
  let out = `- Chapter ${chapter.number} — ${chapter.title || ""}: ${clip(chapter.summary, level === 2 ? 260 : 420)}${chapter.turningPoint && level < 2 ? ` Turning point: ${clip(chapter.turningPoint, 220)}` : ""}\n`;
  if (level < 2) for (const scene of chapter.scenes || []) out += sceneDigest(scene, level);
  return out;
}

/**
 * The story chapter by chapter. Detail decreases with distance from the focus chapter
 * until the section fits in `budget` characters.
 */
export function storySection(project: Partial<BookProject>, focusChapterId: string | undefined, budget: number): string {
  const chapters = project.chapters || [];
  if (!chapters.length) return "";
  const focusIndex = Math.max(0, chapters.findIndex((chapter) => chapter.id === focusChapterId));
  for (const nearRadius of [chapters.length, 6, 3, 1, 0]) {
    for (const farLevel of [0, 1, 2] as const) {
      if (nearRadius === chapters.length && farLevel > 0) continue;
      let out = "\n## THE STORY, CHAPTER BY CHAPTER ([written] = what the manuscript actually says, [planned] = outline only)\n";
      chapters.forEach((chapter, index) => {
        const near = Math.abs(index - focusIndex) <= nearRadius;
        out += chapterDigest(chapter, near ? 0 : farLevel);
      });
      if (out.length <= budget) return out;
    }
  }
  let out = "\n## THE STORY (chapter summaries)\n";
  for (const chapter of chapters) out += `- ${chapter.number}. ${chapter.title}: ${clip(chapter.summary, 160)}\n`;
  return out.slice(0, budget);
}

/** End of the previous written scene and start of the next one, for seamless transitions. */
export function neighbourText(project: Partial<BookProject>, sceneId: string): { before: string; after: string } {
  const scenes = (project.chapters || []).flatMap((chapter) => chapter.scenes || []);
  const index = scenes.findIndex((scene) => scene.id === sceneId);
  if (index < 0) return { before: "", after: "" };
  const previous = scenes.slice(0, index).reverse().find((scene) => scene.text?.trim());
  const next = scenes.slice(index + 1).find((scene) => scene.text?.trim());
  return { before: previous ? previous.text.trim().slice(-1800) : "", after: next ? next.text.trim().slice(0, 700) : "" };
}

export function buildNovelContext(project: Partial<BookProject>, options: NovelContextOptions = {}): string {
  const maxChars = options.maxChars ?? 60_000;
  const focusId = options.focusSceneId || null;
  const focus = focusId && focusId !== FREE_DRAFT_ID ? findScene({ chapters: project.chapters || [] }, focusId) : null;

  let focusBlock = "";
  if (options.includeFocusText !== false) {
    if (focus) {
      const { before, after } = neighbourText(project, focus.scene.id);
      focusBlock += `\n## CURRENT SCENE (the author is working here)\nChapter ${focus.chapter.number} — ${focus.chapter.title} › ${focus.scene.title}\n`;
      focusBlock += line("Planned summary", focus.scene.summary, 700);
      focusBlock += line("Scene objective", focus.scene.objective, 400);
      if (before) focusBlock += `\n### End of the previous written scene\n…${before}\n`;
      focusBlock += `\n### Full text of the current scene\n<<<SCENE\n${(focus.scene.text || "").slice(0, 48_000) || "(empty — nothing written yet)"}\nSCENE>>>\n`;
      if (after) focusBlock += `\n### Beginning of the next written scene\n${after}…\n`;
    } else if (focusId === FREE_DRAFT_ID) {
      focusBlock += `\n## CURRENT DOCUMENT: free draft (not attached to a chapter)\n<<<SCENE\n${(project.manuscript || "").slice(-48_000) || "(empty)"}\nSCENE>>>\n`;
    }
  }

  const brief = briefSection(project);
  let bible = options.skipBible ? "" : bibleSection(project, "full");
  let remaining = maxChars - brief.length - focusBlock.length;
  if (bible.length > remaining * 0.5) bible = bibleSection(project, "short");
  if (bible.length > remaining * 0.6) bible = bible.slice(0, Math.max(0, Math.floor(remaining * 0.6)));
  remaining -= bible.length;
  const story = storySection(project, focus?.chapter.id, Math.max(1500, remaining));

  return `${brief}${bible}${story}${focusBlock}`.trim();
}
