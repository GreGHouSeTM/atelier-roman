import { expect, test, type Page } from "@playwright/test";
import { SAMPLE_ID, sampleProject } from "./fixture";
import { hasHorizontalOverflow, readProject, seedProjects } from "./helpers";
import type { BookProject } from "../../src/lib/types";

const OVERVIEW = `/projects/${SAMPLE_ID}`;
const PLAN = `/projects/${SAMPLE_ID}/plan`;
const DRAFT = `/projects/${SAMPLE_ID}/draft`;

/** Waits until the provider has written the latest change to IndexedDB. */
async function saved(page: Page) {
  await expect(page.locator(".sidebar-save")).toContainText(/Enregistré/);
}

function nextStep(page: Page) {
  return page.locator("section", { has: page.locator("#next-step-title") });
}

// ---------- Overview ----------

test("the overview's next step follows the state of the novel", async ({ page }) => {
  await seedProjects(page, [sampleProject()]);
  await page.goto(OVERVIEW);
  await expect(page.locator("#next-step-title")).toHaveText("Chapitre 2 · Le dîner chez les Keller reste à écrire");
  await expect(nextStep(page).getByRole("link", { name: "Reprendre l’écriture" })).toHaveAttribute("href", `/projects/${SAMPLE_ID}/write?scene=scene-4`);
  await expect(nextStep(page).getByRole("link", { name: "Rédiger avec l’IA…" })).toHaveAttribute("href", `/projects/${SAMPLE_ID}/draft`);

  await seedProjects(page, [sampleProject({ synopsis: "", characters: [], chapters: [] })]);
  await page.goto(OVERVIEW);
  await expect(nextStep(page).getByRole("link", { name: "Écrire le synopsis" })).toHaveAttribute("href", `/projects/${SAMPLE_ID}/brief`);
  await expect(page.getByText("Votre rythme apparaîtra ici")).toBeVisible();

  const finished = sampleProject();
  finished.chapters = finished.chapters.map((chapter) => ({
    ...chapter,
    scenes: chapter.scenes.map((scene) => ({ ...scene, text: scene.text || "Une scène terminée, relue et validée.", status: "approved" as const })),
  }));
  await seedProjects(page, [finished]);
  await page.goto(OVERVIEW);
  await expect(nextStep(page).getByRole("link", { name: "Préparer le livre" })).toHaveAttribute("href", `/projects/${SAMPLE_ID}/publish`);
});

test("writing goals are edited in a dialog and persist", async ({ page }) => {
  await seedProjects(page, [sampleProject()]);
  await page.goto(OVERVIEW);
  await page.getByRole("button", { name: "Objectifs" }).click();
  const dialog = page.getByRole("dialog", { name: "Objectifs" });
  await dialog.getByLabel("Longueur visée du roman").fill("90000");
  await dialog.getByLabel("Objectif quotidien").fill("750");
  await dialog.getByLabel("Échéance du premier jet").fill("2030-06-30");
  await dialog.getByRole("button", { name: "Enregistrer" }).click();
  await expect(page.getByText("mots aujourd’hui sur 750")).toBeVisible();
  await expect(page.getByText(/mots par jour pour finir le 30 juin 2030/)).toBeVisible();
  await saved(page);
  await page.reload();
  await expect(page.getByText("mots aujourd’hui sur 750")).toBeVisible();
  const project = await readProject(page, SAMPLE_ID);
  expect(project?.targetWords).toBe("90000");
  expect(project?.goals).toMatchObject({ dailyWords: 750, deadline: "2030-06-30" });
});

// ---------- Plan: editing ----------

