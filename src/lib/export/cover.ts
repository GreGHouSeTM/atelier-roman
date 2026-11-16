import { COVER_HEIGHT, COVER_WIDTH } from "./epub";

/**
 * Typographic covers drawn on a canvas at 1600 × 2560 (the ratio e-book stores expect), exported as JPEG.
 * Six templates inspired by classic publishing design — strong type, simple geometry, no clip-art —
 * combined with six curated palettes. Browser only (canvas), no React.
 */

export type CoverPalette = {
  id: string;
  name: [string, string, string];
  /** Light ground. */
  paper: string;
  /** Text on the light ground. */
  ink: string;
  /** The one strong colour. */
  accent: string;
  /** Text on the accent colour. */
  onAccent: string;
  /** Dark ground. */
  deep: string;
  /** Secondary text on the dark ground. */
  soft: string;
};

export const COVER_PALETTES: CoverPalette[] = [
  { id: "craie", name: ["Craie et vermillon", "Chalk and vermilion", "Мел и киноварь"], paper: "#f3ecdc", ink: "#1f1b16", accent: "#b42a1f", onAccent: "#f8f1e3", deep: "#1f1b16", soft: "#cdbf9f" },
  { id: "marine", name: ["Marine", "Navy", "Морской"], paper: "#eceff0", ink: "#122033", accent: "#1d4a73", onAccent: "#eef2f5", deep: "#0f1d2e", soft: "#93a9c0" },
  { id: "terre", name: ["Terre cuite", "Terracotta", "Терракота"], paper: "#f5ece2", ink: "#2b1a12", accent: "#bf5530", onAccent: "#fbf1e8", deep: "#341c14", soft: "#e2ae92" },
  { id: "sauge", name: ["Sauge", "Sage", "Шалфей"], paper: "#eef0e7", ink: "#1d2920", accent: "#55744f", onAccent: "#f1f4ec", deep: "#203026", soft: "#adc2a5" },
  { id: "nuit", name: ["Nuit et or", "Night and gold", "Ночь и золото"], paper: "#ece6d8", ink: "#141416", accent: "#c9a14c", onAccent: "#16130c", deep: "#121317", soft: "#8f8a7d" },
  { id: "orange", name: ["Orange de poche", "Paperback orange", "Карманный оранжевый"], paper: "#f6f2e9", ink: "#141414", accent: "#e46f12", onAccent: "#141414", deep: "#191919", soft: "#f0bf8c" },
];

export type CoverTemplate = { id: string; name: [string, string, string] };

export const COVER_TEMPLATES: CoverTemplate[] = [
  { id: "bandeau", name: ["Bandeaux", "Bands", "Полосы"] },
  { id: "blanche", name: ["Collection blanche", "Literary white", "Белая серия"] },
  { id: "polar", name: ["Polar", "Thriller", "Триллер"] },
  { id: "soleil", name: ["Soleil", "Sun", "Солнце"] },
  { id: "epure", name: ["Épuré", "Minimal", "Минимализм"] },
  { id: "arche", name: ["Arche", "Arch", "Арка"] },
];

export type CoverSpec = {
  title: string;
  subtitle: string;
  author: string;
  publisher: string;
  template: string;
  palette: string;
  /** BCP 47 code, for upper-casing. */
  lang: string;
};

const SERIF = `"Literata Variable", "Iowan Old Style", Palatino, Georgia, serif`;
const SANS = `"Inter Variable", "Helvetica Neue", Arial, sans-serif`;

type TextStyle = {
  family: string;
  weight: number;
  italic?: boolean;
  uppercase?: boolean;
  /** Letter spacing in em. */
  tracking?: number;
  /** Line height as a multiple of the size. */
  leading?: number;
};

type Fitted = { size: number; lines: string[]; lineHeight: number; height: number };

function fontString(style: TextStyle, size: number): string {
  return `${style.italic ? "italic " : ""}${style.weight} ${Math.round(size)}px ${style.family}`;
}

function applyFont(ctx: CanvasRenderingContext2D, style: TextStyle, size: number) {
  ctx.font = fontString(style, size);
  ctx.letterSpacing = `${(style.tracking || 0) * size}px`;
}

function prepare(text: string, style: TextStyle, lang: string): string {
  const clean = text.replace(/\s+/g, " ").trim();
  return style.uppercase ? clean.toLocaleUpperCase(lang) : clean;
}

