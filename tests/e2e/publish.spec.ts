import { expect, test } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import JSZip from "jszip";
import { sampleProject } from "./fixture";
import { smartTypography } from "../../src/lib/export/typography";
import { parseText } from "../../src/lib/export/markup";
import { collectBook } from "../../src/lib/export/book";
import { buildEpub } from "../../src/lib/export/epub";
import { checkIsbn, fileAs } from "../../src/lib/export/metadata";
import { buildDocx } from "../../src/lib/export/docx";
import { toMarkdown, toPlainText } from "../../src/lib/export/text-formats";
import type { BookProject } from "../../src/lib/types";

const NB = "\u00A0";
const NN = "\u202F";

/** A 1×1 baseline JPEG, enough for structural checks without a canvas. */
const TINY_JPEG = Uint8Array.from(Buffer.from(
  "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAYEBQYFBAYGBQYHBwYIChAKCgkJChQODwwQFxQYGBcUFhYaHSUfGhsjHBYWICwgIyYnKSopGR8tMC0oMCUoKSj/2wBDAQcHBwoIChMKChMoGhYaKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCj/wAARCAAIAAgDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDwiiiiu45z/9k=",
  "base64",
));

test.describe("typography", () => {
  test("French: quotes, spaces, apostrophes, dashes", () => {
    expect(smartTypography(`"Bonjour", dit-il. C'est l'heure !`, "fr")).toBe(`«${NB}Bonjour${NB}», dit-il. C’est l’heure${NN}!`);
    expect(smartTypography("Quoi?! Vraiment ; enfin : oui...", "fr")).toBe(`Quoi${NN}?! Vraiment${NN}; enfin${NB}: oui…`);
    expect(smartTypography("« Viens »", "fr")).toBe(`«${NB}Viens${NB}»`);
    expect(smartTypography("«Viens»", "fr")).toBe(`«${NB}Viens${NB}»`);
    expect(smartTypography("- Il y a quelqu'un ?\n- Non.", "fr")).toBe(`— Il y a quelqu’un${NN}?\n— Non.`);
    expect(smartTypography("Elle hésita - longtemps -- puis partit.", "fr")).toBe("Elle hésita — longtemps — puis partit.");
    expect(smartTypography("Trop  d'espaces   ici.", "fr")).toBe("Trop d’espaces ici.");
  });

  test("French: leaves times, URLs and numbers alone", () => {
    expect(smartTypography("Rendez-vous à 10:30 sur https://exemple.fr/?q=1 entre 1914-1918.", "fr")).toBe("Rendez-vous à 10:30 sur https://exemple.fr/?q=1 entre 1914-1918.");
  });

  test("English and Russian quotes", () => {
    expect(smartTypography(`"Don't," she said. 'Never.'`, "en")).toBe("“Don’t,” she said. ‘Never.’");
    expect(smartTypography(`He said "yes" ; really?`, "en")).toBe("He said “yes” ; really?");
    expect(smartTypography(`"Привет", - сказал он.`, "ru")).toBe("«Привет», — сказал он.");
    expect(smartTypography("« Да »", "ru")).toBe("«Да»");
  });

  test("quotes around emphasis markers", () => {
    expect(smartTypography(`*"Jamais"*, pensa-t-elle.`, "fr")).toBe(`*«${NB}Jamais${NB}»*, pensa-t-elle.`);
    expect(smartTypography(`("Oui")`, "en")).toBe("(“Oui”)");
  });

  test("is idempotent on a nasty corpus", () => {
    const corpus = [
      `"Bonjour", dit-il. C'est l'heure ! Quoi?! "Vraiment ?" -- non... - oui`,
      `- Il y a quelqu'un ?\n- Personne : rien ; jamais !`,
      `«Déjà» « collé »   espaces ; ?! 10:30 http://a.b/?c=d *"x"* _'y'_ (« z »)`,
      `—${NB}déjà poli${NN}? «${NB}oui${NB}» l’été…`,
      `"Don't," she said. 'Never,' he replied -- "ever".`,
      `"Привет", - сказал он. « Да » ... 'ой'`,
      `"" ' " "a" b "c`,
    ];
    for (const lang of ["fr", "en", "ru", "de"]) {
      for (const text of corpus) {
        const once = smartTypography(text, lang);
        expect(smartTypography(once, lang), `${lang}: ${text}`).toBe(once);
      }
    }
  });
});

