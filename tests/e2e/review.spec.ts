import { expect, test, type Page } from "@playwright/test";
import { SAMPLE_ID, sampleProject } from "./fixture";
import { hasHorizontalOverflow, readProject, seedProjects } from "./helpers";
import type { BookProject, SceneAnnotation } from "../../src/lib/types";

const REVIEW = `/projects/${SAMPLE_ID}/review`;
const JONAS_LINE = "Ton père est mort en mer. Ça ne changera pas.";
const JONAS_FIX = "La mer rend rarement ce qu'elle prend, Camille.";
const JONAS_TITLE = "Jonas dit trop clairement ce qu'il veut";
const CORRIDOR = "Le couloir était vide.";
const CORRIDOR_FIX = "L'escalier de pierre était vide.";
const NOTEBOOK_TITLE = "Camille tend à Jonas un carnet qu'on ne l'a jamais vue remplir";

async function stored(page: Page): Promise<BookProject> {
  const project = await readProject(page, SAMPLE_ID);
  if (!project) throw new Error("project not stored");
  return project;
}

async function scene(page: Page, sceneId: string) {
  const project = await stored(page);
  const found = project.chapters.flatMap((chapter) => chapter.scenes).find((item) => item.id === sceneId);
  if (!found) throw new Error(`scene ${sceneId} not found`);
  return found;
}

function card(page: Page, title: string) {
  return page.locator("li", { has: page.getByRole("heading", { name: title, exact: true }) });
}

function note(sceneText: string, id: string, quote: string, text: string): SceneAnnotation {
  const start = sceneText.indexOf(quote);
  if (start < 0) throw new Error(`quote not in fixture: ${quote}`);
  return {
    id, createdAt: "2026-11-01T10:00:00.000Z", start, end: start + quote.length, quote,
    prefix: sceneText.slice(Math.max(0, start - 24), start), suffix: sceneText.slice(start + quote.length, start + quote.length + 24),
    note: text, status: "open",
  };
}

async function analyseChapterOne(page: Page) {
  await page.goto(`${REVIEW}?tab=chapter&chapter=chapter-1`);
  await page.getByRole("button", { name: "Analyser le chapitre" }).click();
  await expect(page.getByRole("heading", { name: JONAS_TITLE })).toBeVisible();
}

test.beforeEach(async ({ page }) => {
  await seedProjects(page, [sampleProject()]);
});

test("chapter analysis lists anchored observations and survives a reload", async ({ page }) => {
  await analyseChapterOne(page);
  await expect(card(page, JONAS_TITLE)).toContainText(JONAS_LINE);
  await expect(card(page, JONAS_TITLE)).toContainText("Chapitre 1 › Le quai");
  await expect(page.getByText("Une accroche forte : la voix du père et les chiffres répétés.")).toBeVisible();

  await expect.poll(async () => (await stored(page)).chapters[0].review?.observations.length).toBe(4);
  const review = (await stored(page)).chapters[0].review;
  expect(review?.observations.every((item) => item.status === "open" && item.sceneId && item.quote)).toBe(true);

  await page.reload();
  await expect(page.getByRole("heading", { name: JONAS_TITLE })).toBeVisible();
  // Still valid for the same text: the screen does not ask for a new analysis.
  await expect(page.getByRole("button", { name: "Analyser le chapitre" })).toHaveCount(0);
  await expect(page.getByText("Analyse dépassée")).toHaveCount(0);
});

test("accepting a proposal replaces only its passage, records a version, and can be undone", async ({ page }) => {
  const before = (await scene(page, "scene-2")).text;
  await analyseChapterOne(page);
  await card(page, JONAS_TITLE).getByRole("button", { name: "Proposer une correction" }).click();
  const proposal = card(page, JONAS_TITLE).getByRole("article", { name: "Proposition de correction" });
  await expect(proposal).toContainText("rarement");
  await proposal.getByRole("button", { name: "Nouveau texte" }).click();
  await expect(proposal).not.toContainText("Ça ne changera pas");
  await proposal.getByRole("button", { name: "Accepter", exact: true }).click();
  await expect(page.getByText("Correction acceptée")).toBeVisible();

  await expect.poll(async () => (await scene(page, "scene-2")).text).toBe(before.replace(JONAS_LINE, JONAS_FIX));
  const after = await scene(page, "scene-2");
  expect(after.revisionHistory).toHaveLength(1);
  expect(after.revisionHistory?.[0]).toMatchObject({ action: "rewrite", originalText: before });
  const review = (await stored(page)).chapters[0].review;
  expect(review?.observations.find((item) => item.title === JONAS_TITLE)?.status).toBe("corrected");
  // A correction made here does not make the analysis out of date.
  await expect(page.getByText("Analyse dépassée")).toHaveCount(0);
  await expect(page.getByRole("tab", { name: "Corrigées · 1" })).toBeVisible();

  await page.getByRole("button", { name: "Annuler", exact: true }).click();
  await expect.poll(async () => (await scene(page, "scene-2")).text).toBe(before);
  await expect(card(page, JONAS_TITLE).getByRole("article", { name: "Proposition de correction" })).toBeVisible();
  expect((await stored(page)).chapters[0].review?.observations.find((item) => item.title === JONAS_TITLE)?.status).toBe("open");
});

