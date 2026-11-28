import { promises as fs } from "node:fs";
import path from "node:path";

/**
 * Safe editing of the local configuration file (.env.local) from the Settings screen.
 *
 * - Only a fixed set of variables can be written (see EDITABLE_KEYS).
 * - Unrelated lines, comments, blank lines and the file's line endings are preserved.
 * - A missing file is created from .env.example so that its explanations stay with the author.
 * - The file is written atomically (temporary file + rename) so a crash never leaves it half written.
 *
 * ATELIER_ENV_FILE overrides the path (used by the end-to-end tests so they never touch a real .env.local).
 */

export const EDITABLE_KEYS = ["GEMINI_API_KEY", "GROQ_API_KEY", "MISTRAL_API_KEY", "OPENROUTER_API_KEY", "NVIDIA_NIM_API_KEY", "GEMINI_MODEL", "GROQ_MODEL", "MISTRAL_MODEL", "OPENROUTER_MODEL", "NVIDIA_NIM_MODEL", "AI_PROVIDER", "AI_BUDGET"] as const;
export type EditableKey = (typeof EDITABLE_KEYS)[number];

/** `undefined` leaves the variable alone, `null` removes it, a string sets it. */
export type EnvChanges = Partial<Record<EditableKey, string | null>>;

export function envFilePath(): string {
  const override = process.env.ATELIER_ENV_FILE?.trim();
  if (override) return path.resolve(/*turbopackIgnore: true*/ override);
  return path.join(process.cwd(), ".env.local");
}

export function envFileOverridden(): boolean {
  return Boolean(process.env.ATELIER_ENV_FILE?.trim());
}

/** Values are written unquoted, so anything that dotenv would interpret is refused. */
export function isSafeEnvValue(value: string): boolean {
  return value.length <= 400 && /^[\x21-\x7e]*$/.test(value) && !/["'`#$\\]/.test(value);
}

const LINE = /^(\s*)(export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=/;

async function readBase(file: string): Promise<string> {
  try {
    return await fs.readFile(/*turbopackIgnore: true*/ file, "utf8");
  } catch {
    try {
      return await fs.readFile(path.join(process.cwd(), ".env.example"), "utf8");
    } catch {
      return "";
    }
  }
}

/** Pure function: applies the changes to the text of an env file. Exported for clarity and reuse. */
export function applyEnvChanges(source: string, changes: EnvChanges): string {
  const eol = source.includes("\r\n") ? "\r\n" : "\n";
  const hadFinalNewline = source === "" || /\r?\n$/.test(source);
  const lines = source === "" ? [] : source.replace(/\r?\n$/, "").split(/\r?\n/);
  const pending = new Map<string, string | null>();
  for (const key of EDITABLE_KEYS) {
    if (changes[key] !== undefined) pending.set(key, changes[key] as string | null);
  }
  const written = new Set<string>();
  const result: string[] = [];

  for (const line of lines) {
    const match = LINE.exec(line);
    const key = match?.[3];
    if (!key || !pending.has(key)) {
      result.push(line);
      continue;
    }
    const value = pending.get(key);
    // Later duplicates of a key we manage are dropped so only one definition remains.
    if (written.has(key)) continue;
    written.add(key);
    if (value === null || value === undefined) {
      // Keep the variable listed but empty: the file stays self-explanatory.
      result.push(`${key}=`);
    } else {
      result.push(`${key}=${value}`);
    }
  }

  for (const [key, value] of pending) {
    if (written.has(key) || value === null) continue;
    result.push(`${key}=${value}`);
  }

  return result.join(eol) + (hadFinalNewline || result.length ? eol : "");
}

/** Reads the variables of the env file (simple KEY=VALUE parsing, comments ignored). */
export async function readEnvFile(): Promise<Record<string, string>> {
  const values: Record<string, string> = {};
  let text = "";
  try {
    text = await fs.readFile(/*turbopackIgnore: true*/ envFilePath(), "utf8");
  } catch {
    return values;
  }
  for (const line of text.split(/\r?\n/)) {
    const match = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(line);
    if (!match) continue;
    values[match[1]] = match[2].trim().replace(/^(["'])(.*)\1$/, "$2");
  }
  return values;
}

async function writeAtomic(file: string, content: string) {
  await fs.mkdir(/*turbopackIgnore: true*/ path.dirname(file), { recursive: true });
  const temporary = `${file}.${process.pid}.${Date.now()}.tmp`;
  await fs.writeFile(/*turbopackIgnore: true*/ temporary, content, { encoding: "utf8", mode: 0o600 });
  try {
    await fs.rename(/*turbopackIgnore: true*/ temporary, file);
  } catch (error) {
    // Windows refuses to rename over a file another program holds open: fall back to a plain overwrite.
    const code = (error as NodeJS.ErrnoException).code;
    if (code !== "EPERM" && code !== "EBUSY" && code !== "EACCES") throw error;
    await fs.copyFile(/*turbopackIgnore: true*/ temporary, file);
    await fs.rm(/*turbopackIgnore: true*/ temporary, { force: true });
  }
}

export async function updateEnvFile(changes: EnvChanges): Promise<void> {
  const file = envFilePath();
  const base = await readBase(file);
  await writeAtomic(file, applyEnvChanges(base, changes));
}
