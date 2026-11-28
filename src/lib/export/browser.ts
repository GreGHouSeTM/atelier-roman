import type { BookProject } from "@/lib/types";
import { collectBook, type Book } from "./book";
import { coverImageBytes, coverPalette, coverTemplateId, renderCover, type CoverSpec } from "./cover";
import { buildDocx } from "./docx";
import { buildEpub } from "./epub";
import { slugify } from "./metadata";
import { printHtml } from "./print";
import { toMarkdown, toPlainText } from "./text-formats";

/** Browser-side glue: turns the book into files and hands them to the author. No React. */

export function coverSpec(project: BookProject, book: Book = collectBook(project)): CoverSpec {
  const cover = project.publication?.cover;
  return {
    title: book.meta.title,
    subtitle: book.meta.subtitle,
    author: book.meta.author,
    publisher: book.meta.publisher,
    template: coverTemplateId(cover?.template),
    palette: coverPalette(cover?.palette).id,
    lang: book.lang,
  };
}

/** JPEG bytes of the cover the author chose (imported image or typographic template). */
export async function coverBytes(project: BookProject, book: Book): Promise<Uint8Array> {
  const cover = project.publication?.cover;
  if (cover?.mode === "image" && cover.imageDataUrl) return coverImageBytes(cover.imageDataUrl);
  return renderCover(coverSpec(project, book));
}

export function downloadFile(content: BlobPart, filename: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.rel = "noopener";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export function bookFileName(book: Book, extension: string): string {
  return `${slugify(book.meta.title)}.${extension}`;
}

export async function exportEpub(project: BookProject): Promise<{ filename: string; book: Book }> {
  const book = collectBook(project);
  const bytes = await buildEpub(book, { cover: await coverBytes(project, book) });
  const filename = bookFileName(book, "epub");
  downloadFile(bytes as BlobPart, filename, "application/epub+zip");
  return { filename, book };
}

export async function exportDocx(project: BookProject): Promise<string> {
  const book = collectBook(project);
  const bytes = await buildDocx(book, project.publication?.print);
  const filename = bookFileName(book, "docx");
  downloadFile(bytes as BlobPart, filename, "application/vnd.openxmlformats-officedocument.wordprocessingml.document");
  return filename;
}

export function exportMarkdown(project: BookProject): string {
  const book = collectBook(project);
  const filename = bookFileName(book, "md");
  downloadFile(toMarkdown(book), filename, "text/markdown;charset=utf-8");
  return filename;
}

export function exportText(project: BookProject): string {
  const book = collectBook(project);
  const filename = bookFileName(book, "txt");
  downloadFile(toPlainText(book), filename, "text/plain;charset=utf-8");
  return filename;
}

/**
 * The app's @font-face rules with absolute URLs, so a separate document (print window, preview iframe)
 * can use Literata and Inter too.
 */
export function appFontFaces(): string {
  const rules: string[] = [];
  for (const sheet of Array.from(document.styleSheets)) {
    let cssRules: CSSRuleList;
    try {
      cssRules = sheet.cssRules;
    } catch {
      continue;
    }
    const base = sheet.href || document.baseURI;
    for (const rule of Array.from(cssRules)) {
      if (!(rule instanceof CSSFontFaceRule)) continue;
      const family = rule.style.getPropertyValue("font-family");
      if (!/Literata|Inter/i.test(family)) continue;
      rules.push(rule.cssText.replace(/url\((["']?)([^"')]+)\1\)/g, (_, quote: string, href: string) => `url(${quote}${new URL(href, base).href}${quote})`));
    }
  }
  return rules.join("\n");
}

/** Opens the print edition in a new window; the browser's print dialog saves it as PDF. Returns false if blocked. */
export function openPrintEdition(project: BookProject): boolean {
  const book = collectBook(project);
  const html = printHtml(book, project.publication?.print, { fontFaces: appFontFaces(), autoPrint: true });
  const url = URL.createObjectURL(new Blob([html], { type: "text/html;charset=utf-8" }));
  const win = window.open(url, "_blank");
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return Boolean(win);
}
