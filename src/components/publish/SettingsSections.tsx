"use client";

import Link from "@/components/AppLink";
import { ArrowUpRight } from "lucide-react";
import { useProject } from "@/components/project/ProjectProvider";
import { useLocale } from "@/components/Providers";
import { AutoTextarea, Field, Segmented } from "@/components/ui";
import { defaultRights, type Book, type BookThemeId, type ChapterHeadingStyle } from "@/lib/export/book";
import { checkIsbn } from "@/lib/export/metadata";
import { FONT_SIZES, LINE_HEIGHTS, PAPERS, PRINT_FONTS, printSettings, type PaperId, type PrintFontId } from "@/lib/export/print";
import { formatNumber } from "@/lib/text";
import { usePublication } from "./usePublication";
import styles from "./publish.module.css";

export function SettingsSection({ id, title, description, children }: { id: string; title: string; description?: string; children: React.ReactNode }) {
  return (
    <section className={`section ${styles.settingsSection}`} aria-labelledby={`${id}-title`} id={id}>
      <div className={styles.sectionIntro}>
        <h2 id={`${id}-title`}>{title}</h2>
        {description && <p>{description}</p>}
      </div>
      <div className={`card ${styles.sectionCard}`}>{children}</div>
    </section>
  );
}

const LANGUAGES = ["Français", "English", "Русский", "Español", "Deutsch", "Italiano", "Português"];

export function BookInfoSection({ book }: { book: Book }) {
  const { tr } = useLocale();
  const { project, patch } = useProject();
  const { publication, set } = usePublication();
  const base = `/projects/${project.id}`;
  const isbn = publication.isbn || "";
  const isbnCheck = isbn.trim() ? checkIsbn(isbn) : null;
  const isbnError = isbnCheck && !isbnCheck.valid
    ? isbnCheck.reason === "length"
      ? tr("Un ISBN compte 10 ou 13 chiffres.", "An ISBN has 10 or 13 digits.", "ISBN содержит 10 или 13 цифр.")
      : tr("Cet ISBN n’est pas valide : vérifiez les chiffres.", "This ISBN is not valid: check the digits.", "Этот ISBN недействителен: проверьте цифры.")
    : undefined;
  const languages = LANGUAGES.includes(project.storyLanguage) || !project.storyLanguage ? LANGUAGES : [project.storyLanguage, ...LANGUAGES];

  return (
    <SettingsSection id="book" title={tr("Le livre", "The book", "Книга")} description={tr("Ce qui apparaît sur la page de titre et dans les librairies en ligne.", "What appears on the title page and in online bookshops.", "То, что видно на титульном листе и в интернет-магазинах.")}>
      <div className={styles.titleRow}>
        <div className="grow">
          <div className={`serif ${styles.bookTitle}`}>{project.title || tr("Sans titre", "Untitled", "Без названия")}</div>
          {project.subtitle && <div className={styles.bookSubtitle}>{project.subtitle}</div>}
        </div>
        <Link href={`${base}/brief`} className="btn btn-ghost btn-sm">{tr("Modifier dans le brief", "Edit in the brief", "Изменить в брифе")}<ArrowUpRight size={14} /></Link>
      </div>
      <div className="form-grid">
        <Field label={tr("Auteur", "Author", "Автор")} hint={tr("Votre nom ou votre pseudonyme.", "Your name or pen name.", "Ваше имя или псевдоним.")}>
          <input className="input" value={publication.author || ""} onChange={(event) => set({ author: event.target.value })} placeholder={tr("Prénom Nom", "First Last", "Имя Фамилия")} autoComplete="name" />
        </Field>
        <Field label={tr("Éditeur", "Publisher", "Издатель")} hint={tr("Facultatif. Laissez vide en autoédition.", "Optional. Leave empty when self-publishing.", "Необязательно. Оставьте пустым при самиздате.")}>
          <input className="input" value={publication.publisher || ""} onChange={(event) => set({ publisher: event.target.value })} />
        </Field>
        <Field label={tr("Année", "Year", "Год")}>
          <input className="input tabular" inputMode="numeric" maxLength={4} value={publication.publicationYear || ""} placeholder={book.meta.year} onChange={(event) => set({ publicationYear: event.target.value.replace(/[^\d]/g, "").slice(0, 4) })} />
        </Field>
        <Field label="ISBN" error={isbnError} hint={isbnCheck?.valid ? tr("ISBN valide.", "Valid ISBN.", "ISBN действителен.") : tr("Facultatif. Fourni par l’agence ISBN de votre pays.", "Optional. Issued by your country’s ISBN agency.", "Необязательно. Выдаётся национальным агентством ISBN.")}>
          <input className="input tabular" value={isbn} onChange={(event) => set({ isbn: event.target.value })} placeholder="978-2-…" inputMode="numeric" aria-invalid={Boolean(isbnError)} />
        </Field>
        <Field label={tr("Langue du livre", "Book language", "Язык книги")} hint={tr("Règle la typographie et la césure. L’IA écrit aussi dans cette langue.", "Sets typography and hyphenation. The AI also writes in this language.", "Определяет типографику и переносы. ИИ тоже пишет на этом языке.")} full>
          <select className="select" value={project.storyLanguage || "Français"} onChange={(event) => patch({ storyLanguage: event.target.value })}>
            {languages.map((language) => <option key={language} value={language}>{language}</option>)}
          </select>
        </Field>
      </div>
    </SettingsSection>
  );
}

