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
  for (const entry of originalCharacter?.nameHistory || []) {
    addAlias(entry.fullName, newFullName);
    addAlias(entry.firstName, normalizedFirst);
    addAlias(entry.lastName, normalizedLast);
  }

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

function replaceNamesInCharacterDetails(character: Character, aliases: Array<[string, string]>): Character {
  const next = { ...character };
  for (const [key, value] of Object.entries(next)) {
    if (
      key === "id" || key === "name" || key === "firstName"
      || key === "lastName" || key === "nameHistory"
      || typeof value !== "string"
    ) continue;
    let updated = value;
    for (const [oldValue, newValue] of aliases) {
      updated = replaceWholeName(updated, oldValue, newValue);
    }
    (next as unknown as Record<string, unknown>)[key] = updated;
  }
  return next;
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
    if (isCharacterRecord && (property === "name" || property === "firstName" || property === "lastName" || property === "nameHistory")) {
      result[property] = child;
      continue;
    }
    const rewritten = replaceNamesInContent(child, aliases, property);
    result[property] = rewritten.value;
    changed += rewritten.changed;
  }
  return { value: result as T, changed };
}

function addNameAlias(aliases: Array<[string, string]>, oldValue: string, newValue: string) {
  const oldName = oldValue.trim().replace(/\s+/g, " ");
  const newName = newValue.trim().replace(/\s+/g, " ");
  if (oldName && newName && oldName !== newName && !aliases.some(([old]) => old === oldName)) {
    aliases.push([oldName, newName]);
  }
}

function nameHistoryEntry(firstName: string, lastName: string): { firstName: string; lastName: string; fullName: string } | null {
  const first = firstName.trim();
  const last = lastName.trim();
  const fullName = [first, last].filter(Boolean).join(" ");
  return fullName ? { firstName: first, lastName: last, fullName } : null;
}

function isProtagonistCharacter(project: BookProject, character: Character, knownNames: string[]): boolean {
  const role = String(character.role || "")
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();
  if (/protagonist|personnage principal|heroine|heros|main character/.test(role)) return true;

  const protagonistName = String(project.protagonistName || "").trim().replace(/\s+/g, " ").toLocaleLowerCase();
  return Boolean(protagonistName && knownNames.some((name) => name.toLocaleLowerCase() === protagonistName));
}

/**
 * Synchronize a character rename through the project.
 *
 * In addition to the currently displayed name, this keeps a small history of
 * previous names. That matters when an older application version changed only
 * the character card: the structured protagonist name can still contain the
 * original name even though the card has already moved on.
 */
export function synchronizeCharacterRename(
  project: BookProject,
  previous: Character | undefined,
  updatedCharacter: Character,
): { project: BookProject; changedReferences: number } {
  const initial = normalizeCharacterForEditing(updatedCharacter);
  // Reapply the rename against the immutable saved version at commit time.
  // This updates the character's own descriptive fields even if the live form
  // did not propagate every replacement while the author was typing.
  const normalized = previous
    ? withUpdatedCharacterName(initial, initial.firstName || "", initial.lastName || "", previous)
    : initial;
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
  const aliases: Array<[string, string]> = [];
  const knownNames = [
    getCharacterFullName(previous),
    String(previous.name || "").trim().replace(/\s+/g, " "),
    before.firstName,
    ...(previous.nameHistory || []).flatMap((entry) => [entry.fullName, entry.firstName]),
  ].filter(Boolean);

  // Current name and every known earlier name are valid references.
  for (const entry of previous.nameHistory || []) {
    addNameAlias(aliases, entry.fullName, newFullName);
    addNameAlias(aliases, entry.firstName, after.firstName);
    if (entry.lastName && after.lastName) addNameAlias(aliases, entry.lastName, after.lastName);
  }
  for (const oldFullName of [...new Set([
    getCharacterFullName(previous),
    String(previous.name || "").trim().replace(/\s+/g, " "),
  ].filter(Boolean))]) {
    addNameAlias(aliases, oldFullName, newFullName);
  }
  if (before.firstName && after.firstName) addNameAlias(aliases, before.firstName, after.firstName);
  if (before.lastName && after.lastName) addNameAlias(aliases, before.lastName, after.lastName);

  const protagonistName = String(project.protagonistName || "").trim().replace(/\s+/g, " ");
  const isProtagonist = isProtagonistCharacter(project, previous, knownNames);
  let history = [...(previous.nameHistory || [])];
  const oldCharacterEntry = nameHistoryEntry(before.firstName, before.lastName);
  if (oldCharacterEntry) history.push(oldCharacterEntry);

  // Recover the former protagonist name from project metadata when a previous
  // rename changed the card but failed to update any of the story text.
  if (isProtagonist && protagonistName) {
    const protagonistParts = protagonistName.split(" ");
    const legacyEntry = nameHistoryEntry(protagonistParts[0] || "", protagonistParts.slice(1).join(" "));
    if (legacyEntry && !knownNames.some((name) => name.toLocaleLowerCase() === legacyEntry.fullName.toLocaleLowerCase())) {
      addNameAlias(aliases, legacyEntry.fullName, newFullName);
      addNameAlias(aliases, legacyEntry.firstName, after.firstName);
      if (legacyEntry.lastName && after.lastName) addNameAlias(aliases, legacyEntry.lastName, after.lastName);
      history.push(legacyEntry);
    }
  }

  const uniqueHistory = [...new Map(
    history
      .filter((entry) => entry.fullName && entry.fullName !== newFullName)
      .map((entry) => [entry.fullName.toLocaleLowerCase(), entry]),
  ).values()].slice(-20);

  const rewritten = replaceNamesInContent(project, aliases);
  const next = rewritten.value as BookProject;
  const characters = [...(next.characters || [])];
  const index = characters.findIndex((item) => item.id === normalized.id);
  const synchronizedCharacter = replaceNamesInCharacterDetails(normalized, aliases);
  const savedCharacter: Character = { ...synchronizedCharacter, nameHistory: uniqueHistory };
  if (index >= 0) characters[index] = savedCharacter;
  else characters.push(savedCharacter);

  return {
    project: { ...next, characters, updatedAt: new Date().toISOString() },
    changedReferences: rewritten.changed,
  };
}
