import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import JSZip from "jszip";
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { SAMPLE_ID, sampleProject } from "./fixture";
import { hasHorizontalOverflow, readProject, seedProjects } from "./helpers";
import type { BookProject } from "../../src/lib/types";
import { parseManuscript } from "../../src/lib/import-project";
import { countWords } from "../../src/lib/text";

/**
 * Library, import, settings and the system around them. Runs with the mock AI.
 * Tests that need a clean backup folder only clear it when it is clearly a test folder.
 */

async function clearTestBackups(request: APIRequestContext): Promise<boolean> {
  const listing = (await (await request.get("/api/backup")).json()) as { directory: string };
  const directory = path.resolve(listing.directory);
  const safe = directory.includes(`${path.sep}test-results${path.sep}`) || directory.startsWith(os.tmpdir()) || directory.startsWith("/tmp/");
  if (!safe) return false;
  await fs.rm(directory, { recursive: true, force: true });
  return true;
}

async function allProjects(page: Page): Promise<BookProject[]> {
  return page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("atelier-roman");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const value = await new Promise<unknown>((resolve, reject) => {
      const request = db.transaction("projects").objectStore("projects").getAll();
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    db.close();
    return value as BookProject[];
  });
}

type Listing = { directory: string; projects: Array<{ id: string; snapshots: Array<{ file: string }> }> };

async function keptCopies(request: APIRequestContext, id: string): Promise<BookProject[]> {
  const listing = (await (await request.get("/api/backup")).json()) as Listing;
  const files = listing.projects.find((entry) => entry.id === id)?.snapshots.map((snapshot) => snapshot.file).filter((file) => file.includes("T")) || [];
  return Promise.all(files.map(async (file) => (await (await request.get(`/api/backup?id=${id}&file=${file}`)).json()) as BookProject));
}

function withSceneText(project: BookProject, text: string): BookProject {
  return { ...project, chapters: project.chapters.map((chapter, index) => index ? chapter : { ...chapter, scenes: chapter.scenes.map((scene, sceneIndex) => sceneIndex ? scene : { ...scene, text }) }) };
}

function projectIdFromUrl(page: Page): string {
  return new URL(page.url()).pathname.split("/")[2];
}

async function openBookMenu(page: Page, title: string) {
  await page.getByRole("button", { name: `Actions pour « ${title} »` }).click();
}

