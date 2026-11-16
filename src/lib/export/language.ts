import { bookLanguageCode } from "@/lib/text";

/**
 * The book's language, as needed by the book engine: a BCP 47 code for the EPUB metadata and
 * the `lang` attributes, and the words printed in the book itself ("Chapitre", "Sommaire"…).
 * `project.storyLanguage` is free text ("Français", "English", "Deutsch", "日本語"…).
 */

const NAMES: Array<[RegExp, string]> = [
  [/^(fr|fran[cç]ais|french|французск)/i, "fr"],
  [/^(en|english|anglais|английск)/i, "en"],
  [/^(ru|русск|russian|russe)/i, "ru"],
  [/^(es|espa[nñ]ol|spanish|espagnol|испанск)/i, "es"],
  [/^(de|deutsch|german|allemand|немецк)/i, "de"],
  [/^(it|italiano|italian|italien|итальянск)/i, "it"],
  [/^(pt|portugu[eê]s|portuguese|portugais|португальск)/i, "pt"],
  [/^(nl|nederlands|dutch|néerlandais|neerlandais|нидерландск|голландск)/i, "nl"],
  [/^(pl|polski|polish|polonais|польск)/i, "pl"],
  [/^(uk|українськ|ukrainian|ukrainien|украинск)/i, "uk"],
  [/^(ca|català|catala|catalan|каталанск)/i, "ca"],
  [/^(sv|svenska|swedish|suédois|suedois|шведск)/i, "sv"],
  [/^(da|dansk|danish|danois|датск)/i, "da"],
  [/^(no|norsk|norwegian|norvégien|norvegien|норвежск)/i, "no"],
  [/^(fi|suomi|finnish|finnois|финск)/i, "fi"],
  [/^(cs|čeština|cestina|czech|tchèque|tcheque|чешск)/i, "cs"],
  [/^(ro|română|romana|romanian|roumain|румынск)/i, "ro"],
  [/^(el|ελληνικά|greek|grec|греческ)/i, "el"],
  [/^(tr|türkçe|turkce|turkish|turc|турецк)/i, "tr"],
  [/^(ja|日本語|japanese|japonais|японск)/i, "ja"],
  [/^(zh|中文|chinese|chinois|китайск)/i, "zh"],
  [/^(ko|한국어|korean|coréen|coreen|корейск)/i, "ko"],
  [/^(ar|العربية|arabic|arabe|арабск)/i, "ar"],
  [/^(he|עברית|hebrew|hébreu|hebreu|иврит)/i, "he"],
];

/** BCP 47 code of the book's language ("fr", "en", "de"…). */
export function languageTag(storyLanguage: string | undefined): string {
  const value = (storyLanguage || "").trim();
  if (!value) return "fr";
  for (const [pattern, code] of NAMES) if (pattern.test(value)) return code;
  if (/^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/.test(value)) return value;
  return bookLanguageCode(value);
}

/** Right-to-left scripts need `dir="rtl"` in the EPUB. */
export function isRtl(tag: string): boolean {
  return ["ar", "he", "fa", "ur"].includes(tag.split("-")[0]);
}

export type BookWords = {
  chapter: string;
  contents: string;
  cover: string;
  titlePage: string;
  copyright: string;
  dedication: string;
  epigraph: string;
  acknowledgements: string;
  aboutAuthor: string;
  beginning: string;
  allRights: string;
  untitled: string;
  /** One sentence for schema:accessibilitySummary. */
  accessibility: string;
  coverAlt: (title: string, author: string) => string;
};

const FR: BookWords = {
  chapter: "Chapitre",
  contents: "Sommaire",
  cover: "Couverture",
  titlePage: "Page de titre",
  copyright: "Mentions légales",
  dedication: "Dédicace",
  epigraph: "Épigraphe",
  acknowledgements: "Remerciements",
  aboutAuthor: "À propos de l’auteur",
  beginning: "Début du texte",
  allRights: "Tous droits réservés.",
  untitled: "Sans titre",
  accessibility: "Livre numérique au texte recomposable, avec une table des matières navigable et une structure de titres ; la couverture est décrite par un texte alternatif.",
  coverAlt: (title, author) => `Couverture : ${title}${author ? `, ${author}` : ""}`,
};

