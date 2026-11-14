import type { BookProject, Character } from "@/lib/types";

export type CharacterNameParts = {
  firstName: string;
  lastName: string;
};

/** Read split names when present, while recovering incomplete legacy name data. */
export function getCharacterNameParts(character: Partial<Character>): CharacterNameParts {
  const fullName = String(character.name || "").trim().replace(/\s+/g, " ");
  const legacyParts = fullName.split(" ").filter(Boolean);
  const legacyFirstName = legacyParts.shift() || "";
  const legacyLastName = legacyParts.join(" ");
  const firstName = String(character.firstName || "").trim();
  const lastName = String(character.lastName || "").trim();

  // Some projects were saved during the transition to split name fields:
  // one split field may exist while the other is still only in the combined name.
  // Prefer explicit values, then recover the missing part from the legacy name.
  if (firstName || lastName) {
    return {
      firstName: firstName || (lastName ? legacyFirstName : ""),
      lastName: lastName || (firstName && legacyLastName ? legacyLastName : ""),
    };
  }

  return { firstName: legacyFirstName, lastName: legacyLastName };
}

export function getCharacterFullName(character: Partial<Character>): string {
  const { firstName, lastName } = getCharacterNameParts(character);
  return [firstName, lastName].filter(Boolean).join(" ").trim();
}

export function normalizeCharacterForEditing(character: Character): Character {
  const parts = getCharacterNameParts(character);
  return { ...character, ...parts, name: [parts.firstName, parts.lastName].filter(Boolean).join(" ").trim() };
}

export function withUpdatedCharacterName(
  character: Character,
  firstName: string,
  lastName: string,
  originalCharacter?: Character,
): Character {
  const currentParts = getCharacterNameParts(character);
  const originalParts = getCharacterNameParts(originalCharacter || character);
  const normalizedFirst = firstName.trim();
  const normalizedLast = lastName.trim();
  const newFullName = [normalizedFirst, normalizedLast].filter(Boolean).join(" ");
  const aliases: Array<[string, string]> = [];
  const addAlias = (oldValue: string, newValue: string) => {
    if (oldValue && newValue && oldValue !== newValue && !aliases.some(([old]) => old === oldValue)) {
      aliases.push([oldValue, newValue]);
    }
  };

  // Use both the immutable name at the start of editing and the immediately
  // previous value. This keeps references synchronized even while the author
  // clears a name and types its replacement one character at a time.
  const previousFullName = currentParts.firstName && currentParts.lastName
    ? [currentParts.firstName, currentParts.lastName].join(" ")
    : "";
  const originalFullName = originalParts.firstName && originalParts.lastName
    ? [originalParts.firstName, originalParts.lastName].join(" ")
    : "";
  addAlias(originalFullName, newFullName);
  addAlias(previousFullName, newFullName);
  if (originalFullName) {
    addAlias(String(originalCharacter?.name || "").trim().replace(/\s+/g, " "), newFullName);
  }
  if (previousFullName) {
    addAlias(String(character.name || "").trim().replace(/\s+/g, " "), newFullName);
  }
  addAlias(originalParts.firstName, normalizedFirst);
  addAlias(currentParts.firstName, normalizedFirst);
  addAlias(originalParts.lastName, normalizedLast);
  addAlias(currentParts.lastName, normalizedLast);

  const next: Character = {
    ...character,
    firstName: normalizedFirst,
    lastName: normalizedLast,
    name: newFullName,
  };

  for (const [key, value] of Object.entries(next)) {
    if (key === "id" || key === "name" || key === "firstName" || key === "lastName" || typeof value !== "string") continue;
    let updatedValue = value;
    for (const [oldValue, newValue] of aliases) updatedValue = replaceWholeName(updatedValue, oldValue, newValue);
    (next as unknown as Record<string, unknown>)[key] = updatedValue;
  }

  return next;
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
  const newFullName = getCharacterFullName(normalized);
  const oldFullNames = [...new Set([
    getCharacterFullName(previous),
    String(previous.name || "").trim().replace(/\s+/g, " "),
  ].filter(Boolean))];
  const aliases: Array<[string, string]> = [];
  for (const oldFullName of oldFullNames) {
    if (newFullName && oldFullName !== newFullName) aliases.push([oldFullName, newFullName]);
  }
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