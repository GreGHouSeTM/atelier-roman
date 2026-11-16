import type { BookThemeId } from "./book";

/**
 * The e-book stylesheet. Written for reading systems, not browsers:
 * - no fonts or colours are imposed on the text, so the reader's font, size, night mode and sepia all keep working;
 * - sizes are relative (em, %), vertical rhythm comes from the reader's line height;
 * - every rule degrades gracefully on older readers (Kindle, Kobo, Apple Books, Adobe RMSDK).
 */

const BASE = `@charset "UTF-8";

html, body { margin: 0; padding: 0; }
body { widows: 2; orphans: 2; }

p {
  margin: 0;
  text-indent: 1.4em;
  text-align: justify;
  -webkit-hyphens: auto;
  -epub-hyphens: auto;
  hyphens: auto;
  widows: 2;
  orphans: 2;
}
p.first, p.noindent { text-indent: 0; }
em { font-style: italic; }
strong { font-weight: bold; }

/* Chapter opener: each chapter is its own file and starts on a new page. */
section.chapter { page-break-before: always; break-before: page; }
.chapter-head {
  margin: 0 0 3em 0;
  padding-top: 3.2em;
  text-align: center;
  page-break-after: avoid;
  break-after: avoid;
}
h1, h2 {
  margin: 0;
  font-weight: normal;
  line-height: 1.25;
  text-indent: 0;
  -webkit-hyphens: none;
  -epub-hyphens: none;
  hyphens: none;
  page-break-after: avoid;
  break-after: avoid;
}
h2 { font-size: 1.55em; }
h2 .chapter-number { display: block; font-size: 0.5em; line-height: 1.4; margin-bottom: 1.4em; }
h2 .chapter-title { display: block; }
.lead-in { font-variant: small-caps; letter-spacing: 0.03em; }

/* Scene break ornament. */
.scene-break {
  margin: 1.4em 0;
  text-align: center;
  text-indent: 0;
  line-height: 1;
  page-break-inside: avoid;
  break-inside: avoid;
}
.scene-break span { letter-spacing: 0.9em; padding-left: 0.9em; }

/* Front matter. */
.titlepage { padding-top: 22%; text-align: center; }
.titlepage p { text-indent: 0; text-align: center; -webkit-hyphens: none; -epub-hyphens: none; hyphens: none; }
.titlepage h1 { font-size: 2em; margin-bottom: 0.4em; }
.titlepage .book-subtitle { font-style: italic; font-size: 1.1em; }
.titlepage .book-author { margin-top: 3.2em; font-size: 1.1em; letter-spacing: 0.08em; font-variant: small-caps; }
.titlepage .book-publisher { margin-top: 7em; font-size: 0.75em; letter-spacing: 0.18em; text-transform: uppercase; }

.copyright { padding-top: 30%; font-size: 0.8em; }
.copyright p { text-indent: 0; text-align: left; margin-bottom: 0.9em; -webkit-hyphens: none; -epub-hyphens: none; hyphens: none; }
.copyright .copyright-title { font-style: italic; }

.dedication { padding-top: 32%; text-align: center; }
.dedication p { text-indent: 0; text-align: center; font-style: italic; margin-bottom: 0.4em; }
.dedication em { font-style: normal; }

.epigraph { padding-top: 26%; margin: 0 8%; }
.epigraph blockquote { margin: 0; }
.epigraph p { text-indent: 0; text-align: left; font-style: italic; margin-bottom: 0.4em; }
.epigraph p em { font-style: normal; }
.epigraph .epigraph-source { font-style: normal; text-align: right; font-size: 0.9em; margin-top: 0.9em; }

/* Table of contents. */
nav#toc { padding-top: 2em; }
nav#toc h1 { font-size: 1.3em; text-align: center; margin-bottom: 2em; }
nav#toc ol { list-style-type: none; margin: 0; padding: 0; }
nav#toc li { margin: 0 0 0.7em 0; padding: 0; text-indent: 0; }
nav#toc a { text-decoration: none; color: inherit; }
nav.landmarks { display: none; }

/* Back matter. */
section.backmatter { page-break-before: always; break-before: page; }
section.backmatter .chapter-head { padding-top: 2em; margin-bottom: 2em; }
section.backmatter h2 { font-size: 1.3em; }

/* Cover. */
body.cover-page { margin: 0; padding: 0; text-align: center; }
div.cover { margin: 0; padding: 0; text-align: center; height: 100%; }
div.cover svg { margin: 0; padding: 0; }
`;

const THEMES: Record<BookThemeId, string> = {
  classique: `
/* Classique: centred openers, small capitals, the feel of a literary paperback. */
h1, h2 { font-family: serif; }
h2 .chapter-number { font-variant: small-caps; letter-spacing: 0.16em; font-size: 0.55em; }
h2 .chapter-title { font-style: normal; }
.scene-break { font-size: 0.9em; }
`,
  moderne: `
/* Moderne: sans-serif labels, left-aligned openers, a contemporary trade novel. */
.chapter-head { text-align: left; padding-top: 4em; }
h2 { font-family: sans-serif; font-weight: bold; font-size: 1.45em; letter-spacing: -0.01em; }
h2 .chapter-number { font-weight: normal; text-transform: uppercase; letter-spacing: 0.2em; font-size: 0.45em; margin-bottom: 1em; }
.lead-in { font-variant: normal; font-family: sans-serif; text-transform: uppercase; letter-spacing: 0.08em; font-size: 0.8em; }
.titlepage { text-align: left; padding-top: 30%; }
.titlepage p, .titlepage h1 { text-align: left; }
.titlepage h1 { font-family: sans-serif; font-weight: bold; letter-spacing: -0.01em; }
.titlepage .book-author { font-variant: normal; font-family: sans-serif; letter-spacing: 0.02em; }
.titlepage .book-publisher { font-family: sans-serif; }
nav#toc h1 { font-family: sans-serif; text-align: left; font-weight: bold; }
section.backmatter h2 { font-family: sans-serif; }
`,
  epure: `
/* Épuré: quiet and airy, italic titles, no lead-in, discreet ornaments. */
.chapter-head { padding-top: 5em; margin-bottom: 3.5em; }
h1, h2 { font-family: serif; }
h2 { font-size: 1.35em; font-style: italic; }
h2 .chapter-number { font-style: normal; letter-spacing: 0.3em; font-size: 0.6em; }
.lead-in { font-variant: normal; letter-spacing: 0; }
.scene-break { margin: 1.8em 0; font-size: 0.7em; }
.titlepage h1 { font-style: italic; font-size: 1.8em; }
.titlepage .book-author { font-variant: normal; letter-spacing: 0.04em; }
`,
};

export function bookCss(theme: BookThemeId): string {
  return `${BASE}${THEMES[theme] || THEMES.classique}`;
}
