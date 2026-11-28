import { getCharacterNameParts } from "@/lib/characters";
import type { BookProject, Character, Location, PlotThread, Scene, TimelineEvent } from "@/lib/types";

/** Small pure helpers shared by the Personnages and Univers screens. */

export function newId(prefix: string): string {
  return `${prefix}-${crypto.randomUUID()}`;
}

export function emptyCharacter(fields: Partial<Character> = {}): Character {
  return {
    id: newId("character"), name: "", firstName: "", lastName: "", role: "", age: "", gender: "", profession: "", appearance: "",
    personality: "", motivation: "", fear: "", flaw: "", secret: "", arc: "", voice: "", notes: "",
    ...fields,
  };
}

export function emptyLocation(fields: Partial<Location> = {}): Location {
  return { id: newId("location"), name: "", type: "", description: "", atmosphere: "", history: "", rules: "", notes: "", ...fields };
}

export function emptyThread(fields: Partial<PlotThread> = {}): PlotThread {
  return { id: newId("thread"), title: "", description: "", startChapter: null, targetResolution: "", status: "open", ...fields };
}

export function emptyEvent(fields: Partial<TimelineEvent> = {}): TimelineEvent {
  return { id: newId("event"), label: "", date: "", description: "", chapterId: null, characterIds: [], ...fields };
}

/** Up to two letters for an avatar: initials of the first and last word. */
export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (!words.length) return "";
  const first = Array.from(words[0])[0] || "";
  const last = words.length > 1 ? Array.from(words[words.length - 1])[0] || "" : "";
  return (first + last).toLocaleUpperCase();
}

/** A stable tone (0–5) derived from a name, so a character keeps the same avatar colour everywhere. */
export function toneOf(seed: string): number {
  let hash = 0;
  for (const char of seed.normalize("NFKD").toLocaleLowerCase()) hash = (hash * 31 + (char.codePointAt(0) || 0)) >>> 0;
  return hash % 6;
}

function escapeRegExp(value: string): string {
  return value.replace(/[\\^$.*+?()[\]{}|]/g, "\\$&");
}

/** Whole-word, case-insensitive pattern matching any of the given names. */
export function namePattern(names: string[]): RegExp | null {
  const unique = [...new Set(names.map((name) => name.trim()).filter((name) => name.length >= 2))].sort((a, b) => b.length - a.length);
  if (!unique.length) return null;
  return new RegExp(`(?<![\\p{L}\\p{N}])(?:${unique.map(escapeRegExp).join("|")})(?![\\p{L}\\p{N}])`, "iu");
}

export type Appearance = { scene: Scene; chapterNumber: number; chapterTitle: string };

/** Written scenes whose text mentions one of the names (cheap text search). */
export function scenesMentioning(project: Pick<BookProject, "chapters">, names: string[]): Appearance[] {
  const pattern = namePattern(names);
  if (!pattern) return [];
  const found: Appearance[] = [];
  for (const chapter of project.chapters) {
    for (const scene of chapter.scenes) {
      if (scene.text?.trim() && pattern.test(scene.text)) found.push({ scene, chapterNumber: chapter.number, chapterTitle: chapter.title });
    }
  }
  return found;
}

/** Names a character is recognised by in the text: the full name and the first name. */
export function characterSearchNames(character: Character): string[] {
  const { firstName, lastName } = getCharacterNameParts(character);
  return [[firstName, lastName].filter(Boolean).join(" "), firstName];
}

/** Moves the item at `index` by `delta` positions (returns a new array). */
export function move<T>(items: T[], index: number, delta: number): T[] {
  const target = index + delta;
  if (index < 0 || target < 0 || target >= items.length) return items;
  const next = [...items];
  const [item] = next.splice(index, 1);
  next.splice(target, 0, item);
  return next;
}
