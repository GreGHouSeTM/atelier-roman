import type { Book, BookSection } from "./book";
import type { Block, Inline } from "./markup";

/** Markdown and plain-text editions of the book, built from the same content as the EPUB. */

function markdownEscape(text: string): string {
  return text.replace(/([\\*_`[\]<>])/g, "\\$1");
}

function inlinesToMarkdown(inlines: Inline[]): string {
  return inlines.map((inline) => {
    if ("br" in inline) return "  \n";
    const text = markdownEscape(inline.text);
    if (!text.trim()) return text;
    // Keep surrounding spaces outside of the markers, or Markdown would not see them.
    const [, lead, core, trail] = text.match(/^(\s*)([\s\S]*?)(\s*)$/) || ["", "", text, ""];
    if (inline.strong && inline.em) return `${lead}***${core}***${trail}`;
    if (inline.strong) return `${lead}**${core}**${trail}`;
    if (inline.em) return `${lead}*${core}*${trail}`;
    return text;
  }).join("");
}

function blocksToMarkdown(blocks: Block[], prefix = ""): string {
  return blocks.map((block) => (block.type === "break" ? `${prefix}* * *` : `${prefix}${inlinesToMarkdown(block.inlines).replace(/^(#|\d+\.|[-+>])/, "\\$1")}`)).join(`\n${prefix.trim() ? `${prefix.trim()}\n` : "\n"}`);
}

function sectionHeading(section: BookSection): string {
  if (!section.title) return "";
  return section.eyebrow ? `${section.eyebrow} — ${section.title}` : section.title;
}

export function toMarkdown(book: Book): string {
  const { meta, words } = book;
  const parts: string[] = [`# ${markdownEscape(meta.title)}`];
  if (meta.subtitle) parts.push(`*${markdownEscape(meta.subtitle)}*`);
  if (meta.author) parts.push(`**${markdownEscape(meta.author)}**`);
  const colophon = [meta.rights, meta.isbnDisplay ? `ISBN ${meta.isbnDisplay}` : "", meta.publisher ? `${meta.publisher}, ${meta.year}` : ""].filter(Boolean);
  parts.push(colophon.map(markdownEscape).join("  \n"));
  if (book.front.dedication.length) parts.push(blocksToMarkdown(book.front.dedication, "> "));
  if (book.front.epigraph.length) {
    parts.push(`${blocksToMarkdown(book.front.epigraph, "> ")}${book.front.epigraphSource ? `\n>\n> — ${markdownEscape(book.front.epigraphSource)}` : ""}`);
  }
  for (const section of book.sections) {
    const heading = sectionHeading(section);
    if (heading) parts.push(`## ${markdownEscape(heading)}`);
    parts.push(blocksToMarkdown(section.blocks));
  }
  if (book.back.acknowledgements.length) parts.push(`## ${words.acknowledgements}`, blocksToMarkdown(book.back.acknowledgements));
  if (book.back.aboutAuthor.length) parts.push(`## ${words.aboutAuthor}`, blocksToMarkdown(book.back.aboutAuthor));
  return `${parts.filter(Boolean).join("\n\n")}\n`;
}

function inlinesToText(inlines: Inline[]): string {
  return inlines.map((inline) => ("br" in inline ? "\n" : inline.text)).join("");
}

function blocksToText(blocks: Block[]): string {
  return blocks.map((block) => (block.type === "break" ? "* * *" : inlinesToText(block.inlines))).join("\n\n");
}

export function toPlainText(book: Book): string {
  const { meta, words } = book;
  const parts: string[] = [[meta.title, meta.subtitle, meta.author].filter(Boolean).join("\n")];
  parts.push([meta.rights, meta.isbnDisplay ? `ISBN ${meta.isbnDisplay}` : "", meta.publisher ? `${meta.publisher}, ${meta.year}` : ""].filter(Boolean).join("\n"));
  if (book.front.dedication.length) parts.push(blocksToText(book.front.dedication));
  if (book.front.epigraph.length) parts.push(`${blocksToText(book.front.epigraph)}${book.front.epigraphSource ? `\n— ${book.front.epigraphSource}` : ""}`);
  for (const section of book.sections) {
    const heading = sectionHeading(section);
    parts.push(`${heading ? `\n\n${heading}\n\n` : "\n\n"}${blocksToText(section.blocks)}`);
  }
  if (book.back.acknowledgements.length) parts.push(`\n\n${words.acknowledgements}\n\n${blocksToText(book.back.acknowledgements)}`);
  if (book.back.aboutAuthor.length) parts.push(`\n\n${words.aboutAuthor}\n\n${blocksToText(book.back.aboutAuthor)}`);
  return `${parts.filter(Boolean).join("\n\n").replace(/\n{4,}/g, "\n\n\n")}\n`;
}
