import { expect, test, type Download, type Page } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import JSZip from "jszip";
import { SAMPLE_ID, sampleProject } from "./fixture";
import { hasHorizontalOverflow, readProject, seedProjects } from "./helpers";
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
      const report = JSON.parse(readFileSync(json, "utf8")) as { messages: Array<{ severity: string; ID: string; message: string; locations: Array<{ path: string; line: number }> }> };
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

// ---------------------------------------------------------------------------
// The Book screen, in the browser.
// ---------------------------------------------------------------------------

const PUBLISH = `/projects/${SAMPLE_ID}/publish`;

async function openPublish(page: Page, project: BookProject = sampleProject()) {
  await seedProjects(page, [project]);
  await page.goto(PUBLISH);
  await expect(page.getByRole("heading", { name: "Livre", exact: true })).toBeVisible();
}

async function waitForSave(page: Page) {
  await expect(page.locator(".sidebar-save")).toContainText("Enregistré", { timeout: 10_000 });
}

async function downloadBytes(download: Download): Promise<Buffer> {
  const file = await download.path();
  return readFileSync(file);
}

async function allProjects(page: Page): Promise<BookProject[]> {
  return page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("atelier-roman");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const items = await new Promise<unknown[]>((resolve, reject) => {
      const request = db.transaction("projects").objectStore("projects").getAll();
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    db.close();
    return items as BookProject[];
  });
}