function widthOf(ctx: CanvasRenderingContext2D, text: string, style: TextStyle, size: number): number {
  // Letter spacing adds space after the last glyph too: remove it so centred text stays centred.
  return ctx.measureText(text).width - (style.tracking || 0) * size;
}

function wrap(ctx: CanvasRenderingContext2D, words: string[], maxWidth: number, style: TextStyle, size: number): string[] | null {
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (widthOf(ctx, candidate, style, size) <= maxWidth) {
      current = candidate;
      continue;
    }
    if (!current) return null;
    lines.push(current);
    current = word;
    if (widthOf(ctx, current, style, size) > maxWidth) return null;
  }
  if (current) lines.push(current);
  return lines;
}

/** Wrap with the narrowest width that keeps the same number of lines: balanced, book-like line breaks. */
function balancedWrap(ctx: CanvasRenderingContext2D, words: string[], maxWidth: number, style: TextStyle, size: number): string[] | null {
  const greedy = wrap(ctx, words, maxWidth, style, size);
  if (!greedy || greedy.length < 2) return greedy;
  let low = maxWidth * 0.4;
  let high = maxWidth;
  let best = greedy;
  for (let step = 0; step < 14; step += 1) {
    const middle = (low + high) / 2;
    const attempt = wrap(ctx, words, middle, style, size);
    if (attempt && attempt.length === greedy.length) {
      best = attempt;
      high = middle;
    } else low = middle;
  }
  return best;
}

/**
 * Largest size (≤ maxSize) at which the text fits in maxLines lines of maxWidth and within maxHeight.
 * Very long words that do not fit even at minSize are broken.
 */
function fitText(
  ctx: CanvasRenderingContext2D,
  raw: string,
  style: TextStyle,
  box: { maxWidth: number; maxHeight: number; maxLines: number; maxSize: number; minSize: number },
  lang: string,
): Fitted {
  const text = prepare(raw, style, lang);
  const leading = style.leading || 1.12;
  let words = text.split(" ").filter(Boolean);
  for (let size = box.maxSize; size >= box.minSize; size -= Math.max(2, Math.round(size * 0.04))) {
    applyFont(ctx, style, size);
    const lines = balancedWrap(ctx, words, box.maxWidth, style, size);
    const lineHeight = size * leading;
    if (lines && lines.length <= box.maxLines && lines.length * lineHeight <= box.maxHeight) {
      return { size, lines, lineHeight, height: lines.length * lineHeight };
    }
  }
  // Last resort: break long words at the minimum size.
  const size = box.minSize;
  applyFont(ctx, style, size);
  words = words.flatMap((word) => {
    if (widthOf(ctx, word, style, size) <= box.maxWidth) return [word];
    const parts: string[] = [];
    let part = "";
    for (const char of word) {
      if (part && widthOf(ctx, `${part}${char}-`, style, size) > box.maxWidth) {
        parts.push(`${part}-`);
        part = "";
      }
      part += char;
    }
    if (part) parts.push(part);
    return parts;
  });
  const lines = (wrap(ctx, words, box.maxWidth, style, size) || words).slice(0, box.maxLines);
  const lineHeight = size * leading;
  return { size, lines, lineHeight, height: lines.length * lineHeight };
}

type Align = "left" | "center" | "right";

/** Draws fitted lines; `y` is the top of the block. Returns the bottom. */
function drawLines(ctx: CanvasRenderingContext2D, fitted: Fitted, style: TextStyle, x: number, y: number, align: Align, color: string): number {
  applyFont(ctx, style, fitted.size);
  ctx.fillStyle = color;
  ctx.textBaseline = "alphabetic";
  ctx.textAlign = "left";
  const ascent = fitted.size * 0.78;
  fitted.lines.forEach((line, index) => {
    const width = widthOf(ctx, line, style, fitted.size);
    const left = align === "center" ? x - width / 2 : align === "right" ? x - width : x;
    ctx.fillText(line, left, y + index * fitted.lineHeight + ascent + (fitted.lineHeight - fitted.size) / 2);
  });
  return y + fitted.height;
}

function line(ctx: CanvasRenderingContext2D, raw: string, style: TextStyle, size: number, maxWidth: number, lang: string): Fitted {
  return fitText(ctx, raw, style, { maxWidth, maxHeight: size * 3, maxLines: 1, maxSize: size, minSize: Math.max(18, size * 0.45) }, lang);
}

type Draw = (ctx: CanvasRenderingContext2D, spec: CoverSpec, palette: CoverPalette) => void;

