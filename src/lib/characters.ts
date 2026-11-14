import type { BookProject, Character } from "@/lib/types";

export type CharacterNameParts = {
  firstName: string;
  lastName: string;
};

/** Read split names when present; split legacy full names for older projects. */
export function getCharacterNameParts(character: Partial<Character>): CharacterNameParts {
  const fullName = String(character.name || "").trim().replace(/\s+/g, " ");
  if ("firstName" in character || "lastName" in character) {
    return { firstName: String(character.firstName || "").trim(), lastName: String(character.lastName || "").trim() };
  }
  const parts = fullName.split(" ").filter(Boolean);
  return { firstName: parts.shift() || "", lastName: parts.join(" ") };
}

export function getCharacterFullName(character: Partial<Character>): string {
  const { firstName, lastName } = getCharacterNameParts(character);
  return [firstName, lastName].filter(Boolean).join(" ").trim();
}

export function normalizeCharacterForEditing(character: Character): Character {
  const parts = getCharacterNameParts(character);
  return { ...character, ...parts, name: [parts.firstName, parts.lastName].filter(Boolean).join(" ").trim() };
}

export function withUpdatedCharacterName(character: Character, firstName: string, lastName: string): Character {
  const normalizedFirst = firstName.trim();
  const normalizedLast = lastName.trim();
  return {
    ...character,
    firstName: normalizedFirst,
    lastName: normalizedLast,
    name: [normalizedFirst, normalizedLast].filter(Boolean).join(" "),
  };
}

function escapeRegExp(value: string): string {
  return value.split("").map((character) => "\\^$.*+?()[]{}|".includes(character) ? "\\" + character : character).join("");
}

function replaceWholeName(text: string, oldValue: string, newValue: string): string {
  if (!oldValue || oldValue === newValue) return text;
  const pattern = new RegExp("(?<![\\p{L}\\p{N}])" + escapeRegExp(oldValue) + "(?![\\p{L}\\p{N}])", "giu");
  return text.replace(pattern, newValue);
}

function replaceNamesInContent<T>(value: T, aliases: Array<[string, string]>, key = ""): { value: T; changed: number } {
  if (typeof value === "string") {
    if (key === "id" || key === "firstName" || key === "lastName") return { value, changed: 0 };
    let result: string = value;
    for (const [oldValue, newValue] of aliases) result = replaceWholeName(result, oldValue, newValue);
    return { value: result as T, changed: result === value ? 0 : 1 };
  }
  if (Array.isArray(value)) {
    let changed = 0;
    const result = value.map((item) => {
      const rewritten = replaceNamesInContent(item, aliases);
      changed += rewritten.changed;
      return rewritten.value;
    });
    return { value: result as T, changed };
  }
  if (!value || typeof value !== "object") return { value, changed: 0 };
  const source = value as Record<string, unknown>;
  const isCharacterRecord = typeof source.id === "string" && "role" in source && "appearance" in source;
  let changed = 0;
  const result: Record<string, unknown> = {};
  for (const [property, child] of Object.entries(source)) {
    if (isCharacterRecord && (property === "name" || property === "firstName" || property === "lastName")) {
      result[property] = child;
      continue;
    }
    const rewritten = replaceNamesInContent(child, aliases, property);
    result[property] = rewritten.value;
    changed += rewritten.changed;
  }
  return { value: result as T, changed };
}

/** Update textual references to a character while keeping IDs unchanged. */
export function synchronizeCharacterRename(
  project: BookProject,
  previous: Character | undefined,
  updatedCharacter: Character,
): { project: BookProject; changedReferences: number } {
  const normalized = normalizeCharacterForEditing(updatedCharacter);
  if (!previous) {
    const characters = [...(project.characters || [])];
    const index = characters.findIndex((item) => item.id === normalized.id);
    if (index >= 0) characters[index] = normalized;
    else characters.push(normalized);
    return { project: { ...project, characters }, changedReferences: 0 };
  }
  const before = getCharacterNameParts(previous);
  const after = getCharacterNameParts(normalized);
  const oldFullName = getCharacterFullName(previous);
  const newFullName = getCharacterFullName(normalized);
  const aliases: Array<[string, string]> = [];
  if (oldFullName && newFullName && oldFullName !== newFullName) aliases.push([oldFullName, newFullName]);
  if (before.firstName && after.firstName && before.firstName !== after.firstName) aliases.push([before.firstName, after.firstName]);
  if (before.lastName && after.lastName && before.lastName !== after.lastName) aliases.push([before.lastName, after.lastName]);
  const rewritten = replaceNamesInContent(project, aliases);
  const next = rewritten.value as BookProject;
  const characters = [...(next.characters || [])];
  const index = characters.findIndex((item) => item.id === normalized.id);
  if (index >= 0) characters[index] = normalized;
  else characters.push(normalized);
  return { project: { ...next, characters, updatedAt: new Date().toISOString() }, changedReferences: rewritten.changed };
}