test("declining a proposal leaves the text intact, and a stale proposal is never applied", async ({ page }) => {
  const before = (await scene(page, "scene-2")).text;
  await analyseChapterOne(page);
  await card(page, JONAS_TITLE).getByRole("button", { name: "Proposer une correction" }).click();
  const proposal = card(page, JONAS_TITLE).getByRole("article", { name: "Proposition de correction" });
  await proposal.getByRole("button", { name: "Refuser" }).click();
  await expect(proposal).toHaveCount(0);
  await expect(card(page, JONAS_TITLE).getByRole("button", { name: "Proposer une correction" })).toBeVisible();
  await page.waitForTimeout(1000);
  const after = await scene(page, "scene-2");
  expect(after.text).toBe(before);
  expect(after.revisionHistory || []).toHaveLength(0);
});

test("overlapping proposals are flagged, and a stale one can only be asked again", async ({ page }) => {
  const project = sampleProject();
  const second = project.chapters[0].scenes[1];
  second.annotations = [note(second.text, "note-jonas", JONAS_LINE, "Trop explicite pour Jonas.")];
  await seedProjects(page, [project]);
  await analyseChapterOne(page);

  // The note and the observation are about the same sentence.
  await card(page, "Trop explicite pour Jonas.").getByRole("checkbox").check();
  await card(page, JONAS_TITLE).getByRole("checkbox").check();
  await page.getByRole("button", { name: "Corriger la sélection" }).click();
  const fromNote = card(page, "Trop explicite pour Jonas.").getByRole("article");
  const fromObservation = card(page, JONAS_TITLE).getByRole("article");
  await expect(fromNote).toContainText("Chevauche une autre proposition");
  await expect(fromObservation).toContainText("Chevauche une autre proposition");

  await fromNote.getByRole("button", { name: "Modifier" }).click();
  await fromNote.getByLabel("Texte proposé").fill("Laisse la mer tranquille.");
  await fromNote.getByRole("button", { name: "Accepter cette version" }).click();
  await expect.poll(async () => (await scene(page, "scene-2")).text).toBe(second.text.replace(JONAS_LINE, "Laisse la mer tranquille."));

  await expect(fromObservation).toContainText("Ce passage a changé depuis la proposition");
  await expect(fromObservation.getByRole("button", { name: "Accepter", exact: true })).toHaveCount(0);
  await expect(fromObservation.getByRole("button", { name: "Redemander" })).toBeVisible();
});

test("an observation can be ignored, filtered and reopened", async ({ page }) => {
  await analyseChapterOne(page);
  const title = "Un « couloir » dans un phare ?";
  await card(page, title).getByRole("button", { name: "Ignorer" }).click();
  await expect(page.getByRole("heading", { name: title })).toHaveCount(0);
  await expect(page.getByRole("tab", { name: "Ouvertes · 3" })).toBeVisible();
  await page.getByRole("tab", { name: "Ignorées · 1" }).click();
  await expect(page.getByRole("heading", { name: title })).toBeVisible();
  await expect(page.getByRole("heading", { name: JONAS_TITLE })).toHaveCount(0);
  await expect.poll(async () => (await stored(page)).chapters[0].review?.observations.find((item) => item.title === title)?.status).toBe("ignored");

  await page.reload();
  await expect(page.getByRole("tab", { name: "Ignorées · 1" })).toBeVisible();
  await page.getByRole("tab", { name: "Ignorées · 1" }).click();
  await card(page, title).getByRole("button", { name: "Rouvrir" }).click();
  await expect(page.getByRole("tab", { name: "Ouvertes · 4" })).toBeVisible();
});

