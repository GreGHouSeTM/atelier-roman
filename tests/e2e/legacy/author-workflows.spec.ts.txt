import { expect, test, type Page } from "@playwright/test";

const PROJECT_ID = "e2e-novel";
const ORIGINAL_PASSAGE = "Le couloir était vide.";
const REWRITTEN_PASSAGE = "Le couloir semblait désert, presque irréel.";
const ORIGINAL_TEXT = "Camille poussa la porte. Le couloir était vide. Elle retint son souffle.";

const fixture = {
  id: PROJECT_ID,
  title: "Le dernier signal",
  subtitle: "Une histoire de secrets",
  pitch: "Camille Dumas découvre un signal étrange au cœur de la ville.",
  synopsis: "Camille Dumas enquête sur un message oublié. Camille comprend que la vérité est plus proche qu'elle ne le croit.",
  genre: "Thriller",
  subgenre: "Mystère",
  themes: "Mémoire, vérité",
  tone: "Tendu",
  pointOfView: "Troisième personne",
  tense: "Passé",
  setting: "Une ville portuaire",
  era: "Contemporain",
  targetAudience: "Adulte",
  protagonistName: "Camille Dumas",
  protagonistAge: "32",
  protagonistProfession: "Journaliste",
  centralConflict: "Camille Dumas doit découvrir qui envoie le signal.",
  ending: "Une révélation",
  styleNotes: "Phrases précises.",
  targetWords: "80000",
  targetChapters: "30",
  storyLanguage: "Français",
  originalIdea: "Camille Dumas reçoit un signal impossible.",
  createdAt: "2026-01-01T10:00:00.000Z",
  updatedAt: "2026-01-01T10:00:00.000Z",
  mode: "advanced" as const,
  wordCount: 15,
  status: "writing" as const,
  manuscript: "Camille Dumas observa le port depuis la fenêtre.",
  manuscriptAnnotations: [],
  characters: [
    {
      id: "character-camille",
      name: "Camille Dumas",
      role: "Protagoniste",
      age: "32",
      gender: "",
      profession: "Journaliste",
      appearance: "Camille Dumas porte un manteau sombre.",
      personality: "Camille est méthodique.",
      motivation: "Comprendre le signal.",
      fear: "",
      flaw: "",
      secret: "",
      arc: "",
      voice: "",
      notes: "Camille Dumas conserve une lettre.",
    },
    {
      id: "character-jonas",
      name: "Jonas Keller",
      firstName: "Jonas",
      lastName: "Keller",
      role: "Allié",
      age: "35",
      gender: "",
      profession: "Archiviste",
      appearance: "Grand et discret.",
      personality: "Prudent.",
      motivation: "Protéger les archives.",
      fear: "",
      flaw: "",
      secret: "",
      arc: "",
      voice: "",
      notes: "Jonas Keller connaît la ville.",
    },
  ],
  locations: [
    {
      id: "location-port",
      name: "Le vieux port",
      type: "Quartier",
      description: "Camille Dumas connaît ce quartier.",
      atmosphere: "Brumeuse",
      history: "",
      rules: "",
      notes: "",
    },
  ],
  plotThreads: [],
  timelineEvents: [],
  chapters: [
    {
      id: "chapter-1",
      number: 1,
      title: "La station oubliée",
      summary: "Camille Dumas arrive à la station.",
      objective: "Présenter Camille.",
      turningPoint: "Le signal apparaît.",
      wordTarget: 2500,
      status: "draft" as const,
      scenes: [
        {
          id: "scene-1",
          title: "La porte rouge",
          summary: "Camille Dumas entre dans la station.",
          objective: "Faire monter la tension.",
          text: ORIGINAL_TEXT,
          status: "draft" as const,
          wordCount: 11,
          revisionHistory: [],
          annotations: [],
        },
      ],
    },
  ],
};

async function seedProject(page: Page) {
  await page.goto("/");
  await page.evaluate(async (project) => {
    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.open("atelier-roman", 1);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains("projects")) {
          const store = db.createObjectStore("projects", { keyPath: "id" });
          store.createIndex("by-updated", "updatedAt");
        }
      };
      request.onerror = () => reject(request.error || new Error("IndexedDB open failed"));
      request.onsuccess = () => {
        const db = request.result;
        const transaction = db.transaction("projects", "readwrite");
        transaction.objectStore("projects").put(project);
        transaction.oncomplete = () => {
          db.close();
          resolve();
        };
        transaction.onerror = () => reject(transaction.error || new Error("IndexedDB seed failed"));
        transaction.onabort = () => reject(transaction.error || new Error("IndexedDB seed aborted"));
      };
    });
  }, fixture);
  await page.reload();
  await expect(page.getByText("Le dernier signal").first()).toBeVisible();
}

async function readStoredProject(page: Page, projectId = PROJECT_ID) {
  return page.evaluate(async (id) => {
    return new Promise<any>((resolve, reject) => {
      const request = indexedDB.open("atelier-roman", 1);
      request.onerror = () => reject(request.error || new Error("IndexedDB read failed"));
      request.onsuccess = () => {
        const db = request.result;
        const transaction = db.transaction("projects", "readonly");
        const getRequest = transaction.objectStore("projects").get(id);
        getRequest.onsuccess = () => resolve(getRequest.result);
        getRequest.onerror = () => reject(getRequest.error || new Error("Project read failed"));
        transaction.oncomplete = () => db.close();
      };
    });
  }, projectId);
}

