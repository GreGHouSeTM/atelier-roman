import JSZip from "jszip";
import type { Book, BookSection } from "./book";
import { escapeXml, type Block, type Inline } from "./markup";
import { printSettings, type PrintSettings } from "./print";

/**
 * A real Word document (Office Open XML), for editors and print shops that work in Word:
 * named styles (Title, Heading 1, Body Text, First Paragraph…), first-line indents, page breaks
 * between chapters, italics and bold preserved, page numbers in the footer.
 */

const W_NS = `xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"`;

/** Page sizes in twentieths of a point. */
const PAPER: Record<PrintSettings["paper"], { width: number; height: number; margin: number; inner: number }> = {
  A5: { width: 8391, height: 11906, margin: 1077, inner: 1191 },
  "13x20": { width: 7371, height: 11339, margin: 964, inner: 1077 },
  A4: { width: 11906, height: 16838, margin: 1418, inner: 1559 },
};

function run(text: string, props = ""): string {
  return `<w:r>${props ? `<w:rPr>${props}</w:rPr>` : ""}<w:t xml:space="preserve">${escapeXml(text)}</w:t></w:r>`;
}

function inlineRuns(inlines: Inline[]): string {
  return inlines.map((inline) => {
    if ("br" in inline) return "<w:r><w:br/></w:r>";
    return run(inline.text, `${inline.strong ? "<w:b/>" : ""}${inline.em ? "<w:i/>" : ""}`);
  }).join("");
}

function paragraph(style: string, content: string, extra = ""): string {
  return `<w:p><w:pPr><w:pStyle w:val="${style}"/>${extra}</w:pPr>${content}</w:p>`;
}

function blocksXml(blocks: Block[], options: { body?: string; first?: string; firstExtra?: string } = {}): string {
  const bodyStyle = options.body || "BodyText";
  const firstStyle = options.first || "FirstParagraph";
  let afterBreak = true;
  return blocks.map((block, index) => {
    const extra = index === 0 ? options.firstExtra || "" : "";
    if (block.type === "break") {
      afterBreak = true;
      return paragraph("SceneBreak", run("*\u2003*\u2003*"), extra);
    }
    const xml = paragraph(afterBreak ? firstStyle : bodyStyle, inlineRuns(block.inlines), extra);
    afterBreak = false;
    return xml;
  }).join("");
}

const PAGE_BREAK = "<w:pageBreakBefore/>";
/** Page break plus sinkage, for pages that open with a short text (dedication, epigraph). */
const PAGE_BREAK_SUNK = `${PAGE_BREAK}<w:spacing w:before="2800"/>`;

function sectionXml(section: BookSection): string {
  if (!section.title) return blocksXml(section.blocks, { firstExtra: PAGE_BREAK });
  const head = section.eyebrow
    ? paragraph("ChapterNumber", run(section.eyebrow), PAGE_BREAK) + paragraph("Heading1", run(section.title))
    : paragraph("Heading1", run(section.title), `${PAGE_BREAK}<w:spacing w:before="2400" w:after="1100"/>`);
  return head + blocksXml(section.blocks);
}

