"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import { ArrowLeft, BookOpen, Download, FileArchive, FileText, Printer } from "lucide-react";
import { useLocale } from "@/components/Providers";
import { ProjectTabs } from "@/components/ProjectTabs";
import { getProject } from "@/lib/storage";
import type { BookProject, Locale } from "@/lib/types";
import JSZip from "jszip";

function escapeHtml(value: string) {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

function slug(value: string) {
  return value.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "roman";
}

function collectChapters(project: BookProject, locale: Locale) {
  const chapterFallback = (number: number) => locale === "fr" ? `Chapitre ${number}` : locale === "ru" ? `Глава ${number}` : `Chapter ${number}`;
  const source = (project.chapters || []).map((chapter) => ({
    title: chapter.title || chapterFallback(chapter.number),
    number: chapter.number,
    content: (chapter.scenes || []).map((scene) => scene.text?.trim()).filter(Boolean).join("\n\n"),
  })).filter((chapter) => chapter.content);
  if (project.manuscript?.trim()) {
    source.unshift({ title: locale === "fr" ? "Manuscrit" : locale === "ru" ? "Рукопись" : "Manuscript", number: 0, content: project.manuscript.trim() });
  }
  return source;
}

function paragraphs(text: string) {
  return text.split(/\n\s*\n/).map((part) => part.trim()).filter(Boolean);
}

function bookLanguage(value: string) {
  const normalized = value.trim().toLowerCase();
  if (normalized.startsWith("ru") || normalized.startsWith("рус")) return "ru";
  if (normalized.startsWith("en") || normalized.startsWith("анг")) return "en";
  return "fr";
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export default function PublishPage() {
  const params = useParams<{ id: string }>();
  const { locale } = useLocale();
  const [project, setProject] = useState<BookProject | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [author, setAuthor] = useState("");
  const [dedication, setDedication] = useState("");
  const [font, setFont] = useState("Georgia");
  const [fontSize, setFontSize] = useState("11");
  const [paper, setPaper] = useState("A5");
  const [lineHeight, setLineHeight] = useState("1.7");
  const tr = (fr: string, en: string, ru: string) => locale === "fr" ? fr : locale === "ru" ? ru : en;

  useEffect(() => { getProject(params.id).then((value) => setProject(value ?? null)).finally(() => setLoaded(true)); }, [params.id]);

  const chapters = useMemo(() => project ? collectChapters(project, locale) : [], [project, locale]);
  const fullText = useMemo(() => chapters.map((chapter) => `${chapter.title}\n\n${chapter.content}`).join("\n\n\n"), [chapters]);
  const wordCount = fullText.trim().split(/\s+/).filter(Boolean).length;

  function chapterXhtml(title: string, content: string, index: number) {
    const body = paragraphs(content).map((paragraph) => `<p>${escapeHtml(paragraph).replace(/\n/g, "<br/> ")}</p>`).join("\n");
    return `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE html>\n<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="${project ? bookLanguage(project.storyLanguage) : "fr"}">\n<head><title>${escapeHtml(title)}</title><link rel="stylesheet" type="text/css" href="styles.css"/></head>\n<body><section epub:type="chapter"><h1>${escapeHtml(title)}</h1>${body}</section></body></html>`;
  }

  async function createEpubBlob() {
    if (!project || !chapters.length) throw new Error("NO_TEXT_TO_EXPORT");
    const zip = new JSZip();
    zip.file("mimetype", "application/epub+zip", { compression: "STORE" });
    zip.file("META-INF/container.xml", `<?xml version="1.0" encoding="UTF-8"?>\n<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>`);
    const oebps = zip.folder("OEBPS")!;
    const manifest = chapters.map((chapter, index) => `<item id="chapter-${index + 1}" href="chapter-${String(index + 1).padStart(4, "0")}.xhtml" media-type="application/xhtml+xml"/>`).join("\n");
    const spine = chapters.map((_, index) => `<itemref idref="chapter-${index + 1}"/>`).join("\n");
    const navItems = chapters.map((chapter, index) => `<li><a href="chapter-${String(index + 1).padStart(4, "0")}.xhtml">${escapeHtml(chapter.title)}</a></li>`).join("\n");
    const language = bookLanguage(project.storyLanguage);
    const bookTitle = project.title || tr("Sans titre", "Untitled", "Без названия");
    oebps.file("content.opf", `<?xml version="1.0" encoding="UTF-8"?>\n<package xmlns="http://www.idpf.org/2007/opf" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" version="3.0" unique-identifier="book-id" xml:lang="${language}"><metadata><dc:identifier id="book-id">urn:uuid:${project.id}</dc:identifier><dc:title>${escapeHtml(bookTitle)}</dc:title><dc:language>${language}</dc:language>${author ? `<dc:creator>${escapeHtml(author)}</dc:creator>` : ""}<meta property="dcterms:modified">${new Date().toISOString().replace(/\.\d{3}Z$/, "Z")}</meta></metadata><manifest><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/><item id="css" href="styles.css" media-type="text/css"/>${manifest}</manifest><spine>${spine}</spine></package>`);
    oebps.file("nav.xhtml", `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE html><html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="${language}"><head><title>${tr("Sommaire", "Contents", "Содержание")}</title></head><body><nav epub:type="toc" id="toc"><h1>${tr("Sommaire", "Contents", "Содержание")}</h1><ol>${navItems}</ol></nav></body></html>`);
    oebps.file("styles.css", `body{font-family:serif;line-height:1.65;margin:5%;}h1{text-align:center;font-size:1.6em;margin:3em 0 2em;}p{text-indent:1.2em;margin:.4em 0;text-align:justify;}p:first-of-type{text-indent:0;}`);
    chapters.forEach((chapter, index) => oebps.file(`chapter-${String(index + 1).padStart(4, "0")}.xhtml`, chapterXhtml(chapter.title, chapter.content, index)));
    return zip.generateAsync({ type: "blob", mimeType: "application/epub+zip", compression: "DEFLATE", compressionOptions: { level: 6 } });
  }

  async function exportEpub() {
    if (!project || !chapters.length) return;
    setBusy(true); setError(""); setMessage("");
    try {
      const blob = await createEpubBlob();
      downloadBlob(blob, `${slug(project.title)}.epub`);
      setMessage(tr("EPUB créé. Vérifiez-le dans votre liseuse avant diffusion.", "EPUB created. Check it in your reader before distribution.", "EPUB создан. Проверьте файл в читалке перед распространением."));
    } catch (err) {
      setError(err instanceof Error ? err.message : "EPUB_EXPORT_ERROR");
    } finally { setBusy(false); }
  }

  async function exportMobi() {
    if (!project || !chapters.length) return;
    setBusy(true); setError(""); setMessage("");
    try {
      const epub = await createEpubBlob();
      const form = new FormData();
      form.append("epub", epub, `${slug(project.title)}.epub`);
      const response = await fetch("/api/export/mobi", { method: "POST", body: form });
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.error || "MOBI_CONVERSION_FAILED");
      }
      downloadBlob(await response.blob(), `${slug(project.title)}.mobi`);
      setMessage(tr("MOBI exporté.", "MOBI exported.", "MOBI экспортирован."));
    } catch (err) {
      const code = err instanceof Error ? err.message : "MOBI_CONVERSION_FAILED";
      setError(code === "CALIBRE_NOT_FOUND"
        ? tr("Calibre n'est pas détecté. Installez-le ou définissez CALIBRE_EBOOK_CONVERT dans .env.local.", "Calibre was not found. Install it or set CALIBRE_EBOOK_CONVERT in .env.local.", "Calibre не найден. Установите его или задайте CALIBRE_EBOOK_CONVERT в .env.local.")
        : tr("La conversion MOBI a échoué.", "MOBI conversion failed.", "Не удалось преобразовать в MOBI."));
    } finally { setBusy(false); }
  }

  function exportText(format: "txt" | "md") {
    if (!project || !chapters.length) return;
    const content = format === "txt"
      ? `${project.title}\n${project.subtitle}\n${author ? `${author}\n` : ""}${dedication ? `\n${dedication}\n` : ""}\n${fullText}`
      : `# ${project.title}\n\n${project.subtitle ? `*${project.subtitle}*\n\n` : ""}${author ? `**${author}**\n\n` : ""}${dedication ? `> ${dedication}\n\n` : ""}${chapters.map((chapter) => `## ${chapter.title}\n\n${chapter.content}`).join("\n\n")}`;
    downloadBlob(new Blob([content], { type: format === "txt" ? "text/plain;charset=utf-8" : "text/markdown;charset=utf-8" }), `${slug(project.title)}.${format}`);
    setMessage(tr("Fichier téléchargé.", "File downloaded.", "Файл скачан."));
  }

  function printPdf() {
    if (!project || !chapters.length) return;
    const win = window.open("", "_blank");
    if (!win) { setError(tr("Autorisez les fenêtres pop-up pour créer le PDF.", "Allow pop-ups to create the PDF.", "Разрешите всплывающие окна для создания PDF.")); return; }
    const body = chapters.map((chapter) => `<section class="chapter"><h1>${escapeHtml(chapter.title)}</h1>${paragraphs(chapter.content).map((part) => `<p>${escapeHtml(part).replace(/\n/g, "<br/>")}</p>`).join("")}</section>`).join("");
    const paperSize = paper === "A4" ? "A4" : "A5";
    win.document.write(`<!DOCTYPE html><html lang="${locale}"><head><meta charset="utf-8"/><title>${escapeHtml(project.title)}</title><style>@page{size:${paperSize};margin:22mm 19mm 20mm}*{box-sizing:border-box}body{font-family:${font},serif;font-size:${fontSize}pt;line-height:${lineHeight};color:#29251f}h1{text-align:center;font-family:Georgia,serif;font-size:22pt;font-weight:normal;margin:20mm 0 18mm;break-after:avoid}.chapter{break-before:page}.chapter:first-child{break-before:auto}p{text-align:justify;text-indent:1.2em;margin:0 0 .55em}p:first-of-type{text-indent:0}.front{text-align:center;min-height:80vh;display:flex;flex-direction:column;align-items:center;justify-content:center;break-after:page}.front h1{font-size:30pt;margin:0 0 12mm}.front h2{font-size:14pt;font-weight:normal} .author{margin-top:35mm}</style></head><body><section class="front"><h1>${escapeHtml(project.title)}</h1>${project.subtitle ? `<h2>${escapeHtml(project.subtitle)}</h2>` : ""}${author ? `<div class="author">${escapeHtml(author)}</div>` : ""}${dedication ? `<p style="margin-top:35mm;font-style:italic">${escapeHtml(dedication)}</p>` : ""}</section>${body}<script>window.onload=()=>{setTimeout(()=>window.print(),350)};</script></body></html>`);
    win.document.close();
    setMessage(tr("Aperçu d'impression ouvert : choisissez « Enregistrer au format PDF ».", "Print preview opened: choose ‘Save as PDF’.", "Открыта печать: выберите «Сохранить как PDF»."));
  }

  if (!loaded) return <div className="empty-state"><div className="loading-pulse" /></div>;
  if (!project) return <div className="empty-state"><h3>{tr("Projet introuvable", "Project not found", "Проект не найден")}</h3><Link href="/" className="button button-primary">{tr("Bibliothèque", "Library", "Библиотека")}</Link></div>;

  return (
    <div className="project-page">
      <div className="page-topline"><Link href="/" className="back-link"><ArrowLeft size={15} /> {tr("Bibliothèque", "Library", "Библиотека")}</Link><span className="eyebrow">{project.title}</span></div>
      <ProjectTabs projectId={project.id} />
      <div className="project-page-heading"><div><div className="eyebrow">{tr("PRÉPARATION DU LIVRE", "BOOK PRODUCTION", "ПОДГОТОВКА КНИГИ")}</div><h1>{tr("Publication et export", "Publishing and export", "Публикация и экспорт")}</h1><p>{tr("Préparez le rendu de votre manuscrit et exportez un fichier de lecture ou d'impression.", "Prepare your manuscript layout and export a reading or print file.", "Подготовьте макет рукописи и экспортируйте файл для чтения или печати.")}</p></div></div>

      <div className="publish-summary"><div className="publish-book-mark"><BookOpen size={27} /></div><div className="publish-book-info"><span>{tr("MANUSCRIT PRÊT À EXPORTER", "MANUSCRIPT READY TO EXPORT", "РУКОПИСЬ ГОТОВА К ЭКСПОРТУ")}</span><h2>{project.title}</h2><p>{chapters.length} {tr("chapitres avec texte", "chapters with text", "глав с текстом")} · {wordCount.toLocaleString()} {tr("mots", "words", "слов")}</p></div></div>

      <section className="publish-options">
        <div className="publish-section-heading"><h2>{tr("Métadonnées et mise en page", "Metadata and layout", "Метаданные и макет")}</h2><span>{tr("Facultatif", "Optional", "Необязательно")}</span></div>
        <div className="form-grid">
          <label className="form-field"><span>{tr("Nom d'auteur", "Author name", "Имя автора")}</span><input value={author} onChange={(e) => setAuthor(e.target.value)} placeholder={tr("Votre nom ou pseudonyme", "Your name or pen name", "Ваше имя или псевдоним")} /></label>
          <label className="form-field"><span>{tr("Police du PDF", "PDF font", "Шрифт PDF")}</span><select value={font} onChange={(e) => setFont(e.target.value)}><option>Georgia</option><option>Times New Roman</option><option>Arial</option><option>Palatino Linotype</option></select></label>
          <label className="form-field"><span>{tr("Taille du texte (pt)", "Text size (pt)", "Размер текста (пт)")}</span><select value={fontSize} onChange={(e) => setFontSize(e.target.value)}><option value="10">10</option><option value="10.5">10.5</option><option value="11">11</option><option value="11.5">11.5</option><option value="12">12</option></select></label>
          <label className="form-field"><span>{tr("Format papier", "Paper size", "Формат бумаги")}</span><select value={paper} onChange={(e) => setPaper(e.target.value)}><option value="A5">A5 — poche</option><option value="A4">A4</option></select></label>
          <label className="form-field"><span>{tr("Interligne", "Line spacing", "Межстрочный интервал")}</span><select value={lineHeight} onChange={(e) => setLineHeight(e.target.value)}><option value="1.5">1.5</option><option value="1.6">1.6</option><option value="1.7">1.7</option><option value="1.8">1.8</option></select></label>
          <label className="form-field field-full"><span>{tr("Dédicace", "Dedication", "Посвящение")}</span><textarea rows={2} value={dedication} onChange={(e) => setDedication(e.target.value)} placeholder={tr("À celles et ceux…", "To those who…", "Тем, кто…")} /></label>
        </div>
      </section>

      <section className="export-grid">
        <article className="export-card"><div className="export-icon"><BookOpen size={21} /></div><span className="export-format">EPUB 3</span><h3>{tr("Livre numérique", "E-book", "Электронная книга")}</h3><p>{tr("Fichier réajustable pour liseuses et applications de lecture, avec sommaire navigable.", "Reflowable file for e-readers and reading apps, with a navigable table of contents.", "Адаптивный формат для электронных книг с интерактивным содержанием.")}</p><button className="button button-primary" onClick={exportEpub} disabled={busy || !chapters.length}>{busy ? <span className="spin"><RefreshIcon /></span> : <Download size={15} />}{tr("Exporter en EPUB", "Export EPUB", "Экспорт EPUB")}</button></article>
        <article className="export-card"><div className="export-icon"><Printer size={21} /></div><span className="export-format">PDF</span><h3>{tr("Livre paginé", "Print-ready book", "Книга с фиксированной вёрсткой")}</h3><p>{tr("Ouvre la fenêtre d'impression du navigateur. Choisissez « Enregistrer au format PDF » pour créer le fichier.", "Opens the browser print dialog. Choose ‘Save as PDF’ to create the file.", "Открывает диалог печати браузера. Выберите «Сохранить как PDF».")}</p><button className="button button-primary" onClick={printPdf} disabled={!chapters.length}><Printer size={15} />{tr("Préparer le PDF", "Prepare PDF", "Подготовить PDF")}</button></article>
        <article className="export-card"><div className="export-icon"><FileText size={21} /></div><span className="export-format">TXT / MD</span><h3>{tr("Texte source", "Source text", "Исходный текст")}</h3><p>{tr("Version simple ou Markdown, facile à archiver et à retravailler dans d'autres outils.", "Plain text or Markdown, easy to archive and edit in other tools.", "Обычный текст или Markdown для архивации и дальнейшего редактирования.")}</p><div className="export-button-row"><button className="button button-secondary" onClick={() => exportText("txt")} disabled={!chapters.length}>TXT</button><button className="button button-secondary" onClick={() => exportText("md")} disabled={!chapters.length}>Markdown</button></div></article>
        <article className="export-card export-card-muted"><div className="export-icon"><FileArchive size={21} /></div><span className="export-format">MOBI</span><h3>{tr("Anciennes liseuses", "Legacy e-readers", "Старые устройства")}</h3><p>{tr("Conversion directe via Calibre installé sur ce PC. Le format EPUB reste recommandé pour les appareils Kindle récents.", "Direct conversion through Calibre installed on this PC. EPUB remains recommended for modern Kindle devices.", "Прямое преобразование через Calibre, установленный на этом ПК. Для современных Kindle рекомендуется EPUB.")}</p><button className="button button-secondary" onClick={exportMobi} disabled={busy || !chapters.length}><Download size={15} />{tr("Exporter en MOBI", "Export MOBI", "Экспорт MOBI")}</button><a className="text-link" href="https://calibre-ebook.com/download" target="_blank" rel="noreferrer">{tr("Installer Calibre", "Install Calibre", "Установить Calibre")} ↗</a></article>
      </section>
      {!chapters.length && <div className="message message-error">{tr("Aucun texte à exporter. Rédigez au moins une scène dans le Studio ou utilisez la génération du roman.", "There is no text to export. Write at least one scene in the Studio or use novel generation.", "Нет текста для экспорта. Напишите хотя бы одну сцену в студии или запустите генерацию романа.")}</div>}
      {message && <div className="message message-success">{message}</div>}
      {error && <div className="message message-error">{error}</div>}
    </div>
  );
}

function RefreshIcon() {
  return <span className="spin"><Download size={14} /></span>;
}
