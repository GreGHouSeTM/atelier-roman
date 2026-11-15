/**
 * Assistant conversation: message model and the "proposal" protocol.
 *
 * The assistant never edits the manuscript. When it wants to change the text it embeds proposal
 * blocks in its answer; the interface shows each one as a before/after card that the author
 * accepts, edits or refuses. Three kinds of blocks exist:
 *
 *   <modification>
 *   <original>passage copied exactly from the current document</original>
 *   <nouveau>replacement text</nouveau>
 *   </modification>
 *
 *   <ajout>text to add at the end of the current document</ajout>
 *
 *   <reecriture>complete new text of the current document</reecriture>
 *
 * This file is shared by the server (prompt) and the browser (parsing, applying).
 */

export type ProposalKind = "replace" | "append" | "rewrite";
export type ProposalStatus = "pending" | "accepted" | "rejected";

export type ChatMessageContext = {
  /** Scene id, or FREE_DRAFT_ID, the message was written about. */
  documentId: string;
  documentTitle: string;
  /** Passage the author had selected when sending the message. */
  selection?: string;
};

export type ChatMessage = {
  id: string;
  role: "user" | "assistant";
  /** Raw text. Assistant messages may contain proposal blocks (see parseAssistantMessage). */
  content: string;
  createdAt: string;
  context?: ChatMessageContext;
  /** Decision taken for each proposal of an assistant message, by proposal index. */
  decisions?: Record<number, ProposalStatus>;
  /** AIErrorCode when the answer failed or was interrupted. */
  error?: string;
};

/** Body of POST /api/ai/chat. The answer is a text stream (see aiStreamResponse). */
export type ChatRequest = {
  project: unknown;
  /** Scene id, FREE_DRAFT_ID, or null when no document is open. */
  documentId: string | null;
  selection?: { text: string; start: number; end: number } | null;
  /** Conversation so far, oldest first, ending with the new user message. Proposal blocks may be left in. */
  messages: Array<{ role: "user" | "assistant"; content: string }>;
  /** Interface language: the assistant talks to the author in this language. */
  locale: "fr" | "en" | "ru";
};

export type MessageSegment =
  | { type: "text"; text: string }
  | {
      type: "proposal";
      /** Position among the proposals of the message: key of ChatMessage.decisions. */
      index: number;
      kind: ProposalKind;
      original: string;
      replacement: string;
      /** False while the block is still being streamed. */
      complete: boolean;
    };

const BLOCK_PATTERN = /<(modification|ajout|reecriture)>/i;

function inner(source: string, tag: string): { value: string; closed: boolean } {
  const open = source.search(new RegExp(`<${tag}>`, "i"));
  if (open < 0) return { value: "", closed: false };
  const start = open + tag.length + 2;
  const close = source.slice(start).search(new RegExp(`</${tag}>`, "i"));
  if (close < 0) return { value: source.slice(start), closed: false };
  return { value: source.slice(start, start + close), closed: true };
}

function tidy(value: string): string {
  return value.replace(/^\s*\n/, "").replace(/\n\s*$/, "").replace(/^[ \t]+|[ \t]+$/g, "");
}

/**
 * Splits an assistant answer into prose and proposal cards.
 * Safe to call on a partial answer while it streams: an unfinished block yields `complete: false`
 * and a half-received tag at the very end is hidden.
 */
export function parseAssistantMessage(content: string): MessageSegment[] {
  const segments: MessageSegment[] = [];
  let rest = content.replace(/\n?\[\[AI_ERROR:[A-Z_]+\]\]\s*$/, "");
  let index = 0;

  const pushText = (text: string) => {
    const cleaned = text.replace(/<\/?[a-zé]*$/i, "");
    if (cleaned.trim()) segments.push({ type: "text", text: cleaned.trim() });
  };

  for (;;) {
    const match = BLOCK_PATTERN.exec(rest);
    if (!match) {
      pushText(rest);
      break;
    }
    pushText(rest.slice(0, match.index));
    const tag = match[1].toLowerCase();
    const bodyStart = match.index + match[0].length;
    const closeTag = `</${tag}>`;
    const closeAt = rest.toLowerCase().indexOf(closeTag, bodyStart);
    const body = closeAt < 0 ? rest.slice(bodyStart) : rest.slice(bodyStart, closeAt);
    const complete = closeAt >= 0;

    if (tag === "modification") {
      const original = inner(body, "original");
      const replacement = inner(body, "nouveau");
      segments.push({
        type: "proposal",
        index,
        kind: "replace",
        original: tidy(original.value),
        replacement: tidy(replacement.value).replace(/<\/?[a-zé]*$/i, ""),
        complete: complete && original.closed && replacement.closed,
      });
    } else {
      segments.push({
        type: "proposal",
        index,
        kind: tag === "ajout" ? "append" : "rewrite",
        original: "",
        replacement: tidy(body).replace(/<\/?[a-zé]*$/i, ""),
        complete,
      });
    }
    index += 1;
    if (closeAt < 0) break;
    rest = rest.slice(closeAt + closeTag.length);
  }
  return segments;
}

/** Text of an answer without its proposal blocks (for previews and copy). */
export function assistantPlainText(content: string): string {
  return parseAssistantMessage(content)
    .filter((segment): segment is Extract<MessageSegment, { type: "text" }> => segment.type === "text")
    .map((segment) => segment.text)
    .join("\n\n");
}