function documentXml(book: Book, settings: PrintSettings): string {
  const { meta, words } = book;
  const paper = PAPER[settings.paper];
  const body: string[] = [];
  body.push(paragraph("Title", run(meta.title)));
  if (meta.subtitle) body.push(paragraph("Subtitle", run(meta.subtitle)));
  if (meta.author) body.push(paragraph("Author", run(meta.author)));
  if (meta.publisher) body.push(paragraph("Publisher", run(meta.publisher)));
  const colophon = [
    `${meta.title}${meta.subtitle ? ` — ${meta.subtitle}` : ""}`,
    meta.author,
    meta.rights,
    meta.isbnDisplay ? `ISBN ${meta.isbnDisplay}` : "",
    meta.publisher ? `${meta.publisher}, ${meta.year}` : "",
  ].filter(Boolean);
  colophon.forEach((line, index) => body.push(paragraph("Colophon", run(line), index === 0 ? PAGE_BREAK_SUNK : "")));
  if (book.front.dedication.length) {
    body.push(blocksXml(book.front.dedication, { body: "Dedication", first: "Dedication", firstExtra: PAGE_BREAK_SUNK }));
  }
  if (book.front.epigraph.length) {
    body.push(blocksXml(book.front.epigraph, { body: "Epigraph", first: "Epigraph", firstExtra: PAGE_BREAK_SUNK }));
    if (book.front.epigraphSource) body.push(paragraph("EpigraphSource", run(`— ${book.front.epigraphSource}`)));
  }
  for (const section of book.sections) body.push(sectionXml(section));
  if (book.back.acknowledgements.length) body.push(paragraph("Heading1", run(words.acknowledgements), PAGE_BREAK), blocksXml(book.back.acknowledgements));
  if (book.back.aboutAuthor.length) body.push(paragraph("Heading1", run(words.aboutAuthor), PAGE_BREAK), blocksXml(book.back.aboutAuthor));

  const sectPr = `<w:sectPr><w:footerReference w:type="default" r:id="rId3"/><w:pgSz w:w="${paper.width}" w:h="${paper.height}"/><w:pgMar w:top="${paper.margin}" w:right="${paper.margin}" w:bottom="${paper.margin + 200}" w:left="${paper.inner}" w:header="567" w:footer="510" w:gutter="0"/><w:titlePg/></w:sectPr>`;
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document ${W_NS}><w:body>${body.join("")}${sectPr}</w:body></w:document>`;
}

function stylesXml(book: Book, settings: PrintSettings): string {
  const font = escapeXml(settings.docxFont);
  const size = Math.round(Number.parseFloat(settings.fontSize) * 2) || 22;
  const line = Math.round((Number.parseFloat(settings.lineHeight) || 1.5) * 240);
  const lang = escapeXml(book.lang);
  const style = (id: string, name: string, pPr: string, rPr = "", extra = "") =>
    `<w:style w:type="paragraph" w:customStyle="${/^(Normal|Title|Subtitle|Heading1|BodyText)$/.test(id) ? "0" : "1"}" w:styleId="${id}"><w:name w:val="${name}"/>${id === "Normal" ? "" : `<w:basedOn w:val="${id === "FirstParagraph" ? "BodyText" : "Normal"}"/>`}${extra}<w:qFormat/><w:pPr>${pPr}</w:pPr>${rPr ? `<w:rPr>${rPr}</w:rPr>` : ""}</w:style>`;
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles ${W_NS}>
<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="${font}" w:hAnsi="${font}" w:cs="${font}" w:eastAsia="${font}"/><w:sz w:val="${size}"/><w:szCs w:val="${size}"/><w:lang w:val="${lang}"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:widowControl/><w:spacing w:before="0" w:after="0" w:line="${line}" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>
${style("Normal", "Normal", `<w:jc w:val="both"/>`)}
${style("BodyText", "Body Text", `<w:ind w:firstLine="397"/><w:jc w:val="both"/>`)}
${style("FirstParagraph", "First Paragraph", `<w:ind w:firstLine="0"/>`, "", `<w:next w:val="BodyText"/>`)}
${style("Title", "Title", `<w:spacing w:before="3400" w:after="360"/><w:jc w:val="center"/>`, `<w:sz w:val="${size * 2 + 12}"/><w:szCs w:val="${size * 2 + 12}"/>`)}
${style("Subtitle", "Subtitle", `<w:spacing w:after="240"/><w:jc w:val="center"/>`, `<w:i/><w:sz w:val="${size + 6}"/>`)}
${style("Author", "Author", `<w:spacing w:before="1600"/><w:jc w:val="center"/>`, `<w:smallCaps/><w:spacing w:val="20"/><w:sz w:val="${size + 4}"/>`)}
${style("Publisher", "Publisher", `<w:spacing w:before="3600"/><w:jc w:val="center"/>`, `<w:caps/><w:spacing w:val="40"/><w:sz w:val="${Math.max(14, size - 6)}"/>`)}
${style("Colophon", "Colophon", `<w:spacing w:after="160"/><w:jc w:val="left"/>`, `<w:sz w:val="${Math.max(14, size - 4)}"/>`)}
${style("ChapterNumber", "Chapter Number", `<w:keepNext/><w:spacing w:before="2400" w:after="240"/><w:jc w:val="center"/>`, `<w:smallCaps/><w:spacing w:val="30"/><w:sz w:val="${size}"/>`, `<w:next w:val="Heading1"/>`)}
${style("Heading1", "heading 1", `<w:keepNext/><w:keepLines/><w:spacing w:before="480" w:after="1100"/><w:jc w:val="center"/><w:outlineLvl w:val="0"/>`, `<w:sz w:val="${size * 2 - 4}"/><w:szCs w:val="${size * 2 - 4}"/>`, `<w:next w:val="FirstParagraph"/>`)}
${style("SceneBreak", "Scene Break", `<w:keepNext/><w:spacing w:before="240" w:after="240"/><w:jc w:val="center"/>`, "", `<w:next w:val="FirstParagraph"/>`)}
${style("Dedication", "Dedication", `<w:spacing w:before="0" w:after="120"/><w:jc w:val="center"/>`, `<w:i/>`)}
${style("Epigraph", "Epigraph", `<w:ind w:left="1134" w:right="567"/><w:spacing w:after="120"/><w:jc w:val="left"/>`, `<w:i/>`)}
${style("EpigraphSource", "Epigraph Source", `<w:ind w:left="1134" w:right="567"/><w:spacing w:before="120"/><w:jc w:val="right"/>`)}
${style("Footer", "footer", `<w:jc w:val="center"/>`, `<w:sz w:val="${Math.max(14, size - 4)}"/>`)}
</w:styles>`;
}