test("chapter and scene title edits persist after leaving and reopening the plan", async ({ page }) => {
  await seedProjects(page, [sampleProject()]);
  await page.goto(PLAN);
  await page.getByRole("tab", { name: "Détail" }).click();
  await page.getByLabel("Titre du chapitre 1", { exact: true }).fill("Les lumières sous la jetée");
  await page.getByLabel("Résumé du chapitre 1", { exact: true }).fill("Camille découvre une seconde entrée.");
  await page.getByLabel("Titre de la scène 1.1", { exact: true }).fill("Le passage sous-marin");
  await page.getByLabel("Résumé de la scène 1.1", { exact: true }).fill("Une porte dissimulée mène au tunnel.");
  await saved(page);

  await page.goto(OVERVIEW);
  await expect(page.getByText("Les lumières sous la jetée")).toBeVisible();
  await page.goto(PLAN);
  await expect(page.getByLabel("Titre du chapitre 1", { exact: true })).toHaveValue("Les lumières sous la jetée");
  await expect(page.getByLabel("Résumé du chapitre 1", { exact: true })).toHaveValue("Camille découvre une seconde entrée.");
  await expect(page.getByLabel("Titre de la scène 1.1", { exact: true })).toHaveValue("Le passage sous-marin");

  const project = await readProject(page, SAMPLE_ID);
  expect(project?.chapters[0].title).toBe("Les lumières sous la jetée");
  expect(project?.chapters[0].summary).toBe("Camille découvre une seconde entrée.");
  expect(project?.chapters[0].scenes[0]).toMatchObject({ id: "scene-1", title: "Le passage sous-marin", summary: "Une porte dissimulée mène au tunnel." });
  expect(project?.chapters[0].scenes[0].text).toContain("Camille poussa la porte du phare");
});

test("chapters and scenes can be added, deleted and restored", async ({ page }) => {
  await seedProjects(page, [sampleProject()]);
  await page.goto(PLAN);

  await page.getByRole("button", { name: "Ajouter un chapitre" }).click();
  const newTitle = page.getByLabel("Titre du chapitre 4", { exact: true });
  await expect(newTitle).toBeFocused();
  await newTitle.fill("Le dernier passage");
  await page.locator("[data-chapter-id]").last().getByRole("button", { name: "Ajouter une scène" }).click();
  const sceneTitle = page.getByLabel("Titre de la scène 4.1", { exact: true });
  await expect(sceneTitle).toBeFocused();
  await sceneTitle.fill("La nuit de la tempête");
  await saved(page);

  // An empty scene is deleted at once, with undo.
  await page.getByRole("button", { name: "Actions de la scène 4.1" }).click();
  await page.getByRole("menuitem", { name: "Supprimer la scène" }).click();
  await expect(page.getByLabel("Titre de la scène 4.1", { exact: true })).toHaveCount(0);
  await page.locator(".toast").getByRole("button", { name: "Annuler" }).click();
  await expect(page.getByLabel("Titre de la scène 4.1", { exact: true })).toHaveValue("La nuit de la tempête");

  // A chapter with written text asks for confirmation and says how many words would be lost.
  await page.getByRole("button", { name: "Actions du chapitre 1" }).click();
  await page.getByRole("menuitem", { name: "Supprimer le chapitre" }).click();
  const confirmDialog = page.getByRole("dialog", { name: "Supprimer « La voix » ?" });
  await expect(confirmDialog).toContainText("248 mots rédigés");
  await confirmDialog.getByRole("button", { name: "Supprimer le chapitre" }).click();
  await expect(page.getByLabel("Titre du chapitre 1", { exact: true })).toHaveValue("La page arrachée");
  await saved(page);
  await page.reload();
  await expect(page.getByLabel("Titre du chapitre 3", { exact: true })).toHaveValue("Le dernier passage");
  let project = await readProject(page, SAMPLE_ID);
  expect(project?.chapters.map((chapter) => chapter.number)).toEqual([1, 2, 3]);
  expect(project?.chapters[2].scenes[0].title).toBe("La nuit de la tempête");

  await page.getByRole("button", { name: "Actions du chapitre 3" }).click();
  await page.getByRole("menuitem", { name: "Supprimer le chapitre" }).click();
  await page.locator(".toast").getByRole("button", { name: "Annuler" }).click();
  await expect(page.getByLabel("Titre du chapitre 3", { exact: true })).toHaveValue("Le dernier passage");
  await saved(page);
  project = await readProject(page, SAMPLE_ID);
  expect(project?.chapters).toHaveLength(3);
});