test.describe("library", () => {
  test("an empty library welcomes the author with the ways to begin", async ({ page, request }) => {
    await clearTestBackups(request);
    await seedProjects(page, []);
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "Bienvenue dans votre atelier" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Créer mon premier roman" })).toHaveAttribute("href", "/projects/new");
    await expect(page.getByRole("link", { name: "Importer un texte existant" })).toHaveAttribute("href", "/import");
  });

  test("novels are shown as covers with their progress", async ({ page }) => {
    const second = sampleProject({ id: "second-novel", title: "Les heures claires", genre: "Roman", targetWords: "1000", updatedAt: "2026-01-01T10:00:00.000Z" });
    await seedProjects(page, [sampleProject(), second]);
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "Bibliothèque" })).toBeVisible();
    const card = page.getByRole("article", { name: "Les heures claires" });
    await expect(card).toBeVisible();
    await expect(card.getByText(/Roman · \d[\d\s  ]* mots/)).toBeVisible();
    await expect(card.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "29");
    await expect(page.getByRole("article", { name: "Le dernier signal" })).toBeVisible();
    await card.getByRole("link", { name: "Ouvrir « Les heures claires »" }).click();
    await expect(page).toHaveURL(/\/projects\/second-novel$/);
  });

  test("a novel can be duplicated", async ({ page }) => {
    await seedProjects(page, [sampleProject()]);
    await page.goto("/");
    await openBookMenu(page, "Le dernier signal");
    await page.getByRole("menuitem", { name: "Dupliquer" }).click();
    await expect(page.getByRole("article", { name: "Le dernier signal (copie)" })).toBeVisible();
    const projects = await allProjects(page);
    expect(projects).toHaveLength(2);
    const copy = projects.find((project) => project.id !== SAMPLE_ID);
    expect(copy?.chapters[0].scenes[0].text).toBe(sampleProject().chapters[0].scenes[0].text);
  });

  test("deleting asks for confirmation and says a copy stays in the backups", async ({ page }) => {
    await seedProjects(page, [sampleProject()]);
    await page.goto("/");
    await openBookMenu(page, "Le dernier signal");
    await page.getByRole("menuitem", { name: "Supprimer…" }).click();
    const dialog = page.getByRole("dialog", { name: "Supprimer « Le dernier signal » ?" });
    await expect(dialog.getByText(/Une copie reste dans les sauvegardes/)).toBeVisible();
    await dialog.getByRole("button", { name: "Annuler" }).click();
    expect(await readProject(page, SAMPLE_ID)).toBeDefined();

    await openBookMenu(page, "Le dernier signal");
    await page.getByRole("menuitem", { name: "Supprimer…" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Supprimer", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Bienvenue dans votre atelier" })).toBeVisible();
    expect(await readProject(page, SAMPLE_ID)).toBeUndefined();
    // A deliberately deleted novel is not offered back as "found in the backups".
    await page.reload();
    await expect(page.getByText(/retrouvés? dans les sauvegardes/)).toHaveCount(0);
  });

  test("one novel can be exported as an Atelier Roman file", async ({ page }) => {
    await seedProjects(page, [sampleProject()]);
    await page.goto("/");
    await openBookMenu(page, "Le dernier signal");
    const download = page.waitForEvent("download");
    await page.getByRole("menuitem", { name: "Exporter une copie (.json)" }).click();
    const file = await download;
    expect(file.suggestedFilename()).toBe("Le dernier signal.atelier.json");
    const content = JSON.parse(await fs.readFile(await file.path(), "utf8")) as { app: string; projects: BookProject[] };
    expect(content.app).toBe("atelier-roman");
    expect(content.projects[0].id).toBe(SAMPLE_ID);
  });

  test("novels missing from the browser are offered back from the disk backups", async ({ page, request }) => {
    await clearTestBackups(request);
    const lost = sampleProject({ id: `lost-${Date.now()}`, title: "Le roman perdu" });
    expect((await request.post("/api/backup", { data: { project: lost } })).ok()).toBeTruthy();
    await seedProjects(page, [sampleProject()]);
    await page.goto("/");
    await expect(page.getByText(/romans? retrouvés? dans les sauvegardes/)).toBeVisible();
    await page.getByRole("button", { name: "Restaurer…" }).click();
    const dialog = page.getByRole("dialog", { name: "Restaurer mes romans" });
    await expect(dialog.getByRole("checkbox", { name: /Le roman perdu/ })).toBeChecked();
    await dialog.getByRole("button", { name: /^Restaurer (le roman|\d+ romans)$/ }).click();
    await expect(page.getByRole("article", { name: "Le roman perdu" })).toBeVisible();
    const restored = await readProject(page, lost.id);
    expect(restored?.chapters[0].scenes[0].text).toBe(lost.chapters[0].scenes[0].text);
    // The local novel was not touched.
    expect((await readProject(page, SAMPLE_ID))?.title).toBe("Le dernier signal");
  });
});

