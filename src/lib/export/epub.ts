import JSZip from "jszip";
import type { Book } from "./book";
import { bookCss } from "./css";
import { isRtl } from "./language";
import { blocksToXhtml, escapeXml } from "./markup";
import { fileAs } from "./metadata";

/**
 * EPUB 3.3 builder. Produces a reflowable book that passes EPUBCheck without errors or warnings:
 * mimetype first and stored, OPF with full Dublin Core + accessibility metadata, nav (toc + landmarks),
 * NCX for older readers, one XHTML file per chapter, one stylesheet, JPEG cover.
 * Works in the browser and in Node (JSZip). Deterministic apart from the modification date.
 */

export const COVER_WIDTH = 1600;
export const COVER_HEIGHT = 2560;
export const STYLESHEET = "style.css";
const COVER_IMAGE = "images/cover.jpg";

export type PageKind = "cover" | "title" | "copyright" | "dedication" | "epigraph" | "toc" | "chapter" | "acknowledgements" | "about";

export type BookPage = {
  id: string;
  file: string;
  kind: PageKind;
  /** Document title (<title>) and table-of-contents label. */
  label: string;
  /** Listed in nav toc / NCX. */
  inToc: boolean;
  bodyType: "frontmatter" | "bodymatter" | "backmatter" | "cover";
  bodyClass?: string;
  /** Inner XHTML of <body>, rendered on demand (the preview only renders the page it shows). */
  body: () => string;
  /** Index into book.sections for chapters. */
  sectionIndex?: number;
};

function paragraphsOrEmpty(html: string): string {
  return html ? `${html}\n` : "";
}

function coverBody(book: Book): string {
  const alt = escapeXml(book.words.coverAlt(book.meta.title, book.meta.author));
  return `<div class="cover">
<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" version="1.1" width="100%" height="100%" viewBox="0 0 ${COVER_WIDTH} ${COVER_HEIGHT}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="${alt}">
<title>${alt}</title>
<image width="${COVER_WIDTH}" height="${COVER_HEIGHT}" xlink:href="${COVER_IMAGE}"/>
</svg>
</div>`;
}

function titleBody(book: Book): string {
  const { meta } = book;
  return `<section class="titlepage" epub:type="titlepage">
<h1 class="book-title">${escapeXml(meta.title)}</h1>
${meta.subtitle ? `<p class="book-subtitle">${escapeXml(meta.subtitle)}</p>\n` : ""}${meta.author ? `<p class="book-author">${escapeXml(meta.author)}</p>\n` : ""}${meta.publisher ? `<p class="book-publisher">${escapeXml(meta.publisher)}</p>\n` : ""}</section>`;
}

function copyrightBody(book: Book): string {
  const { meta } = book;
  const lines = [
    `<p class="copyright-title">${escapeXml(meta.title)}${meta.subtitle ? ` — ${escapeXml(meta.subtitle)}` : ""}</p>`,
    meta.author ? `<p>${escapeXml(meta.author)}</p>` : "",
    `<p>${escapeXml(meta.rights)}</p>`,
    meta.isbnDisplay ? `<p>ISBN ${escapeXml(meta.isbnDisplay)}</p>` : "",
    meta.publisher ? `<p>${escapeXml(meta.publisher)}, ${escapeXml(meta.year)}</p>` : "",
  ].filter(Boolean);
  return `<section class="copyright" epub:type="copyright-page" aria-label="${escapeXml(book.words.copyright)}">
${lines.join("\n")}
</section>`;
}

function headingHtml(id: string, eyebrow: string, title: string): string {
  return `<header class="chapter-head">
<h2 id="${id}">${eyebrow ? `<span class="chapter-number">${escapeXml(eyebrow)}</span> ` : ""}<span class="chapter-title">${escapeXml(title)}</span></h2>
</header>`;
}