test("chapters and scenes are reorganised with the menu alternatives", async ({ page }) => {
  await seedProjects(page, [sampleProject()]);
  await page.goto(PLAN);

  await page.getByRole("button", { name: "Actions du chapitre 3" }).click();
  await page.getByRole("menuitem", { name: "Monter" }).click();
  await expect(page.getByLabel("Titre du chapitre 2", { exact: true })).toHaveValue("Marée basse");

  // "Descendre" on the last scene of a chapter crosses into the next one.
  await page.getByRole("button", { name: "Actions de la scène 1.2" }).click();
  await page.getByRole("menuitem", { name: "Descendre" }).click();
  await expect(page.getByLabel("Titre de la scène 2.1", { exact: true })).toHaveValue("Le quai");

  await page.getByRole("button", { name: "Actions de la scène 1.1" }).click();
  await page.getByRole("menuitem", { name: "Déplacer vers le chapitre…" }).click();
  await page.getByRole("dialog", { name: "Déplacer vers le chapitre…" }).getByRole("button", { name: /La page arrachée/ }).click();
  await expect(page.getByLabel("Titre de la scène 3.3", { exact: true })).toHaveValue("Minuit au phare");

  await saved(page);
  const project = await readProject(page, SAMPLE_ID);
  expect(project?.chapters.map((chapter) => [chapter.number, chapter.id])).toEqual([[1, "chapter-1"], [2, "chapter-3"], [3, "chapter-2"]]);
  expect(project?.chapters[0].scenes).toHaveLength(0);
  expect(project?.chapters[1].scenes.map((scene) => scene.id)).toEqual(["scene-2", "scene-5"]);
  expect(project?.chapters[2].scenes.map((scene) => scene.id)).toEqual(["scene-3", "scene-4", "scene-1"]);
  expect(project?.chapters[2].scenes[2].text).toContain("Camille poussa la porte du phare");
});

test("a chapter can be dragged to a new position", async ({ page }) => {
  await seedProjects(page, [sampleProject()]);
  await page.goto(PLAN);
  await page.getByRole("button", { name: "Tout replier" }).click();
  const handle = page.getByRole("button", { name: "Déplacer le chapitre 3" });
  const target = page.getByRole("button", { name: "Déplacer le chapitre 1" });
  const from = await handle.boundingBox();
  const to = await target.boundingBox();
  if (!from || !to) throw new Error("handles not visible");
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(from.x + from.width / 2, from.y - 10, { steps: 4 });
  await page.mouse.move(to.x + to.width / 2, to.y + 2, { steps: 12 });
  await page.mouse.up();
  await expect(page.getByLabel("Titre du chapitre 1", { exact: true })).toHaveValue("Marée basse");
  await saved(page);
  const project = await readProject(page, SAMPLE_ID);
  expect(project?.chapters.map((chapter) => chapter.id)).toEqual(["chapter-3", "chapter-1", "chapter-2"]);
});

async function dragTo(page: Page, handleName: string, target: string, offsetY = 0) {
  const from = await page.getByRole("button", { name: handleName, exact: true }).boundingBox();
  const to = await page.locator(target).first().boundingBox();
  if (!from || !to) throw new Error(`cannot drag ${handleName} to ${target}`);
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(from.x + from.width / 2 + 5, from.y + 10, { steps: 3 });
  await page.mouse.move(to.x + 200, to.y + to.height / 2 + offsetY, { steps: 15 });
  await page.mouse.move(to.x + 202, to.y + to.height / 2 + offsetY + 1, { steps: 2 });
  await page.mouse.up();
}

