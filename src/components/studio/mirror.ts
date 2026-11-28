/**
 * The editor is a plain <textarea> laid over a "mirror": a div with exactly the same text and typography,
 * where passages can be highlighted (notes, the passage attached to the assistant, a passage just changed).
 * These helpers build the mirror's segments and measure positions of text offsets in it.
 */

export type HighlightKind = "note" | "note-active" | "attached" | "flash";

export type Highlight = { start: number; end: number; kind: HighlightKind; id?: string };

export type MirrorSegment = { text: string; kind: HighlightKind | null; id?: string };

const PRIORITY: Record<HighlightKind, number> = { note: 1, "note-active": 2, attached: 3, flash: 4 };

/** Splits the text into runs; where highlights overlap, the most important one wins. */
export function buildSegments(text: string, highlights: Highlight[]): MirrorSegment[] {
  const valid = highlights
    .map((item) => ({ ...item, start: Math.max(0, item.start), end: Math.min(text.length, item.end) }))
    .filter((item) => item.end > item.start);
  if (!valid.length) return [{ text, kind: null }];
  const points = new Set<number>([0, text.length]);
  for (const item of valid) {
    points.add(item.start);
    points.add(item.end);
  }
  const sorted = [...points].sort((a, b) => a - b);
  const segments: MirrorSegment[] = [];
  for (let index = 0; index < sorted.length - 1; index += 1) {
    const start = sorted[index];
    const end = sorted[index + 1];
    let best: Highlight | null = null;
    for (const item of valid) {
      if (item.start <= start && item.end >= end && (!best || PRIORITY[item.kind] > PRIORITY[best.kind])) best = item;
    }
    const last = segments[segments.length - 1];
    const kind = best ? best.kind : null;
    if (last && last.kind === kind && last.id === best?.id) last.text += text.slice(start, end);
    else segments.push({ text: text.slice(start, end), kind, id: best?.id });
  }
  return segments;
}

/** Finds the text node holding `offset`. At a boundary between two nodes, `preferNext` picks the start of the next one. */
function locate(root: HTMLElement, offset: number, preferNext: boolean): { node: Text; offset: number } | null {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes: Text[] = [];
  for (let node = walker.nextNode(); node; node = walker.nextNode()) nodes.push(node as Text);
  let remaining = offset;
  for (let index = 0; index < nodes.length; index += 1) {
    const node = nodes[index];
    const length = node.data.length;
    if (remaining < length || (remaining === length && (!preferNext || index === nodes.length - 1))) return { node, offset: remaining };
    remaining -= length;
  }
  const last = nodes[nodes.length - 1];
  return last ? { node: last, offset: last.data.length } : null;
}

/** DOM range of [start, end) in the mirror, or null when the mirror is not rendered. */
export function mirrorRange(root: HTMLElement | null, start: number, end: number): Range | null {
  if (!root) return null;
  const from = locate(root, start, true);
  const to = locate(root, end, false);
  if (!from || !to) return null;
  const range = document.createRange();
  try {
    range.setStart(from.node, from.offset);
    range.setEnd(to.node, to.offset);
  } catch {
    return null;
  }
  return range;
}

/** Visible rectangles (one per line) of a passage. */
export function passageRects(root: HTMLElement | null, start: number, end: number): DOMRect[] {
  const range = mirrorRange(root, start, Math.max(start, end));
  if (!range) return [];
  const rects = [...range.getClientRects()].filter((rect) => rect.width > 0 || rect.height > 0);
  if (rects.length) return rects;
  const single = range.getBoundingClientRect();
  return single.height ? [single] : [];
}