test.describe("Book screen", () => {
  test("settings are saved automatically and survive a reload", async ({ page }) => {
    await openPublish(page);
    await page.getByRole("textbox", { name: /^Auteur/ }).fill("Jeanne Martin");
    await page.getByRole("textbox", { name: /^ISBN/ }).fill("978-2-07-036822-8");
    await expect(page.getByText("ISBN valide.")).toBeVisible();
    await page.getByLabel("Dédicace").fill("À mon père.");
    await page.getByRole("radio", { name: /Moderne/ }).click();
    await page.getByRole("tab", { name: "Titre", exact: true }).click();
    await waitForSave(page);
    await page.reload();
    await expect(page.getByRole("textbox", { name: /^Auteur/ })).toHaveValue("Jeanne Martin");
    await expect(page.getByLabel("Dédicace")).toHaveValue("À mon père.");
    await expect(page.getByRole("radio", { name: /Moderne/ })).toHaveAttribute("aria-checked", "true");
    const saved = await readProject(page, SAMPLE_ID);
    expect(saved?.publication).toMatchObject({ author: "Jeanne Martin", isbn: "978-2-07-036822-8", dedication: "À mon père.", theme: "moderne", chapterHeading: "title" });
  });

  test("an invalid ISBN is flagged but never blocks", async ({ page }) => {
    await openPublish(page);
    await page.getByRole("textbox", { name: /^ISBN/ }).fill("978-2-07-036822-9");
    await expect(page.getByText("Cet ISBN n’est pas valide")).toBeVisible();
    await expect(page.getByRole("button", { name: "Exporter en EPUB" })).toBeEnabled();
  });

  test("the EPUB download is a structurally valid book", async ({ page }) => {
    await openPublish(page, sampleProject({ publication: { author: "Jeanne Martin", isbn: "978-2-07-036822-8", dedication: "À mon père." } }));
    const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Exporter en EPUB" }).click()]);
    expect(download.suggestedFilename()).toBe("le-dernier-signal.epub");
    await expect(page.getByText("Livre exporté")).toBeVisible();
    const bytes = await downloadBytes(download);

    // mimetype: first entry, stored (compression method 0), no extra field.
    expect(bytes.readUInt32LE(0)).toBe(0x04034b50);
    expect(bytes.readUInt16LE(8)).toBe(0);
    expect(bytes.readUInt16LE(28)).toBe(0);
    expect(bytes.subarray(30, 38).toString("ascii")).toBe("mimetype");
    expect(bytes.subarray(38, 58).toString("ascii")).toBe("application/epub+zip");

    const zip = await JSZip.loadAsync(bytes);
    const opf = await zip.file("OEBPS/content.opf")!.async("string");
    expect(opf).toContain("<dc:creator id=\"creator\">Jeanne Martin</dc:creator>");
    expect(opf).toContain("<dc:title id=\"title\">Le dernier signal</dc:title>");
    expect(opf).toContain("urn:isbn:9782070368228");
    expect(opf).toContain("properties=\"cover-image\"");

    const nav = await zip.file("OEBPS/nav.xhtml")!.async("string");
    expect(nav).toContain("La voix");
    expect(nav).toContain("La page arrachée");
    expect(nav).not.toContain("Marée basse");

    const cover = await zip.file("OEBPS/images/cover.jpg")!.async("uint8array");
    expect(cover.length).toBeGreaterThan(20_000);
    expect([cover[0], cover[1]]).toEqual([0xff, 0xd8]);

    // Every XHTML (and XML) file parses as XML in the browser's strict parser.
    const documents: Array<[string, string]> = [];
    for (const name of Object.keys(zip.files).filter((file) => /\.(xhtml|opf|ncx|xml)$/.test(file))) {
      documents.push([name, await zip.file(name)!.async("string")]);
    }
    expect(documents.length).toBeGreaterThan(8);
    const failures = await page.evaluate((items) => items.filter(([, source]) => {
      const parsed = new DOMParser().parseFromString(source, "application/xml");
      return parsed.getElementsByTagName("parsererror").length > 0;
    }).map(([name]) => name), documents);
    expect(failures).toEqual([]);
  });

  test("Word, Markdown and plain text downloads carry the chapters", async ({ page }) => {
    await openPublish(page);
    for (const [item, extension] of [["Word (.docx)", "docx"], ["Markdown", "md"], ["Texte brut", "txt"]] as const) {
      await page.getByRole("button", { name: "Autres formats" }).click();
      const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("menuitem", { name: item }).click()]);
      expect(download.suggestedFilename()).toBe(`le-dernier-signal.${extension}`);
      const bytes = await downloadBytes(download);
      expect(bytes.length).toBeGreaterThan(500);
      const text = extension === "docx" ? await (await JSZip.loadAsync(bytes)).file("word/document.xml")!.async("string") : bytes.toString("utf8");
      expect(text).toContain("La voix");
      expect(text).toContain("La page arrachée");
    }
  });

  test("the print edition opens in a new window", async ({ page }) => {
    await openPublish(page);
    await page.getByRole("button", { name: "Autres formats" }).click();
    const [popup] = await Promise.all([page.waitForEvent("popup"), page.getByRole("menuitem", { name: "PDF pour impression" }).click()]);
    await popup.waitForLoadState();
    await expect(popup.locator("h2").first()).toContainText("La voix");
    const css = await popup.locator("style").first().textContent();
    expect(css).toContain("@page");
    expect(css).toContain("counter(page)");
    await popup.close();
  });

  test("switching the cover template changes the preview", async ({ page }) => {
    await openPublish(page);
    const frame = page.locator("iframe[data-page='cover']");
    await expect(frame).toHaveAttribute("srcdoc", /data:image\/jpeg/);
    const before = await frame.getAttribute("srcdoc");
    await page.getByRole("radio", { name: "Polar", exact: true }).click();
    await expect.poll(async () => (await frame.getAttribute("srcdoc")) !== before, { timeout: 10_000 }).toBe(true);
    await waitForSave(page);
    expect((await readProject(page, SAMPLE_ID))?.publication?.cover?.template).toBe("polar");
  });

  test("an imported image becomes a 1600 × 2560 JPEG cover", async ({ page }) => {
    await openPublish(page);
    // A large PNG drawn in the browser stands in for the author's picture.
    const png = await page.evaluate(() => {
      const canvas = document.createElement("canvas");
      canvas.width = 2000;
      canvas.height = 3000;
      const ctx = canvas.getContext("2d")!;
      const gradient = ctx.createLinearGradient(0, 0, 2000, 3000);
      gradient.addColorStop(0, "#203040");
      gradient.addColorStop(1, "#c08040");
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, 2000, 3000);
      return canvas.toDataURL("image/png").split(",")[1];
    });
    await page.getByRole("tab", { name: "Mon image" }).click();
    await page.locator("input[type=file]").setInputFiles({ name: "couverture.png", mimeType: "image/png", buffer: Buffer.from(png, "base64") });
    await expect(page.getByRole("img", { name: "Votre couverture" })).toBeVisible();
    await waitForSave(page);
    const dataUrl = (await readProject(page, SAMPLE_ID))?.publication?.cover?.imageDataUrl || "";
    expect(dataUrl.startsWith("data:image/jpeg;base64,")).toBe(true);
    expect(Buffer.from(dataUrl.split(",")[1], "base64").length).toBeLessThan(600 * 1024);
    const size = await page.evaluate(async (src) => {
      const image = new Image();
      image.src = src;
      await image.decode();
      return [image.naturalWidth, image.naturalHeight];
    }, dataUrl);
    expect(size).toEqual([1600, 2560]);
    const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Exporter en EPUB" }).click()]);
    const zip = await JSZip.loadAsync(await downloadBytes(download));
    const cover = await zip.file("OEBPS/images/cover.jpg")!.async("base64");
    expect(cover).toBe(dataUrl.split(",")[1]);
  });

  test("the preview pages through the real book", async ({ page }) => {
    await openPublish(page);
    await page.getByLabel("Page affichée").selectOption("chapter-1");
    const reader = page.frameLocator("iframe[data-page='chapter-1']");
    await expect(reader.locator("h2")).toContainText("La voix");
    await expect(reader.locator(".scene-break")).toHaveCount(1);
    await page.getByRole("tab", { name: "Nuit" }).click();
    await page.getByRole("button", { name: "Page suivante" }).click();
    await expect(page.frameLocator("iframe[data-page='chapter-2']").locator("h2")).toContainText("La page arrachée");
  });

  test("the back-cover copy is proposed by the AI and only used once accepted", async ({ page }) => {
    await openPublish(page);
    await page.getByRole("button", { name: "Rédiger avec l’IA" }).click();
    const proposal = page.getByRole("region", { name: "Proposition de l’IA" });
    await expect(proposal).toContainText("Port-Brume");
    expect((await readProject(page, SAMPLE_ID))?.publication?.description).toBeFalsy();
    await proposal.getByRole("button", { name: "Utiliser ce texte" }).click();
    await expect(page.getByRole("textbox", { name: "Texte", exact: true })).toHaveValue(/Port-Brume/);
    await waitForSave(page);
    const saved = await readProject(page, SAMPLE_ID);
    expect(saved?.publication?.description).toContain("Port-Brume");
    expect(saved?.publication?.keywords).toContain("thriller");
  });

  test("translating creates an independent copy and leaves the original untouched", async ({ page }) => {
    await openPublish(page);
    const original = await readProject(page, SAMPLE_ID);
    await page.getByRole("button", { name: "Traduire le livre…" }).click();
    const dialog = page.getByRole("dialog", { name: "Traduire le livre" });
    await expect(dialog.getByText("L’original n’est pas modifié")).toBeVisible();
    await dialog.getByRole("tab", { name: "Autre…" }).click();
    await dialog.getByRole("textbox", { name: /^Langue/ }).fill("Español");
    await dialog.getByRole("button", { name: "Créer la copie traduite" }).click();
    await expect(dialog.getByRole("link", { name: "Ouvrir la copie" })).toBeVisible({ timeout: 30_000 });

    const projects = await allProjects(page);
    expect(projects).toHaveLength(2);
    const copy = projects.find((item) => item.id !== SAMPLE_ID)!;
    expect(copy.storyLanguage).toBe("Español");
    expect(copy.chapters[0].scenes[0].text).toBeTruthy();
    expect(copy.publication?.isbn || "").toBe("");
    const after = projects.find((item) => item.id === SAMPLE_ID)!;
    expect(after.storyLanguage).toBe(original?.storyLanguage);
    expect(after.chapters).toEqual(original?.chapters);

    await dialog.getByRole("link", { name: "Ouvrir la copie" }).click();
    await expect(page).toHaveURL(new RegExp(`/projects/${copy.id}$`));
  });

  test("an empty novel shows the way to the manuscript", async ({ page }) => {
    await openPublish(page, sampleProject({ chapters: [], manuscript: "" }));
    await expect(page.getByText("Le livre prendra forme ici")).toBeVisible();
    await expect(page.getByRole("link", { name: "Ouvrir le manuscrit" })).toHaveAttribute("href", `/projects/${SAMPLE_ID}/write`);
  });

  test("no horizontal overflow on a phone", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openPublish(page, sampleProject({ title: "Un titre de roman extraordinairement long pour vérifier que rien ne déborde jamais" }));
    await page.waitForTimeout(500);
    expect(await hasHorizontalOverflow(page)).toBe(false);
  });
});