test.beforeEach(async ({ page }) => {
  await seedProject(page);
});

test("a newly created project correctly splits a suggested protagonist full name", async ({ page }) => {
  await page.route("**/api/ai/generate-setup", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        values: {
          title: "Les archives de minuit",
          genre: "Thriller",
          pitch: "Une journaliste découvre un message oublié.",
          synopsis: "Camille Dumas suit une piste enfouie dans les archives.",
          protagonistName: "Camille Dumas",
          protagonistAge: "32",
          protagonistProfession: "Journaliste",
        },
      }),
    });
  });

  await page.goto("/projects/new");
  await page.locator(".idea-textarea").fill("Une journaliste découvre un signal mystérieux dans des archives.");
  await page.getByRole("button", { name: "Développer mon idée" }).click();
  await expect(page.getByRole("heading", { name: "Les archives de minuit" })).toBeVisible();
  await page.getByRole("button", { name: /Garder cette direction et ouvrir l'atelier/ }).click();
  await expect(page).toHaveURL(/\/projects\/[^/]+\/atelier$/);

  const projectId = new URL(page.url()).pathname.split("/")[2];
  const saved = await readStoredProject(page, projectId);
  expect(saved.characters).toHaveLength(1);
  expect(saved.characters[0]).toMatchObject({
    name: "Camille Dumas",
    firstName: "Camille",
    lastName: "Dumas",
  });
  console.log("[AUDIT] Suggested full protagonist name split into firstName and lastName in the newly created project.");
});

test("renaming a character synchronizes the character sheet and story references", async ({ page }) => {
  await page.goto("/projects/" + PROJECT_ID + "/characters");
  await page.getByRole("button", { name: "Modifier", exact: true }).first().click();

  await page.getByLabel("Prénom").fill("");
  await page.getByLabel("Prénom").pressSequentially("Élise");
  // Match the user's report: change only the first name and retain the surname.
  await expect(page.getByLabel("Nom de famille")).toHaveValue("Dumas");
  // Descriptive fields remain intact while editing and are synchronized on Save.
  await expect(page.locator("#character-appearance")).toHaveValue("Camille Dumas porte un manteau sombre.");
  await page.getByRole("button", { name: "Enregistrer le personnage" }).click();

  await expect(page.getByRole("heading", { name: "Élise Dumas" })).toBeVisible();
  await expect(page.getByText(/champ\(s\) du projet ont été mis à jour/)).toBeVisible();

  await page.reload();
  await expect(page.getByRole("heading", { name: "Élise Dumas" })).toBeVisible();
  await page.getByRole("button", { name: "Modifier", exact: true }).first().click();
  await expect(page.locator("#character-firstName")).toHaveValue("Élise");
  await expect(page.locator("#character-appearance")).toHaveValue("Élise Dumas porte un manteau sombre.");
  await expect(page.locator("#character-personality")).toHaveValue("Élise est méthodique.");

  const saved = await readStoredProject(page);
  expect(saved.characters[0]).toMatchObject({
    name: "Élise Dumas",
    firstName: "Élise",
    lastName: "Dumas",
  });
  expect(saved.characters[0].appearance).toBe("Élise Dumas porte un manteau sombre.");
  expect(saved.characters[0].personality).toBe("Élise est méthodique.");
  expect(saved.characters[0].notes).toBe("Élise Dumas conserve une lettre.");
  expect(saved.protagonistName).toBe("Élise Dumas");
  expect(saved.pitch).toContain("Élise Dumas");
  expect(saved.synopsis).toContain("Élise Dumas");
  expect(saved.centralConflict).toContain("Élise Dumas");
  expect(saved.manuscript).toContain("Élise Dumas");
  expect(saved.chapters[0].summary).toContain("Élise Dumas");
  expect(saved.chapters[0].scenes[0].text).toContain("Élise");
  expect(saved.characters[1].name).toBe("Jonas Keller");
  console.log("[AUDIT] Character rename: project metadata, synopsis, manuscript, chapter and scene references checked.");
});

