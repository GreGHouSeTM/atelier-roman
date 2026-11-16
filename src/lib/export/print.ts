import type { PublicationSettings } from "@/lib/types";
import type { Book } from "./book";
import { blocksToXhtml, escapeXml } from "./markup";

/**
 * Print edition: an HTML document laid out with CSS paged media (page size, margins, page numbers,
 * each chapter on a new page), opened in a new window and saved as PDF with the browser's print dialog.
 */

export type PaperId = "A5" | "13x20" | "A4";
export type PrintFontId = "literata" | "garamond" | "georgia" | "palatino" | "times";

export type PrintSettings = {
  paper: PaperId;
  font: PrintFontId;
  /** Points. */
  fontSize: string;
  lineHeight: string;
  /** Font name written into the Word document. */
  docxFont: string;
};

export const PAPERS: Array<{ id: PaperId; label: string; size: string; margins: string }> = [
  { id: "A5", label: "A5 (14,8 × 21 cm)", size: "148mm 210mm", margins: "18mm 16mm 20mm 19mm" },
  { id: "13x20", label: "13 × 20 cm", size: "130mm 200mm", margins: "16mm 14mm 19mm 17mm" },
  { id: "A4", label: "A4 (21 × 29,7 cm)", size: "210mm 297mm", margins: "25mm 24mm 27mm 26mm" },
];

export const PRINT_FONTS: Array<{ id: PrintFontId; label: string; css: string; docx: string }> = [
  { id: "literata", label: "Literata", css: `"Literata Variable", Literata, Georgia, serif`, docx: "Georgia" },
  { id: "garamond", label: "Garamond", css: `"EB Garamond", Garamond, "Adobe Garamond Pro", "Times New Roman", serif`, docx: "Garamond" },
  { id: "georgia", label: "Georgia", css: `Georgia, serif`, docx: "Georgia" },
  { id: "palatino", label: "Palatino", css: `"Palatino Linotype", Palatino, "Book Antiqua", serif`, docx: "Palatino Linotype" },
  { id: "times", label: "Times New Roman", css: `"Times New Roman", Times, serif`, docx: "Times New Roman" },
];

export const FONT_SIZES = ["10", "10.5", "11", "11.5", "12"];
export const LINE_HEIGHTS = ["1.35", "1.45", "1.55", "1.65"];

/** Settings with defaults applied. Accepts older free-form values ("Georgia", "A5"…). */
export function printSettings(print: PublicationSettings["print"]): PrintSettings {
  const paper = PAPERS.find((item) => item.id === print?.paper)?.id || "A5";
  const fontValue = (print?.font || "").toLowerCase();
  const font = PRINT_FONTS.find((item) => item.id === fontValue || item.label.toLowerCase() === fontValue || fontValue.startsWith(item.id))?.id || "literata";
  const fontSize = FONT_SIZES.includes(print?.fontSize || "") ? (print?.fontSize as string) : "11";
  const lineHeight = LINE_HEIGHTS.includes(print?.lineHeight || "") ? (print?.lineHeight as string) : "1.45";
  return { paper, font, fontSize, lineHeight, docxFont: PRINT_FONTS.find((item) => item.id === font)?.docx || "Georgia" };
}

export type PrintOptions = {
  /** @font-face rules (with absolute URLs) so the print window can use the app's Literata. */
  fontFaces?: string;
  /** Run window.print() once the fonts are ready. */
  autoPrint?: boolean;
};