const FOOTER = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:ftr ${W_NS}><w:p><w:pPr><w:pStyle w:val="Footer"/></w:pPr><w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> PAGE </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:t>1</w:t></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r></w:p></w:ftr>`;

const CONTENT_TYPES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
<Override PartName="/word/settings.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml"/>
<Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/>
<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>
<Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>
</Types>`;

const ROOT_RELS = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>
<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/>
</Relationships>`;

const DOCUMENT_RELS = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/settings" Target="settings.xml"/>
<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/>
</Relationships>`;

function settingsXml(book: Book): string {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:settings ${W_NS}><w:defaultTabStop w:val="709"/><w:autoHyphenation/><w:characterSpacingControl w:val="doNotCompress"/><w:themeFontLang w:val="${escapeXml(book.lang)}"/></w:settings>`;
}

function coreXml(book: Book, modified: Date): string {
  const date = modified.toISOString().replace(/\.\d{3}Z$/, "Z");
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
<dc:title>${escapeXml(book.meta.title)}</dc:title>
${book.meta.author ? `<dc:creator>${escapeXml(book.meta.author)}</dc:creator>\n` : ""}<dc:language>${escapeXml(book.lang)}</dc:language>
${book.meta.description ? `<dc:description>${escapeXml(book.meta.description)}</dc:description>\n` : ""}${book.meta.keywords.length ? `<cp:keywords>${escapeXml(book.meta.keywords.join(", "))}</cp:keywords>\n` : ""}<dcterms:created xsi:type="dcterms:W3CDTF">${date}</dcterms:created>
<dcterms:modified xsi:type="dcterms:W3CDTF">${date}</dcterms:modified>
</cp:coreProperties>`;
}

const APP_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>Atelier Roman</Application></Properties>`;

export async function buildDocx(book: Book, print: Parameters<typeof printSettings>[0], modified = new Date()): Promise<Uint8Array> {
  const settings = printSettings(print);
  const zip = new JSZip();
  const files: Array<[string, string]> = [
    ["[Content_Types].xml", CONTENT_TYPES],
    ["_rels/.rels", ROOT_RELS],
    ["word/document.xml", documentXml(book, settings)],
    ["word/styles.xml", stylesXml(book, settings)],
    ["word/settings.xml", settingsXml(book)],
    ["word/footer1.xml", FOOTER],
    ["word/_rels/document.xml.rels", DOCUMENT_RELS],
    ["docProps/core.xml", coreXml(book, modified)],
    ["docProps/app.xml", APP_XML],
  ];
  for (const [name, content] of files) zip.file(name, content, { date: modified, createFolders: false });
  return zip.generateAsync({ type: "uint8array", compression: "DEFLATE", compressionOptions: { level: 9 }, mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" });
}