const W = COVER_WIDTH;
const H = COVER_HEIGHT;

const TEMPLATES: Record<string, Draw> = {
  /** Three horizontal bands: the Penguin Classics grammar. */
  bandeau(ctx, spec, p) {
    ctx.fillStyle = p.paper;
    ctx.fillRect(0, 0, W, H);
    const topBand = H * 0.24;
    const bottomBand = H * 0.86;
    ctx.fillStyle = p.accent;
    ctx.fillRect(0, 0, W, topBand);
    ctx.fillRect(0, bottomBand, W, H - bottomBand);
    ctx.fillStyle = p.ink;
    ctx.fillRect(0, topBand, W, 8);
    ctx.fillRect(0, bottomBand - 8, W, 8);

    if (spec.author) {
      const style: TextStyle = { family: SANS, weight: 600, uppercase: true, tracking: 0.22 };
      const fitted = line(ctx, spec.author, style, 62, W - 300, spec.lang);
      drawLines(ctx, fitted, style, W / 2, topBand / 2 - fitted.height / 2 + 10, "center", p.onAccent);
    }
    const titleStyle: TextStyle = { family: SERIF, weight: 560, leading: 1.08 };
    const title = fitText(ctx, spec.title, titleStyle, { maxWidth: W - 300, maxHeight: H * 0.4, maxLines: 5, maxSize: 210, minSize: 70 }, spec.lang);
    const subStyle: TextStyle = { family: SERIF, weight: 400, italic: true };
    const sub = spec.subtitle ? fitText(ctx, spec.subtitle, subStyle, { maxWidth: W - 360, maxHeight: 200, maxLines: 2, maxSize: 66, minSize: 34 }, spec.lang) : null;
    const gap = sub ? 110 : 0;
    const block = title.height + (sub ? gap + sub.height : 0);
    let y = topBand + (bottomBand - topBand) / 2 - block / 2;
    y = drawLines(ctx, title, titleStyle, W / 2, y, "center", p.ink);
    if (sub) {
      ctx.fillStyle = p.accent;
      ctx.fillRect(W / 2 - 60, y + gap / 2 - 3, 120, 6);
      drawLines(ctx, sub, subStyle, W / 2, y + gap, "center", p.ink);
    }
    if (spec.publisher) {
      const style: TextStyle = { family: SANS, weight: 600, uppercase: true, tracking: 0.28 };
      const fitted = line(ctx, spec.publisher, style, 40, W - 400, spec.lang);
      drawLines(ctx, fitted, style, W / 2, bottomBand + (H - bottomBand) / 2 - fitted.height / 2 + 4, "center", p.onAccent);
    }
  },

  /** Cream ground, ruled frame, red title: the French literary collection. */
  blanche(ctx, spec, p) {
    ctx.fillStyle = p.paper;
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = p.ink;
    ctx.lineWidth = 4;
    ctx.strokeRect(88, 88, W - 176, H - 176);
    ctx.strokeStyle = p.accent;
    ctx.lineWidth = 3;
    ctx.strokeRect(112, 112, W - 224, H - 224);
    ctx.strokeRect(122, 122, W - 244, H - 244);

    let y = H * 0.15;
    if (spec.author) {
      const style: TextStyle = { family: SERIF, weight: 480, tracking: 0.02 };
      const fitted = line(ctx, spec.author, style, 86, W - 420, spec.lang);
      y = drawLines(ctx, fitted, style, W / 2, y, "center", p.ink);
    }
    const titleStyle: TextStyle = { family: SERIF, weight: 620, leading: 1.1 };
    const title = fitText(ctx, spec.title, titleStyle, { maxWidth: W - 440, maxHeight: H * 0.36, maxLines: 5, maxSize: 168, minSize: 64 }, spec.lang);
    const titleTop = Math.max(y + 140, H * 0.34 - title.height / 2);
    let bottom = drawLines(ctx, title, titleStyle, W / 2, titleTop, "center", p.accent);
    if (spec.subtitle) {
      const style: TextStyle = { family: SERIF, weight: 400, italic: true };
      const sub = fitText(ctx, spec.subtitle, style, { maxWidth: W - 480, maxHeight: 180, maxLines: 2, maxSize: 70, minSize: 34 }, spec.lang);
      bottom = drawLines(ctx, sub, style, W / 2, bottom + 90, "center", p.ink);
    }
    if (spec.publisher) {
      const style: TextStyle = { family: SERIF, weight: 520, uppercase: true, tracking: 0.24 };
      const fitted = line(ctx, spec.publisher, style, 46, W - 480, spec.lang);
      drawLines(ctx, fitted, style, W / 2, H * 0.86 - fitted.height, "center", p.ink);
    }
  },

  /** Dark ground, huge sans title set flush left: the minimalist thriller. */
  polar(ctx, spec, p) {
    ctx.fillStyle = p.deep;
    ctx.fillRect(0, 0, W, H);
    const margin = 136;
    if (spec.author) {
      const style: TextStyle = { family: SANS, weight: 600, uppercase: true, tracking: 0.3 };
      const fitted = line(ctx, spec.author, style, 46, W - margin * 2, spec.lang);
      drawLines(ctx, fitted, style, margin, 170, "left", p.soft);
    }
    const titleStyle: TextStyle = { family: SANS, weight: 820, uppercase: true, tracking: -0.02, leading: 0.98 };
    const title = fitText(ctx, spec.title, titleStyle, { maxWidth: W - margin * 2, maxHeight: H * 0.5, maxLines: 6, maxSize: 300, minSize: 80 }, spec.lang);
    const subStyle: TextStyle = { family: SANS, weight: 420 };
    const sub = spec.subtitle ? fitText(ctx, spec.subtitle, subStyle, { maxWidth: W - margin * 2, maxHeight: 160, maxLines: 2, maxSize: 54, minSize: 30 }, spec.lang) : null;
    const bottom = H * 0.86;
    const titleTop = bottom - title.height - (sub ? sub.height + 60 : 0);
    ctx.fillStyle = p.accent;
    ctx.fillRect(margin, titleTop - 110, 180, 16);
    const end = drawLines(ctx, title, titleStyle, margin - title.size * 0.03, titleTop, "left", p.paper);
    if (sub) drawLines(ctx, sub, subStyle, margin, end + 60, "left", p.soft);
    if (spec.publisher) {
      const style: TextStyle = { family: SANS, weight: 600, uppercase: true, tracking: 0.3 };
      const fitted = line(ctx, spec.publisher, style, 34, W - margin * 2, spec.lang);
      drawLines(ctx, fitted, style, W - margin, H - 150, "right", p.soft);
    }
  },

  /** One large disc and a Swiss grid. */
  soleil(ctx, spec, p) {
    ctx.fillStyle = p.paper;
    ctx.fillRect(0, 0, W, H);
    const margin = 136;
    ctx.fillStyle = p.accent;
    ctx.beginPath();
    ctx.arc(W * 0.58, H * 0.3, W * 0.36, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = p.ink;
    ctx.fillRect(margin, H * 0.56, W - margin * 2, 6);

    const titleStyle: TextStyle = { family: SANS, weight: 720, tracking: -0.025, leading: 1.02 };
    const title = fitText(ctx, spec.title, titleStyle, { maxWidth: W - margin * 2, maxHeight: H * 0.24, maxLines: 4, maxSize: 190, minSize: 64 }, spec.lang);
    let y = drawLines(ctx, title, titleStyle, margin - title.size * 0.02, H * 0.56 + 80, "left", p.ink);
    if (spec.subtitle) {
      const style: TextStyle = { family: SANS, weight: 420 };
      const sub = fitText(ctx, spec.subtitle, style, { maxWidth: W - margin * 2, maxHeight: 140, maxLines: 2, maxSize: 56, minSize: 30 }, spec.lang);
      y = drawLines(ctx, sub, style, margin, y + 40, "left", p.ink);
    }
    if (spec.author) {
      const style: TextStyle = { family: SANS, weight: 560 };
      const fitted = line(ctx, spec.author, style, 60, (W - margin * 2) * 0.62, spec.lang);
      drawLines(ctx, fitted, style, margin, H - 150 - fitted.height, "left", p.ink);
    }
    if (spec.publisher) {
      const style: TextStyle = { family: SANS, weight: 560, uppercase: true, tracking: 0.2 };
      const fitted = line(ctx, spec.publisher, style, 32, (W - margin * 2) * 0.34, spec.lang);
      drawLines(ctx, fitted, style, W - margin, H - 150 - fitted.height - 8, "right", p.ink);
    }
  },

  /** Almost nothing: an italic title in the optical centre, a short rule, the author. */
  epure(ctx, spec, p) {
    ctx.fillStyle = p.paper;
    ctx.fillRect(0, 0, W, H);
    const titleStyle: TextStyle = { family: SERIF, weight: 420, italic: true, leading: 1.14 };
    const title = fitText(ctx, spec.title, titleStyle, { maxWidth: W - 520, maxHeight: H * 0.3, maxLines: 4, maxSize: 130, minSize: 56 }, spec.lang);
    const authorStyle: TextStyle = { family: SERIF, weight: 440, tracking: 0.06 };
    const author = spec.author ? line(ctx, spec.author, authorStyle, 56, W - 560, spec.lang) : null;
    const subStyle: TextStyle = { family: SERIF, weight: 400 };
    const sub = spec.subtitle ? fitText(ctx, spec.subtitle, subStyle, { maxWidth: W - 560, maxHeight: 120, maxLines: 2, maxSize: 48, minSize: 28 }, spec.lang) : null;
    const block = title.height + (sub ? 50 + sub.height : 0) + (author ? 200 + author.height : 0);
    let y = H * 0.44 - block / 2;
    y = drawLines(ctx, title, titleStyle, W / 2, y, "center", p.ink);
    if (sub) y = drawLines(ctx, sub, subStyle, W / 2, y + 50, "center", p.ink);
    if (author) {
      ctx.fillStyle = p.accent;
      ctx.fillRect(W / 2 - 46, y + 96, 92, 5);
      drawLines(ctx, author, authorStyle, W / 2, y + 200, "center", p.ink);
    }
    if (spec.publisher) {
      const style: TextStyle = { family: SANS, weight: 540, uppercase: true, tracking: 0.32 };
      const fitted = line(ctx, spec.publisher, style, 30, W - 600, spec.lang);
      drawLines(ctx, fitted, style, W / 2, H * 0.9 - fitted.height, "center", p.ink);
    }
  },

  /** A tall arch of colour on a dark ground. */
  arche(ctx, spec, p) {
    ctx.fillStyle = p.deep;
    ctx.fillRect(0, 0, W, H);
    const left = W * 0.16;
    const right = W * 0.84;
    const radius = (right - left) / 2;
    const top = H * 0.2;
    const bottom = H * 0.84;
    ctx.fillStyle = p.accent;
    ctx.beginPath();
    ctx.moveTo(left, bottom);
    ctx.lineTo(left, top + radius);
    ctx.arc(W / 2, top + radius, radius, Math.PI, 0);
    ctx.lineTo(right, bottom);
    ctx.closePath();
    ctx.fill();

    if (spec.author) {
      const style: TextStyle = { family: SANS, weight: 560, uppercase: true, tracking: 0.26 };
      const fitted = line(ctx, spec.author, style, 46, W - 300, spec.lang);
      drawLines(ctx, fitted, style, W / 2, H * 0.1, "center", p.paper);
    }
    const inner = right - left - 150;
    const titleStyle: TextStyle = { family: SERIF, weight: 600, leading: 1.08 };
    const title = fitText(ctx, spec.title, titleStyle, { maxWidth: inner, maxHeight: H * 0.34, maxLines: 6, maxSize: 160, minSize: 56 }, spec.lang);
    const subStyle: TextStyle = { family: SERIF, weight: 400, italic: true };
    const sub = spec.subtitle ? fitText(ctx, spec.subtitle, subStyle, { maxWidth: inner - 40, maxHeight: 140, maxLines: 2, maxSize: 58, minSize: 30 }, spec.lang) : null;
    const block = title.height + (sub ? 70 + sub.height : 0);
    let y = (top + radius * 0.6 + bottom) / 2 - block / 2;
    y = drawLines(ctx, title, titleStyle, W / 2, y, "center", p.onAccent);
    if (sub) drawLines(ctx, sub, subStyle, W / 2, y + 70, "center", p.onAccent);
    if (spec.publisher) {
      const style: TextStyle = { family: SANS, weight: 560, uppercase: true, tracking: 0.3 };
      const fitted = line(ctx, spec.publisher, style, 32, W - 400, spec.lang);
      drawLines(ctx, fitted, style, W / 2, H * 0.92 - fitted.height / 2, "center", p.soft);
    }
  },
};

export function coverPalette(id: string | undefined): CoverPalette {
  return COVER_PALETTES.find((palette) => palette.id === id) || COVER_PALETTES[0];
}

export function coverTemplateId(id: string | undefined): string {
  return COVER_TEMPLATES.some((template) => template.id === id) ? (id as string) : COVER_TEMPLATES[0].id;
}

/** Loads the two cover typefaces for exactly the characters that will be drawn (accents, Cyrillic…). */
export async function loadCoverFonts(spec: CoverSpec): Promise<void> {
  if (typeof document === "undefined" || !document.fonts) return;
  const sample = `${spec.title} ${spec.subtitle} ${spec.author} ${spec.publisher}`;
  const text = `${sample} ${sample.toLocaleUpperCase(spec.lang)} AaBb`;
  const faces = [
    `400 40px "Literata Variable"`, `600 40px "Literata Variable"`, `italic 400 40px "Literata Variable"`,
    `400 40px "Inter Variable"`, `600 40px "Inter Variable"`, `800 40px "Inter Variable"`,
  ];
  await Promise.all(faces.map((face) => document.fonts.load(face, text).catch(() => [])));
}

/** Draws the cover on `canvas` (resized to width × 1.6 width). Call loadCoverFonts first. */
export function drawCover(canvas: HTMLCanvasElement, spec: CoverSpec, width = W) {
  canvas.width = Math.round(width);
  canvas.height = Math.round(width * (H / W));
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.save();
  ctx.scale(width / W, width / W);
  const draw = TEMPLATES[coverTemplateId(spec.template)];
  draw(ctx, { ...spec, title: spec.title.trim() || "—" }, coverPalette(spec.palette));
  ctx.restore();
}

function canvasBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("COVER_ENCODING_FAILED"))), type, quality));
}