/** Canonical form used to find a passage despite typographic differences (quotes, spaces, dashes). */
function canonicalChar(char: string): string {
  if (/\s/.test(char) || char === " " || char === " " || char === " ") return " ";
  if (char === "’" || char === "‘" || char === "ʼ") return "'";
  if (char === "“" || char === "”" || char === "«" || char === "»") return '"';
  if (char === "–" || char === "—") return "-";
  return char;
}

function canonicalize(text: string): { value: string; map: number[] } {
  let value = "";
  const map: number[] = [];
  let previousSpace = true;
  for (let index = 0; index < text.length; index += 1) {
    const char = canonicalChar(text[index]);
    if (char === " ") {
      if (previousSpace) continue;
      previousSpace = true;
    } else {
      previousSpace = false;
    }
    value += char;
    map.push(index);
  }
  return { value, map };
}

function allIndexes(haystack: string, needle: string): number[] {
  const found: number[] = [];
  if (!needle) return found;
  let from = 0;
  for (;;) {
    const at = haystack.indexOf(needle, from);
    if (at < 0) break;
    found.push(at);
    from = at + Math.max(1, needle.length);
  }
  return found;
}

/**
 * Finds where `original` sits in `text`. Exact match first, then a typography-tolerant match.
 * When the passage occurs several times, the occurrence closest to `near` (e.g. the selection start) wins.
 */
export function locatePassage(text: string, original: string, near = 0): { start: number; end: number } | null {
  const needle = original.trim();
  if (!needle) return null;
  const closest = (positions: number[]) => positions.reduce((best, position) => (Math.abs(position - near) < Math.abs(best - near) ? position : best), positions[0]);

  const exact = allIndexes(text, needle);
  if (exact.length) {
    const start = closest(exact);
    return { start, end: start + needle.length };
  }

  const source = canonicalize(text);
  const target = canonicalize(needle).value.trim();
  if (!target) return null;
  const loose = allIndexes(source.value, target);
  if (!loose.length) return null;
  const canonicalNear = source.map.findIndex((rawIndex) => rawIndex >= near);
  const pick = loose.reduce((best, position) => (Math.abs(position - canonicalNear) < Math.abs(best - canonicalNear) ? position : best), loose[0]);
  const start = source.map[pick];
  const end = source.map[pick + target.length - 1] + 1;
  return { start, end };
}

export type AppliedProposal = {
  text: string;
  /** Range of the new passage in the resulting text (to highlight it). */
  range: { start: number; end: number };
  /** The text that was replaced ("" for an addition). */
  replaced: string;
};

/**
 * Computes the document after accepting a proposal. Returns null when the original passage
 * can no longer be found (the author changed it since): the card must then say so instead of guessing.
 */
export function applyProposal(
  text: string,
  proposal: { kind: ProposalKind; original: string; replacement: string },
  near = 0,
): AppliedProposal | null {
  const replacement = proposal.replacement.trim();
  if (proposal.kind === "rewrite") {
    return { text: replacement, range: { start: 0, end: replacement.length }, replaced: text };
  }
  if (proposal.kind === "append") {
    const base = text.replace(/\s+$/, "");
    const joined = base ? `${base}\n\n${replacement}` : replacement;
    return { text: joined, range: { start: joined.length - replacement.length, end: joined.length }, replaced: "" };
  }
  const found = locatePassage(text, proposal.original, near);
  if (!found) return null;
  const next = text.slice(0, found.start) + replacement + text.slice(found.end);
  return { text: next, range: { start: found.start, end: found.start + replacement.length }, replaced: text.slice(found.start, found.end) };
}

export type DiffPart = { type: "same" | "removed" | "added"; text: string };

/**
 * Word-level difference between two passages, for the before/after display.
 * Falls back to "everything removed, everything added" on very long inputs.
 */
export function diffWords(before: string, after: string): DiffPart[] {
  const a = before.split(/(\s+)/).filter((token) => token.length);
  const b = after.split(/(\s+)/).filter((token) => token.length);
  if (a.length * b.length > 4_000_000) {
    return [{ type: "removed", text: before }, { type: "added", text: after }];
  }
  const rows = a.length + 1;
  const cols = b.length + 1;
  const table = new Uint32Array(rows * cols);
  for (let i = a.length - 1; i >= 0; i -= 1) {
    for (let j = b.length - 1; j >= 0; j -= 1) {
      table[i * cols + j] = a[i] === b[j] ? table[(i + 1) * cols + j + 1] + 1 : Math.max(table[(i + 1) * cols + j], table[i * cols + j + 1]);
    }
  }
  const parts: DiffPart[] = [];
  const push = (type: DiffPart["type"], text: string) => {
    const last = parts[parts.length - 1];
    if (last && last.type === type) last.text += text;
    else parts.push({ type, text });
  };
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      push("same", a[i]);
      i += 1;
      j += 1;
    } else if (table[(i + 1) * cols + j] >= table[i * cols + j + 1]) {
      push("removed", a[i]);
      i += 1;
    } else {
      push("added", b[j]);
      j += 1;
    }
  }
  while (i < a.length) push("removed", a[i++]);
  while (j < b.length) push("added", b[j++]);
  return parts;
}
