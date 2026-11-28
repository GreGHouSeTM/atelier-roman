/**
 * French typing helpers. Called right after the author typed one character: returns the replacement
 * to apply to the text just before the caret, or null. Applied as a separate edit so that one undo
 * brings back exactly what was typed (like autocorrect in a word processor).
 */

const NBSP = " ";
const NARROW_NBSP = " ";

export type TypographyFix = { start: number; end: number; insert: string };

export function frenchTypography(text: string, caret: number, typed: string, avoid: { dashes?: boolean; ellipsis?: boolean } = {}): TypographyFix | null {
  if (typed.length !== 1 || text[caret - 1] !== typed) return null;
  const before = text[caret - 2];

  if (typed === '"') {
    const opening = caret < 2 || /[\s(\[—–'’]/.test(before);
    if (opening) return { start: caret - 1, end: caret, insert: `«${NBSP}` };
    if (before === " ") return { start: caret - 2, end: caret, insert: `${NBSP}»` };
    return { start: caret - 1, end: caret, insert: `${NBSP}»` };
  }

  if (typed === "-" && before === "-" && !avoid.dashes) return { start: caret - 2, end: caret, insert: "—" };

  if (typed === "." && text.slice(caret - 3, caret) === "..." && !avoid.ellipsis) return { start: caret - 3, end: caret, insert: "…" };

  if (typed === ";" || typed === "!" || typed === "?" || typed === ":") {
    const space = typed === ":" ? NBSP : NARROW_NBSP;
    if (before === undefined || before === "\n" || before === NBSP || before === NARROW_NBSP) return null;
    // "?!" or "!!": the space only goes before the first mark. "10:30": no space in times.
    if (/[!?;:]/.test(before) || (typed === ":" && /\d/.test(before))) return null;
    if (before === " ") return { start: caret - 2, end: caret, insert: space + typed };
    return { start: caret - 1, end: caret, insert: space + typed };
  }
  return null;
}