export function FrontMatterSection({ book }: { book: Book }) {
  const { tr } = useLocale();
  const { publication, set } = usePublication();
  return (
    <SettingsSection id="front" title={tr("Pages de début", "Front matter", "Начальные страницы")} description={tr("Chaque page n’apparaît que si vous la remplissez.", "Each page only appears when you fill it in.", "Каждая страница появляется, только если её заполнить.")}>
      <Field label={tr("Dédicace", "Dedication", "Посвящение")}>
        <AutoTextarea minRows={1} value={publication.dedication || ""} onChange={(event) => set({ dedication: event.target.value })} placeholder={tr("À Jeanne, qui m’a appris à lire.", "For Jane, who taught me to read.", "Жанне, научившей меня читать.")} />
      </Field>
      <div className={styles.epigraphGrid}>
        <Field label={tr("Épigraphe", "Epigraph", "Эпиграф")}>
          <AutoTextarea minRows={2} value={publication.epigraph || ""} onChange={(event) => set({ epigraph: event.target.value })} placeholder={tr("Une citation qui donne le ton.", "A quotation that sets the tone.", "Цитата, задающая тон.")} />
        </Field>
        <Field label={tr("Source de l’épigraphe", "Epigraph source", "Источник эпиграфа")}>
          <input className="input" value={publication.epigraphSource || ""} onChange={(event) => set({ epigraphSource: event.target.value })} placeholder={tr("Auteur, œuvre", "Author, work", "Автор, произведение")} />
        </Field>
      </div>
      <Field label={tr("Mention de droits", "Rights line", "Авторские права")} hint={tr("Imprimée sur la page des mentions légales.", "Printed on the copyright page.", "Печатается на странице выходных данных.")}>
        <input className="input" value={publication.rights || ""} onChange={(event) => set({ rights: event.target.value })} placeholder={defaultRights(book.meta.year, book.meta.author, book.words)} />
      </Field>
    </SettingsSection>
  );
}

export function BackMatterSection() {
  const { tr } = useLocale();
  const { publication, set } = usePublication();
  return (
    <SettingsSection id="back" title={tr("Pages de fin", "Back matter", "Конечные страницы")}>
      <Field label={tr("Remerciements", "Acknowledgements", "Благодарности")}>
        <AutoTextarea minRows={2} value={publication.acknowledgements || ""} onChange={(event) => set({ acknowledgements: event.target.value })} />
      </Field>
      <Field label={tr("À propos de l’auteur", "About the author", "Об авторе")}>
        <AutoTextarea minRows={2} value={publication.aboutAuthor || ""} onChange={(event) => set({ aboutAuthor: event.target.value })} placeholder={tr("Quelques lignes, à la troisième personne.", "A few lines, in the third person.", "Несколько строк от третьего лица.")} />
      </Field>
    </SettingsSection>
  );
}

const THEMES: Array<{ id: BookThemeId; name: [string, string, string]; hint: [string, string, string] }> = [
  { id: "classique", name: ["Classique", "Classic", "Классика"], hint: ["Petites capitales, titres centrés", "Small caps, centred titles", "Капитель, заголовки по центру"] },
  { id: "moderne", name: ["Moderne", "Modern", "Модерн"], hint: ["Titres en linéale, alignés à gauche", "Sans-serif titles, left-aligned", "Рубленые заголовки слева"] },
  { id: "epure", name: ["Épuré", "Minimal", "Минимализм"], hint: ["Italiques, beaucoup d’air", "Italics, plenty of air", "Курсив, много воздуха"] },
];