/** Every page of the book, in reading order. Shared by the EPUB builder and the live preview. */
export function bookPages(book: Book, options: { cover: boolean }): BookPage[] {
  const { words } = book;
  const pages: BookPage[] = [];
  if (options.cover) {
    pages.push({ id: "cover", file: "cover.xhtml", kind: "cover", label: words.cover, inToc: false, bodyType: "cover", bodyClass: "cover-page", body: () => coverBody(book) });
  }
  pages.push({ id: "titlepage", file: "titlepage.xhtml", kind: "title", label: words.titlePage, inToc: false, bodyType: "frontmatter", body: () => titleBody(book) });
  pages.push({ id: "copyright", file: "copyright.xhtml", kind: "copyright", label: words.copyright, inToc: false, bodyType: "frontmatter", body: () => copyrightBody(book) });
  if (book.front.dedication.length) {
    pages.push({
      id: "dedication", file: "dedication.xhtml", kind: "dedication", label: words.dedication, inToc: false, bodyType: "frontmatter",
      body: () => `<section class="dedication" epub:type="dedication" role="doc-dedication" aria-label="${escapeXml(words.dedication)}">\n${paragraphsOrEmpty(blocksToXhtml(book.front.dedication, { firstClass: "noindent" }))}</section>`,
    });
  }
  if (book.front.epigraph.length) {
    const source = book.front.epigraphSource ? `<p class="epigraph-source">${escapeXml(book.front.epigraphSource)}</p>\n` : "";
    pages.push({
      id: "epigraph", file: "epigraph.xhtml", kind: "epigraph", label: words.epigraph, inToc: false, bodyType: "frontmatter",
      body: () => `<section class="epigraph" epub:type="epigraph" role="doc-epigraph" aria-label="${escapeXml(words.epigraph)}">\n<blockquote>\n${paragraphsOrEmpty(blocksToXhtml(book.front.epigraph, { firstClass: "noindent" }))}</blockquote>\n${source}</section>`,
    });
  }
  if (book.showToc) {
    pages.push({ id: "nav", file: "nav.xhtml", kind: "toc", label: words.contents, inToc: false, bodyType: "frontmatter", body: () => "" });
  }
  book.sections.forEach((section, index) => {
    const headingId = `${section.id}-title`;
    const head = section.title ? headingHtml(headingId, section.eyebrow, section.title) : "";
    const labelled = section.title ? `aria-labelledby="${headingId}"` : `aria-label="${escapeXml(section.navLabel)}"`;
    pages.push({
      id: section.id,
      file: `${section.id}.xhtml`,
      kind: "chapter",
      label: section.navLabel,
      inToc: true,
      bodyType: "bodymatter",
      sectionIndex: index,
      body: () => `<section class="chapter" epub:type="chapter" role="doc-chapter" ${labelled}>\n${head ? `${head}\n` : ""}${paragraphsOrEmpty(blocksToXhtml(section.blocks, { leadIn: true }))}</section>`,
    });
  });
  if (book.back.acknowledgements.length) {
    pages.push({
      id: "acknowledgements", file: "acknowledgements.xhtml", kind: "acknowledgements", label: words.acknowledgements, inToc: true, bodyType: "backmatter",
      body: () => `<section class="backmatter" epub:type="acknowledgments" role="doc-acknowledgments" aria-labelledby="acknowledgements-title">\n${headingHtml("acknowledgements-title", "", words.acknowledgements)}\n${paragraphsOrEmpty(blocksToXhtml(book.back.acknowledgements))}</section>`,
    });
  }
  if (book.back.aboutAuthor.length) {
    pages.push({
      id: "about", file: "about-the-author.xhtml", kind: "about", label: words.aboutAuthor, inToc: true, bodyType: "backmatter",
      body: () => `<section class="backmatter about" aria-labelledby="about-title">\n${headingHtml("about-title", "", words.aboutAuthor)}\n${paragraphsOrEmpty(blocksToXhtml(book.back.aboutAuthor))}</section>`,
    });
  }
  return pages;
}

function navBody(book: Book, pages: BookPage[]): string {
  const { words } = book;
  const toc = pages.filter((page) => page.inToc).map((page) => `<li><a href="${page.file}">${escapeXml(page.label)}</a></li>`).join("\n");
  const firstChapter = pages.find((page) => page.kind === "chapter");
  const landmarks = [
    pages.find((page) => page.kind === "cover") ? `<li><a epub:type="cover" href="cover.xhtml">${escapeXml(words.cover)}</a></li>` : "",
    `<li><a epub:type="titlepage" href="titlepage.xhtml">${escapeXml(words.titlePage)}</a></li>`,
    book.showToc ? `<li><a epub:type="toc" href="nav.xhtml#toc">${escapeXml(words.contents)}</a></li>` : "",
    firstChapter ? `<li><a epub:type="bodymatter" href="${firstChapter.file}">${escapeXml(words.beginning)}</a></li>` : "",
  ].filter(Boolean).join("\n");
  return `<nav epub:type="toc" id="toc" role="doc-toc" aria-labelledby="toc-title">
<h1 id="toc-title">${escapeXml(words.contents)}</h1>
<ol>
${toc}
</ol>
</nav>
<nav epub:type="landmarks" class="landmarks" hidden="hidden" aria-label="Landmarks">
<ol>
${landmarks}
</ol>
</nav>`;
}