test("scenes can be dragged into another chapter, including an empty one", async ({ page }) => {
  const project = sampleProject();
  project.chapters.push({ id: "chapter-4", number: 4, title: "Vide", summary: "", objective: "", turningPoint: "", wordTarget: 3000, status: "planned", scenes: [] });
  await seedProjects(page, [project]);
  await page.goto(PLAN);

  await dragTo(page, "Déplacer la scène 1.1", '[data-scene-id="scene-4"]');
  await expect(page.locator('[data-chapter-id="chapter-2"] [data-scene-id="scene-1"]')).toBeVisible();
  await dragTo(page, "Déplacer la scène 1.1", '[data-chapter-id="chapter-4"]');
  await expect(page.locator('[data-chapter-id="chapter-4"] [data-scene-id="scene-2"]')).toBeVisible();

  await saved(page);
  await page.reload();
  const stored = await readProject(page, SAMPLE_ID) as BookProject;
  expect(stored.chapters[0].scenes).toHaveLength(0);
  expect(stored.chapters[1].scenes.map((scene) => scene.id).sort()).toEqual(["scene-1", "scene-3", "scene-4"]);
  expect(stored.chapters[3].scenes.map((scene) => scene.id)).toEqual(["scene-2"]);
  expect(stored.chapters[1].scenes.find((scene) => scene.id === "scene-1")?.text).toContain("Camille poussa la porte du phare");
});

test("a link to one chapter of a long outline unfolds it", async ({ page }) => {
  const project = sampleProject();
  for (let index = 4; index <= 14; index += 1) {
    project.chapters.push({ id: `chapter-${index}`, number: index, title: `Chapitre ${index}`, summary: "", objective: "", turningPoint: "", wordTarget: 3000, status: "planned", scenes: [{ id: `scene-x${index}`, title: `Scène du chapitre ${index}`, summary: "", objective: "", text: "", status: "planned", wordCount: 0, annotations: [] }] });
  }
  await seedProjects(page, [project]);
  await page.goto(`${PLAN}?chapter=chapter-12`);
  await expect(page.getByLabel("Titre de la scène 12.1", { exact: true })).toBeInViewport();
  await expect(page.getByLabel("Titre de la scène 3.1", { exact: true })).toHaveCount(0);
});

// ---------- Plan: AI outline ----------

function outlineMock(page: Page, requests: Array<Record<string, unknown>>) {
  return page.route("**/api/ai/generate-outline", async (route) => {
    const body = route.request().postDataJSON() as { startNumber: number; count: number };
    requests.push(body);
    const chapters = Array.from({ length: body.count }, (_, index) => {
      const number = body.startNumber + index;
      return {
        number,
        title: `Chapitre IA ${number}`,
        summary: `La suite fait progresser le conflit au chapitre ${number}.`,
        objective: "Faire avancer l'intrigue.",
        turningPoint: "Une nouvelle conséquence apparaît.",
        wordTarget: 2400,
        scenes: [{ title: `Scène IA ${number}`, summary: "Une scène qui fait progresser l'histoire.", objective: "Faire évoluer la situation." }],
      };
    });
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ chapters }) });
  });
}

async function openGenerate(page: Page, total: string) {
  await page.getByRole("button", { name: "Générer le plan avec l’IA" }).first().click();
  const dialog = page.getByRole("dialog", { name: "Générer le plan avec l’IA" });
  await dialog.getByLabel("Nombre de chapitres du livre").fill(total);
  return dialog;
}