test("a rename repairs old story references when the character card was already renamed earlier", async ({ page }) => {
  await page.evaluate(async (id) => {
    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.open("atelier-roman", 1);
      request.onerror = () => reject(request.error || new Error("IndexedDB open failed"));
      request.onsuccess = () => {
        const db = request.result;
        const transaction = db.transaction("projects", "readwrite");
        const store = transaction.objectStore("projects");
        const getRequest = store.get(id);
        getRequest.onsuccess = () => {
          const project = getRequest.result;
          // Simulate the exact broken state: the card was renamed previously,
          // while the original protagonist name still exists in story fields.
          project.characters[0] = {
            ...project.characters[0],
            name: "Ariane Leroy",
            firstName: "Ariane",
            lastName: "Leroy",
            role: "Protagoniste",
          };
          project.protagonistName = "Camille Dumas";
          project.pitch = "Camille Dumas découvre un signal étrange au cœur de la ville.";
          project.synopsis = "Camille Dumas enquête sur un message oublié. Camille comprend que la vérité est proche.";
          project.centralConflict = "Camille doit découvrir qui envoie le signal.";
          project.manuscript = "Camille Dumas observa le port depuis la fenêtre.";
          project.chapters[0].summary = "Camille Dumas arrive à la station.";
          project.chapters[0].scenes[0].text = "Camille poussa la porte. Camille retint son souffle.";
          store.put(project);
        };
        transaction.oncomplete = () => { db.close(); resolve(); };
        transaction.onerror = () => reject(transaction.error || new Error("IndexedDB update failed"));
      };
    });
  }, PROJECT_ID);

  await page.goto("/projects/" + PROJECT_ID + "/atelier");
  await page.locator(".atelier-card-characters").click();
  await page.getByRole("button", { name: "Ouvrir la fiche" }).first().click();
  await expect(page.locator("#atelier-character-firstName")).toHaveValue("Ariane");
  await expect(page.locator("#atelier-character-lastName")).toHaveValue("Leroy");
  await page.locator("#atelier-character-firstName").fill("Noémie");
  await page.getByRole("button", { name: "Enregistrer le personnage" }).click();
  await expect(page.getByText(/champ\(s\) du projet mis à jour/)).toBeVisible();

  const saved = await readStoredProject(page);
  expect(saved.characters[0]).toMatchObject({
    name: "Noémie Leroy",
    firstName: "Noémie",
    lastName: "Leroy",
  });
  expect(saved.protagonistName).toBe("Noémie Leroy");
  expect(saved.pitch).toContain("Noémie");
  expect(saved.pitch).not.toContain("Camille");
  expect(saved.synopsis).toContain("Noémie");
  expect(saved.synopsis).not.toContain("Camille");
  expect(saved.centralConflict).toContain("Noémie");
  expect(saved.manuscript).toContain("Noémie");
  expect(saved.chapters[0].summary).toContain("Noémie");
  expect(saved.chapters[0].scenes[0].text).toContain("Noémie");
  expect(saved.chapters[0].scenes[0].text).not.toContain("Camille");
  expect(saved.characters[0].appearance).toBe("Noémie Leroy porte un manteau sombre.");
  expect(saved.characters[0].personality).toBe("Noémie est méthodique.");
  expect(saved.characters[0].notes).toBe("Noémie Leroy conserve une lettre.");
  expect(saved.characters[0].nameHistory).toEqual(expect.arrayContaining([
    expect.objectContaining({ fullName: "Ariane Leroy" }),
    expect.objectContaining({ fullName: "Camille Dumas" }),
  ]));
  console.log("[AUDIT] Stale pre-rename protagonist name recovered from project metadata and repaired across stored story content.");
});

test("renaming a legacy character from Atelier synchronizes story references too", async ({ page }) => {
  await page.goto("/projects/" + PROJECT_ID + "/atelier");
  await page.locator(".atelier-card-characters").click();
  await page.getByRole("button", { name: "Ouvrir la fiche" }).first().click();

  await expect(page.locator("#atelier-character-firstName")).toHaveValue("Camille");
  await expect(page.locator("#atelier-character-lastName")).toHaveValue("Dumas");
  await page.locator("#atelier-character-firstName").fill("Ariane");
  await page.locator("#atelier-character-lastName").fill("Leroy");
  await page.getByRole("button", { name: "Enregistrer le personnage" }).click();
  await expect(page.getByText(/Personnage enregistré/)).toBeVisible();

  const saved = await readStoredProject(page);
  expect(saved.characters[0]).toMatchObject({
    name: "Ariane Leroy",
    firstName: "Ariane",
    lastName: "Leroy",
  });
  expect(saved.protagonistName).toBe("Ariane Leroy");
  expect(saved.pitch).toContain("Ariane Leroy");
  expect(saved.manuscript).toContain("Ariane Leroy");
  expect(saved.chapters[0].scenes[0].text).toContain("Ariane");
  expect(saved.characters[1].name).toBe("Jonas Keller");
  console.log("[AUDIT] Legacy combined name recovered and renamed from Atelier; story references remained synchronized.");
});

test("the Atelier modal can create and persist a new character and a new location", async ({ page }) => {
  await page.goto("/projects/" + PROJECT_ID + "/atelier");
  await page.locator(".atelier-card-characters").click();
  await page.getByRole("button", { name: "Créer un personnage" }).click();
  await page.locator("#atelier-character-firstName").fill("Noémie");
  await page.locator("#atelier-character-lastName").fill("Roux");
  await page.locator("#atelier-character-role").fill("Témoin");
  await page.getByRole("button", { name: "Enregistrer le personnage" }).click();
  await expect(page.getByText("Personnage enregistré.", { exact: true })).toBeVisible();

  let saved = await readStoredProject(page);
  expect(saved.characters.some((item: any) => item.firstName === "Noémie" && item.lastName === "Roux" && item.role === "Témoin")).toBe(true);

  await page.getByRole("button", { name: "Fermer" }).click();
  await page.locator(".atelier-card-places").click();
  await page.getByRole("button", { name: "Créer un lieu" }).click();
  await page.locator("#atelier-location-name").fill("La tour des brumes");
  await page.locator("#atelier-location-type").fill("Phare");
  await page.locator("#atelier-location-description").fill("Un ancien phare au bout de la jetée.");
  await page.getByRole("button", { name: "Enregistrer le lieu" }).click();
  await expect(page.getByText("Lieu enregistré.", { exact: true })).toBeVisible();

  saved = await readStoredProject(page);
  expect(saved.locations.some((item: any) => item.name === "La tour des brumes" && item.type === "Phare")).toBe(true);
  console.log("[AUDIT] Character and location creation persisted to the local project database.");
});