export function LayoutSection({ book }: { book: Book }) {
  const { tr } = useLocale();
  const { publication, set, setPrint } = usePublication();
  const print = printSettings(publication.print);
  const pick = (value: [string, string, string]) => tr(value[0], value[1], value[2]);
  return (
    <SettingsSection id="layout" title={tr("Mise en page", "Layout", "Вёрстка")}>
      <div className={styles.themeGrid} role="radiogroup" aria-label={tr("Style du livre", "Book style", "Стиль книги")}>
        {THEMES.map((theme) => (
          <button
            key={theme.id}
            type="button"
            role="radio"
            aria-checked={book.theme === theme.id}
            className={`${styles.themeCard} ${book.theme === theme.id ? styles.selected : ""}`}
            onClick={() => set({ theme: theme.id })}
          >
            <span className={`${styles.themeSample} ${styles[`sample_${theme.id}`]}`} aria-hidden="true">
              <span className={styles.sampleNumber}>{tr("Chapitre 1", "Chapter 1", "Глава 1")}</span>
              <span className={styles.sampleTitle}>{tr("La voix", "The Voice", "Голос")}</span>
              <span className={styles.sampleLines}><i /><i /><i /></span>
            </span>
            <strong>{pick(theme.name)}</strong>
            <span className="caption">{pick(theme.hint)}</span>
          </button>
        ))}
      </div>
      <div className={`field ${styles.segmentedField}`}>
        <span className="field-label">{tr("Titres de chapitre", "Chapter headings", "Заголовки глав")}</span>
        <Segmented<ChapterHeadingStyle>
          label={tr("Titres de chapitre", "Chapter headings", "Заголовки глав")}
          value={book.chapterHeading}
          onChange={(chapterHeading) => set({ chapterHeading })}
          options={[
            { value: "number-title", label: tr("Numéro et titre", "Number and title", "Номер и название") },
            { value: "title", label: tr("Titre", "Title", "Название") },
            { value: "number", label: tr("Numéro", "Number", "Номер") },
          ]}
        />
      </div>
      <div className={styles.switchList}>
        <label className={`switch ${styles.switchRow}`}>
          <input type="checkbox" checked={book.showToc} onChange={(event) => set({ tableOfContents: event.target.checked })} />
          <span className={styles.switchText}>
            <strong>{tr("Table des matières", "Table of contents", "Оглавление")}</strong>
            <span className="caption">{tr("Une page de sommaire après les pages de début. Les liseuses ont toujours leur propre sommaire.", "A contents page after the front matter. E-readers always keep their own menu.", "Страница содержания после начальных страниц. В читалках меню содержания есть всегда.")}</span>
          </span>
        </label>
        <label className={`switch ${styles.switchRow}`}>
          <input type="checkbox" checked={book.typography} onChange={(event) => set({ smartTypography: event.target.checked })} />
          <span className={styles.switchText}>
            <strong>{tr("Finitions typographiques", "Typographic polish", "Типографская доводка")}</strong>
            <span className="caption">{tr("Guillemets « », apostrophes ’, tirets de dialogue et espaces insécables, à l’export seulement : votre manuscrit n’est pas modifié.", "Curly quotes, apostrophes, dialogue dashes and no-break spaces, at export only: your manuscript is not changed.", "Кавычки «», апострофы, тире в диалогах и неразрывные пробелы — только при экспорте, рукопись не меняется.")}</span>
          </span>
        </label>
      </div>
      <details className={styles.disclosure}>
        <summary>{tr("Impression (PDF et Word)", "Print (PDF and Word)", "Печать (PDF и Word)")}</summary>
        <div className={`form-grid ${styles.printGrid}`}>
          <Field label={tr("Format", "Trim size", "Формат")}>
            <select className="select" value={print.paper} onChange={(event) => setPrint({ paper: event.target.value as PaperId })}>
              {PAPERS.map((paper) => <option key={paper.id} value={paper.id}>{paper.label}</option>)}
            </select>
          </Field>
          <Field label={tr("Police", "Typeface", "Шрифт")}>
            <select className="select" value={print.font} onChange={(event) => setPrint({ font: event.target.value as PrintFontId })}>
              {PRINT_FONTS.map((font) => <option key={font.id} value={font.id}>{font.label}</option>)}
            </select>
          </Field>
          <Field label={tr("Corps", "Size", "Кегль")}>
            <select className="select" value={print.fontSize} onChange={(event) => setPrint({ fontSize: event.target.value })}>
              {FONT_SIZES.map((size) => <option key={size} value={size}>{size.replace(".", tr(",", ".", ","))} pt</option>)}
            </select>
          </Field>
          <Field label={tr("Interlignage", "Line spacing", "Интерлиньяж")}>
            <select className="select" value={print.lineHeight} onChange={(event) => setPrint({ lineHeight: event.target.value })}>
              {LINE_HEIGHTS.map((value) => <option key={value} value={value}>{value.replace(".", tr(",", ".", ","))}</option>)}
            </select>
          </Field>
        </div>
      </details>
    </SettingsSection>
  );
}