test("AI outline generation preserves a locked chapter and generates the missing chapters", async ({ page }) => {
  const project = sampleProject({ targetChapters: "3" });
  project.chapters = project.chapters.map((chapter, index) => ({
    ...chapter,
    title: index === 0 ? "Le chapitre que je veux garder" : chapter.title,
    scenes: chapter.scenes.map((scene) => ({ ...scene, text: "", wordCount: 0, status: "planned" as const })),
  }));
  await seedProjects(page, [project]);
  const requests: Array<Record<string, unknown>> = [];
  await outlineMock(page, requests);
  await page.goto(PLAN);

  await page.getByRole("button", { name: "Verrouiller le chapitre 1" }).click();
  await expect(page.getByRole("button", { name: "Déverrouiller le chapitre 1" })).toBeVisible();
  await saved(page);
  await page.reload();
  await expect(page.getByRole("button", { name: "Déverrouiller le chapitre 1" })).toBeVisible();

  const dialog = await openGenerate(page, "3");
  await dialog.getByText("Refaire le plan").click();
  await dialog.getByRole("button", { name: "Générer le plan" }).click();
  const confirmDialog = page.getByRole("dialog", { name: "Remplacer 2 chapitres ?" });
  await confirmDialog.getByRole("button", { name: "Remplacer et générer" }).click();

  await expect(page.getByLabel("Titre du chapitre 3", { exact: true })).toHaveValue("Chapitre IA 3");
  await expect(page.getByLabel("Titre du chapitre 2", { exact: true })).toHaveValue("Chapitre IA 2");
  await saved(page);
  const stored = await readProject(page, SAMPLE_ID) as BookProject;
  expect(stored.chapters.map((chapter) => chapter.number)).toEqual([1, 2, 3]);
  expect(stored.chapters[0]).toMatchObject({ id: "chapter-1", locked: true, title: "Le chapitre que je veux garder", summary: project.chapters[0].summary });
  expect(stored.chapters[0].scenes.map((scene) => scene.id)).toEqual(["scene-1", "scene-2"]);
  expect(requests).toHaveLength(1);
  expect(requests[0]).toMatchObject({ startNumber: 2, count: 2 });
});

test("AI outline generation automatically protects chapters that already contain manuscript text", async ({ page }) => {
  const project = sampleProject({ targetChapters: "2" });
  project.chapters = [project.chapters[0], { ...project.chapters[2], id: "chapter-empty", title: "Chapitre vide à remplacer" }];
  await seedProjects(page, [project]);
  const requests: Array<Record<string, unknown>> = [];
  await outlineMock(page, requests);
  await page.goto(PLAN);
  const dialog = await openGenerate(page, "2");
  await dialog.getByText("Refaire le plan").click();
  await dialog.getByRole("button", { name: "Générer le plan" }).click();
  await page.getByRole("dialog", { name: "Remplacer 1 chapitre ?" }).getByRole("button", { name: "Remplacer et générer" }).click();

  await expect(page.getByLabel("Titre du chapitre 2", { exact: true })).toHaveValue("Chapitre IA 2");
  await saved(page);
  const stored = await readProject(page, SAMPLE_ID) as BookProject;
  expect(stored.chapters).toHaveLength(2);
  expect(stored.chapters[0].title).toBe("La voix");
  expect(stored.chapters[0].scenes[0].text).toBe(project.chapters[0].scenes[0].text);
  expect(stored.chapters.some((chapter) => chapter.id === "chapter-empty")).toBe(false);
});

test("the outline is generated in small batches, each saved as it arrives", async ({ page }) => {
  await seedProjects(page, [sampleProject()]);
  const requests: Array<Record<string, unknown>> = [];
  await outlineMock(page, requests);
  await page.goto(PLAN);
  const dialog = await openGenerate(page, "15");
  await expect(dialog.getByText("12 chapitres à générer, par groupes de 5.")).toBeVisible();
  await dialog.getByRole("button", { name: "Générer le plan" }).click();
  await expect(page.getByText("Plan généré : 12 chapitres")).toBeVisible();
  expect(requests.map((request) => [request.startNumber, request.count])).toEqual([[4, 5], [9, 5], [14, 2]]);
  await saved(page);
  const stored = await readProject(page, SAMPLE_ID) as BookProject;
  expect(stored.chapters).toHaveLength(15);
  expect(stored.chapters.slice(0, 3).map((chapter) => chapter.id)).toEqual(["chapter-1", "chapter-2", "chapter-3"]);
  expect(stored.chapters[14]).toMatchObject({ number: 15, title: "Chapitre IA 15" });
});

