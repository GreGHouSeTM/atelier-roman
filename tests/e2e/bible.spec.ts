import { expect, test, type Page } from "@playwright/test";
import { SAMPLE_ID, sampleProject } from "./fixture";
import { hasHorizontalOverflow, readProject, seedProjects } from "./helpers";
import type { BookProject, Character } from "../../src/lib/types";

/** Preparing the novel: new novel, Brief, Personnages, Univers (mock AI). */

async function stored(page: Page, id = SAMPLE_ID): Promise<BookProject> {
  const project = await readProject(page, id);
  if (!project) throw new Error(`project ${id} not found`);
  return project;
}

/** Waits until the autosave has written a value matching `check`. */
async function waitForSaved(page: Page, check: (project: BookProject) => boolean, id = SAMPLE_ID) {
  await expect.poll(async () => check(await stored(page, id)), { timeout: 10_000 }).toBe(true);
}

/** The sample novel with name references everywhere, as in the legacy rename scenarios. */
function renameProject(overrides: (project: BookProject) => void = () => undefined): BookProject {
  const project = sampleProject();
  project.characters[0] = {
    ...project.characters[0],
    appearance: "Camille Dumas porte un manteau sombre.",
    personality: "Camille est méthodique.",
    notes: "Camille Dumas conserve une lettre.",
  };
  project.pitch = "Camille Dumas capte la voix de son père sur la radio d'un phare.";
  project.synopsis = "Camille Dumas revient à Port-Brume. Camille comprend que la vérité est proche.";
  project.centralConflict = "Camille Dumas doit découvrir qui émet le signal.";
  project.manuscript = "Camille Dumas observa le port depuis la fenêtre.";
  project.chapters[0].summary = "Camille Dumas revient à Port-Brume.";
  overrides(project);
  return project;
}

/** After "Créer le roman": waits for the overview of the new project and returns its id. */
async function createdProjectId(page: Page): Promise<string> {
  await page.waitForURL((url) => /^\/projects\/[^/]+$/.test(url.pathname) && !url.pathname.endsWith("/new"));
  return new URL(page.url()).pathname.split("/")[2];
}

async function openCharacter(page: Page, id = "character-camille") {
  await page.goto(`/projects/${SAMPLE_ID}/characters?character=${id}`);
  await expect(page.locator("#character-firstName")).toBeVisible();
}