test("AI outline generation preserves a locked chapter and generates the missing chapters", async ({ page }) => {
  await page.evaluate(async (id) => {
    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.open("atelier-roman", 1);
      request.onerror = () => reject(request.error || new Error("IndexedDB open failed"));
      request.onsuccess = () => {
        const db = request.result;
        const transaction = db.transaction("projects", "readwrite");
        const store = transaction.objectStore("projects");
        const getRequest = store.get(id);
        getRequest.onsuccess = () => {
          const project = getRequest.result;
          project.targetChapters = "3";
          project.chapters[0] = {
            ...project.chapters[0],
            locked: false,
            title: "Le chapitre que je veux garder",
            summary: "Un premier chapitre déjà construit par l'auteur.",
            objective: "Installer l'univers et la promesse du récit.",
            turningPoint: "Le signal se déclenche.",
            scenes: [{
              ...project.chapters[0].scenes[0],
              title: "La scène fondatrice",
              summary: "Camille découvre le signal.",
              text: "",
              wordCount: 0,
              annotations: [],
              revisionHistory: [],
            }],
          };
          store.put(project);
        };
        transaction.oncomplete = () => { db.close(); resolve(); };
        transaction.onerror = () => reject(transaction.error || new Error("IndexedDB update failed"));
      };
    });
  }, PROJECT_ID);

  let outlineRequest: any = null;
  await page.route("**/api/ai/generate-outline", async (route) => {
    outlineRequest = route.request().postDataJSON();
    const body = outlineRequest;
    const chapters = Array.from({ length: body.count }, (_, index) => {
      const number = body.startNumber + index;
      return {
        number,
        title: "Chapitre IA " + number,
        summary: "La suite fait progresser le conflit au chapitre " + number + ".",
        objective: "Faire avancer l'intrigue.",
        turningPoint: "Une nouvelle conséquence apparaît.",
        wordTarget: 2400,
        scenes: [{
          title: "Scène IA " + number,
          summary: "Une scène qui fait progresser l'histoire.",
          objective: "Faire évoluer la situation.",
        }],
      };
    });
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ chapters }),
    });
  });

  page.on("dialog", (dialog) => dialog.accept());
  await page.goto("/projects/" + PROJECT_ID + "/planning");
  const firstChapter = page.locator(".chapter-card").filter({ hasText: "Le chapitre que je veux garder" });
  await expect(firstChapter).toBeVisible();
  await firstChapter.getByRole("button", { name: "Verrouiller le chapitre 1" }).click();
  await expect(firstChapter).toContainText("Verrouillé");
  await page.reload();
  const reloadedFirstChapter = page.locator(".chapter-card").filter({ hasText: "Le chapitre que je veux garder" });
  await expect(reloadedFirstChapter).toContainText("Verrouillé");

  await page.getByRole("button", { name: "Générer / compléter le plan avec l'IA" }).click();
  await expect(page.locator(".chapter-card")).toHaveCount(3);
  await expect(page.locator(".chapter-card").nth(1)).toContainText("Chapitre IA 2");
  await expect(page.locator(".chapter-card").nth(2)).toContainText("Chapitre IA 3");

  const saved = await readStoredProject(page);
  expect(saved.chapters.map((chapter: any) => chapter.number)).toEqual([1, 2, 3]);
  expect(saved.chapters[0]).toMatchObject({
    id: "chapter-1",
    locked: true,
    title: "Le chapitre que je veux garder",
    summary: "Un premier chapitre déjà construit par l'auteur.",
    objective: "Installer l'univers et la promesse du récit.",
    turningPoint: "Le signal se déclenche.",
  });
  expect(saved.chapters[0].scenes[0]).toMatchObject({
    id: "scene-1",
    title: "La scène fondatrice",
    summary: "Camille découvre le signal.",
    text: "",
  });
  expect(saved.chapters[1].title).toBe("Chapitre IA 2");
  expect(saved.chapters[2].title).toBe("Chapitre IA 3");
  expect(outlineRequest.startNumber).toBe(2);
  expect(outlineRequest.count).toBe(2);
  expect(outlineRequest.protectedOutline).toEqual(expect.arrayContaining([
    expect.objectContaining({ number: 1, title: "Le chapitre que je veux garder" }),
  ]));
  console.log("[AUDIT] Locked chapter #1 preserved byte-for-byte; AI generated only chapters 2 and 3.");
});