test("an unrecoverable AI response shows a clear error, keeps existing chapters and can be resumed", async ({ page }) => {
  await seedProjects(page, [sampleProject()]);
  let fail = true;
  let calls = 0;
  await page.route("**/api/ai/generate-outline", async (route) => {
    calls += 1;
    if (fail) {
      await route.fulfill({ status: 502, contentType: "application/json", body: JSON.stringify({ error: "AI_INVALID_JSON" }) });
      return;
    }
    await route.continue();
  });
  await page.goto(PLAN);
  const dialog = await openGenerate(page, "5");
  await dialog.getByRole("button", { name: "Générer le plan" }).click();
  await expect(page.locator(".banner-error")).toContainText("La génération du plan s’est interrompue");
  expect(calls).toBe(1);
  const stored = await readProject(page, SAMPLE_ID) as BookProject;
  expect(stored.chapters.map((chapter) => chapter.id)).toEqual(["chapter-1", "chapter-2", "chapter-3"]);

  fail = false;
  await page.getByRole("button", { name: "Reprendre" }).click();
  await expect(page.getByText("Plan généré : 2 chapitres")).toBeVisible();
  await expect(page.getByLabel("Titre du chapitre 5", { exact: true })).not.toHaveValue("");
});

// ---------- Automatic drafting ----------