test.describe("Personnages", () => {
  test("renaming a character synchronizes the character sheet and story references", async ({ page }) => {
    await seedProjects(page, [renameProject()]);
    await openCharacter(page);
    await page.locator("#character-firstName").fill("Élise");
    await expect(page.locator("#character-lastName")).toHaveValue("Dumas");
    // Nothing is rewritten while typing.
    await expect(page.locator("#character-appearance")).toHaveValue("Camille Dumas porte un manteau sombre.");
    await page.locator("#character-firstName").press("Enter");

    const dialog = page.getByRole("dialog", { name: "Mettre à jour le roman ?" });
    await expect(dialog).toContainText("« Camille Dumas » apparaît dans");
    await dialog.getByRole("button", { name: /^Mettre à jour \d+ textes$/ }).click();
    await expect(page.getByText(/textes mis à jour/)).toBeVisible();

    await waitForSaved(page, (project) => project.characters[0].firstName === "Élise" && project.synopsis.includes("Élise"));
    await page.reload();
    await expect(page.locator("#character-firstName")).toHaveValue("Élise");
    await expect(page.locator("#character-appearance")).toHaveValue("Élise Dumas porte un manteau sombre.");
    await expect(page.locator("#character-personality")).toHaveValue("Élise est méthodique.");

    const saved = await stored(page);
    expect(saved.characters[0]).toMatchObject({ name: "Élise Dumas", firstName: "Élise", lastName: "Dumas" });
    expect(saved.characters[0].notes).toBe("Élise Dumas conserve une lettre.");
    expect(saved.protagonistName).toBe("Élise Dumas");
    expect(saved.pitch).toContain("Élise Dumas");
    expect(saved.synopsis).toContain("Élise Dumas");
    expect(saved.centralConflict).toContain("Élise Dumas");
    expect(saved.manuscript).toContain("Élise Dumas");
    expect(saved.chapters[0].summary).toContain("Élise Dumas");
    expect(saved.chapters[0].scenes[0].text).toContain("Élise");
    expect(saved.chapters[0].scenes[0].text).not.toContain("Camille");
    expect(saved.characters[1].name).toBe("Jonas Keller");
    expect(saved.timelineEvents[0].characterIds).toEqual(["character-henri"]);
  });

  test("a rename repairs old story references when the character card was already renamed earlier", async ({ page }) => {
    await seedProjects(page, [renameProject((project) => {
      // The exact broken state left by older versions: the card was renamed, the story still says Camille.
      project.characters[0] = { ...project.characters[0], name: "Ariane Leroy", firstName: "Ariane", lastName: "Leroy", role: "Protagoniste", appearance: "Camille Dumas porte un manteau sombre." };
      project.protagonistName = "Camille Dumas";
    })]);
    await openCharacter(page);
    await expect(page.locator("#character-firstName")).toHaveValue("Ariane");
    await expect(page.locator("#character-lastName")).toHaveValue("Leroy");
    await page.locator("#character-firstName").fill("Noémie");
    await page.locator("#character-firstName").press("Enter");
    await page.getByRole("dialog").getByRole("button", { name: /^Mettre à jour/ }).click();

    await waitForSaved(page, (project) => project.chapters[0].scenes[0].text.includes("Noémie"));
    const saved = await stored(page);
    expect(saved.characters[0]).toMatchObject({ name: "Noémie Leroy", firstName: "Noémie", lastName: "Leroy" });
    expect(saved.protagonistName).toBe("Noémie Leroy");
    expect(saved.pitch).toContain("Noémie");
    expect(saved.pitch).not.toContain("Camille");
    expect(saved.synopsis).not.toContain("Camille");
    expect(saved.centralConflict).toContain("Noémie");
    expect(saved.manuscript).toContain("Noémie");
    expect(saved.chapters[0].summary).toContain("Noémie");
    expect(saved.chapters[0].scenes[0].text).not.toContain("Camille");
    expect(saved.characters[0].appearance).toBe("Noémie Leroy porte un manteau sombre.");
    expect(saved.characters[0].personality).toBe("Noémie est méthodique.");
    expect(saved.characters[0].nameHistory).toEqual(expect.arrayContaining([
      expect.objectContaining({ fullName: "Ariane Leroy" }),
      expect.objectContaining({ fullName: "Camille Dumas" }),
    ]));
  });

  test("renaming a legacy character with only a combined name synchronizes story references too", async ({ page }) => {
    await seedProjects(page, [renameProject((project) => {
      const legacy = { ...project.characters[0] } as Partial<Character>;
      delete legacy.firstName;
      delete legacy.lastName;
      project.characters[0] = legacy as Character;
    })]);
    await openCharacter(page);
    await expect(page.locator("#character-firstName")).toHaveValue("Camille");
    await expect(page.locator("#character-lastName")).toHaveValue("Dumas");
    await page.locator("#character-firstName").fill("Ariane");
    // Moving from the first name to the last name does not commit yet.
    await page.locator("#character-lastName").fill("Leroy");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await page.locator("#character-role").click();
    await page.getByRole("dialog").getByRole("button", { name: /^Mettre à jour/ }).click();

    await waitForSaved(page, (project) => project.manuscript.includes("Ariane Leroy"));
    const saved = await stored(page);
    expect(saved.characters[0]).toMatchObject({ name: "Ariane Leroy", firstName: "Ariane", lastName: "Leroy" });
    expect(saved.protagonistName).toBe("Ariane Leroy");
    expect(saved.pitch).toContain("Ariane Leroy");
    expect(saved.chapters[0].scenes[0].text).toContain("Ariane");
    expect(saved.characters[1].name).toBe("Jonas Keller");
  });

  test("renaming the sheet only leaves the manuscript untouched, and the rename can be undone", async ({ page }) => {
    await seedProjects(page, [renameProject()]);
    await openCharacter(page);
    await page.locator("#character-firstName").fill("Élise");
    await page.locator("#character-firstName").press("Enter");
    await page.getByRole("button", { name: "La fiche seulement" }).click();

    await waitForSaved(page, (project) => project.characters[0].firstName === "Élise");
    let saved = await stored(page);
    expect(saved.synopsis).toContain("Camille Dumas");
    expect(saved.chapters[0].scenes[0].text).toContain("Camille");
    expect(saved.characters[0].appearance).toBe("Élise Dumas porte un manteau sombre.");
    expect(saved.characters[0].nameHistory).toEqual([expect.objectContaining({ fullName: "Camille Dumas" })]);
    expect(saved.protagonistName).toBe("Élise Dumas");

    await page.getByRole("button", { name: "Annuler" }).click();
    await expect(page.locator("#character-firstName")).toHaveValue("Camille");
    await waitForSaved(page, (project) => project.characters[0].firstName === "Camille");
    saved = await stored(page);
    expect(saved.characters[0].nameHistory || []).toHaveLength(0);
  });

  test("a deep link opens the sheet and shows where the character appears", async ({ page }) => {
    await seedProjects(page, [sampleProject()]);
    await page.goto(`/projects/${SAMPLE_ID}/characters?character=character-jonas`);
    await expect(page.locator("#character-firstName")).toHaveValue("Jonas");
    const chip = page.getByRole("link", { name: /Le quai/ });
    await expect(chip).toHaveAttribute("href", `/projects/${SAMPLE_ID}/write?scene=scene-2`);
    await page.getByRole("button", { name: /Henri Dumas/ }).click();
    await expect(page.locator("#character-firstName")).toHaveValue("Henri");
    await expect(page).toHaveURL(/character=character-henri/);
  });

  test("create, edit, delete and restore a character", async ({ page }) => {
    await seedProjects(page, [sampleProject()]);
    await page.goto(`/projects/${SAMPLE_ID}/characters`);
    await page.getByRole("button", { name: "Nouveau personnage" }).click();
    await expect(page.locator("#character-firstName")).toBeFocused();
    await page.locator("#character-firstName").fill("Noémie");
    await page.locator("#character-lastName").fill("Roux");
    await page.locator("#character-role").fill("Témoin");
    await page.locator("#character-motivation").fill("Dire enfin ce qu'elle a vu.");
    await waitForSaved(page, (project) => project.characters.some((item) => item.firstName === "Noémie" && item.lastName === "Roux" && item.role === "Témoin" && item.motivation.startsWith("Dire")));
    await expect(page.getByRole("button", { name: /Noémie Roux/ })).toBeVisible();

    await page.getByRole("button", { name: "Plus d’actions" }).click();
    await page.getByRole("menuitem", { name: "Supprimer le personnage" }).click();
    await expect(page.getByRole("button", { name: /Noémie Roux/ })).toHaveCount(0);
    await waitForSaved(page, (project) => project.characters.length === 3);
    await page.getByRole("button", { name: "Annuler" }).click();
    await expect(page.getByRole("button", { name: /Noémie Roux/ })).toBeVisible();
    await waitForSaved(page, (project) => project.characters.length === 4 && project.characters[3].firstName === "Noémie");
  });

  test("an AI suggestion is previewed and only written when accepted", async ({ page }) => {
    await seedProjects(page, [sampleProject()]);
    await openCharacter(page, "character-henri");
    const field = page.locator("#character-fear");
    await expect(field).toHaveValue("");
    await page.getByRole("button", { name: "Suggérer — Peur" }).click();
    const proposal = page.getByRole("region", { name: "Proposition de l’IA : Peur" });
    await expect(proposal).toContainText("Revivre l'impuissance");
    await expect(field).toHaveValue("");
    await proposal.getByRole("button", { name: "Refuser" }).click();
    await expect(proposal).toHaveCount(0);
    await expect(field).toHaveValue("");

    await page.getByRole("button", { name: "Suggérer — Peur" }).click();
    await page.getByRole("region", { name: "Proposition de l’IA : Peur" }).getByRole("button", { name: "Accepter" }).click();
    await expect(field).toHaveValue(/Revivre l'impuissance/);
    await waitForSaved(page, (project) => project.characters[2].fear.startsWith("Revivre"));
  });

  test("a character created with AI is previewed, then added", async ({ page }) => {
    await seedProjects(page, [sampleProject()]);
    await page.goto(`/projects/${SAMPLE_ID}/characters`);
    await page.getByRole("button", { name: "Créer avec l’IA" }).click();
    const dialog = page.getByRole("dialog", { name: "Créer un personnage avec l’IA" });
    await dialog.getByRole("textbox").fill("la voisine qui sait tout");
    await dialog.getByRole("button", { name: "Proposer", exact: true }).click();
    await expect(dialog.getByRole("heading", { name: "Maëlle Riou" })).toBeVisible();
    await dialog.getByRole("button", { name: "Ajouter le personnage" }).click();
    await expect(page.locator("#character-firstName")).toHaveValue("Maëlle");
    await waitForSaved(page, (project) => project.characters.some((item) => item.name === "Maëlle Riou" && item.secret.length > 0));
  });

  test("the empty state explains what character sheets are for", async ({ page }) => {
    await seedProjects(page, [sampleProject({ characters: [] })]);
    await page.goto(`/projects/${SAMPLE_ID}/characters`);
    await expect(page.getByText("Aucun personnage pour l’instant")).toBeVisible();
    await page.getByRole("button", { name: "Créer un personnage" }).click();
    await expect(page.locator("#character-firstName")).toBeFocused();
  });
});

test.describe("Univers", () => {
  test("create a place by hand and another with AI; a deep link opens a place", async ({ page }) => {
    await seedProjects(page, [sampleProject()]);
    await page.goto(`/projects/${SAMPLE_ID}/world?location=location-capitainerie`);
    await expect(page.locator("#location-name")).toHaveValue("La capitainerie");

    await page.getByRole("button", { name: "Nouveau lieu" }).click();
    await expect(page.locator("#location-name")).toBeFocused();
    await page.locator("#location-name").fill("La tour des brumes");
    await page.locator("#location-type").fill("Phare");
    await page.locator("#location-description").fill("Un ancien phare au bout de la jetée.");
    await waitForSaved(page, (project) => project.locations.some((item) => item.name === "La tour des brumes" && item.type === "Phare" && item.description.startsWith("Un ancien")));

    await page.getByRole("button", { name: "Créer avec l’IA" }).click();
    const dialog = page.getByRole("dialog", { name: "Créer un lieu avec l’IA" });
    await dialog.getByRole("button", { name: "Proposer", exact: true }).click();
    await expect(dialog.getByRole("heading", { name: "La criée de Port-Brume" })).toBeVisible();
    await dialog.getByRole("button", { name: "Ajouter le lieu" }).click();
    await expect(page.locator("#location-name")).toHaveValue("La criée de Port-Brume");
    await waitForSaved(page, (project) => project.locations.length === 4);

    await page.reload();
    await expect(page).toHaveURL(/location=/);
    await expect(page.locator("#location-name")).toHaveValue("La criée de Port-Brume");
  });

  test("plot threads can be added, edited, resolved and deleted with undo", async ({ page }) => {
    await seedProjects(page, [sampleProject()]);
    await page.goto(`/projects/${SAMPLE_ID}/world`);
    await page.getByRole("tab", { name: "Fils d’intrigue" }).click();
    await page.getByRole("button", { name: "Ajouter un fil" }).click();
    const editor = page.locator("li").filter({ has: page.getByRole("button", { name: "Fermer" }) });
    await editor.getByLabel("Titre").fill("La page arrachée");
    await editor.getByLabel("La question posée").fill("Qui a arraché la page du registre ?");
    await editor.getByLabel("Commence au chapitre").selectOption("2");
    await editor.getByRole("tab", { name: "Résolu" }).click();
    await waitForSaved(page, (project) => project.plotThreads.some((item) => item.title === "La page arrachée" && item.startChapter === 2 && item.status === "resolved"));
    await editor.getByRole("button", { name: "Supprimer" }).click();
    await waitForSaved(page, (project) => project.plotThreads.length === 1);
    await page.getByRole("button", { name: "Annuler" }).click();
    await waitForSaved(page, (project) => project.plotThreads.length === 2);
    await page.reload();
    await expect(page.getByRole("button", { name: /La page arrachée/ })).toBeVisible();
  });

  test("timeline events can be added, linked, reordered and deleted", async ({ page }) => {
    await seedProjects(page, [sampleProject()]);
    await page.goto(`/projects/${SAMPLE_ID}/world`);
    await page.getByRole("tab", { name: "Chronologie" }).click();
    await page.getByRole("button", { name: "Ajouter un événement" }).click();
    await page.getByLabel("Événement", { exact: true }).fill("Retour de Camille");
    await page.getByLabel("Date").fill("Novembre 2024");
    await page.getByLabel(/^Chapitre/).selectOption("chapter-1");
    await page.getByRole("button", { name: "Ajouter un personnage" }).click();
    await page.getByRole("menuitem", { name: "Camille Dumas" }).click();
    await waitForSaved(page, (project) => project.timelineEvents[1]?.label === "Retour de Camille" && project.timelineEvents[1].chapterId === "chapter-1" && project.timelineEvents[1].characterIds.includes("character-camille"));

    await page.getByRole("button", { name: "Monter" }).nth(1).click();
    await waitForSaved(page, (project) => project.timelineEvents[0].label === "Retour de Camille");
    await page.getByRole("button", { name: "Retirer Camille Dumas" }).click();
    await waitForSaved(page, (project) => project.timelineEvents[0].characterIds.length === 0);
    await page.getByRole("button", { name: "Supprimer" }).click();
    await waitForSaved(page, (project) => project.timelineEvents.length === 1 && project.timelineEvents[0].id === "event-naufrage");
  });

  test("each tab has an empty state that says what goes there", async ({ page }) => {
    await seedProjects(page, [sampleProject({ locations: [], plotThreads: [], timelineEvents: [] })]);
    await page.goto(`/projects/${SAMPLE_ID}/world`);
    await expect(page.getByText("Aucun lieu pour l’instant")).toBeVisible();
    await page.getByRole("tab", { name: "Fils d’intrigue" }).click();
    await expect(page.getByText("Aucun fil d’intrigue")).toBeVisible();
    await page.getByRole("tab", { name: "Chronologie" }).click();
    await expect(page.getByText("La chronologie est vide")).toBeVisible();
  });
});

test.describe("Nouveau roman", () => {
  test("the AI develops the idea into an editable preview, and the novel is created with its protagonist", async ({ page }) => {
    await seedProjects(page, []);
    await page.goto("/projects/new");
    const idea = "Une femme entend la voix de son père mort sur une vieille radio.";
    await page.getByLabel("Votre idée").fill(idea);
    await page.getByRole("button", { name: "Développer avec l’IA" }).click();
    const preview = page.getByRole("region", { name: "Proposition de l’IA" });
    await expect(preview.getByLabel("Titre")).toHaveValue("Les Heures de sel");
    await preview.getByLabel("Titre").fill("Le Phare de Kerlaz");
    await expect(preview.getByLabel("Prénom")).toHaveValue("Lucie");
    await preview.getByRole("button", { name: "Créer le roman" }).click();
    const id = await createdProjectId(page);
    const saved = await stored(page, id);
    expect(saved.title).toBe("Le Phare de Kerlaz");
    expect(saved.originalIdea).toBe(idea);
    expect(saved.pitch).toContain("Lucie Morvan");
    expect(saved.pitch).not.toBe(idea);
    expect(saved.synopsis.length).toBeGreaterThan(200);
    expect(saved.genre).toBe("Thriller");
    expect(saved.storyLanguage).toBe("Français");
    expect(saved.mode).toBe("simple");
    for (const key of ["chapters", "characters", "locations", "plotThreads", "timelineEvents"] as const) expect(Array.isArray(saved[key])).toBe(true);
    expect(saved.characters).toHaveLength(1);
    expect(saved.characters[0]).toMatchObject({ name: "Lucie Morvan", firstName: "Lucie", lastName: "Morvan", age: "34", role: "Protagoniste" });
    expect(saved.protagonistName).toBe("Lucie Morvan");
  });

  test("a newly created project correctly splits a suggested protagonist full name", async ({ page }) => {
    await seedProjects(page, []);
    await page.route("**/api/ai/generate-setup", (route) => route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        values: { title: "Les archives de minuit", genre: "Thriller", pitch: "Une journaliste découvre un message oublié.", synopsis: "Camille Dumas suit une piste enfouie dans les archives." },
        protagonist: { firstName: "Camille Dumas", lastName: "", age: "32", profession: "Journaliste", role: "" },
      }),
    }));
    await page.goto("/projects/new");
    await page.getByLabel("Votre idée").fill("Une journaliste découvre un signal mystérieux dans des archives.");
    await page.getByRole("button", { name: "Développer avec l’IA" }).click();
    await page.getByRole("region", { name: "Proposition de l’IA" }).getByRole("button", { name: "Créer le roman" }).click();
    const saved = await stored(page, await createdProjectId(page));
    expect(saved.characters).toHaveLength(1);
    expect(saved.characters[0]).toMatchObject({ name: "Camille Dumas", firstName: "Camille", lastName: "Dumas", profession: "Journaliste" });
    expect(saved.protagonistName).toBe("Camille Dumas");
  });

  test("a novel can be started without AI, with just a title and the idea", async ({ page }) => {
    await seedProjects(page, []);
    await page.goto("/projects/new");
    await page.getByLabel("Votre idée").fill("Deux sœurs héritent d'un hôtel vide au bord d'un lac.");
    await page.getByRole("button", { name: "Commencer sans l’IA" }).click();
    await page.getByLabel("Titre provisoire").fill("L'Hôtel du lac");
    await page.getByRole("button", { name: "Créer le roman" }).click();
    const id = await createdProjectId(page);
    const saved = await stored(page, id);
    expect(saved).toMatchObject({ title: "L'Hôtel du lac", originalIdea: "Deux sœurs héritent d'un hôtel vide au bord d'un lac.", pitch: "", synopsis: "", targetWords: "80000" });
    expect(saved.characters).toEqual([]);
  });

  test("an AI failure explains what to do and keeps the text", async ({ page }) => {
    await seedProjects(page, []);
    await page.route("**/api/ai/generate-setup", (route) => route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ error: "AI_KEYS_MISSING" }) }));
    await page.goto("/projects/new");
    await page.getByLabel("Votre idée").fill("Un phare qui parle.");
    await page.getByRole("button", { name: "Développer avec l’IA" }).click();
    await expect(page.getByText("Aucune clé d'IA n'est configurée", { exact: false })).toBeVisible();
    await expect(page.getByRole("link", { name: "Ouvrir les Réglages" })).toHaveAttribute("href", "/settings#ai");
    await expect(page.getByLabel("Votre idée")).toHaveValue("Un phare qui parle.");
    await expect(page.getByRole("button", { name: "Commencer sans l’IA" })).toBeEnabled();
  });
});

