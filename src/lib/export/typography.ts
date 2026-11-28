/**
 * Typographic polish applied to the author's text at export time (never to the manuscript itself).
 *
 * Language-aware: French spacing and « guillemets », English “curly quotes”, Russian «ёлочки»…
 * The function is idempotent: running it on its own output changes nothing, so polished text,
 * text typed with a French keyboard and imported text all converge to the same result.
 */

export const NBSP = "\u00A0";
/** Narrow no-break space (espace fine insécable), used before ; ! ? in French. */
export const NNBSP = "\u202F";

type QuoteStyle = { open: string; close: string; innerSpace: string };

function quoteStyle(lang: string): QuoteStyle {
  const base = lang.toLowerCase().split("-")[0];
  if (base === "fr") return { open: "«", close: "»", innerSpace: NBSP };
  if (["ru", "uk", "be", "es", "it", "ca", "el", "no", "pt-pt"].includes(base)) return { open: "«", close: "»", innerSpace: "" };
  if (["de", "cs", "sk", "da", "is", "lt", "et", "sl", "hr", "sr", "bg"].includes(base)) return { open: "„", close: "“", innerSpace: "" };
  if (["pl", "ro", "hu", "nl"].includes(base)) return { open: "„", close: "”", innerSpace: "" };
  if (base === "sv" || base === "fi") return { open: "”", close: "”", innerSpace: "" };
  return { open: "“", close: "”", innerSpace: "" };
}

const SPACES = "[ \\u00A0\\u202F\\t]";
/** Emphasis markers are transparent when looking at a quote's neighbours. */
const MARKERS = new Set(["*", "_"]);

function neighbour(text: string, index: number, step: -1 | 1): string {
  let cursor = index + step;
  while (cursor >= 0 && cursor < text.length && MARKERS.has(text[cursor])) cursor += step;
  return cursor >= 0 && cursor < text.length ? text[cursor] : "";
}

const isSpace = (char: string) => char === "" || /\s/.test(char);
const isWordChar = (char: string) => /[\p{L}\p{N}]/u.test(char);
const OPENING_CONTEXT = /[([{«„“‘—–\-/]/;
const CLOSING_PUNCTUATION = /[.,;:!?…)\]}»”’]/;

function convertDoubleQuotes(text: string, style: QuoteStyle): string {
  if (!text.includes('"')) return text;
  let out = "";
  let open = false;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (char !== '"') {
      out += char;
      continue;
    }
    const before = neighbour(text, index, -1);
    const after = neighbour(text, index, 1);
    let opening: boolean;
    // A quote standing alone between spaces is ambiguous: alternate.
    if (isSpace(before) && isSpace(after)) opening = !open;
    else opening = isSpace(before) || OPENING_CONTEXT.test(before);
    out += opening ? style.open : style.close;
    open = opening;
  }
  return out;
}

function convertApostrophes(text: string, lang: string): string {
  if (!text.includes("'")) return text;
  const english = lang.toLowerCase().startsWith("en");
  let out = "";
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (char !== "'") {
      out += char;
      continue;
    }
    const before = neighbour(text, index, -1);
    const after = neighbour(text, index, 1);
    if (isWordChar(before) || CLOSING_PUNCTUATION.test(before)) out += "’";
    else if (english && !isSpace(after) && (isSpace(before) || OPENING_CONTEXT.test(before))) out += "‘";
    else out += "’";
  }
  return out;
}

function frenchSpacing(text: string): string {
  return text
    // Guillemets: a no-break space inside, whatever the author typed.
    .replace(new RegExp(`«${SPACES}*`, "g"), `«${NBSP}`)
    .replace(new RegExp(`${SPACES}*»`, "g"), `${NBSP}»`)
    // Narrow no-break space before ; ! ? (only the first of a run like ?!), not inside URLs.
    .replace(new RegExp(`([^\\s;!?(\\[«/=&])${SPACES}*([;!?])(?=$|[\\s»"”’)\\]…;!?:.,—–*_-])`, "g"), `$1${NNBSP}$2`)
    // No-break space before a colon followed by a space (not 10:30, not http://).
    .replace(new RegExp(`([^\\s:(\\[«/])${SPACES}*:(?=$|\\s|[*_]|»)`, "g"), `$1${NBSP}:`);
}

function tightGuillemets(text: string): string {
  return text.replace(new RegExp(`«${SPACES}+`, "g"), "«").replace(new RegExp(`${SPACES}+»`, "g"), "»");
}

/**
 * Polishes one paragraph (or any run of text; line breaks are kept).
 * `lang` is the BCP 47 code of the book ("fr", "en", "ru"…).
 */
export type TypographyOptions = {
  /** Turn hyphens into em dashes (dialogue, incises). Off when the author avoids em dashes. Default true. */
  dashes?: boolean;
  /** Turn "..." into the ellipsis character. Off when the author avoids it. Default true. */
  ellipsis?: boolean;
};

export function smartTypography(input: string, lang: string, options: TypographyOptions = {}): string {
  if (!input) return input;
  const base = lang.toLowerCase().split("-")[0];
  const style = quoteStyle(lang);
  let text = input;

  // Ellipsis.
  if (options.ellipsis !== false) text = text.replace(/\.{3,}/g, "…");
  if (options.dashes !== false) {
    // Dialogue: a line opening with a hyphen or en dash becomes an em dash.
    text = text.replace(/(^|\n)([ \t]*)[-–][ \t]+/g, "$1$2— ");
    // Double hyphen, and a hyphen standing alone between spaces, become an em dash.
    text = text.replace(/-{2,3}/g, "—");
    text = text.replace(/(\S)[ \t]+-[ \t]+(?=\S)/g, "$1 — ");
  }

  text = convertApostrophes(text, base);
  text = convertDoubleQuotes(text, style);

  if (base === "fr") text = frenchSpacing(text);
  else if (style.open === "«") text = tightGuillemets(text);

  // Collapse runs of spaces; a regular space next to a no-break space is redundant.
  text = text
    .replace(/ {2,}/g, " ")
    .replace(/ ?([\u00A0\u202F]) ?/g, "$1")
    .replace(/([\u00A0\u202F])[\u00A0\u202F]+/g, "$1");
  return text;
}