export function ContentSection({ book }: { book: Book }) {
  const { tr, locale } = useLocale();
  const { project } = useProject();
  const { set } = usePublication();
  const base = `/projects/${project.id}`;
  const firstUnwritten = (chapterId: string) => project.chapters.find((chapter) => chapter.id === chapterId)?.scenes.find((scene) => !scene.text?.trim())?.id;
  return (
    <SettingsSection
      id="content"
      title={tr("Contenu", "Contents", "Содержимое")}
      description={tr("Seuls les chapitres écrits entrent dans le livre, dans l’ordre du plan.", "Only written chapters go into the book, in plan order.", "В книгу входят только написанные главы, в порядке плана.")}
    >
      {book.chapters.length > 0 && (
        <ol className={styles.chapterList}>
          {book.chapters.map((chapter) => {
            const missing = chapter.scenes - chapter.writtenScenes;
            const scene = missing > 0 ? firstUnwritten(chapter.id) : undefined;
            return (
              <li key={chapter.id} className={`${styles.chapterRow} ${chapter.included ? "" : styles.excluded}`}>
                <span className={`tabular ${styles.chapterNumber}`}>{chapter.number}</span>
                <span className={styles.chapterMain}>
                  <span className="truncate">{chapter.title || tr(`Chapitre ${chapter.number}`, `Chapter ${chapter.number}`, `Глава ${chapter.number}`)}</span>
                  {missing > 0 && (
                    <Link className={styles.chapterWarning} href={`${base}/write${scene ? `?scene=${scene}` : ""}`}>
                      {chapter.included
                        ? tr(`${missing} scène${missing > 1 ? "s" : ""} à écrire`, `${missing} scene${missing > 1 ? "s" : ""} to write`, `Сцен к написанию: ${missing}`)
                        : tr("Pas encore écrit : non inclus", "Not written yet: left out", "Ещё не написано: не входит")}
                    </Link>
                  )}
                </span>
                <span className={`tabular caption ${styles.chapterWords}`}>{chapter.included ? `${formatNumber(chapter.words, locale)} ${tr("mots", "words", "сл.")}` : "—"}</span>
              </li>
            );
          })}
        </ol>
      )}
      {book.hasFreeDraft && book.chapters.length > 0 && (
        <label className={`switch ${styles.switchRow}`}>
          <input type="checkbox" checked={book.freeDraftIncluded} onChange={(event) => set({ includeFreeDraft: event.target.checked })} />
          <span className={styles.switchText}>
            <strong>{tr("Inclure le brouillon libre", "Include the free draft", "Включить свободный черновик")}</strong>
            <span className="caption">{tr("Placé avant le premier chapitre. Une ligne « # Titre » y commence une nouvelle partie.", "Placed before the first chapter. A “# Title” line starts a new part.", "Ставится перед первой главой. Строка «# Название» начинает новую часть.")}</span>
          </span>
        </label>
      )}
      {book.chapters.length === 0 && book.hasFreeDraft && (
        <p className="caption">{tr("Votre roman n’a pas encore de chapitres : le brouillon libre forme le livre. Une ligne « # Titre » y commence un chapitre.", "Your novel has no chapters yet: the free draft is the book. A “# Title” line starts a chapter.", "Глав пока нет: книгу составляет свободный черновик. Строка «# Название» начинает главу.")}</p>
      )}
      <div className={`row row-between caption ${styles.totalRow}`}>
        <span>{tr("Dans le livre", "In the book", "В книге")}</span>
        <strong className="tabular">{formatNumber(book.totalWords, locale)} {tr("mots", "words", "слов")}</strong>
      </div>
    </SettingsSection>
  );
}