test("AI outline generation automatically protects chapters that already contain manuscript text", async ({ page }) => {
  await page.evaluate(async (id) => {
    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.open("atelier-roman", 1);
      request.onerror = () => reject(request.error || new Error("IndexedDB open failed"));
      request.onsuccess = () => {
        const db = request.result;
        const transaction = db.transaction("projects", "readwrite");
        const store = transaction.objectStore("projects");
        const getRequest = store.get(id);
        getRequest.onsuccess = () => {
          const project = getRequest.result;
          project.targetChapters = "2";
          project.chapters[0] = {
            ...project.chapters[0],
            locked: false,
            title: "Premier chapitre rédigé",
            scenes: [{
              ...project.chapters[0].scenes[0],
              text: "Ce passage doit absolument rester intact.",
              wordCount: 7,
            }],
          };
          store.put(project);
        };
        transaction.oncomplete = () => { db.close(); resolve(); };
        transaction.onerror = () => reject(transaction.error || new Error("IndexedDB update failed"));
      };
    });
  }, PROJECT_ID);

  await page.route("**/api/ai/generate-outline", async (route) => {
    const body = route.request().postDataJSON();
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        chapters: [{
          number: body.startNumber,
          title: "La suite de l'histoire",
          summary: "Le récit progresse.",
          objective: "Poursuivre le conflit.",
          turningPoint: "Une nouvelle piste.",
          wordTarget: 2500,
          scenes: [{ title: "Une piste", summary: "Le héros découvre une piste.", objective: "Relancer le récit." }],
        }],
      }),
    });
  });
  page.on("dialog", (dialog) => dialog.accept());
  await page.goto("/projects/" + PROJECT_ID + "/planning");
  await page.getByRole("button", { name: "Générer / compléter le plan avec l'IA" }).click();
  await expect(page.locator(".chapter-card")).toHaveCount(2);

  const saved = await readStoredProject(page);
  expect(saved.chapters[0].title).toBe("Premier chapitre rédigé");
  expect(saved.chapters[0].scenes[0].text).toBe("Ce passage doit absolument rester intact.");
  expect(saved.chapters[1].title).toBe("La suite de l'histoire");
  console.log("[AUDIT] Any chapter containing manuscript text is automatically protected from outline replacement.");
});

test("an unrecoverable AI JSON response shows a clear error and keeps existing chapters", async ({ page }) => {
  await page.evaluate(async (id) => {
    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.open("atelier-roman", 1);
      request.onerror = () => reject(request.error || new Error("IndexedDB open failed"));
      request.onsuccess = () => {
        const db = request.result;
        const transaction = db.transaction("projects", "readwrite");
        const store = transaction.objectStore("projects");
        const getRequest = store.get(id);
        getRequest.onsuccess = () => {
          const project = getRequest.result;
          project.targetChapters = "2";
          project.chapters[0] = {
            ...project.chapters[0],
            title: "Chapitre à préserver",
            scenes: [{
              ...project.chapters[0].scenes[0],
              text: "Ce texte ne doit jamais être perdu.",
            }],
          };
          store.put(project);
        };
        transaction.oncomplete = () => { db.close(); resolve(); };
        transaction.onerror = () => reject(transaction.error || new Error("IndexedDB update failed"));
      };
    });
  }, PROJECT_ID);

  let requestCount = 0;
  await page.route("**/api/ai/generate-outline", async (route) => {
    requestCount += 1;
    await route.fulfill({
      status: 502,
      contentType: "application/json",
      body: JSON.stringify({ error: "AI_INVALID_JSON_AFTER_REPAIR" }),
    });
  });
  page.on("dialog", (dialog) => dialog.accept());

  await page.goto("/projects/" + PROJECT_ID + "/planning");
  await page.getByRole("button", { name: "Générer / compléter le plan avec l'IA" }).click();
  await expect(page.locator(".message-error")).toContainText("L'IA a renvoyé un plan dans un format illisible");
  expect(requestCount).toBe(1);

  const saved = await readStoredProject(page);
  expect(saved.chapters).toHaveLength(1);
  expect(saved.chapters[0].title).toBe("Chapitre à préserver");
  expect(saved.chapters[0].scenes[0].text).toBe("Ce texte ne doit jamais être perdu.");
  console.log("[AUDIT] Failed AI JSON repair surfaced a readable error; existing chapter and manuscript text remained intact.");
});

test("chapter and scene title edits persist after leaving and reopening the plan", async ({ page }) => {
  await page.goto("/projects/" + PROJECT_ID + "/planning");
  await page.locator(".chapter-expand").first().click();

  await page.locator("#chapter-chapter-1-title").fill("Les lumières sous la jetée");
  await page.locator("#chapter-chapter-1-summary").fill("Élise découvre une seconde entrée.");
  await page.locator("#scene-scene-1-title").fill("Le passage sous-marin");
  await page.locator("#scene-scene-1-summary").fill("Une porte dissimulée mène au tunnel.");

  await page.getByRole("button", { name: "Enregistrer le plan" }).click();
  await expect(page.getByText("Modifications non enregistrées")).toHaveCount(0);

  await page.reload();
  await expect(page.locator(".chapter-card")).toContainText("Les lumières sous la jetée");
  await page.locator(".chapter-expand").first().click();
  await expect(page.locator("#chapter-chapter-1-title")).toHaveValue("Les lumières sous la jetée");
  await expect(page.locator("#scene-scene-1-title")).toHaveValue("Le passage sous-marin");

  const saved = await readStoredProject(page);
  expect(saved.chapters[0].summary).toBe("Élise découvre une seconde entrée.");
  expect(saved.chapters[0].scenes[0].title).toBe("Le passage sous-marin");
  expect(saved.chapters[0].scenes[0].summary).toBe("Une porte dissimulée mène au tunnel.");
  console.log("[AUDIT] Chapter title, chapter summary, scene title and scene summary survived reload.");
});