test.describe("Brief", () => {
  test("edits persist after a reload, and the idea, pitch and synopsis are three distinct fields", async ({ page }) => {
    await seedProjects(page, [sampleProject()]);
    await page.goto(`/projects/${SAMPLE_ID}/brief`);
    await expect(page.getByText("Votre note brute", { exact: false })).toBeVisible();
    await expect(page.getByText("La promesse du livre", { exact: false })).toBeVisible();
    await expect(page.getByText("Toute l’histoire, du début à la fin", { exact: false })).toBeVisible();
    await page.locator("#brief-originalIdea").fill("Note originale mise à jour.");
    await page.locator("#brief-pitch").fill("Pitch concis mis à jour.");
    await page.locator("#brief-synopsis").fill("Synopsis complet mis à jour, du début à la fin.");
    await page.locator("#brief-section-frame").getByRole("button", { name: /Le cadre/ }).click();
    await page.locator("#brief-era").fill("Hiver 2024");
    await page.locator("#brief-section-goals").getByRole("button", { name: /Objectifs/ }).click();
    await page.locator("#brief-targetChapters").fill("26");
    await waitForSaved(page, (project) => project.targetChapters === "26" && project.era === "Hiver 2024");

    await page.reload();
    await expect(page.locator("#brief-originalIdea")).toHaveValue("Note originale mise à jour.");
    await expect(page.locator("#brief-pitch")).toHaveValue("Pitch concis mis à jour.");
    await expect(page.locator("#brief-synopsis")).toHaveValue("Synopsis complet mis à jour, du début à la fin.");
    // Opened sections are remembered.
    await expect(page.locator("#brief-era")).toHaveValue("Hiver 2024");
    const saved = await stored(page);
    expect(saved).toMatchObject({ originalIdea: "Note originale mise à jour.", pitch: "Pitch concis mis à jour.", synopsis: "Synopsis complet mis à jour, du début à la fin.", protagonistName: "Camille Dumas", tone: "Tendu, mélancolique, atmosphérique" });
  });

  test("an AI suggestion shows before/after and can be refused or accepted", async ({ page }) => {
    await seedProjects(page, [sampleProject()]);
    await page.goto(`/projects/${SAMPLE_ID}/brief`);
    const before = (await stored(page)).synopsis;
    await page.getByRole("button", { name: "Développer le synopsis — Synopsis" }).click();
    const proposal = page.getByRole("region", { name: "Proposition de l’IA : Synopsis" });
    await expect(proposal).toContainText("Henri avait enregistré les preuves");
    await expect(proposal.getByRole("tab", { name: "Modifications" })).toBeVisible();
    await proposal.getByRole("button", { name: "Refuser" }).click();
    await expect(page.locator("#brief-synopsis")).toHaveValue(before);

    await page.getByRole("button", { name: "Proposer un pitch — Pitch" }).click();
    const pitch = page.getByRole("region", { name: "Proposition de l’IA : Pitch" });
    await expect(pitch).toContainText("le silence de tout un port");
    await pitch.getByRole("button", { name: "Accepter" }).click();
    await expect(page.locator("#brief-pitch")).toHaveValue(/le silence de tout un port/);
    await waitForSaved(page, (project) => project.pitch.includes("le silence de tout un port"));

    await page.getByRole("button", { name: "Resserrer — Synopsis" }).click();
    const tight = page.getByRole("region", { name: "Proposition de l’IA : Synopsis" });
    await expect(tight).toContainText("rend à son père son vrai visage");
    await tight.getByRole("button", { name: "Refuser" }).click();
    expect((await stored(page)).synopsis).toBe(before);
  });

  test("empty fields can be filled from a reviewed list of proposals", async ({ page }) => {
    await seedProjects(page, [sampleProject({ themes: "", ending: "", era: "" })]);
    await page.goto(`/projects/${SAMPLE_ID}/brief`);
    await page.getByRole("button", { name: "Compléter les champs vides" }).click();
    const dialog = page.getByRole("dialog", { name: "Compléter les champs vides" });
    await expect(dialog.getByRole("checkbox")).toHaveCount(3);
    await dialog.getByRole("checkbox", { name: /Époque/ }).uncheck();
    await dialog.getByRole("button", { name: "Appliquer 2 propositions" }).click();
    await waitForSaved(page, (project) => Boolean(project.themes && project.ending));
    const saved = await stored(page);
    expect(saved.era).toBe("");
    expect(saved.title).toBe("Le dernier signal");
  });

  test("the protagonist links to their sheet, or the sheet can be created", async ({ page }) => {
    await seedProjects(page, [sampleProject()]);
    await page.goto(`/projects/${SAMPLE_ID}/brief`);
    await page.getByRole("link", { name: /Camille Dumas/ }).click();
    await expect(page).toHaveURL(/characters\?character=character-camille/);
    await expect(page.locator("#character-firstName")).toHaveValue("Camille");

    await seedProjects(page, [sampleProject({ characters: [] })]);
    await page.goto(`/projects/${SAMPLE_ID}/brief`);
    await page.getByRole("button", { name: "Créer sa fiche" }).click();
    await expect(page.locator("#character-firstName")).toHaveValue("Camille");
    await expect(page.locator("#character-lastName")).toHaveValue("Dumas");
    await waitForSaved(page, (project) => project.characters.length === 1 && project.characters[0].profession === "Journaliste");
  });
});

test("the preparation screens fit a 390 px phone without horizontal scrolling", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await seedProjects(page, [sampleProject()]);
  for (const path of ["/characters", "/characters?character=character-camille", "/world", "/world?location=location-phare", "/brief"].map((item) => `/projects/${SAMPLE_ID}${item}`).concat("/projects/new")) {
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    expect(await hasHorizontalOverflow(page), path).toBe(false);
  }
});