test.describe("import", () => {
  test("plain text import detects chapters and scenes, previews them and creates the novel", async ({ page }) => {
    const manuscript = [
      "Chapitre 1",
      "",
      "Le train ralentit dans la nuit. Une lumière s'alluma derrière la vitre.",
      "",
      "***",
      "",
      "Au matin, le quai était désert.",
      "",
      "Chapitre 2 — La gare",
      "",
      "Aline descendit la première.",
    ].join("\n");
    await seedProjects(page, []);
    await page.goto("/import");
    await page.locator('input[type="file"]').setInputFiles({ name: "mon-manuscrit.txt", mimeType: "text/plain", buffer: Buffer.from(manuscript, "utf8") });
    await expect(page.getByLabel("Titre du roman")).toHaveValue("Mon manuscrit");
    await expect(page.getByRole("tab", { name: "2 chapitres détectés" })).toHaveAttribute("aria-selected", "true");
    await expect(page.getByText("Le train ralentit dans la nuit.", { exact: false }).first()).toBeVisible();
    await expect(page.getByLabel("Langue du livre")).toHaveValue("Français");
    await page.getByLabel("Titre du roman").fill("Le train de nuit");
    await page.getByRole("button", { name: "Créer le roman" }).click();
    await expect(page).toHaveURL(/\/projects\/[^/]+$/);

    const imported = await readProject(page, projectIdFromUrl(page));
    expect(imported?.title).toBe("Le train de nuit");
    expect(imported?.chapters).toHaveLength(2);
    expect(imported?.chapters[0].scenes.map((scene) => scene.text)).toEqual([
      "Le train ralentit dans la nuit. Une lumière s'alluma derrière la vitre.",
      "Au matin, le quai était désert.",
    ]);
    expect(imported?.chapters[1].title).toBe("La gare");
    expect(imported?.manuscript).toBe("");
    expect(imported?.characters).toHaveLength(0);
  });

  test("plain text import can put the whole manuscript in the free draft", async ({ page }) => {
    const manuscript = "Chapitre unique\n\nLe train ralentit dans la nuit. Une lumière s'alluma derrière la vitre.";
    await seedProjects(page, []);
    await page.goto("/import");
    await page.locator('input[type="file"]').setInputFiles({ name: "mon-manuscrit.txt", mimeType: "text/plain", buffer: Buffer.from(manuscript, "utf8") });
    await page.getByRole("tab", { name: "Brouillon libre" }).click();
    await page.getByRole("button", { name: "Créer le roman" }).click();
    await expect(page).toHaveURL(/\/projects\/[^/]+$/);
    const imported = await readProject(page, projectIdFromUrl(page));
    expect(imported?.manuscript).toBe(manuscript);
    expect(imported?.chapters).toHaveLength(0);
  });

  test("a structured external AI file creates a complete local novel with remapped references", async ({ page }) => {
    const importPayload = {
      format: "atelier-roman-import",
      version: 1,
      project: {
        title: "Le livre importé",
        pitch: "Une archiviste découvre un carnet qui prédit les disparitions.",
        synopsis: "Aline suit les indices jusqu'à une ancienne gare.",
        genre: "Mystère",
        storyLanguage: "Français",
      },
      characters: [{ id: "source-character", firstName: "Aline", lastName: "Durand", name: "Aline Durand", role: "Protagoniste", age: "29", profession: "Archiviste" }],
      locations: [{ id: "source-location", name: "La gare abandonnée", type: "Gare", description: "Un lieu désert." }],
      plotThreads: [{ id: "thread-1", title: "Le carnet", description: "Comprendre qui écrit les prédictions." }],
      timelineEvents: [{ id: "event-1", label: "Découverte du carnet", date: "Jour 1", description: "Aline trouve le carnet dans les archives.", chapterId: "source-chapter", characterIds: ["source-character"] }],
      chapters: [{
        id: "source-chapter",
        number: 1,
        title: "Les archives",
        summary: "Aline trouve un carnet.",
        objective: "Introduire le mystère.",
        turningPoint: "Le carnet décrit un événement futur.",
        scenes: [{ id: "source-scene", title: "La découverte", summary: "Aline ouvre le carnet.", objective: "Déclencher l'enquête.", text: "Aline ouvrit le carnet. Une date y était inscrite." }],
      }],
      manuscript: "",
    };
    await seedProjects(page, []);
    await page.goto("/import");
    await page.locator('input[type="file"]').setInputFiles({ name: "le-livre-import.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(importPayload)) });
    await expect(page.getByLabel("Titre du roman")).toHaveValue("Le livre importé");
    await page.getByRole("button", { name: "Créer le roman" }).click();
    await expect(page).toHaveURL(/\/projects\/[^/]+$/);

    const imported = await readProject(page, projectIdFromUrl(page));
    expect(imported?.title).toBe("Le livre importé");
    expect(imported?.characters[0]).toMatchObject({ name: "Aline Durand", firstName: "Aline", lastName: "Durand" });
    expect(imported?.chapters[0].scenes[0].text).toContain("Une date y était inscrite");
    expect(imported?.timelineEvents[0].chapterId).toBe(imported?.chapters[0].id);
    expect(imported?.timelineEvents[0].characterIds).toEqual([imported?.characters[0].id]);
    expect(imported?.chapters[0].id).not.toBe("source-chapter");
  });

  test("a Word document keeps its headings as chapters and its italics", async ({ page }) => {
    const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
    const paragraph = (text: string, style?: string) => `<w:p>${style ? `<w:pPr><w:pStyle w:val="${style}"/></w:pPr>` : ""}<w:r><w:t xml:space="preserve">${text}</w:t></w:r></w:p>`;
    const document = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document ${W}><w:body>`
      + paragraph("Les Phares", "Titre")
      + paragraph("Le premier feu", "Titre1")
      + `<w:p><w:r><w:t xml:space="preserve">Elle voulait </w:t></w:r><w:r><w:rPr><w:i/></w:rPr><w:t xml:space="preserve">vraiment </w:t></w:r><w:r><w:rPr><w:i/></w:rPr><w:t>partir</w:t></w:r><w:r><w:t xml:space="preserve"> ce soir.</w:t></w:r></w:p>`
      + paragraph("Le second feu", "Titre1")
      + paragraph("La mer montait.")
      + "</w:body></w:document>";
    const styles = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles ${W}>`
      + '<w:style w:type="paragraph" w:styleId="Titre"><w:name w:val="Title"/></w:style>'
      + '<w:style w:type="paragraph" w:styleId="Titre1"><w:name w:val="heading 1"/></w:style>'
      + "</w:styles>";
    const zip = new JSZip();
    zip.file("[Content_Types].xml", '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>');
    zip.file("word/document.xml", document);
    zip.file("word/styles.xml", styles);
    const buffer = await zip.generateAsync({ type: "nodebuffer" });

    await seedProjects(page, []);
    await page.goto("/import");
    await page.locator('input[type="file"]').setInputFiles({ name: "phares.docx", mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", buffer });
    await expect(page.getByLabel("Titre du roman")).toHaveValue("Les Phares");
    await expect(page.getByRole("tab", { name: "2 chapitres détectés" })).toBeVisible();
    await page.getByRole("button", { name: "Créer le roman" }).click();
    await expect(page).toHaveURL(/\/projects\/[^/]+$/);
    const imported = await readProject(page, projectIdFromUrl(page));
    expect(imported?.chapters.map((chapter) => chapter.title)).toEqual(["Le premier feu", "Le second feu"]);
    expect(imported?.chapters[0].scenes[0].text).toBe("Elle voulait *vraiment partir* ce soir.");
  });

  test("an Atelier Roman file never replaces an existing novel silently", async ({ page }) => {
    await seedProjects(page, [sampleProject()]);
    await page.goto("/import");
    const file = { app: "atelier-roman", schemaVersion: 1, projects: [sampleProject({ title: "Le dernier signal" })] };
    await page.locator('input[type="file"]').setInputFiles({ name: "export.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(file)) });
    const choice = page.getByLabel("Que faire de « Le dernier signal » ?");
    await expect(choice).toHaveValue("copy");
    await expect(page.getByText(/Déjà dans la bibliothèque/)).toBeVisible();
    await page.getByRole("button", { name: "Importer le roman" }).click();
    await expect(page).toHaveURL(/\/projects\/[^/]+$/);
    expect(projectIdFromUrl(page)).not.toBe(SAMPLE_ID);
    expect(await allProjects(page)).toHaveLength(2);
  });

  test("unreadable files get a clear explanation", async ({ page }) => {
    await page.goto("/import");
    await page.locator('input[type="file"]').setInputFiles({ name: "abime.json", mimeType: "application/json", buffer: Buffer.from("{ pas du json") });
    await expect(page.getByText(/abîmé ou incomplet/)).toBeVisible();
    await page.locator('input[type="file"]').setInputFiles({ name: "vieux.doc", mimeType: "application/msword", buffer: Buffer.from("binaire") });
    await expect(page.getByText(/enregistrez le document au format Word \(\.docx\)/)).toBeVisible();
  });
});

test.describe("restoring and replacing", () => {
  test("restoring a day in place first keeps the replaced version, which can be restored as a copy", async ({ page, request }) => {
    test.skip(!(await clearTestBackups(request)), "The backup folder is not a test folder");
    const onDisk = withSceneText(sampleProject({ id: "restore-me", title: "Version disque" }), "TEXTE DU DISQUE");
    const local = withSceneText(sampleProject({ id: "restore-me", title: "Version locale" }), "TEXTE LOCAL");
    expect((await request.post("/api/backup", { data: { project: onDisk } })).ok()).toBeTruthy();
    await seedProjects(page, [local]);
    await page.goto("/settings#backup");
    await page.getByRole("group", { name: "Romans sauvegardés" }).getByRole("button", { name: "Versions" }).click();
    await page.getByRole("dialog", { name: "Version disque" }).getByRole("button", { name: "Remplacer…" }).click();
    const confirm = page.getByRole("dialog", { name: "Remplacer la version actuelle ?" });
    await expect(confirm.getByText(/gardée dans les sauvegardes/)).toBeVisible();
    await confirm.getByRole("button", { name: "Remplacer", exact: true }).click();
    await expect(page.getByText("Version restaurée")).toBeVisible();
    expect((await readProject(page, "restore-me"))?.chapters[0].scenes[0].text).toBe("TEXTE DU DISQUE");
    const kept = await keptCopies(request, "restore-me");
    expect(kept.map((project) => project.chapters[0].scenes[0].text)).toEqual(["TEXTE LOCAL"]);

    await page.reload();
    await page.getByRole("group", { name: "Romans sauvegardés" }).getByRole("button", { name: "Versions" }).click();
    const versions = page.getByRole("dialog");
    const keptRow = versions.locator("div").filter({ hasText: "avant une restauration" }).filter({ has: page.getByRole("button", { name: "Restaurer une copie" }) }).last();
    await keptRow.getByRole("button", { name: "Restaurer une copie" }).click();
    await expect(page.getByText("Copie restaurée dans la bibliothèque")).toBeVisible();
    const projects = await allProjects(page);
    expect(projects).toHaveLength(2);
    expect(projects.find((project) => project.id === "restore-me")?.chapters[0].scenes[0].text).toBe("TEXTE DU DISQUE");
    expect(projects.find((project) => project.id !== "restore-me")?.chapters[0].scenes[0].text).toBe("TEXTE LOCAL");
  });

  test("importing over an existing novel: Ignorer writes nothing, Remplacer keeps the previous version", async ({ page, request }) => {
    test.skip(!(await clearTestBackups(request)), "The backup folder is not a test folder");
    await seedProjects(page, [sampleProject()]);
    const original = sampleProject().chapters[0].scenes[0].text;
    const incoming = withSceneText(sampleProject(), "TEXTE IMPORTÉ");
    const other = sampleProject({ id: "other-novel", title: "Un autre roman" });

    await page.goto("/import");
    await page.locator('input[type="file"]').setInputFiles({ name: "export.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify({ app: "atelier-roman", schemaVersion: 1, projects: [incoming, other] })) });
    await page.getByLabel("Que faire de « Le dernier signal » ?").selectOption("skip");
    await page.getByRole("button", { name: "Importer 1 roman" }).click();
    await expect(page).toHaveURL(/\/projects\/other-novel$/);
    expect((await readProject(page, SAMPLE_ID))?.chapters[0].scenes[0].text).toBe(original);

    await page.goto("/import");
    await page.locator('input[type="file"]').setInputFiles({ name: "export.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify({ app: "atelier-roman", schemaVersion: 1, projects: [incoming] })) });
    await page.getByLabel("Que faire de « Le dernier signal » ?").selectOption("replace");
    await page.getByRole("button", { name: "Importer le roman" }).click();
    await page.getByRole("dialog", { name: "Remplacer « Le dernier signal » ?" }).getByRole("button", { name: "Remplacer", exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`/projects/${SAMPLE_ID}$`));
    expect((await readProject(page, SAMPLE_ID))?.chapters[0].scenes[0].text).toBe("TEXTE IMPORTÉ");
    expect((await keptCopies(request, SAMPLE_ID)).map((project) => project.chapters[0].scenes[0].text)).toEqual([original]);
  });
});

test("chapter detection never loses words and ignores prose that starts like a heading", () => {
  const source = [
    "Le titre de la page de garde",
    "",
    "Chapitre premier",
    "",
    "Chapitre clos. Elle referma le livre.",
    "",
    "Partie remise, pensa-t-elle.",
    "",
    "* * *",
    "",
    "CHAPITRE II — Le port",
    "",
    "Les mouettes.",
    "",
    "Chapter 3: The end",
    "",
    "Глава 4",
    "",
    "Конец.",
  ].join("\n");
  const parsed = parseManuscript(source);
  expect(parsed.chapters.map((chapter) => chapter.title)).toEqual(["", "Le port", "The end", ""]);
  expect(parsed.chapters[0].scenes.map((scene) => scene.text)).toEqual(["Chapitre clos. Elle referma le livre.\n\nPartie remise, pensa-t-elle."]);
  const headingWords = countWords("Chapitre premier CHAPITRE II — Le port Chapter 3: The end Глава 4");
  const breakWords = countWords("* * *");
  const imported = parsed.chapters.reduce((sum, chapter) => sum + chapter.scenes.reduce((total, scene) => total + countWords(scene.text), 0), 0) + countWords(parsed.preface);
  expect(imported).toBe(countWords(source) - headingWords - breakWords);
});

test.describe("settings", () => {
  test("the backup line of the library leads to the backup section", async ({ page }) => {
    await seedProjects(page, [sampleProject()]);
    await page.goto("/");
    await page.getByRole("link", { name: /Sauvegarde automatique/ }).click();
    await expect(page).toHaveURL(/\/settings#backup$/);
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(2000);
    await expect(page.getByRole("heading", { name: "Sauvegardes", exact: true })).toBeInViewport();
  });

  test("the theme choice persists after a reload", async ({ page }) => {
    await page.goto("/settings");
    await page.getByRole("tab", { name: "Sombre" }).click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await expect(page.getByRole("tab", { name: "Sombre" })).toHaveAttribute("aria-selected", "true");
    await page.getByRole("tab", { name: "Automatique" }).first().click();
    await expect(page.locator("html")).not.toHaveAttribute("data-theme", /.+/);
  });

  test("saved AI keys are never returned in clear and their state is shown", async ({ page, request }) => {
    const initial = await (await request.get("/api/settings/ai")).json() as { customFile: boolean };
    test.skip(!initial.customFile, "Set ATELIER_ENV_FILE so this test never writes a real .env.local");
    const key = "AIzaE2EtestKey0000000000a1b2";
    try {
      await page.goto("/settings#ai");
      await page.getByPlaceholder("Collez ici votre clé Gemini").fill(key);
      await page.getByRole("button", { name: "Enregistrer la clé" }).first().click();
      await expect(page.getByText("••••a1b2")).toBeVisible();
      await expect(page.getByRole("button", { name: "Modifier" })).toBeVisible();
      expect(await page.content()).not.toContain(key);

      const response = await request.get("/api/settings/ai");
      const text = await response.text();
      expect(text).not.toContain(key);
      expect(JSON.parse(text)).toMatchObject({ gemini: { configured: true, masked: "••••a1b2" } });

      await page.reload();
      await expect(page.getByText("••••a1b2")).toBeVisible();
      await page.getByRole("button", { name: "Tester la connexion" }).click();
      await expect(page.getByText(/Gemini\s+— Fonctionne/)).toBeVisible();

      await page.getByRole("button", { name: "Supprimer", exact: true }).click();
      await page.getByRole("dialog").getByRole("button", { name: "Supprimer la clé" }).click();
      await expect(page.getByPlaceholder("Collez ici votre clé Gemini")).toBeVisible();
      expect((await (await request.get("/api/settings/ai")).json()).gemini.configured).toBe(false);
    } finally {
      await request.post("/api/settings/ai", { data: { gemini: { key: null } } });
    }
  });

  test("the updater configures GitHub once and waits for the restarted version", async ({ page }) => {
    let installed = false;
    await page.route("**/api/update/config", async (route) => {
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ configured: route.request().method() !== "GET" }) });
    });
    await page.route("**/api/update/check", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          configured: true,
          localVersion: installed ? "0.2.1" : "0.2.0",
          latestVersion: "0.2.1",
          latestSha: "a".repeat(40),
          installedSha: installed ? "a".repeat(40) : "",
          updateAvailable: !installed,
        }),
      });
    });
    await page.route("**/api/update/install", async (route) => {
      installed = true;
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ started: true, message: "UPDATE_INSTALL_STARTED", latestVersion: "0.2.1" }) });
    });

    await page.goto("/settings#update");
    await expect(page.getByRole("heading", { name: "Mises à jour" })).toBeVisible();
    await page.getByPlaceholder("github_pat_…").fill("github_pat_test_token_12345678901234567890");
    await page.getByRole("button", { name: "Enregistrer l'accès sécurisé" }).click();
    await expect(page.getByRole("button", { name: "Installer v0.2.1" })).toBeVisible();
    await page.clock.install();
    await page.getByRole("button", { name: "Installer v0.2.1" }).click();
    await page.getByRole("dialog", { name: "Installer la version 0.2.1 ?" }).getByRole("button", { name: "Installer", exact: true }).click();
    await expect(page.getByText(/Les fichiers sont prêts/)).toBeVisible();
    await page.clock.fastForward(8_000);
    await expect(page.getByText(/Mise à jour installée/)).toBeVisible();
  });
});

test("library, import and settings fit a phone screen", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await seedProjects(page, [sampleProject(), sampleProject({ id: "long-title", title: "Un titre de roman extraordinairement long qui ne tient sur aucune couverture raisonnable" })]);
  for (const route of ["/", "/import", "/settings"]) {
    await page.goto(route);
    await page.waitForLoadState("networkidle");
    expect(await hasHorizontalOverflow(page), route).toBe(false);
  }
  await page.goto("/import");
  await page.locator('input[type="file"]').setInputFiles({ name: "court.txt", mimeType: "text/plain", buffer: Buffer.from("Chapitre 1\n\nUn texte.\n\nChapitre 2\n\nUn autre texte.") });
  await expect(page.getByRole("button", { name: "Créer le roman" })).toBeVisible();
  expect(await hasHorizontalOverflow(page), "/import preview").toBe(false);
});