/** Renders the full-size cover and returns it as JPEG bytes. */
export async function renderCover(spec: CoverSpec): Promise<Uint8Array> {
  await loadCoverFonts(spec);
  const canvas = document.createElement("canvas");
  drawCover(canvas, spec, W);
  return new Uint8Array(await (await canvasBlob(canvas, "image/jpeg", 0.9)).arrayBuffer());
}

/** Small preview of the cover as a data URL (thumbnails, live preview). */
export async function coverPreviewUrl(spec: CoverSpec, width: number): Promise<string> {
  await loadCoverFonts(spec);
  const canvas = document.createElement("canvas");
  drawCover(canvas, spec, width);
  return canvas.toDataURL("image/jpeg", 0.9);
}

async function loadImage(source: Blob | string): Promise<ImageBitmap | HTMLImageElement> {
  if (typeof source !== "string") return createImageBitmap(source);
  const image = new Image();
  image.decoding = "async";
  image.src = source;
  await image.decode();
  return image;
}

const MAX_COVER_BYTES = 600 * 1024;

export type ImportedCover = { dataUrl: string; /** The source was smaller than 1600 × 2560 and had to be enlarged. */ lowResolution: boolean };

/** Crops (centre) and scales an image to 1600 × 2560 and encodes it as a JPEG under ~600 KB. */
export async function importCoverImage(source: Blob | string): Promise<ImportedCover> {
  const image = await loadImage(source);
  const sourceWidth = image.width;
  const sourceHeight = image.height;
  if (!sourceWidth || !sourceHeight) throw new Error("COVER_IMAGE_INVALID");
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("COVER_IMAGE_INVALID");
  const scale = Math.max(W / sourceWidth, H / sourceHeight);
  const drawWidth = sourceWidth * scale;
  const drawHeight = sourceHeight * scale;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, W, H);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(image, (W - drawWidth) / 2, (H - drawHeight) / 2, drawWidth, drawHeight);
  let blob: Blob | null = null;
  for (const quality of [0.9, 0.84, 0.78, 0.7, 0.62, 0.54, 0.46, 0.38]) {
    blob = await canvasBlob(canvas, "image/jpeg", quality);
    if (blob.size <= MAX_COVER_BYTES) break;
  }
  if (!blob) throw new Error("COVER_ENCODING_FAILED");
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob as Blob);
  });
  return { dataUrl, lowResolution: sourceWidth < W * 0.75 || sourceHeight < H * 0.75 };
}

/** JPEG bytes of a stored cover image; anything else (PNG from older versions) is re-encoded. */
export async function coverImageBytes(dataUrl: string): Promise<Uint8Array> {
  if (dataUrl.startsWith("data:image/jpeg;base64,")) {
    const binary = atob(dataUrl.slice(dataUrl.indexOf(",") + 1));
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
    return bytes;
  }
  const { dataUrl: jpeg } = await importCoverImage(dataUrl);
  return coverImageBytes(jpeg);
}