test.describe("text to blocks", () => {
  test("paragraphs, emphasis, scene breaks, no empty paragraphs", () => {
    const blocks = parseText("Un *mot* et **fort** et _aussi_.\n\n\n* * *\n\nSuite.\n\n---\n\n\n", { lang: "fr", typography: false });
    expect(blocks.map((block) => block.type)).toEqual(["paragraph", "break", "paragraph"]);
    const first = blocks[0];
    expect(first.type === "paragraph" && first.inlines).toEqual([
      { text: "Un " }, { text: "mot", em: true }, { text: " et " }, { text: "fort", strong: true }, { text: " et " }, { text: "aussi", em: true }, { text: "." },
    ]);
  });

  test("single-newline texts become one paragraph per line; snake_case is not emphasis", () => {
    const blocks = parseText("Première ligne.\nDeuxième ligne avec un_nom_technique.\n###\nTroisième.", { lang: "fr", typography: false });
    expect(blocks.map((block) => block.type)).toEqual(["paragraph", "paragraph", "break", "paragraph"]);
    const second = blocks[1];
    expect(second.type === "paragraph" && second.inlines).toEqual([{ text: "Deuxième ligne avec un_nom_technique." }]);
  });
});

test.describe("metadata helpers", () => {
  test("ISBN validation", () => {
    expect(checkIsbn("978-2-07-036822-8").valid).toBe(true);
    expect(checkIsbn("978-2-07-036822-9").valid).toBe(false);
    expect(checkIsbn("2-07-036822-X").valid).toBe(true);
    expect(checkIsbn("2-07-036822-5").valid).toBe(false);
    expect(checkIsbn("0-306-40615-2")).toEqual({ valid: true, isbn13: "9780306406157" });
  });

  test("sort names", () => {
    expect(fileAs("Jeanne Martin")).toBe("Martin, Jeanne");
    expect(fileAs("Jean de La Fontaine")).toBe("La Fontaine, Jean de");
    expect(fileAs("Colette")).toBe("Colette");
  });
});

function richProject(overrides: Partial<BookProject> = {}): BookProject {
  return sampleProject({
    publication: {
      author: "Jeanne Martin",
      publisher: "Éditions de la Digue",
      publicationYear: "2026",
      isbn: "978-2-07-036822-8",
      description: "Dix ans après la disparition de son père, Camille capte sa voix sur la radio d'un phare.",
      keywords: "thriller, mer, Bretagne",
      dedication: "À mon père.",
      epigraph: "La mer efface tout, sauf ce qu'on lui confie.",
      epigraphSource: "Proverbe breton",
      acknowledgements: "Merci à *Anne*, première lectrice.",
      aboutAuthor: "Jeanne Martin vit à Brest.",
    },
    ...overrides,
  });
}

