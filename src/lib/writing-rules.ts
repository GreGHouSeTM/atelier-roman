import type { WritingRules } from "@/lib/types";

/**
 * The author's writing rules for the AI (see `WritingRules`).
 *
 * They act twice: `writingRulesPrompt` tells the model what to avoid, and `createProseFilter`
 * enforces it on every character the model returns, because models do not always obey.
 * Shared by the server (AI routes) and the browser (export, typing helpers).
 */

export function hasWritingRules(rules: WritingRules | undefined | null): boolean {
  return Boolean(rules && (rules.avoidEmDash || rules.avoidAsterisk || rules.avoidEllipsisChar || rules.avoidSemicolon || rules.instructions?.trim()));
}

/** Sentences for the prompt. Empty when the author set no rule. */
export function writingRulesPrompt(rules: WritingRules | undefined | null): string {
  if (!rules) return "";
  const lines: string[] = [];
  if (rules.avoidEmDash) lines.push("Never use em dashes or en dashes (— or –). Use commas, periods or parentheses instead; open dialogue lines with a plain hyphen (-) or use quotation marks.");
  if (rules.avoidAsterisk) lines.push("Never use asterisks (* or **), not even for emphasis.");
  if (rules.avoidEllipsisChar) lines.push("Never use the single ellipsis character (…); write three periods (...) when an ellipsis is really needed.");
  if (rules.avoidSemicolon) lines.push("Never use semicolons (;).");
  const custom = rules.instructions?.trim();
  if (custom) lines.push(`The author's own rules for the prose, to follow strictly: ${custom.slice(0, 1200)}`);
  return lines.length ? `WRITING RULES SET BY THE AUTHOR (they override any other habit): ${lines.join(" ")}` : "";
}

const DASHES = new Set(["—", "–"]);

/**
 * Returns a function that cleans the text of an AI answer, chunk by chunk (answers arrive as a stream).
 * Call it with each chunk in order, then once with `""` to flush what is held back.
 * Only character rules are enforced here; free-form instructions are left to the model.
 *
 * A dash is replaced according to where it stands:
 * - opening a line (dialogue): "- " ;
 * - between two digits (1990–2000): "-" ;
 * - before punctuation: removed ;
 * - after a sentence end or a colon: " - " ;
 * - anywhere else (incise, "mot — suite", "mot—suite"): ", ".
 */
export function createProseFilter(rules: WritingRules | undefined | null): (chunk: string) => string {
  const active = Boolean(rules && (rules.avoidEmDash || rules.avoidAsterisk || rules.avoidEllipsisChar || rules.avoidSemicolon));
  if (!active || !rules) return (chunk) => chunk;
  const dashes = Boolean(rules.avoidEmDash);

  let written = "";
  // Spaces and dashes not yet written, until the next character tells how to render them.
  let pending = "";

  const atLineStart = () => written === "" || written.endsWith("\n") || /\\n$/.test(written.slice(-2)) || /^[\s]*$/.test(written.slice(written.lastIndexOf("\n") + 1));

  function resolve(next: string): string {
    const held = pending;
    pending = "";
    if (!held.includes("—") && !held.includes("–")) return held;
    if (atLineStart()) return "- ";
    const before = written.trimEnd().slice(-1);
    const spaced = /\s/.test(held);
    if (/\d/.test(before) && /\d/.test(next) && !spaced) return "-";
    if (next === "" || /[.,;:!?…)\]»"”]/.test(next)) return "";
    if (/[.!?:…]/.test(before)) return " - ";
    if (/[,;(«“"]/.test(before)) return " ";
    return ", ";
  }

  function push(value: string, out: string[]) {
    if (!value) return;
    // "mot " + ", " must not leave a space before the comma.
    if (value.startsWith(",") && written.endsWith(" ")) {
      written = written.slice(0, -1);
      out[out.length - 1] = (out[out.length - 1] || "").replace(/ $/, "");
    }
    written = (written + value).slice(-200);
    out.push(value);
  }

  return (chunk: string) => {
    const out: string[] = [""];
    if (chunk === "") {
      push(resolve(""), out);
      return out.join("");
    }
    for (const char of chunk) {
      if (dashes && (DASHES.has(char) || (char === " " && pending))) {
        pending += char;
        continue;
      }
      if (dashes && char === " ") {
        pending = " ";
        continue;
      }
      if (pending) push(resolve(char), out);
      if (rules.avoidAsterisk && char === "*") continue;
      if (rules.avoidEllipsisChar && char === "…") { push("...", out); continue; }
      if (rules.avoidSemicolon && char === ";" && !/&[a-z]+$/i.test(written.slice(-8))) { push(",", out); continue; }
      push(char, out);
    }
    return out.join("");
  };
}

/** Applies the character rules to a complete text. */
export function applyWritingRules(text: string, rules: WritingRules | undefined | null): string {
  const filter = createProseFilter(rules);
  return filter(text) + filter("");
}