test("selected author notes get one coordinated correction and are marked applied", async ({ page }) => {
  const project = sampleProject();
  const [first, second] = project.chapters[0].scenes;
  first.annotations = [note(first.text, "note-corridor", CORRIDOR, "Un phare n'a pas de couloir.")];
  second.annotations = [note(second.text, "note-jonas", JONAS_LINE, "Trop explicite pour Jonas.")];
  await seedProjects(page, [project]);

  let requests = 0;
  page.on("request", (request) => { if (request.url().includes("/api/ai/rewrite-annotations")) requests += 1; });
  await page.goto(`${REVIEW}?tab=chapter&chapter=chapter-1`);
  await expect(page.getByText("Notes de l’auteur")).toBeVisible();
  await card(page, "Un phare n'a pas de couloir.").getByRole("checkbox").check();
  await card(page, "Trop explicite pour Jonas.").getByRole("checkbox").check();
  await page.getByRole("button", { name: "Traiter les notes sélectionnées" }).click();

  const corridor = card(page, "Un phare n'a pas de couloir.").getByRole("article");
  const jonas = card(page, "Trop explicite pour Jonas.").getByRole("article");
  await expect(corridor).toContainText("pierre");
  await expect(jonas).toContainText("rarement");
  expect(requests).toBe(1);

  await corridor.getByRole("button", { name: "Accepter", exact: true }).click();
  await jonas.getByRole("button", { name: "Accepter", exact: true }).click();
  await expect.poll(async () => (await scene(page, "scene-2")).annotations?.[0].status).toBe("applied");
  const sceneOne = await scene(page, "scene-1");
  expect(sceneOne.annotations?.[0].status).toBe("applied");
  expect(sceneOne.text).toBe(first.text.replace(CORRIDOR, CORRIDOR_FIX));
  expect(sceneOne.revisionHistory?.[0]).toMatchObject({ action: "annotation", appliedAnnotationIds: ["note-corridor"] });
  expect((await scene(page, "scene-2")).text).toBe(second.text.replace(JONAS_LINE, JONAS_FIX));
  await expect(page.getByRole("tab", { name: "Corrigées · 2" })).toBeVisible();
});

test("a whole scene can be rewritten after a full comparison, and the chapter marked as revised", async ({ page }) => {
  const before = (await scene(page, "scene-1")).text;
  await page.goto(`${REVIEW}?tab=chapter&chapter=chapter-1`);
  await page.getByRole("button", { name: "Autres actions du chapitre" }).click();
  await page.getByRole("menuitem", { name: "Réécrire une scène entière…" }).click();
  await page.getByRole("tab", { name: "Légère" }).click();
  await page.getByRole("button", { name: "Proposer une réécriture" }).click();
  await expect(page.getByText("Avant", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Accepter la réécriture" }).click();
  await expect.poll(async () => (await scene(page, "scene-1")).text).toContain(CORRIDOR_FIX);
  expect((await scene(page, "scene-1")).revisionHistory?.[0]).toMatchObject({ action: "rewrite", originalText: before, intensity: "light" });

  await page.getByRole("button", { name: "Marquer le chapitre comme révisé" }).click();
  await expect(page.getByText("Chapitre révisé", { exact: true })).toBeVisible();
  await expect.poll(async () => (await stored(page)).chapters[0].scenes.map((item) => item.status)).toEqual(["approved", "approved"]);
  await page.getByRole("button", { name: "Annuler", exact: true }).last().click();
  await expect.poll(async () => (await stored(page)).chapters[0].scenes.map((item) => item.status)).toEqual(["draft", "draft"]);
});

test("book analysis: one of two conflicting field corrections is applied, then safely undone", async ({ page }) => {
  const summary = sampleProject().chapters[0].summary;
  await page.route("**/api/ai/analyze-project", (route) => route.fulfill({
    status: 200,
    contentType: "application/json",
    body: JSON.stringify({
      assessment: "Le premier chapitre installe bien le mystère.",
      observations: [
        { id: "obs-a", severity: "high", category: "structure", title: "Première observation", explanation: "Le résumé doit clarifier l'arrivée.", chapterId: "chapter-1", status: "open" },
        { id: "obs-b", severity: "medium", category: "synopsis", title: "Seconde observation", explanation: "Le résumé peut mieux annoncer le signal.", chapterId: "chapter-1", status: "open" },
      ],
    }),
  }));
  await page.route("**/api/ai/propose-editorial-fix", async (route) => {
    const body = route.request().postDataJSON() as { observation?: { title?: string } };
    const second = body.observation?.title === "Seconde observation";
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        summary: "Correction ciblée du résumé.",
        changes: [{
          id: "change-1", kind: "replace", collection: "chapters", entityId: "chapter-1", field: "summary", before: summary,
          after: second ? "Camille découvre le signal dans le phare." : "Camille entre dans le phare et observe les lieux.",
          label: second ? "Correction B" : "Correction A",
          reason: "Rendre le résumé plus informatif.",
        }],
      }),
    });
  });

  await page.goto(`${REVIEW}?tab=book`);
  await page.getByRole("button", { name: "Analyser le roman" }).click();
  await expect(page.getByRole("heading", { name: "Première observation" })).toBeVisible();
  await card(page, "Première observation").getByRole("checkbox").check();
  await card(page, "Seconde observation").getByRole("checkbox").check();
  await page.getByRole("button", { name: "Corriger les observations sélectionnées" }).click();

  const first = page.getByRole("checkbox", { name: "Sélectionner : Correction A" });
  const second = page.getByRole("checkbox", { name: "Sélectionner : Correction B" });
  await expect(second).toBeVisible();
  await expect(first).toBeChecked();
  await expect(second).not.toBeChecked();
  await expect(page.getByText("En conflit avec une autre proposition").first()).toBeVisible();

  // Both target the same chapter summary: choosing the second deselects the first.
  await second.check();
  await expect(first).not.toBeChecked();
  await page.getByRole("button", { name: "Appliquer 1 modification" }).click();
  await expect(page.getByText("1 modification enregistrée")).toBeVisible();

  await expect.poll(async () => (await stored(page)).chapters[0].summary).toBe("Camille découvre le signal dans le phare.");
  const applied = await stored(page);
  expect(applied.editorialHistory).toHaveLength(1);
  expect(applied.bookReview?.observations.find((item) => item.id === "obs-b")?.status).toBe("corrected");

  await page.reload();
  await page.getByRole("button", { name: "Annuler cette correction" }).click();
  await expect(page.getByText("1 modification annulée")).toBeVisible();
  await expect.poll(async () => (await stored(page)).chapters[0].summary).toBe(summary);
  expect((await stored(page)).editorialHistory || []).toHaveLength(0);
});