test.describe("book engine", () => {
  test("collectBook keeps written chapters and reports what is missing", () => {
    const book = collectBook(sampleProject());
    expect(book.sections.map((section) => section.navLabel)).toEqual(["1. La voix", "2. La page arrachée"]);
    expect(book.warnings.map((warning) => warning.kind)).toEqual(expect.arrayContaining(["unwritten-scenes", "empty-chapters", "missing-author"]));
  });

  test("the free draft is the book when there are no chapters", () => {
    const book = collectBook(sampleProject({ chapters: [], manuscript: "# Ouverture\n\nIl pleuvait.\n\n# Fin\n\nLe soleil revint." }));
    expect(book.sections.map((section) => section.title)).toEqual(["Ouverture", "Fin"]);
  });

  test("the EPUB is deterministic for a given modification date", async () => {
    const modified = new Date("2026-11-16T10:00:00Z");
    const a = await buildEpub(collectBook(richProject(), { now: modified }), { cover: TINY_JPEG, modified });
    const b = await buildEpub(collectBook(richProject(), { now: modified }), { cover: TINY_JPEG, modified });
    expect(Buffer.from(a).equals(Buffer.from(b))).toBe(true);
    const zip = await JSZip.loadAsync(a);
    expect(Object.keys(zip.files)[0]).toBe("mimetype");
    const opf = await zip.file("OEBPS/content.opf")!.async("string");
    expect(opf).toContain("urn:isbn:9782070368228");
  });

  const jar = process.env.EPUBCHECK_JAR;
  const variants: Array<[string, BookProject]> = [
    ["rich", richProject()],
    ["minimal free draft", sampleProject({ chapters: [], manuscript: "Une seule page.\n\nEt une autre.", subtitle: "", publication: { tableOfContents: false } })],
    ["english, no toc, moderne", richProject({ storyLanguage: "English", title: "The Last Signal", publication: { ...richProject().publication, isbn: "", tableOfContents: false, theme: "moderne", chapterHeading: "title" } })],
    ["russian, épuré", richProject({ storyLanguage: "Русский", title: "Последний сигнал", publication: { ...richProject().publication, theme: "epure", chapterHeading: "number" } })],
  ];
  for (const [name, project] of variants) {
    test(`EPUBCheck: ${name}`, async () => {
      test.skip(!jar || !existsSync(jar), "Set EPUBCHECK_JAR to the epubcheck.jar path (see tests/export/epubcheck.sh).");
      const bytes = await buildEpub(collectBook(project), { cover: TINY_JPEG });
      const dir = mkdtempSync(path.join(tmpdir(), "atelier-epub-"));
      const file = path.join(dir, "book.epub");
      writeFileSync(file, bytes);
      const json = path.join(dir, "report.json");
      try {
        execFileSync("java", ["-jar", jar!, file, "--json", json, "-q"], { stdio: "pipe" });
      } catch {
        // Non-zero exit when there are errors: the report says which.
      }
      const report = JSON.parse(await import("node:fs").then((fs) => fs.readFileSync(json, "utf8"))) as { messages: Array<{ severity: string; ID: string; message: string; locations: Array<{ path: string; line: number }> }> };
      const problems = report.messages.filter((message) => message.severity !== "INFO" && message.severity !== "USAGE")
        .map((message) => `${message.severity} ${message.ID} ${message.message} @ ${message.locations.map((location) => `${location.path}:${location.line}`).join(", ")}`);
      expect(problems).toEqual([]);
    });
  }
});

test.describe("other formats", () => {
  test("DOCX is a valid Word document (LibreOffice converts it when installed)", async () => {
    const bytes = await buildDocx(collectBook(richProject()), { paper: "A5" });
    const zip = await JSZip.loadAsync(bytes);
    const document = await zip.file("word/document.xml")!.async("string");
    expect(document).toContain("La voix");
    expect(document).toContain("<w:i/>");
    const soffice = ["/usr/bin/soffice", "/usr/bin/libreoffice"].find((candidate) => existsSync(candidate));
    test.skip(!soffice, "LibreOffice is not installed: structural checks only.");
    const dir = mkdtempSync(path.join(tmpdir(), "atelier-docx-"));
    writeFileSync(path.join(dir, "book.docx"), bytes);
    execFileSync(soffice!, ["--headless", "--convert-to", "pdf", "--outdir", dir, path.join(dir, "book.docx")], { stdio: "pipe", timeout: 120_000 });
    expect(existsSync(path.join(dir, "book.pdf"))).toBe(true);
  });

  test("Markdown and plain text carry the chapters", () => {
    const book = collectBook(richProject());
    const markdown = toMarkdown(book);
    expect(markdown).toContain("## Chapitre 1 — La voix");
    expect(markdown).toContain("* * *");
    const text = toPlainText(book);
    expect(text).toContain("La page arrachée");
    expect(text).not.toContain("Marée basse");
  });
});