/** Complete XHTML document for one page. */
export function pageDocument(book: Book, page: BookPage, body = page.body()): string {
  const lang = escapeXml(book.lang);
  const dir = isRtl(book.lang) ? ` dir="rtl"` : "";
  const bodyClass = page.bodyClass ? ` class="${page.bodyClass}"` : "";
  const bodyType = page.bodyType === "cover" ? "" : ` epub:type="${page.bodyType}"`;
  const coverStyle = page.kind === "cover" ? `\n<style>html, body { height: 100%; margin: 0; padding: 0; }</style>` : "";
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="${lang}" xml:lang="${lang}"${dir}>
<head>
<meta charset="UTF-8"/>
<title>${escapeXml(page.kind === "cover" ? book.meta.title : page.label)}</title>
<link rel="stylesheet" type="text/css" href="${STYLESHEET}"/>${coverStyle}
</head>
<body${bodyClass}${bodyType}>
${body}
</body>
</html>
`;
}

function isoSeconds(date: Date): string {
  return date.toISOString().replace(/\.\d{3}Z$/, "Z");
}

function opf(book: Book, pages: BookPage[], options: { cover: boolean; modified: Date }): string {
  const { meta, words } = book;
  const x = escapeXml;
  const metadata: string[] = [
    `<dc:identifier id="pub-id">${x(meta.identifier)}</dc:identifier>`,
    `<dc:title id="title">${x(meta.title)}</dc:title>`,
    `<meta refines="#title" property="title-type">main</meta>`,
  ];
  if (meta.subtitle) {
    metadata.push(`<dc:title id="subtitle">${x(meta.subtitle)}</dc:title>`, `<meta refines="#subtitle" property="title-type">subtitle</meta>`);
  }
  if (meta.author) {
    metadata.push(
      `<dc:creator id="creator">${x(meta.author)}</dc:creator>`,
      `<meta refines="#creator" property="role" scheme="marc:relators">aut</meta>`,
      `<meta refines="#creator" property="file-as">${x(fileAs(meta.author))}</meta>`,
    );
  }
  metadata.push(`<dc:language>${x(book.lang)}</dc:language>`);
  if (meta.publisher) metadata.push(`<dc:publisher>${x(meta.publisher)}</dc:publisher>`);
  if (/^\d{4}$/.test(meta.year)) metadata.push(`<dc:date>${x(meta.year)}</dc:date>`);
  if (meta.description) metadata.push(`<dc:description>${x(meta.description)}</dc:description>`);
  for (const keyword of meta.keywords) metadata.push(`<dc:subject>${x(keyword)}</dc:subject>`);
  metadata.push(`<dc:rights>${x(meta.rights)}</dc:rights>`);
  metadata.push(`<meta property="dcterms:modified">${isoSeconds(options.modified)}</meta>`);
  metadata.push(
    `<meta property="schema:accessMode">textual</meta>`,
    ...(options.cover ? [`<meta property="schema:accessMode">visual</meta>`] : []),
    `<meta property="schema:accessModeSufficient">textual</meta>`,
    `<meta property="schema:accessibilityFeature">structuralNavigation</meta>`,
    `<meta property="schema:accessibilityFeature">tableOfContents</meta>`,
    `<meta property="schema:accessibilityFeature">readingOrder</meta>`,
    `<meta property="schema:accessibilityFeature">displayTransformability</meta>`,
    ...(options.cover ? [`<meta property="schema:accessibilityFeature">alternativeText</meta>`] : []),
    `<meta property="schema:accessibilityHazard">none</meta>`,
    `<meta property="schema:accessibilitySummary">${x(words.accessibility)}</meta>`,
  );
  if (options.cover) metadata.push(`<meta name="cover" content="cover-image"/>`);

  const manifest: string[] = [
    `<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>`,
    `<item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>`,
    `<item id="css" href="${STYLESHEET}" media-type="text/css"/>`,
  ];
  if (options.cover) manifest.push(`<item id="cover-image" href="${COVER_IMAGE}" media-type="image/jpeg" properties="cover-image"/>`);
  for (const page of pages) {
    if (page.kind === "toc") continue;
    manifest.push(`<item id="${page.id}" href="${page.file}" media-type="application/xhtml+xml"${page.kind === "cover" ? ` properties="svg"` : ""}/>`);
  }
  const spine = pages.map((page) => `<itemref idref="${page.id}"/>`);

  const dir = isRtl(book.lang) ? ` dir="rtl"` : "";
  return `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="pub-id" xml:lang="${x(book.lang)}"${dir}>
<metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
${metadata.filter(Boolean).join("\n")}
</metadata>
<manifest>
${manifest.join("\n")}
</manifest>
<spine toc="ncx"${isRtl(book.lang) ? ` page-progression-direction="rtl"` : ""}>
${spine.join("\n")}
</spine>
</package>
`;
}

function ncx(book: Book, pages: BookPage[]): string {
  const points = pages.filter((page) => page.inToc).map((page, index) => `<navPoint id="navpoint-${index + 1}" playOrder="${index + 1}">
<navLabel><text>${escapeXml(page.label)}</text></navLabel>
<content src="${page.file}"/>
</navPoint>`);
  return `<?xml version="1.0" encoding="UTF-8"?>
<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1" xml:lang="${escapeXml(book.lang)}">
<head>
<meta name="dtb:uid" content="${escapeXml(book.meta.identifier)}"/>
<meta name="dtb:depth" content="1"/>
<meta name="dtb:totalPageCount" content="0"/>
<meta name="dtb:maxPageNumber" content="0"/>
</head>
<docTitle><text>${escapeXml(book.meta.title)}</text></docTitle>
${book.meta.author ? `<docAuthor><text>${escapeXml(book.meta.author)}</text></docAuthor>\n` : ""}<navMap>
${points.join("\n")}
</navMap>
</ncx>
`;
}

const CONTAINER = `<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
<rootfiles>
<rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/>
</rootfiles>
</container>
`;

export type EpubFiles = Array<{ path: string; content: string | Uint8Array }>;

/** All files of the EPUB (paths relative to the archive root, mimetype first). */
export function epubFiles(book: Book, options: { cover?: Uint8Array | null; modified: Date }): EpubFiles {
  const cover = Boolean(options.cover && options.cover.length);
  const pages = bookPages(book, { cover });
  const files: EpubFiles = [
    { path: "mimetype", content: "application/epub+zip" },
    { path: "META-INF/container.xml", content: CONTAINER },
    { path: "OEBPS/content.opf", content: opf(book, pages, { cover, modified: options.modified }) },
    { path: "OEBPS/toc.ncx", content: ncx(book, pages) },
    { path: "OEBPS/nav.xhtml", content: pageDocument(book, { id: "nav", file: "nav.xhtml", kind: "toc", label: book.words.contents, inToc: false, bodyType: "frontmatter", body: () => "" }, navBody(book, pages)) },
    { path: `OEBPS/${STYLESHEET}`, content: bookCss(book.theme) },
  ];
  if (cover && options.cover) files.push({ path: `OEBPS/${COVER_IMAGE}`, content: options.cover });
  for (const page of pages) {
    if (page.kind === "toc") continue;
    files.push({ path: `OEBPS/${page.file}`, content: pageDocument(book, page) });
  }
  return files;
}

/** Builds the .epub archive. `cover` is the JPEG bytes (see renderCover / coverJpegBytes). */
export async function buildEpub(book: Book, options: { cover?: Uint8Array | null; modified?: Date } = {}): Promise<Uint8Array> {
  const modified = options.modified || new Date();
  const zip = new JSZip();
  for (const file of epubFiles(book, { cover: options.cover, modified })) {
    zip.file(file.path, file.content, {
      date: modified,
      createFolders: false,
      binary: typeof file.content !== "string",
      compression: file.path === "mimetype" ? "STORE" : "DEFLATE",
    });
  }
  return zip.generateAsync({ type: "uint8array", mimeType: "application/epub+zip", compressionOptions: { level: 9 }, platform: "DOS" });
}

/** Navigation page (nav.xhtml) body, exposed for the live preview. */
export function navPreviewBody(book: Book, pages: BookPage[]): string {
  return navBody(book, pages);
}