const EN: BookWords = {
  chapter: "Chapter",
  contents: "Contents",
  cover: "Cover",
  titlePage: "Title page",
  copyright: "Copyright",
  dedication: "Dedication",
  epigraph: "Epigraph",
  acknowledgements: "Acknowledgements",
  aboutAuthor: "About the author",
  beginning: "Start of content",
  allRights: "All rights reserved.",
  untitled: "Untitled",
  accessibility: "Reflowable e-book with a navigable table of contents and a heading structure; the cover has a text alternative.",
  coverAlt: (title, author) => `Cover: ${title}${author ? `, ${author}` : ""}`,
};

const WORDS: Record<string, BookWords> = {
  fr: FR,
  en: EN,
  ru: {
    chapter: "Глава",
    contents: "Содержание",
    cover: "Обложка",
    titlePage: "Титульный лист",
    copyright: "Выходные данные",
    dedication: "Посвящение",
    epigraph: "Эпиграф",
    acknowledgements: "Благодарности",
    aboutAuthor: "Об авторе",
    beginning: "Начало текста",
    allRights: "Все права защищены.",
    untitled: "Без названия",
    accessibility: "Электронная книга с адаптивным текстом, интерактивным содержанием и структурой заголовков; у обложки есть текстовое описание.",
    coverAlt: (title, author) => `Обложка: ${title}${author ? `, ${author}` : ""}`,
  },
  es: {
    ...EN,
    chapter: "Capítulo", contents: "Índice", cover: "Cubierta", titlePage: "Portada", copyright: "Créditos", dedication: "Dedicatoria",
    epigraph: "Epígrafe", acknowledgements: "Agradecimientos", aboutAuthor: "Sobre el autor", beginning: "Inicio", allRights: "Todos los derechos reservados.",
    untitled: "Sin título", coverAlt: (title, author) => `Cubierta: ${title}${author ? `, ${author}` : ""}`,
  },
  de: {
    ...EN,
    chapter: "Kapitel", contents: "Inhalt", cover: "Umschlag", titlePage: "Titelseite", copyright: "Impressum", dedication: "Widmung",
    epigraph: "Motto", acknowledgements: "Danksagung", aboutAuthor: "Über den Autor", beginning: "Textbeginn", allRights: "Alle Rechte vorbehalten.",
    untitled: "Ohne Titel", coverAlt: (title, author) => `Umschlag: ${title}${author ? `, ${author}` : ""}`,
  },
  it: {
    ...EN,
    chapter: "Capitolo", contents: "Indice", cover: "Copertina", titlePage: "Frontespizio", copyright: "Colophon", dedication: "Dedica",
    epigraph: "Epigrafe", acknowledgements: "Ringraziamenti", aboutAuthor: "L’autore", beginning: "Inizio", allRights: "Tutti i diritti riservati.",
    untitled: "Senza titolo", coverAlt: (title, author) => `Copertina: ${title}${author ? `, ${author}` : ""}`,
  },
  pt: {
    ...EN,
    chapter: "Capítulo", contents: "Sumário", cover: "Capa", titlePage: "Folha de rosto", copyright: "Ficha técnica", dedication: "Dedicatória",
    epigraph: "Epígrafe", acknowledgements: "Agradecimentos", aboutAuthor: "Sobre o autor", beginning: "Início", allRights: "Todos os direitos reservados.",
    untitled: "Sem título", coverAlt: (title, author) => `Capa: ${title}${author ? `, ${author}` : ""}`,
  },
};

/** Words printed in the book, in the book's language (English for languages without a dedicated table). */
export function bookWords(tag: string): BookWords {
  return WORDS[tag.split("-")[0]] || EN;
}