test("automatic drafting writes only the empty scenes and saves each one", async ({ page }) => {
  await seedProjects(page, [sampleProject()]);
  const before = sampleProject();
  await page.goto(DRAFT);
  await expect(page.getByText("2 scènes", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Lancer la rédaction" }).click();
  await expect(page.getByText("Rédaction terminée")).toBeVisible();
  await expect(page.getByRole("link", { name: "Lire dans le manuscrit" })).toHaveAttribute("href", `/projects/${SAMPLE_ID}/write?scene=scene-4`);
  await expect(page.getByRole("link", { name: "Réviser" })).toBeVisible();
  await saved(page);
  const stored = await readProject(page, SAMPLE_ID) as BookProject;
  const scenes = stored.chapters.flatMap((chapter) => chapter.scenes);
  const original = before.chapters.flatMap((chapter) => chapter.scenes);
  for (const scene of scenes) {
    const source = original.find((item) => item.id === scene.id);
    expect(scene.text.trim().length).toBeGreaterThan(0);
    if (source?.text) expect(scene.text).toBe(source.text);
  }
  expect(scenes.find((scene) => scene.id === "scene-4")?.status).toBe("draft");
});

test("automatic drafting can be stopped without losing written scenes", async ({ page }) => {
  await seedProjects(page, [sampleProject()]);
  let calls = 0;
  await page.route("**/api/ai/write-scene", async (route) => {
    calls += 1;
    if (calls === 2) await new Promise((resolve) => setTimeout(resolve, 4000));
    await route.continue().catch(() => undefined);
  });
  await page.goto(DRAFT);
  await page.getByRole("button", { name: "Lancer la rédaction" }).click();
  await expect(page.getByText("Scène 2 sur 2")).toBeVisible();
  await page.getByRole("button", { name: "Arrêter" }).click();
  await expect(page.getByText("Rédaction arrêtée")).toBeVisible();
  await saved(page);
  const stored = await readProject(page, SAMPLE_ID) as BookProject;
  const scenes = stored.chapters.flatMap((chapter) => chapter.scenes);
  expect(scenes.find((scene) => scene.id === "scene-4")?.text.length).toBeGreaterThan(0);
  expect(scenes.find((scene) => scene.id === "scene-5")?.text).toBe("");
});

test("a chapter can be preselected and rewriting written scenes asks for confirmation", async ({ page }) => {
  await seedProjects(page, [sampleProject()]);
  await page.goto(`${DRAFT}?chapter=chapter-1`);
  await expect(page.getByRole("tab", { name: "Un chapitre" })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByText("0 scène", { exact: true })).toBeVisible();
  await page.getByLabel("Réécrire aussi les scènes déjà rédigées").check();
  await expect(page.getByText("2 scènes", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Lancer la rédaction" }).click();
  const confirmDialog = page.getByRole("dialog", { name: "Réécrire 2 scènes déjà rédigées ?" });
  await confirmDialog.getByRole("button", { name: "Réécrire" }).click();
  await expect(page.getByText("Rédaction terminée")).toBeVisible();
  await saved(page);
  const stored = await readProject(page, SAMPLE_ID) as BookProject;
  const scene = stored.chapters[0].scenes[0];
  expect(scene.revisionHistory?.at(-1)).toMatchObject({ action: "generation", originalText: sampleProject().chapters[0].scenes[0].text });
});

// ---------- Layout ----------

test("overview, plan and drafting fit a 390 px screen", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await seedProjects(page, [sampleProject()]);
  for (const path of [OVERVIEW, PLAN, DRAFT]) {
    await page.goto(path);
    await expect(page.locator("h1").first()).toBeVisible();
    expect(await hasHorizontalOverflow(page), path).toBe(false);
  }
  await page.goto(PLAN);
  await page.getByRole("tab", { name: "Détail" }).click();
  expect(await hasHorizontalOverflow(page)).toBe(false);
});

// ---------- AI helpers of the plan ----------

test("a field suggestion is previewed and only applied when accepted", async ({ page }) => {
  await seedProjects(page, [sampleProject()]);
  await page.goto(PLAN);
  await page.getByRole("tab", { name: "Détail" }).click();
  const chapter = page.locator('[data-chapter-id="chapter-1"]');
  await chapter.getByRole("button", { name: "Suggérer : Tournant" }).first().click();
  const proposal = chapter.getByRole("region", { name: "Proposition de l’IA" });
  await expect(proposal).toContainText("Jonas avoue");
  await proposal.getByRole("button", { name: "Ignorer" }).click();
  await expect(page.getByLabel("Tournant du chapitre 1", { exact: true })).toHaveValue("La radio récite quatre chiffres.");
  await chapter.getByRole("button", { name: "Suggérer : Tournant" }).first().click();
  await chapter.getByRole("region", { name: "Proposition de l’IA" }).getByRole("button", { name: "Remplacer" }).click();
  await expect(page.getByLabel("Tournant du chapitre 1", { exact: true })).toHaveValue("Jonas avoue que son père a signé le rapport de naufrage.");
});

test("proposed scenes are previewed, picked and added to the chapter", async ({ page }) => {
  await seedProjects(page, [sampleProject()]);
  await page.goto(PLAN);
  await page.getByRole("button", { name: "Actions du chapitre 3" }).click();
  await page.getByRole("menuitem", { name: "Proposer des scènes…" }).click();
  const dialog = page.getByRole("dialog", { name: "Proposer des scènes" });
  await dialog.getByLabel("Nombre").selectOption("3");
  await dialog.getByRole("button", { name: "Proposer", exact: true }).click();
  await expect(dialog.getByText("La lettre sous la porte")).toBeVisible();
  await dialog.getByText("Le silence de Jonas").click();
  await dialog.getByRole("button", { name: "Ajouter 2 scènes" }).click();
  await expect(page.getByLabel("Titre de la scène 3.2", { exact: true })).toHaveValue("La lettre sous la porte");
  await expect(page.getByLabel("Titre de la scène 3.3", { exact: true })).toHaveValue("La marée monte");
  await expect(page.getByLabel("Titre de la scène 3.4", { exact: true })).toHaveCount(0);
});

test("outline generation can be stopped and resumed, and a failure never removes the chapters it would replace", async ({ page }) => {
  const project = sampleProject();
  project.chapters[2] = { ...project.chapters[2], title: "Chapitre à remplacer" };
  await seedProjects(page, [project]);
  let calls = 0;
  await page.route("**/api/ai/generate-outline", async (route) => {
    calls += 1;
    if (calls === 1) {
      await route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ error: "AI_UNAVAILABLE" }) });
      return;
    }
    if (calls === 2) await new Promise((resolve) => setTimeout(resolve, 3000));
    await route.continue().catch(() => undefined);
  });
  await page.goto(PLAN);
  let dialog = await openGenerate(page, "8");
  await dialog.getByText("Refaire le plan").click();
  await dialog.getByRole("button", { name: "Générer le plan" }).click();
  await page.getByRole("dialog", { name: "Remplacer 1 chapitre ?" }).getByRole("button", { name: "Remplacer et générer" }).click();
  await expect(page.locator(".banner-error")).toBeVisible();
  await expect(page.getByLabel("Titre du chapitre 3", { exact: true })).toHaveValue("Chapitre à remplacer");
  await page.locator(".banner-error").getByRole("button", { name: "Fermer" }).click();

  dialog = await openGenerate(page, "8");
  await dialog.getByRole("button", { name: "Générer le plan" }).click();
  await expect(page.getByText("Chapitres 4–8 sur 8")).toBeVisible();
  await page.getByRole("button", { name: "Arrêter" }).click();
  await expect(page.getByText("Génération arrêtée")).toBeVisible();
  expect((await readProject(page, SAMPLE_ID))?.chapters).toHaveLength(3);
  await page.getByRole("button", { name: "Reprendre" }).click();
  await expect(page.getByText("Plan généré : 5 chapitres")).toBeVisible();
  await expect(page.getByLabel("Titre du chapitre 8", { exact: true })).not.toHaveValue("");
  await expect(page.getByLabel("Titre du chapitre 3", { exact: true })).toHaveValue("Chapitre à remplacer");
});