test("undoing a book correction never erases a later manual edit", async ({ page }) => {
  await page.goto(`${REVIEW}?tab=book`);
  await page.getByRole("button", { name: "Analyser le roman" }).click();
  const title = "Le chapitre 3 repose sur une seule scène";
  await card(page, title).getByRole("button", { name: "Proposer une correction" }).click();
  await expect(page.getByRole("checkbox", { name: "Sélectionner : Objectif du chapitre 3" })).toBeChecked();
  await page.getByRole("button", { name: "Appliquer 1 modification" }).click();
  await expect.poll(async () => (await stored(page)).chapters[2].objective).toContain("en deux temps");

  // The author rewrites the field elsewhere, then tries to undo the correction.
  const edited = await stored(page);
  edited.chapters[2].objective = "Objectif réécrit à la main.";
  await seedProjects(page, [edited]);
  await page.goto(`${REVIEW}?tab=book`);
  await page.getByRole("button", { name: "Annuler cette correction" }).click();
  await expect(page.getByText("Rien à annuler")).toBeVisible();
  await page.waitForTimeout(1000);
  expect((await stored(page)).chapters[2].objective).toBe("Objectif réécrit à la main.");
});

test("coherence: issues are found, resolved, kept after reload and after a new check", async ({ page }) => {
  await page.goto(`${REVIEW}?tab=coherence`);
  await expect(page.getByText("La mémoire du roman n’est pas à jour")).toBeVisible();
  await page.getByRole("button", { name: "Vérifier la cohérence" }).click();
  await expect(page.getByRole("heading", { name: NOTEBOOK_TITLE })).toBeVisible();
  await expect(card(page, NOTEBOOK_TITLE)).toContainText("effleura le cadran sans oser le tourner");
  await expect(card(page, NOTEBOOK_TITLE)).toContainText("Chapitre 1 › Le quai");
  await expect(page.getByRole("tab", { name: "Ouvertes · 3" })).toBeVisible();

  await page.getByLabel("Filtrer par catégorie").selectOption("timeline");
  await expect(page.getByRole("heading", { name: NOTEBOOK_TITLE })).toHaveCount(0);
  await page.getByLabel("Filtrer par catégorie").selectOption("all");

  await card(page, NOTEBOOK_TITLE).getByRole("button", { name: "Marquer résolue" }).click();
  await expect(page.getByRole("tab", { name: "Résolues · 1" })).toBeVisible();
  await expect.poll(async () => (await stored(page)).coherence?.issues.find((issue) => issue.title === NOTEBOOK_TITLE)?.status).toBe("resolved");
  const firstCheck = (await stored(page)).coherence?.checkedAt;

  await page.reload();
  await expect(page.getByRole("tab", { name: "Résolues · 1" })).toBeVisible();
  await page.getByRole("button", { name: "Autres actions de la vérification" }).click();
  await page.getByRole("menuitem", { name: "Vérifier à nouveau" }).click();
  await expect.poll(async () => (await stored(page)).coherence?.checkedAt).not.toBe(firstCheck);
  const report = (await stored(page)).coherence;
  expect(report?.issues).toHaveLength(3);
  expect(report?.issues.find((issue) => issue.title === NOTEBOOK_TITLE)?.status).toBe("resolved");
  await expect(page.getByRole("tab", { name: "Ouvertes · 2" })).toBeVisible();
});

