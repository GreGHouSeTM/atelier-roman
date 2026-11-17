import { smartTypography, type TypographyOptions } from "./typography";

/**
 * The author's plain text → a small document model shared by every output format
 * (EPUB, print, Word, Markdown, plain text).
 *
 * - Paragraphs are separated by blank lines. A text with no blank line at all but several lines
 *   (typed with a single Enter per paragraph) is read one paragraph per line.
 * - `*x*` / `_x_` → emphasis, `**x**` → strong, `***x***` → both.
 * - A line holding only `***`, `* * *`, `---`, `###` or `⁂` is a scene break.
 */

export type Inline = { text: string; em?: boolean; strong?: boolean } | { br: true };
export type Block = { type: "paragraph"; inlines: Inline[] } | { type: "break" };

export type ParseOptions = { lang: string; typography: boolean; typographyOptions?: TypographyOptions };

const SCENE_BREAK = /^[ \t]*(?:\*[ \t]*\*[ \t]*\*[ \t*]*|-{3,}|#{3,}|⁂|~{3,}|_{3,})[ \t]*$/;

/** Characters that are not allowed in XML 1.0 documents (control characters, lone surrogates, U+FFFE/F). */
const INVALID_XML = /[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g;

export function cleanText(value: string | undefined | null): string {
  return (value || "").replace(/\r\n?/g, "\n").replace(INVALID_XML, "").replace(/[\u2028\u2029]/g, "\n");
}

export function isSceneBreakLine(line: string): boolean {
  return SCENE_BREAK.test(line);
}

function chunks(text: string): string[][] {
  const lines = text.split("\n");
  const hasBlankLine = /\n[ \t]*\n/.test(text.trim());
  const groups: string[][] = [];
  let current: string[] = [];
  const flush = () => {
    if (current.length) groups.push(current);
    current = [];
  };
  for (const line of lines) {
    if (!line.trim()) {
      flush();
      continue;
    }
    if (isSceneBreakLine(line)) {
      flush();
      groups.push(["***"]);
      continue;
    }
    current.push(line.trim());
    if (!hasBlankLine) flush();
  }
  flush();
  return groups;
}

function canOpen(text: string, index: number, length: number): boolean {
  const next = text[index + length];
  return Boolean(next) && !/\s/.test(next);
}

function findClose(text: string, from: number, marker: string): number {
  for (let index = from; index <= text.length - marker.length; index += 1) {
    if (!text.startsWith(marker, index)) continue;
    if (index === from || /\s/.test(text[index - 1])) continue;
    if (marker === "_" && /[\p{L}\p{N}]/u.test(text[index + 1] || "")) continue;
    if (marker === "*" && text[index + 1] === "*") {
      index += 1;
      continue;
    }
    return index;
  }
  return -1;
}

type Style = { em?: boolean; strong?: boolean };

function parseInline(text: string, style: Style, out: Array<{ text: string } & Style>) {
  let buffer = "";
  const flush = () => {
    if (!buffer) return;
    const last = out[out.length - 1];
    if (last && Boolean(last.em) === Boolean(style.em) && Boolean(last.strong) === Boolean(style.strong)) last.text += buffer;
    else out.push({ text: buffer, ...(style.em ? { em: true } : {}), ...(style.strong ? { strong: true } : {}) });
    buffer = "";
  };
  let index = 0;
  while (index < text.length) {
    const char = text[index];
    const markers: Array<[string, Style]> = [["***", { em: true, strong: true }], ["**", { strong: true }], ["*", { em: true }], ["_", { em: true }]];
    let matched = false;
    for (const [marker, add] of markers) {
      if (!text.startsWith(marker, index) || !canOpen(text, index, marker.length)) continue;
      if (marker === "_" && /[\p{L}\p{N}]/u.test(text[index - 1] || "")) continue;
      const close = findClose(text, index + marker.length, marker);
      if (close < 0) continue;
      flush();
      parseInline(text.slice(index + marker.length, close), { em: style.em || add.em, strong: style.strong || add.strong }, out);
      index = close + marker.length;
      matched = true;
      break;
    }
    if (matched) continue;
    buffer += char;
    index += 1;
  }
  flush();
}

/** One paragraph's text (may contain line breaks) → inline runs. */
export function parseInlines(text: string): Inline[] {
  const result: Inline[] = [];
  text.split("\n").forEach((line, lineIndex) => {
    if (lineIndex > 0) result.push({ br: true });
    const runs: Array<{ text: string } & Style> = [];
    parseInline(line, {}, runs);
    result.push(...runs);
  });
  return result;
}

export function inlineText(inlines: Inline[]): string {
  return inlines.map((inline) => ("br" in inline ? "\n" : inline.text)).join("");
}

/** Plain text → blocks. Never returns empty paragraphs, leading/trailing or doubled scene breaks. */
export function parseText(value: string | undefined | null, options: ParseOptions): Block[] {
  const blocks: Block[] = [];
  for (const group of chunks(cleanText(value))) {
    if (group.length === 1 && group[0] === "***") {
      if (blocks.length && blocks[blocks.length - 1].type !== "break") blocks.push({ type: "break" });
      continue;
    }
    let text = group.join("\n");
    if (options.typography) text = smartTypography(text, options.lang, options.typographyOptions);
    const inlines = parseInlines(text);
    if (!inlineText(inlines).trim()) continue;
    blocks.push({ type: "paragraph", inlines });
  }
  while (blocks.length && blocks[blocks.length - 1].type === "break") blocks.pop();
  return blocks;
}

/** Joins several texts (the scenes of a chapter) with a scene break between each. */
export function joinWithBreaks(parts: Block[][]): Block[] {
  const out: Block[] = [];
  for (const part of parts) {
    if (!part.length) continue;
    if (out.length) out.push({ type: "break" });
    out.push(...part);
  }
  return out;
}

export function escapeXml(value: string): string {
  return cleanText(value).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

export function inlinesToXhtml(inlines: Inline[]): string {
  return inlines.map((inline) => {
    if ("br" in inline) return "<br/>";
    let html = escapeXml(inline.text);
    if (inline.em) html = `<em>${html}</em>`;
    if (inline.strong) html = `<strong>${html}</strong>`;
    return html;
  }).join("");
}

/** Words of the lead-in (first words of a chapter set in small capitals). */
function splitLeadIn(inlines: Inline[]): { lead: string; rest: Inline[] } | null {
  const first = inlines[0];
  if (!first || "br" in first || first.em || first.strong) return null;
  const text = first.text.replace(/^\s+/, "");
  if (/^[«»"“”„‘’—–\-(\[]/.test(text)) return null;
  // Up to three words, stopping at punctuation and never ending on a short word ("Camille poussa", not "Camille poussa la").
  const ends: number[] = [];
  const word = /[\p{L}\p{N}’'-]+/uy;
  let cursor = 0;
  while (ends.length < 3) {
    word.lastIndex = cursor;
    if (!word.exec(text)) break;
    ends.push(word.lastIndex);
    if (!/^[ \u00A0][\p{L}\p{N}]/u.test(text.slice(word.lastIndex, word.lastIndex + 2))) break;
    cursor = word.lastIndex + 1;
  }
  while (ends.length > 1 && ends[ends.length - 1] - (ends[ends.length - 2] + 1) <= 3) ends.pop();
  if (!ends.length) return null;
  const end = ends[ends.length - 1];
  return { lead: text.slice(0, end), rest: [{ ...first, text: text.slice(end) }, ...inlines.slice(1)] };
}

export type BlocksToXhtmlOptions = {
  /** Wrap the first words of the first paragraph in a small-caps lead-in span. */
  leadIn?: boolean;
  /** Paragraph class used for the first paragraph and after a scene break. */
  firstClass?: string;
};

export function blocksToXhtml(blocks: Block[], options: BlocksToXhtmlOptions = {}): string {
  const lines: string[] = [];
  let afterBreak = true;
  let first = true;
  for (const block of blocks) {
    if (block.type === "break") {
      lines.push(`<div class="scene-break" role="separator"><span aria-hidden="true">***</span></div>`);
      afterBreak = true;
      continue;
    }
    const className = afterBreak ? ` class="${options.firstClass || "first"}"` : "";
    let body = inlinesToXhtml(block.inlines);
    if (first && options.leadIn) {
      const split = splitLeadIn(block.inlines);
      if (split) body = `<span class="lead-in">${escapeXml(split.lead)}</span>${inlinesToXhtml(split.rest)}`;
    }
    lines.push(`<p${className}>${body}</p>`);
    afterBreak = false;
    first = false;
  }
  return lines.join("\n");
}