test("automatic drafting pauses after the current scene and retries a failed scene", async ({ page }) => {
  await seedProjects(page, [sampleProject()]);
  let calls = 0;
  await page.route("**/api/ai/write-scene", async (route) => {
    calls += 1;
    if (calls === 1) await new Promise((resolve) => setTimeout(resolve, 1500));
    if (calls === 2) {
      await route.fulfill({ status: 429, contentType: "application/json", body: JSON.stringify({ error: "AI_RATE_LIMITED" }) });
      return;
    }
    await route.continue();
  });
  await page.goto(DRAFT);
  await page.getByRole("button", { name: "Lancer la rédaction" }).click();
  await page.getByRole("button", { name: "Mettre en pause" }).click();
  await expect(page.getByText(/En pause · Scène 2 sur 2/)).toBeVisible();
  await expect.poll(async () => (await readProject(page, SAMPLE_ID))?.chapters[1].scenes[1].text.length || 0).toBeGreaterThan(0);
  await page.getByRole("button", { name: "Reprendre" }).click();
  const error = page.locator(".banner-error");
  await expect(error).toContainText("Cette scène n’a pas pu être écrite");
  await error.getByRole("button", { name: "Réessayer" }).click();
  await expect(page.getByText("Rédaction terminée")).toBeVisible();
  await saved(page);
  expect((await readProject(page, SAMPLE_ID))?.chapters[2].scenes[0].text.length).toBeGreaterThan(0);
});

test("leaving the page while drafting still saves the scene being written", async ({ page }) => {
  await seedProjects(page, [sampleProject()]);
  await page.route("**/api/ai/write-scene", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1500));
    await route.continue();
  });
  await page.goto(DRAFT);
  await page.getByRole("button", { name: "Lancer la rédaction" }).click();
  await expect(page.getByText("Scène 1 sur 2")).toBeVisible();
  await page.getByRole("navigation").getByRole("link", { name: "Plan", exact: true }).click();
  await expect(page.getByLabel("Titre de la scène 2.2", { exact: true })).toBeVisible();
  await expect.poll(async () => (await readProject(page, SAMPLE_ID))?.chapters[1].scenes[1].text.length || 0, { timeout: 20_000 }).toBeGreaterThan(0);
  // The run stopped there: the next scene was not written.
  expect((await readProject(page, SAMPLE_ID))?.chapters[2].scenes[0].text).toBe("");
});