export function printHtml(book: Book, print: PublicationSettings["print"], options: PrintOptions = {}): string {
  const settings = printSettings(print);
  const paper = PAPERS.find((item) => item.id === settings.paper) || PAPERS[0];
  const font = PRINT_FONTS.find((item) => item.id === settings.font) || PRINT_FONTS[0];
  const { meta, words } = book;
  const x = escapeXml;

  const front: string[] = [];
  front.push(`<section class="title-page front">
<h1>${x(meta.title)}</h1>
${meta.subtitle ? `<p class="subtitle">${x(meta.subtitle)}</p>` : ""}
${meta.author ? `<p class="author">${x(meta.author)}</p>` : ""}
${meta.publisher ? `<p class="publisher">${x(meta.publisher)}</p>` : ""}
</section>`);
  front.push(`<section class="copyright front">
<p><em>${x(meta.title)}</em>${meta.subtitle ? ` — ${x(meta.subtitle)}` : ""}</p>
${meta.author ? `<p>${x(meta.author)}</p>` : ""}
<p>${x(meta.rights)}</p>
${meta.isbnDisplay ? `<p>ISBN ${x(meta.isbnDisplay)}</p>` : ""}
${meta.publisher ? `<p>${x(meta.publisher)}, ${x(meta.year)}</p>` : ""}
</section>`);
  if (book.front.dedication.length) front.push(`<section class="dedication front">${blocksToXhtml(book.front.dedication, { firstClass: "noindent" })}</section>`);
  if (book.front.epigraph.length) {
    front.push(`<section class="epigraph front"><blockquote>${blocksToXhtml(book.front.epigraph, { firstClass: "noindent" })}</blockquote>${book.front.epigraphSource ? `<p class="source">${x(book.front.epigraphSource)}</p>` : ""}</section>`);
  }

  const chapters = book.sections.map((section) => `<section class="chapter">
${section.title ? `<header><h2>${section.eyebrow ? `<span class="number">${x(section.eyebrow)}</span>` : ""}<span class="title">${x(section.title)}</span></h2></header>` : ""}
${blocksToXhtml(section.blocks, { leadIn: true })}
</section>`);
  const back: string[] = [];
  if (book.back.acknowledgements.length) back.push(`<section class="chapter back"><header><h2><span class="title">${x(words.acknowledgements)}</span></h2></header>${blocksToXhtml(book.back.acknowledgements)}</section>`);
  if (book.back.aboutAuthor.length) back.push(`<section class="chapter back"><header><h2><span class="title">${x(words.aboutAuthor)}</span></h2></header>${blocksToXhtml(book.back.aboutAuthor)}</section>`);

  const css = `
@page { size: ${paper.size}; margin: ${paper.margins}; @bottom-center { content: counter(page); font-family: ${font.css}; font-size: 8.5pt; color: #555; } }
@page front { @bottom-center { content: none; } }
@page :first { @bottom-center { content: none; } }
* { box-sizing: border-box; }
html { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
body { margin: 0; font-family: ${font.css}; font-size: ${settings.fontSize}pt; line-height: ${settings.lineHeight}; color: #1a1a1a; background: #fff; font-variant-numeric: oldstyle-nums; font-kerning: normal; }
p { margin: 0; text-indent: 1.2em; text-align: justify; hyphens: auto; -webkit-hyphens: auto; orphans: 2; widows: 2; }
p.first, p.noindent { text-indent: 0; }
.front { page: front; break-after: page; }
.title-page { padding-top: 28%; text-align: center; }
.title-page h1 { font-size: 2.3em; font-weight: 500; line-height: 1.15; margin: 0 0 0.35em; text-wrap: balance; }
.title-page p { text-indent: 0; text-align: center; }
.title-page .subtitle { font-style: italic; font-size: 1.15em; }
.title-page .author { margin-top: 3em; font-variant: small-caps; letter-spacing: 0.08em; font-size: 1.15em; }
.title-page .publisher { margin-top: 9em; font-size: 0.75em; letter-spacing: 0.2em; text-transform: uppercase; }
.copyright { padding-top: 55%; font-size: 0.8em; }
.copyright p { text-indent: 0; text-align: left; margin-bottom: 0.8em; hyphens: none; }
.dedication { padding-top: 30%; text-align: center; font-style: italic; }
.dedication p { text-indent: 0; text-align: center; }
.epigraph { padding-top: 26%; margin: 0 12%; }
.epigraph blockquote { margin: 0; font-style: italic; }
.epigraph p { text-indent: 0; text-align: left; }
.epigraph .source { text-align: right; font-style: normal; font-size: 0.9em; margin-top: 0.8em; }
.chapter { break-before: page; }
.chapter header { padding-top: 22%; margin-bottom: 3.2em; text-align: center; break-after: avoid; }
.chapter h2 { margin: 0; font-weight: 500; font-size: 1.6em; line-height: 1.25; text-wrap: balance; hyphens: none; }
.chapter h2 .number { display: block; font-size: 0.5em; font-weight: 400; font-variant: small-caps; letter-spacing: 0.16em; margin-bottom: 1.2em; }
.chapter h2 .title { display: block; }
.back header { padding-top: 12%; }
.lead-in { font-variant: small-caps; letter-spacing: 0.03em; }
.scene-break { text-align: center; text-indent: 0; margin: 1.1em 0; break-inside: avoid; }
.scene-break span { letter-spacing: 0.9em; padding-left: 0.9em; }
@media screen {
  html { background: #e9e7e2; }
  body { max-width: 34em; margin: 2em auto; padding: 3em 3.2em; box-shadow: 0 2px 18px rgba(0,0,0,.12); }
  .front, .chapter { min-height: 40em; border-bottom: 1px dashed #ccc; margin-bottom: 2em; padding-bottom: 2em; }
}
`;
  const script = options.autoPrint
    ? `<script>window.addEventListener("load",function(){(document.fonts?document.fonts.ready:Promise.resolve()).then(function(){setTimeout(function(){window.print()},250)})});</script>`
    : "";
  return `<!DOCTYPE html>
<html lang="${x(book.lang)}">
<head>
<meta charset="utf-8"/>
<title>${x(meta.title)}${meta.author ? ` — ${x(meta.author)}` : ""}</title>
<style>${options.fontFaces || ""}${css}</style>
</head>
<body>
${front.join("\n")}
${chapters.join("\n")}
${back.join("\n")}
${script}
</body>
</html>`;
}