test("the Studio renames the book and replaces only the selected passage", async ({ page }) => {
  let rewriteRequest: any = null;
  await page.route("**/api/ai/rewrite-selection", async (route) => {
    rewriteRequest = route.request().postDataJSON();
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ text: REWRITTEN_PASSAGE }),
    });
  });

  await page.goto("/projects/" + PROJECT_ID);
  await page.getByLabel("Titre du roman").fill("Le dernier signal — version révisée");
  await page.getByRole("button", { name: "Enregistrer", exact: true }).click();

  const editor = page.locator(".manuscript-textarea");
  await expect(editor).toHaveValue(ORIGINAL_TEXT);
  await editor.evaluate((element, passage) => {
    const input = element as HTMLTextAreaElement;
    const start = input.value.indexOf(passage);
    if (start < 0) throw new Error("Passage to select was not found");
    input.focus();
    input.setSelectionRange(start, start + passage.length);
    input.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
  }, ORIGINAL_PASSAGE);

  await page.getByRole("button", { name: "Réécrire ce passage" }).click();
  await expect(page.getByText("Comparer avant de remplacer")).toBeVisible();
  expect(rewriteRequest?.selectedText).toBe(ORIGINAL_PASSAGE);
  await page.getByRole("button", { name: "Remplacer uniquement la sélection" }).click();

  const expected = "Camille poussa la porte. " + REWRITTEN_PASSAGE + " Elle retint son souffle.";
  await expect(editor).toHaveValue(expected);
  await expect(page.getByText("Enregistré automatiquement")).toBeVisible();

  const saved = await readStoredProject(page);
  expect(saved.title).toBe("Le dernier signal — version révisée");
  expect(saved.chapters[0].scenes[0].text).toBe(expected);
  console.log("[AUDIT] Selected passage rewritten; prefix and suffix stayed byte-for-byte unchanged.");
});

test("selected text annotations can be added, edited, reloaded and deleted", async ({ page }) => {
  await page.goto("/projects/" + PROJECT_ID);
  const editor = page.locator(".manuscript-textarea");
  await editor.evaluate((element) => {
    const input = element as HTMLTextAreaElement;
    const quote = "Elle retint son souffle.";
    const start = input.value.indexOf(quote);
    if (start < 0) throw new Error("Annotation test passage not found");
    input.focus();
    input.setSelectionRange(start, start + quote.length);
    input.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
  });

  await expect(page.getByText("Ajouter une note sur ce passage")).toBeVisible();
  const noteInput = page.locator(".scene-annotation-popover textarea");
  await noteInput.fill("Renforcer la réaction physique et ajouter un détail sensoriel.");
  await page.getByRole("button", { name: "Enregistrer la note" }).click();

  const annotation = page.locator(".scene-annotation-item");
  await expect(annotation).toContainText("Elle retint son souffle.");
  await expect(annotation).toContainText("Renforcer la réaction physique");

  await annotation.getByRole("button", { name: "Modifier" }).click();
  await page.locator(".scene-annotation-popover textarea").fill("La peur doit être plus visible dans sa respiration.");
  await page.getByRole("button", { name: "Enregistrer la note" }).click();
  await expect(annotation).toContainText("La peur doit être plus visible");

  await expect(page.getByText("Enregistré automatiquement")).toBeVisible();
  await page.reload();
  const restoredAnnotation = page.locator(".scene-annotation-item");
  await expect(restoredAnnotation).toContainText("La peur doit être plus visible");
  await restoredAnnotation.getByRole("button", { name: "Supprimer" }).click();
  await expect(page.locator(".scene-annotation-item")).toHaveCount(0);

  console.log("[AUDIT] Annotation lifecycle exercised: create, edit, persist across reload, delete.");
});

test("core workspaces fit mobile width without horizontal page overflow", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });

  const screens = [
    { name: "library", path: "/" },
    { name: "atelier", path: "/projects/" + PROJECT_ID + "/atelier" },
    { name: "brief", path: "/projects/" + PROJECT_ID + "/brief" },
    { name: "characters", path: "/projects/" + PROJECT_ID + "/characters" },
    { name: "planning", path: "/projects/" + PROJECT_ID + "/planning" },
    { name: "studio", path: "/projects/" + PROJECT_ID },
    { name: "revision", path: "/projects/" + PROJECT_ID + "/revision?chapter=chapter-1" },
  ];

  for (const screen of screens) {
    await page.goto(screen.path);
    if (screen.name !== "library") await expect(page.locator(".project-tabs")).toBeVisible();
    else await expect(page.locator(".welcome-panel")).toBeVisible();

    const metrics = await page.evaluate(() => ({
      viewportWidth: window.innerWidth,
      documentWidth: document.documentElement.scrollWidth,
      bodyWidth: document.body.scrollWidth,
      mainWidth: document.querySelector("main")?.getBoundingClientRect().width || 0,
    }));
    console.log("[UI AUDIT] Mobile " + screen.name + ": " + JSON.stringify(metrics));
    expect(metrics.documentWidth, screen.name + " page must not create horizontal overflow")
      .toBeLessThanOrEqual(metrics.viewportWidth + 1);

    await page.screenshot({
      path: testInfo.outputPath("mobile-" + screen.name + ".png"),
      fullPage: true,
    });
  }
});


