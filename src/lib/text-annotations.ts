import type { SceneAnnotation } from "@/lib/types";

function findAllOccurrences(text: string, quote: string): number[] {
  if (!quote) return [];
  const positions: number[] = [];
  let from = 0;
  while (from <= text.length - quote.length) {
    const index = text.indexOf(quote, from);
    if (index < 0) break;
    positions.push(index);
    from = index + Math.max(1, quote.length);
  }
  return positions;
}

function contextScore(text: string, start: number, annotation: SceneAnnotation): number {
  const before = text.slice(Math.max(0, start - annotation.prefix.length), start);
  const after = text.slice(start + annotation.quote.length, start + annotation.quote.length + annotation.suffix.length);
  let score = 0;
  const maxBefore = Math.min(before.length, annotation.prefix.length);
  for (let length = 1; length <= maxBefore; length += 1) {
    if (before.slice(-length) === annotation.prefix.slice(-length)) score = Math.max(score, length);
    else break;
  }
  const maxAfter = Math.min(after.length, annotation.suffix.length);
  for (let length = 1; length <= maxAfter; length += 1) {
    if (after.slice(0, length) === annotation.suffix.slice(0, length)) score += length;
    else break;
  }
  return score;
}

/**
 * Keep annotation anchors stable while text is edited. If the original quote
 * can no longer be located unambiguously, retain the note as orphaned rather
 * than silently attaching it to the wrong occurrence.
 */
export function relocateTextAnnotations(
  previousText: string,
  nextText: string,
  annotations: SceneAnnotation[] = [],
): SceneAnnotation[] {
  return annotations.map((annotation) => {
    if (annotation.status === "applied") return annotation;
    if (nextText.slice(annotation.start, annotation.end) === annotation.quote) {
      return annotation;
    }

    const occurrences = findAllOccurrences(nextText, annotation.quote);
    if (occurrences.length === 1) {
      const start = occurrences[0];
      return { ...annotation, start, end: start + annotation.quote.length, status: "open" };
    }

    if (occurrences.length > 1) {
      const scored = occurrences
        .map((start) => ({ start, score: contextScore(nextText, start, annotation) }))
        .sort((a, b) => b.score - a.score);
      if (scored[0].score > 0 && scored[0].score > scored[1].score) {
        return { ...annotation, start: scored[0].start, end: scored[0].start + annotation.quote.length, status: "open" };
      }
    }

    return { ...annotation, status: "orphaned" };
  });
}

export function resolveAnnotationRange(text: string, annotation: SceneAnnotation): { start: number; end: number } | null {
  if (annotation.status !== "open" || !annotation.quote) return null;
  if (text.slice(annotation.start, annotation.end) === annotation.quote) {
    return { start: annotation.start, end: annotation.end };
  }
  const occurrences = findAllOccurrences(text, annotation.quote);
  if (occurrences.length === 1) {
    return { start: occurrences[0], end: occurrences[0] + annotation.quote.length };
  }
  if (occurrences.length > 1) {
    const scored = occurrences
      .map((start) => ({ start, score: contextScore(text, start, annotation) }))
      .sort((a, b) => b.score - a.score);
    if (scored[0].score > 0 && scored[0].score > scored[1].score) {
      return { start: scored[0].start, end: scored[0].start + annotation.quote.length };
    }
  }
  return null;
}

export function getOpenAnnotations(annotations: SceneAnnotation[] = []): SceneAnnotation[] {
  return annotations.filter((annotation) => annotation.status === "open");
}