test("coherence: a correction is proposed for the chosen scene and resolves the issue", async ({ page }) => {
  const before = (await scene(page, "scene-1")).text;
  await page.goto(`${REVIEW}?tab=coherence`);
  await page.getByRole("button", { name: "Vérifier la cohérence" }).click();
  await card(page, NOTEBOOK_TITLE).getByRole("button", { name: "Proposer une correction" }).click();
  await page.getByRole("menuitem", { name: "Corriger « Minuit au phare »" }).click();
  const proposal = card(page, NOTEBOOK_TITLE).getByRole("article");
  await expect(proposal).toContainText("carnet");
  await proposal.getByRole("button", { name: "Accepter", exact: true }).click();
  await expect.poll(async () => (await scene(page, "scene-1")).text).toBe(before.replace("sans oser le tourner.", "sans oser le tourner, puis recopia les chiffres dans son carnet."));
  expect((await stored(page)).coherence?.issues.find((issue) => issue.title === NOTEBOOK_TITLE)?.status).toBe("resolved");
});

test("coherence explains itself when fewer than two scenes are written", async ({ page }) => {
  const project = sampleProject();
  for (const chapter of project.chapters) for (const item of chapter.scenes) if (item.id !== "scene-1") { item.text = ""; item.status = "planned"; item.wordCount = 0; }
  await seedProjects(page, [project]);
  await page.goto(`${REVIEW}?tab=coherence`);
  await expect(page.getByText("Pas encore assez de texte à comparer")).toBeVisible();
  await expect(page.getByRole("button", { name: "Vérifier la cohérence" })).toHaveCount(0);
});

test("deep links open the right tab and chapter, and the tracker follows the work", async ({ page }) => {
  await page.goto(`${REVIEW}?tab=book`);
  await expect(page.getByRole("heading", { name: "Le roman dans son ensemble", exact: true })).toBeVisible();
  await page.goto(`${REVIEW}?tab=coherence`);
  await expect(page.getByRole("heading", { name: "Cohérence narrative" })).toBeVisible();
  await page.goto(`${REVIEW}?tab=chapter&chapter=chapter-2`);
  await expect(page.getByLabel("Chapitre à réviser")).toHaveValue("chapter-2");
  await page.goto(`${REVIEW}?chapter=chapter-3`);
  await expect(page.getByText("Ce chapitre n’est pas encore rédigé")).toBeVisible();

  const tracker = page.getByRole("region", { name: "Suivi des révisions" });
  await expect(tracker.getByRole("button", { name: /3\. Marée basse.*non rédigé/ })).toBeVisible();
  await tracker.getByRole("button", { name: /1\. La voix/ }).click();
  await expect(page).toHaveURL(/chapter=chapter-1/);
  await page.getByRole("button", { name: "Analyser le chapitre" }).click();
  await expect(tracker.getByRole("button", { name: /1\. La voix.*4 ouvertes/ })).toBeVisible();
  await expect(tracker).toContainText("4 observations ouvertes");
});