test("editorial batch review selects one conflicting proposal and can safely undo it", async ({ page }) => {
  await page.route("**/api/ai/analyze-project", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        issues: [
          { severity: "high", title: "Première observation", detail: "Le résumé doit clarifier l'arrivée.", chapterNumber: 1, recommendation: "Préciser l'entrée en scène." },
          { severity: "medium", title: "Seconde observation", detail: "Le résumé peut mieux annoncer le signal.", chapterNumber: 1, recommendation: "Mettre l'accent sur le signal." },
        ],
      }),
    });
  });
  await page.route("**/api/ai/propose-editorial-fix", async (route) => {
    const body = route.request().postDataJSON() as { issue?: { title?: string } };
    const isSecond = body.issue?.title === "Seconde observation";
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        summary: "Correction ciblée du résumé.",
        changes: [{
          id: "change-1",
          kind: "replace",
          collection: "chapters",
          entityId: "chapter-1",
          field: "summary",
          before: "Camille Dumas arrive à la station.",
          after: isSecond
            ? "Camille découvre le signal dans la station."
            : "Camille entre dans la station et observe les lieux.",
          label: isSecond ? "Correction B" : "Correction A",
          reason: "Rendre le résumé plus informatif.",
        }],
      }),
    });
  });

  await page.goto("/projects/" + PROJECT_ID + "/editorial");
  await page.getByRole("button", { name: "Analyser avec l'IA" }).click();
  await expect(page.getByRole("heading", { name: "Première observation" })).toBeVisible();
  await page.getByRole("button", { name: "Préparer toutes les corrections" }).click();

  const firstChoice = page.getByRole("checkbox", { name: "Sélectionner Correction A" });
  const secondChoice = page.getByRole("checkbox", { name: "Sélectionner Correction B" });
  await expect(firstChoice).toBeChecked();
  await expect(secondChoice).not.toBeChecked();

  // Choosing the second proposal automatically deselects the first because
  // both point to the same chapter summary field.
  await secondChoice.check();
  await expect(secondChoice).toBeChecked();
  await expect(firstChoice).not.toBeChecked();
  await page.getByRole("button", { name: "Appliquer 1 modification(s)" }).click();
  await expect(page.getByText(/1 modification\(s\) enregistrée/)).toBeVisible();

  const afterApply = await readStoredProject(page);
  expect(afterApply.chapters[0].summary).toBe("Camille découvre le signal dans la station.");
  expect(afterApply.editorialHistory).toHaveLength(1);

  await page.getByRole("button", { name: "Annuler l'application" }).click();
  await expect(page.getByText(/1 modification\(s\) annulée/)).toBeVisible();
  const afterUndo = await readStoredProject(page);
  expect(afterUndo.chapters[0].summary).toBe("Camille Dumas arrive à la station.");
  expect(afterUndo.editorialHistory || []).toHaveLength(0);
  console.log("[AUDIT] Editorial batch selection, conflict exclusion, apply and undo persistence checked.");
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
    characters: [{
      id: "source-character",
      firstName: "Aline",
      lastName: "Durand",
      name: "Aline Durand",
      role: "Protagoniste",
      age: "29",
      profession: "Archiviste",
    }],
    locations: [{ id: "source-location", name: "La gare abandonnée", type: "Gare", description: "Un lieu désert." }],
    plotThreads: [{ id: "thread-1", title: "Le carnet", description: "Comprendre qui écrit les prédictions." }],
    timelineEvents: [{
      id: "event-1",
      label: "Découverte du carnet",
      date: "Jour 1",
      description: "Aline trouve le carnet dans les archives.",
      chapterId: "source-chapter",
      characterIds: ["source-character"],
    }],
    chapters: [{
      id: "source-chapter",
      number: 1,
      title: "Les archives",
      summary: "Aline trouve un carnet.",
      objective: "Introduire le mystère.",
      turningPoint: "Le carnet décrit un événement futur.",
      scenes: [{
        id: "source-scene",
        title: "La découverte",
        summary: "Aline ouvre le carnet.",
        objective: "Déclencher l'enquête.",
        text: "Aline ouvrit le carnet. Une date y était inscrite.",
      }],
    }],
    manuscript: "",
  };

  await page.goto("/import");
  await page.locator('input[type="file"]').setInputFiles({
    name: "le-livre-import.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(importPayload)),
  });
  await expect(page.getByRole("heading", { name: "Le livre importé" })).toBeVisible();
  await expect(page.getByText("1", { exact: true }).first()).toBeVisible();
  await page.getByRole("button", { name: "Créer le roman dans Atelier Roman" }).click();
  await expect(page).toHaveURL(/\/projects\/[^/]+\/atelier$/);

  const projectId = new URL(page.url()).pathname.split("/")[2];
  const imported = await readStoredProject(page, projectId);
  expect(imported.title).toBe("Le livre importé");
  expect(imported.characters[0]).toMatchObject({ name: "Aline Durand", firstName: "Aline", lastName: "Durand" });
  expect(imported.chapters[0].scenes[0].text).toContain("Une date y était inscrite");
  expect(imported.timelineEvents[0].chapterId).toBe(imported.chapters[0].id);
  expect(imported.timelineEvents[0].characterIds).toEqual([imported.characters[0].id]);
  expect(imported.chapters[0].id).not.toBe("source-chapter");
  console.log("[AUDIT] External JSON import created a complete project and remapped timeline references.");
});


