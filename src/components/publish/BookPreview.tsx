"use client";

import { useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useLocale } from "@/components/Providers";
import { Segmented } from "@/components/ui";
import type { Book } from "@/lib/export/book";
import { coverPreviewUrl, type CoverSpec } from "@/lib/export/cover";
import { bookCss } from "@/lib/export/css";
import { bookPages, navPreviewBody, type BookPage } from "@/lib/export/epub";
import { appFontFaces } from "@/lib/export/browser";
import styles from "./publish.module.css";

type Paper = "light" | "sepia" | "dark";

/** Reading-app backgrounds (illustration colours, independent from the interface theme). */
const PAPER_COLORS: Record<Paper, { background: string; text: string }> = {
  light: { background: "#fbfaf7", text: "#1f1d1a" },
  sepia: { background: "#f3ead6", text: "#4a3a2a" },
  dark: { background: "#141414", text: "#d9d5cc" },
};

/** The cover the author chose, as an image URL: the imported picture or the template drawn at preview size. */
function useCoverUrl(spec: CoverSpec, imageDataUrl: string | undefined): string {
  const [generated, setGenerated] = useState("");
  const key = JSON.stringify(spec);
  useEffect(() => {
    if (imageDataUrl) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void coverPreviewUrl(JSON.parse(key) as CoverSpec, 720).then((url) => { if (!cancelled) setGenerated(url); });
    }, 160);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [key, imageDataUrl]);
  return imageDataUrl || generated;
}

function previewDocument(book: Book, page: BookPage, body: string, paper: Paper, fontFaces: string): string {
  const colors = PAPER_COLORS[paper];
  const cover = page.kind === "cover";
  const reader = `
html { background: ${colors.background}; color: ${colors.text}; ${cover ? "height: 100%;" : ""} }
body { margin: 0; padding: ${cover ? "0" : "34px 30px 48px"}; font-family: "Literata Variable", Georgia, serif; font-size: 15px; line-height: 1.6; -webkit-font-smoothing: antialiased; ${cover ? "height: 100%;" : ""} }
::selection { background: rgba(120, 120, 120, 0.25); }
section.chapter, section.backmatter { break-before: auto; }
`;
  return `<!DOCTYPE html><html lang="${book.lang}"><head><meta charset="utf-8"/><style>${fontFaces}${bookCss(book.theme)}${reader}</style></head><body${page.bodyClass ? ` class="${page.bodyClass}"` : ""}>${body}</body></html>`;
}

export function BookPreview({ book, coverSpec, coverImage }: { book: Book; coverSpec: CoverSpec; coverImage?: string }) {
  const { tr } = useLocale();
  const [pageId, setPageId] = useState("cover");
  const [paper, setPaper] = useState<Paper>("light");
  const [fontFaces, setFontFaces] = useState("");
  const coverUrl = useCoverUrl(coverSpec, coverImage);
  const pages = useMemo(() => bookPages(book, { cover: true }), [book]);
  const index = Math.max(0, pages.findIndex((page) => page.id === pageId));
  const page = pages[index];

  useEffect(() => { setFontFaces(appFontFaces()); }, []);

  const uiLabel = (item: BookPage): string => {
    switch (item.kind) {
      case "cover": return tr("Couverture", "Cover", "Обложка");
      case "title": return tr("Titre", "Title page", "Титул");
      case "copyright": return tr("Mentions légales", "Copyright", "Выходные данные");
      case "dedication": return tr("Dédicace", "Dedication", "Посвящение");
      case "epigraph": return tr("Épigraphe", "Epigraph", "Эпиграф");
      case "toc": return tr("Sommaire", "Contents", "Содержание");
      case "acknowledgements": return tr("Remerciements", "Acknowledgements", "Благодарности");
      case "about": return tr("À propos de l’auteur", "About the author", "Об авторе");
      default: return item.label;
    }
  };

  const body = page.kind === "toc"
    ? navPreviewBody(book, pages)
    : page.kind === "cover"
      ? (coverUrl ? page.body().replace("images/cover.jpg", coverUrl) : "")
      : page.body();
  const srcDoc = previewDocument(book, page, body, paper, fontFaces);

  return (
    <section className={styles.preview} aria-label={tr("Aperçu du livre", "Book preview", "Предпросмотр книги")}>
      <div className={styles.previewBar}>
        <div className={styles.pager}>
          <button type="button" className="btn btn-icon btn-ghost btn-sm" onClick={() => setPageId(pages[Math.max(0, index - 1)].id)} disabled={index === 0} aria-label={tr("Page précédente", "Previous page", "Предыдущая страница")} title={tr("Page précédente", "Previous page", "Предыдущая страница")}>
            <ChevronLeft size={16} />
          </button>
          <select className={`select ${styles.pageSelect}`} value={page.id} onChange={(event) => setPageId(event.target.value)} aria-label={tr("Page affichée", "Page shown", "Показанная страница")}>
            {pages.map((item) => <option key={item.id} value={item.id}>{uiLabel(item)}</option>)}
          </select>
          <button type="button" className="btn btn-icon btn-ghost btn-sm" onClick={() => setPageId(pages[Math.min(pages.length - 1, index + 1)].id)} disabled={index === pages.length - 1} aria-label={tr("Page suivante", "Next page", "Следующая страница")} title={tr("Page suivante", "Next page", "Следующая страница")}>
            <ChevronRight size={16} />
          </button>
        </div>
        <Segmented<Paper>
          size="sm"
          label={tr("Fond de lecture", "Reading background", "Фон чтения")}
          value={paper}
          onChange={setPaper}
          options={[
            { value: "light", label: tr("Clair", "Light", "Светлый") },
            { value: "sepia", label: tr("Sépia", "Sepia", "Сепия") },
            { value: "dark", label: tr("Nuit", "Night", "Ночь") },
          ]}
        />
      </div>
      <div className={`${styles.device} ${styles[`device_${paper}`]}`}>
        <iframe
          className={styles.reader}
          title={tr(`Aperçu : ${uiLabel(page)}`, `Preview: ${uiLabel(page)}`, `Предпросмотр: ${uiLabel(page)}`)}
          srcDoc={srcDoc}
          sandbox="allow-same-origin"
          data-page={page.id}
        />
      </div>
      <p className={`caption ${styles.previewNote}`}>{tr("Le vrai fichier du livre, tel qu’une liseuse l’affiche. Chaque liseuse applique ensuite la police et la taille choisies par le lecteur.", "The actual book file, as an e-reader shows it. Each reader then applies the reader’s own font and size.", "Настоящий файл книги, как его показывает читалка. Шрифт и размер затем выбирает читатель.")}</p>
    </section>
  );
}