test("the three tabs fit a phone without horizontal scrolling", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await analyseChapterOne(page);
  await card(page, JONAS_TITLE).getByRole("button", { name: "Proposer une correction" }).click();
  await expect(card(page, JONAS_TITLE).getByRole("article")).toBeVisible();
  expect(await hasHorizontalOverflow(page)).toBe(false);

  await page.goto(`${REVIEW}?tab=book`);
  await page.getByRole("button", { name: "Analyser le roman" }).click();
  await card(page, "Le chapitre 3 repose sur une seule scène").getByRole("button", { name: "Proposer une correction" }).click();
  await expect(page.getByRole("button", { name: "Appliquer 1 modification" })).toBeVisible();
  expect(await hasHorizontalOverflow(page)).toBe(false);

  await page.goto(`${REVIEW}?tab=coherence`);
  await page.getByRole("button", { name: "Vérifier la cohérence" }).click();
  await expect(page.getByRole("heading", { name: NOTEBOOK_TITLE })).toBeVisible();
  expect(await hasHorizontalOverflow(page)).toBe(false);
});

test.describe("frugal requests on long manuscripts", () => {
  const long = (text: string, times: number) => Array.from({ length: times }, () => text).join("\n\n");

  test("a chapter too long for one request is analysed group by group and merged", async ({ page }) => {
    const project = sampleProject();
    for (const item of project.chapters[0].scenes) item.text = long(item.text, 20);
    await seedProjects(page, [project]);
    let requests = 0;
    page.on("request", (request) => { if (request.url().includes("/api/ai/review-chapter")) requests += 1; });

    await analyseChapterOne(page);
    await expect.poll(async () => (await stored(page)).chapters[0].review?.observations.length).toBeGreaterThan(2);
    // One request to learn the groups (no AI call), then one per group.
    expect(requests).toBe(3);
    const review = (await stored(page)).chapters[0].review;
    expect(new Set(review?.observations.map((item) => item.sceneId))).toEqual(new Set(["scene-1", "scene-2"]));
    await expect(page.getByText("Analyse dépassée")).toHaveCount(0);
  });

  test("the routes split what does not fit: scene parts, deferred fixes, coherence passes", async ({ page }) => {
    const project = sampleProject();
    const first = project.chapters[0].scenes[0];
    first.text = long(first.text, 16);

    const rewrite = await page.request.post("/api/ai/rewrite-chapter-scene", { data: { project, sceneId: first.id } });
    const { parts } = (await rewrite.json()) as { parts: Array<{ start: number; end: number }> };
    expect(parts.length).toBeGreaterThan(1);
    expect(parts[0].start).toBe(0);
    expect(parts[parts.length - 1].end).toBe(first.text.length);
    const part = await page.request.post("/api/ai/rewrite-chapter-scene", { data: { project, sceneId: first.id, range: parts[1] } });
    expect(((await part.json()) as { text: string }).text.length).toBeGreaterThan(100);

    const items = Array.from({ length: 12 }, (_, index) => ({ id: `item-${index}`, sceneId: first.id, title: "Problème", explanation: "À corriger." }));
    const fixes = (await (await page.request.post("/api/ai/review-propose-fix", { data: { project, items } })).json()) as { fixes: unknown[]; skipped: string[]; deferred: string[] };
    expect(fixes.deferred.length).toBeGreaterThan(0);
    expect(fixes.fixes.length + fixes.skipped.length + fixes.deferred.length).toBe(12);

    const many = sampleProject();
    const template = many.chapters[0].scenes[0];
    many.chapters = Array.from({ length: 12 }, (_, chapter) => ({
      ...many.chapters[0], id: `chapter-${chapter}`, number: chapter + 1,
      scenes: Array.from({ length: 4 }, (_, index) => ({ ...template, id: `scene-${chapter}-${index}` })),
    }));
    const check = (await (await page.request.post("/api/ai/check-coherence", { data: { project: many, pass: 1 } })).json()) as { passes: number; sceneCount: number };
    expect(check.passes).toBeGreaterThan(1);
    expect(check.sceneCount).toBe(48);
  });
});

test("coherence reports a clean manuscript once the contradictions are gone", async ({ page }) => {
  const project = sampleProject();
  project.locations[0].rules = "";
  project.chapters[0].scenes[1].text = project.chapters[0].scenes[1].text.replace("le carnet où elle avait noté les chiffres", "un carnet vierge");
  project.chapters[1].scenes[0].text = project.chapters[1].scenes[0].text.replace("de l'année 2014", "de cette année-là");
  await seedProjects(page, [project]);
  await page.goto(`${REVIEW}?tab=coherence`);
  await page.getByRole("button", { name: "Vérifier la cohérence" }).click();
  await expect(page.getByText("Aucune contradiction détectée")).toBeVisible();
  await expect.poll(async () => (await stored(page)).coherence?.issues.length).toBe(0);
});