test("plain text import puts the manuscript in the free-writing field", async ({ page }) => {
  const manuscript = "Chapitre unique\n\nLe train ralentit dans la nuit. Une lumière s'alluma derrière la vitre.";
  await page.goto("/import");
  await page.locator('input[type="file"]').setInputFiles({
    name: "mon-manuscrit.txt",
    mimeType: "text/plain",
    buffer: Buffer.from(manuscript, "utf8"),
  });
  await expect(page.getByRole("heading", { name: "mon manuscrit" })).toBeVisible();
  await page.getByRole("button", { name: "Créer le roman dans Atelier Roman" }).click();
  await expect(page).toHaveURL(/\/projects\/[^/]+\/atelier$/);
  const projectId = new URL(page.url()).pathname.split("/")[2];
  const imported = await readStoredProject(page, projectId);
  expect(imported.manuscript).toBe(manuscript);
  expect(imported.chapters).toHaveLength(0);
  expect(imported.characters).toHaveLength(0);
  console.log("[AUDIT] Plain text file imported as a free manuscript without fabricated chapter metadata.");
});


test("the settings update manager configures GitHub once and verifies the restarted version", async ({ page }) => {
  let installed = false;
  await page.route("**/api/update/config", async (route) => {
    if (route.request().method() === "GET") {
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ configured: false }) });
    } else {
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ configured: true }) });
    }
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
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ started: true, message: "UPDATE_INSTALL_STARTED", latestVersion: "0.2.1" }),
    });
  });

  page.on("dialog", (dialog) => dialog.accept());
  await page.goto("/settings");
  await expect(page.getByRole("heading", { name: "Mises à jour d'Atelier Roman" })).toBeVisible();
  await page.getByPlaceholder("github_pat_…").fill("github_pat_test_token_12345678901234567890");
  await page.getByRole("button", { name: "Enregistrer l'accès sécurisé" }).click();
  await expect(page.getByRole("button", { name: "Installer v0.2.1" })).toBeVisible();
  await page.clock.install();
  await page.getByRole("button", { name: "Installer v0.2.1" }).click();
  await expect(page.getByText(/Les fichiers sont prêts/)).toBeVisible();
  await page.clock.fastForward(8_000);
  await expect(page.getByText(/Mise à jour installée/)).toBeVisible();
  console.log("[AUDIT] Settings updater configuration, installation request, new-version confirmation and reload handoff are wired.");
});


test("secondary project navigation stays closed until requested and never blocks page actions", async ({ page }) => {
  await seedProject(page);
  await page.route("**/api/ai/analyze-project", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ issues: [] }),
    });
  });

  await page.goto("/projects/" + PROJECT_ID + "/editorial");
  const more = page.locator(".project-tabs-more");
  await expect(more).not.toHaveAttribute("open", "");
  await page.getByRole("button", { name: "Analyser avec l'IA" }).click();
  await expect(page.getByText("Analyse terminée : aucune observation particulière à signaler.", { exact: true })).toBeVisible();

  await more.locator("summary").click();
  await expect(more).toHaveAttribute("open", "");
  await expect(more.getByRole("link", { name: "Brief du roman" })).toBeVisible();
  await more.getByRole("link", { name: "Brief du roman" }).click();
  await expect(page).toHaveURL(/\/projects\/e2e-novel\/brief$/);
  await expect(page.locator(".project-tabs")).toBeVisible();
  console.log("[UI AUDIT] Secondary navigation is contextual but does not overlay a page by default.");
});

test("the novel brief presents the synopsis first and preserves optional fields", async ({ page }) => {
  await seedProject(page);
  await page.goto("/projects/" + PROJECT_ID + "/brief");

  await expect(page.getByRole("heading", { name: "Le cœur de ton histoire" })).toBeVisible();
  await expect(page.locator("#brief-synopsis")).toBeVisible();
  await expect(page.locator("#brief-originalIdea")).not.toBeVisible();
  await expect(page.locator("#brief-pitch")).not.toBeVisible();

  await page.getByText("Mon idée de départ", { exact: true }).click();
  await expect(page.locator("#brief-originalIdea")).toBeVisible();
  await page.locator("#brief-originalIdea").fill("Note originale mise à jour.");
  await page.getByText("Présentation courte", { exact: true }).click();
  await expect(page.locator("#brief-pitch")).toBeVisible();
  await page.locator("#brief-pitch").fill("Pitch concis mis à jour.");
  await page.locator("#brief-synopsis").fill("Synopsis complet mis à jour, du début à la fin.");
  await page.getByRole("button", { name: "Enregistrer le brief" }).click();
  await expect(page.getByText("Brief du roman enregistré.", { exact: false })).toBeVisible();

  const saved = await readStoredProject(page);
  expect(saved.originalIdea).toBe("Note originale mise à jour.");
  expect(saved.pitch).toBe("Pitch concis mis à jour.");
  expect(saved.synopsis).toBe("Synopsis complet mis à jour, du début à la fin.");
  console.log("[UX AUDIT] Synopsis stays primary; pitch and initial idea remain editable and persisted.");
});
