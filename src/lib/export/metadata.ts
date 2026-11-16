/** Small metadata helpers: ISBN, sort names, file names. */

function isbn10CheckDigit(nine: string): string {
  const sum = nine.split("").reduce((total, digit, index) => total + Number(digit) * (10 - index), 0);
  const check = (11 - (sum % 11)) % 11;
  return check === 10 ? "X" : String(check);
}

function isbn13CheckDigit(twelve: string): string {
  const sum = twelve.split("").reduce((total, digit, index) => total + Number(digit) * (index % 2 ? 3 : 1), 0);
  return String((10 - (sum % 10)) % 10);
}

export type IsbnCheck = { valid: boolean; isbn13: string; reason?: "length" | "checksum" | "prefix" };

/** Validates an ISBN-10 or ISBN-13 typed with or without hyphens/spaces. */
export function checkIsbn(value: string): IsbnCheck {
  const raw = value.replace(/^isbn(?:-1[03])?:?\s*/i, "").replace(/[\s‐-―-]/g, "").toUpperCase();
  if (/^\d{9}[\dX]$/.test(raw)) {
    if (isbn10CheckDigit(raw.slice(0, 9)) !== raw[9]) return { valid: false, isbn13: "", reason: "checksum" };
    const twelve = `978${raw.slice(0, 9)}`;
    return { valid: true, isbn13: `${twelve}${isbn13CheckDigit(twelve)}` };
  }
  if (/^\d{13}$/.test(raw)) {
    if (!/^97[89]/.test(raw)) return { valid: false, isbn13: "", reason: "prefix" };
    if (isbn13CheckDigit(raw.slice(0, 12)) !== raw[12]) return { valid: false, isbn13: "", reason: "checksum" };
    return { valid: true, isbn13: raw };
  }
  return { valid: false, isbn13: "", reason: "length" };
}

/** ISBN-13 digits, or "" when absent or invalid. */
export function normalizeIsbn(value: string): string {
  if (!value.trim()) return "";
  const result = checkIsbn(value);
  return result.valid ? result.isbn13 : "";
}

/** Keeps the author's hyphenation when it typed a valid ISBN-13 with hyphens; otherwise prints the digits. */
export function isbnDisplay(typed: string, isbn13: string): string {
  const clean = typed.trim().replace(/^isbn(?:-1[03])?:?\s*/i, "");
  return clean.replace(/[^\d]/g, "") === isbn13 && /[-\s]/.test(clean) ? clean.replace(/\s+/g, "-") : isbn13;
}

const PARTICLES = new Set(["de", "du", "des", "d’", "d'", "van", "von", "der", "den", "di", "da", "del", "della", "dos", "das", "le", "la", "ter", "ten", "zu", "af", "bin", "ibn", "al", "el"]);

/**
 * Sort form of a person's name for `file-as`: "Jeanne Martin" → "Martin, Jeanne",
 * "Jean de La Fontaine" → "La Fontaine, Jean de". Single names are returned unchanged.
 */
export function fileAs(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length < 2) return name.trim();
  let start = parts.length - 1;
  for (let index = 1; index < parts.length - 1; index += 1) {
    if (PARTICLES.has(parts[index].toLowerCase())) {
      start = index;
      break;
    }
  }
  const particles: string[] = [];
  while (start < parts.length - 1 && PARTICLES.has(parts[start].toLowerCase()) && parts[start] === parts[start].toLowerCase()) {
    particles.push(parts[start]);
    start += 1;
  }
  const surname = parts.slice(start).join(" ");
  const given = [...parts.slice(0, start - particles.length), ...particles].join(" ");
  return `${surname}, ${given}`;
}

/** File name for downloads: "Le dernier signal" → "le-dernier-signal". */
export function slugify(value: string, fallback = "livre"): string {
  return value
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[’'"]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80) || fallback;
}
