import { expect, test, type Page } from "@playwright/test";
import { SAMPLE_ID, sampleProject } from "./fixture";
import { hasHorizontalOverflow, readProject, seedProjects } from "./helpers";
import type { BookProject, SceneAnnotation } from "../../src/lib/types";

const WRITE = `/projects/${SAMPLE_ID}/write`;

function editor(page: Page) {
  return page.getByLabel("Texte du manuscrit");
}

/** Selects a passage of the editor as the author would with the mouse. */
async function selectPassage(page: Page, passage: string) {
  await editor(page).evaluate((element, text) => {
    const input = element as HTMLTextAreaElement;
    const start = input.value.indexOf(text);
    if (start < 0) throw new Error(`Passage not found: ${text}`);
    input.focus();
    input.setSelectionRange(start, start + text.length);
    input.dispatchEvent(new Event("select", { bubbles: true }));
  }, passage);
}

async function sceneText(page: Page, sceneId: string): Promise<string> {
  const project = await readProject(page, SAMPLE_ID);
  return project?.chapters.flatMap((chapter) => chapter.scenes).find((scene) => scene.id === sceneId)?.text ?? "";
}

async function scene(page: Page, sceneId: string) {
  const project = await readProject(page, SAMPLE_ID);
  return project?.chapters.flatMap((chapter) => chapter.scenes).find((item) => item.id === sceneId);
}

/** Number of messages of the stored conversation of the sample novel. */
async function storedMessages(page: Page): Promise<number> {
  return page.evaluate(async (projectId) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("atelier-roman");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const value = await new Promise<{ messages?: unknown[] } | undefined>((resolve, reject) => {
      const request = db.transaction("conversations").objectStore("conversations").get(projectId);
      request.onsuccess = () => resolve(request.result as { messages?: unknown[] } | undefined);
      request.onerror = () => reject(request.error);
    });
    db.close();
    return value?.messages?.length ?? 0;
  }, SAMPLE_ID);
}

function note(quote: string, text: string, sceneText: string, id: string): SceneAnnotation {
  const start = sceneText.indexOf(quote);
  return { id, createdAt: "2026-11-01T10:00:00.000Z", start, end: start + quote.length, quote, prefix: sceneText.slice(Math.max(0, start - 120), start), suffix: sceneText.slice(start + quote.length, start + quote.length + 120), note: text, status: "open" };
}

test.beforeEach(async ({ page }) => {
  await seedProjects(page, [sampleProject()]);
});

test("typing in a scene is saved and survives a reload", async ({ page }) => {
  await page.goto(`${WRITE}?scene=scene-2`);
  await expect(page.getByLabel("Titre de la scène")).toHaveValue("Le quai");
  await editor(page).evaluate((element) => {
    const input = element as HTMLTextAreaElement;
    input.focus();
    input.setSelectionRange(input.value.length, input.value.length);
  });
  await page.keyboard.type(" Il ne le prit pas.");
  await expect.poll(() => sceneText(page, "scene-2")).toContain("Il ne le prit pas.");
  await page.reload();
  await expect(editor(page)).toHaveValue(/Il ne le prit pas\.$/);
});

test("the navigator switches scenes and ?scene= opens a given scene", async ({ page }) => {
  await page.goto(`${WRITE}?scene=scene-3`);
  await expect(page.getByLabel("Titre de la scène")).toHaveValue("Les archives");
  await expect(editor(page)).toHaveValue(/capitainerie/);

  await page.getByRole("navigation", { name: "Chapitres et scènes" }).getByRole("button", { name: /Le quai/ }).click();
  await expect(page.getByLabel("Titre de la scène")).toHaveValue("Le quai");
  await expect(editor(page)).toHaveValue(/Jonas Keller/);
  await expect(page).toHaveURL(/scene=scene-2/);

  await page.keyboard.press("Alt+ArrowDown");
  await expect(page.getByLabel("Titre de la scène")).toHaveValue("Les archives");

  // An empty scene shows what it must tell and two ways to start.
  await page.getByRole("navigation", { name: "Chapitres et scènes" }).getByRole("button", { name: /Le dîner chez les Keller/ }).click();
  await expect(page.getByText("Ce que cette scène doit raconter")).toBeVisible();
  await expect(page.getByRole("button", { name: "Écrire cette scène avec l'assistant" })).toBeVisible();

  // The last scene opened is remembered.
  await page.goto(WRITE);
  await expect(page.getByLabel("Titre de la scène")).toHaveValue("Le dîner chez les Keller");
});

test("a selected passage goes to the assistant, and accepting replaces only that passage", async ({ page }) => {
  await page.goto(`${WRITE}?scene=scene-1`);
  const original = await sceneText(page, "scene-1");
  await selectPassage(page, "Le couloir était vide.");
  await page.getByRole("toolbar", { name: "Actions sur la sélection" }).getByRole("button", { name: "Raccourcir" }).click();

  const card = page.getByRole("article", { name: "Modification" });
  await expect(card).toBeVisible();
  await expect(card).toContainText("presque irréel");
  await expect(editor(page)).toHaveValue(original);

  await card.getByRole("button", { name: "Accepter", exact: true }).click();
  const expected = original.replace("Le couloir était vide.", "Le couloir était vide, presque irréel.");
  await expect(editor(page)).toHaveValue(expected);
  await expect(card).toContainText("Acceptée");
  await expect.poll(() => sceneText(page, "scene-1")).toBe(expected);
  const saved = await scene(page, "scene-1");
  expect(saved?.revisionHistory?.at(-1)).toMatchObject({ action: "assistant", originalText: original, revisedText: expected });

  await page.getByRole("button", { name: "Annuler", exact: true }).click();
  await expect(editor(page)).toHaveValue(original);
  await expect.poll(() => sceneText(page, "scene-1")).toBe(original);
  await expect(card.getByRole("button", { name: "Accepter", exact: true })).toBeVisible();
});

test("declining a proposal changes nothing, and a proposal on a changed passage is reported", async ({ page }) => {
  await page.goto(`${WRITE}?scene=scene-1`);
  const original = await sceneText(page, "scene-1");
  await selectPassage(page, "Personne ne répondit.");
  await page.getByRole("button", { name: "Améliorer" }).click();
  const first = page.getByRole("article", { name: "Modification" }).first();
  await first.getByRole("button", { name: "Refuser" }).click();
  await expect(first).toContainText("Refusée");
  await expect(editor(page)).toHaveValue(original);

  await selectPassage(page, "Elle retint son souffle,");
  await page.getByRole("button", { name: "Corriger" }).click();
  const second = page.getByRole("article", { name: "Modification" }).nth(1);
  await expect(second.getByRole("button", { name: "Accepter", exact: true })).toBeVisible();

  // The author rewrites the passage before deciding: the proposal must not guess.
  await editor(page).evaluate((element) => {
    const input = element as HTMLTextAreaElement;
    const start = input.value.indexOf("Elle retint son souffle,");
    input.focus();
    input.setSelectionRange(start, start + "Elle retint son souffle,".length);
  });
  await page.keyboard.type("Elle ne respirait plus,");
  await expect(second).toContainText("introuvable dans le texte actuel");
  await expect(second.getByRole("button", { name: "Redemander" })).toBeVisible();
  await expect(second.getByRole("button", { name: "Accepter", exact: true })).toHaveCount(0);
});

test("asking to continue proposes an addition at the end of the scene", async ({ page }) => {
  await page.goto(`${WRITE}?scene=scene-3`);
  const original = await sceneText(page, "scene-3");
  await page.getByRole("button", { name: "Continue la scène." }).click();
  const card = page.getByRole("article", { name: "Ajout à la fin de la scène" });
  await expect(card).toBeVisible();
  await card.getByRole("button", { name: "Accepter", exact: true }).click();
  await expect.poll(() => sceneText(page, "scene-3")).toBe(`${original}\n\nElle resta immobile — un long moment — à écouter le silence reprendre sa place… Puis elle fit un pas.`);
});

test("an edited proposal is applied as edited", async ({ page }) => {
  await page.goto(`${WRITE}?scene=scene-1`);
  await selectPassage(page, "Le couloir était vide.");
  await page.keyboard.press("Control+k");
  const input = page.getByLabel("Message à l'assistant");
  await expect(input).toBeFocused();
  await expect(page.getByRole("button", { name: "Retirer le passage" })).toBeVisible();
  await input.fill("Rends ce passage plus inquiétant");
  await input.press("Enter");
  const card = page.getByRole("article", { name: "Modification" });
  await card.getByRole("button", { name: "Modifier" }).click();
  await card.getByLabel("Texte proposé").fill("Le couloir était désert.");
  await card.getByRole("button", { name: "Accepter cette version" }).click();
  await expect.poll(() => sceneText(page, "scene-1")).toContain("minuit. Le couloir était désert. Elle retint");
});

test("the conversation and its decisions are still there after a reload", async ({ page }) => {
  await page.goto(`${WRITE}?scene=scene-1`);
  await page.getByRole("button", { name: "Que penses-tu de cette scène ?" }).click();
  await expect(page.getByText("Réponse de démonstration")).toBeVisible();
  await selectPassage(page, "Le couloir était vide.");
  await page.getByRole("button", { name: "Raccourcir" }).click();
  await page.getByRole("article", { name: "Modification" }).getByRole("button", { name: "Accepter", exact: true }).click();
  await expect(page.getByRole("article", { name: "Modification" })).toContainText("Acceptée");

  await expect.poll(() => storedMessages(page)).toBe(4);
  await page.reload();
  await expect(page.getByText("Réponse de démonstration")).toBeVisible();
  await expect(page.getByRole("article", { name: "Modification" })).toContainText("Acceptée");

  await page.getByRole("button", { name: "Conversation" }).click();
  await page.getByRole("menuitem", { name: "Nouvelle conversation" }).click();
  await page.getByRole("button", { name: "Effacer la conversation" }).click();
  await expect(page.getByText("Votre partenaire éditorial")).toBeVisible();
});

test("an interrupted answer never offers to apply an unfinished proposal", async ({ page }) => {
  await page.route("**/api/ai/chat", (route) => route.fulfill({ status: 200, contentType: "text/plain; charset=utf-8", body: "Voici une suite possible.\n\n<ajout>Elle resta immobile" }));
  await page.goto(`${WRITE}?scene=scene-3`);
  const original = await sceneText(page, "scene-3");
  await page.getByRole("button", { name: "Continue la scène." }).click();
  const card = page.getByRole("article", { name: "Ajout à la fin de la scène" });
  await expect(card).toContainText("Proposition inachevée");
  await expect(card.getByRole("button", { name: "Accepter", exact: true })).toHaveCount(0);
  await expect(card.getByRole("button", { name: "Relancer" })).toBeVisible();
  expect(await sceneText(page, "scene-3")).toBe(original);
});

test("?ask= pre-fills the assistant without sending", async ({ page }) => {
  await page.goto(`${WRITE}?scene=scene-4&ask=${encodeURIComponent("Écris cette scène d'après le plan.")}`);
  await expect(page.getByLabel("Message à l'assistant")).toHaveValue("Écris cette scène d'après le plan.");
  await expect(page.getByText("Votre partenaire éditorial")).toBeVisible();
  await page.getByLabel("Message à l'assistant").press("Enter");
  const card = page.getByRole("article", { name: "Réécriture de la scène" });
  await card.getByRole("button", { name: "Accepter", exact: true }).click();
  await expect.poll(() => sceneText(page, "scene-4")).toContain("La nuit était tombée");
  const saved = await scene(page, "scene-4");
  expect(saved?.status).toBe("draft");
});

test("notes can be added on a passage, edited, reloaded and deleted", async ({ page }) => {
  await page.goto(`${WRITE}?scene=scene-1`);
  await selectPassage(page, "Elle retint son souffle");
  await page.getByRole("button", { name: "Ajouter une note" }).click();
  await page.getByRole("dialog", { name: "Nouvelle note" }).getByLabel("Texte de la note").fill("Renforcer la réaction physique.");
  await page.getByRole("button", { name: "Enregistrer la note" }).click();

  await page.getByRole("tab", { name: /Notes/ }).click();
  const item = page.getByRole("listitem").filter({ hasText: "Elle retint son souffle" });
  await expect(item).toContainText("Renforcer la réaction physique.");
  await expect(page.getByRole("tab", { name: /Notes/ })).toContainText("1");

  await item.getByRole("button", { name: "Modifier la note" }).click();
  await item.getByLabel("Texte de la note").fill("La peur doit passer par la respiration.");
  await item.getByRole("button", { name: "Enregistrer la note" }).click();
  await expect(item).toContainText("La peur doit passer par la respiration.");

  // Typing before the passage keeps the note anchored on it.
  await editor(page).evaluate((element) => {
    const input = element as HTMLTextAreaElement;
    input.focus();
    input.setSelectionRange(0, 0);
  });
  await page.keyboard.type("Ce soir-là, ");
  await expect.poll(async () => (await scene(page, "scene-1"))?.annotations?.[0]).toMatchObject({ note: "La peur doit passer par la respiration.", status: "open" });
  const saved = await scene(page, "scene-1");
  const annotation = saved?.annotations?.[0];
  expect(saved?.text.slice(annotation?.start, annotation?.end)).toBe("Elle retint son souffle");

  await page.reload();
  await page.getByRole("tab", { name: /Notes/ }).click();
  const restored = page.getByRole("listitem").filter({ hasText: "Elle retint son souffle" });
  await expect(restored).toContainText("La peur doit passer par la respiration.");
  await restored.getByRole("button", { name: "Supprimer la note" }).click();
  await expect(page.getByText("Aucune note sur ce texte")).toBeVisible();
  await expect.poll(async () => (await scene(page, "scene-1"))?.annotations?.length).toBe(0);
});

test("several notes are worked on in one request and marked as done when accepted", async ({ page }) => {
  const base = sampleProject();
  const text = base.chapters[0].scenes[0].text;
  base.chapters[0].scenes[0].annotations = [
    note("Le couloir était vide.", "Plus inquiétant.", text, "note-a"),
    note("Personne ne répondit.", "Allonger le silence.", text, "note-b"),
  ];
  await seedProjects(page, [base]);
  await page.goto(`${WRITE}?scene=scene-1`);
  await page.getByRole("tab", { name: /Notes/ }).click();
  await page.getByRole("button", { name: "Traiter toutes les notes" }).click();

  const cards = page.getByRole("article", { name: "Modification" });
  await expect(cards).toHaveCount(2);
  await page.getByRole("button", { name: "Tout accepter (2)" }).click();
  await expect.poll(() => sceneText(page, "scene-1")).toContain("Le couloir était vide, plus lentement.");
  const saved = await scene(page, "scene-1");
  expect(saved?.text).toContain("Personne ne répondit, plus lentement.");
  expect(saved?.annotations?.map((item) => item.status)).toEqual(["applied", "applied"]);
  expect(saved?.revisionHistory).toHaveLength(1);

  // Undo puts the text and the notes back, and the proposals can be accepted again.
  await page.getByRole("button", { name: "Annuler", exact: true }).click();
  await expect.poll(() => sceneText(page, "scene-1")).toBe(text);
  const reverted = await scene(page, "scene-1");
  expect(reverted?.annotations?.map((item) => item.status)).toEqual(["open", "open"]);
  await expect(page.getByRole("button", { name: "Tout accepter (2)" })).toBeVisible();
});

test("a real double-click selection opens the toolbar and a quick request", async ({ page }) => {
  await page.goto(`${WRITE}?scene=scene-2`);
  const box = await editor(page).boundingBox();
  if (!box) throw new Error("editor not visible");
  await page.mouse.dblclick(box.x + 60, box.y + 12);
  const toolbar = page.getByRole("toolbar", { name: "Actions sur la sélection" });
  await expect(toolbar).toBeVisible();
  await toolbar.getByRole("button", { name: "Améliorer" }).click();
  await expect(page.getByRole("article", { name: "Modification" })).toBeVisible();
});

test("a previous version of the scene can be restored", async ({ page }) => {
  const base = sampleProject();
  const current = base.chapters[0].scenes[1].text;
  const older = current.replace("Au matin,", "À l'aube,");
  base.chapters[0].scenes[1].revisionHistory = [{
    id: "rev-1", createdAt: "2026-11-02T09:00:00.000Z", originalText: older, revisedText: current,
    authorNotes: "", preserveNotes: "", intensity: "light", length: "similar", action: "assistant",
  }];
  await seedProjects(page, [base]);
  await page.goto(`${WRITE}?scene=scene-2`);
  await page.getByRole("button", { name: "Versions de la scène" }).first().click();
  const dialog = page.getByRole("dialog", { name: "Versions de la scène" });
  await expect(dialog.getByText("Assistant")).toBeVisible();
  await expect(dialog.getByText("l'aube,", { exact: true })).toHaveClass(/diff-removed/);
  await dialog.getByRole("button", { name: "Restaurer le texte d'avant" }).click();
  await expect(editor(page)).toHaveValue(older);
  await expect.poll(async () => (await scene(page, "scene-2"))?.revisionHistory?.at(-1)?.action).toBe("restore");

  await page.getByRole("button", { name: "Versions de la scène" }).first().click();
  await page.getByRole("button", { name: "Créer une version maintenant" }).click();
  await expect(page.getByText("Cette version est déjà enregistrée")).toBeVisible();
});

test("French typing helpers apply typography and one undo restores what was typed", async ({ page }) => {
  await page.goto(`${WRITE}?scene=scene-4`);
  await page.getByRole("button", { name: "Commencer à écrire" }).click();
  await page.keyboard.type('"Viens" -- dit-il... Quoi?');
  await expect(editor(page)).toHaveValue("« Viens » — dit-il… Quoi ?");
  await page.keyboard.press("Control+z");
  await expect(editor(page)).toHaveValue("« Viens » — dit-il… Quoi?");
});

test("the studio fits a phone screen, with the navigator and the assistant as sheets", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${WRITE}?scene=scene-1`);
  await expect(editor(page)).toBeVisible();
  expect(await hasHorizontalOverflow(page)).toBe(false);

  await page.getByRole("button", { name: "Chapitres et scènes" }).click();
  await page.getByRole("navigation", { name: "Chapitres et scènes" }).getByRole("button", { name: /Le quai/ }).click();
  await expect(page.getByLabel("Titre de la scène")).toHaveValue("Le quai");
  await expect(page.getByRole("navigation", { name: "Chapitres et scènes" })).toHaveCount(0);

  await selectPassage(page, "Tu n'aurais pas dû monter");
  await expect(page.getByRole("toolbar", { name: "Actions sur la sélection" })).toBeVisible();
  expect(await hasHorizontalOverflow(page)).toBe(false);
  await page.getByRole("button", { name: "Raccourcir" }).click();
  await expect(page.getByRole("article", { name: "Modification" })).toBeVisible();
  expect(await hasHorizontalOverflow(page)).toBe(false);
});

test("a novel without chapters offers to write freely or to build the outline", async ({ page }) => {
  const empty: BookProject = { ...sampleProject(), chapters: [], manuscript: "" };
  await seedProjects(page, [empty]);
  await page.goto(WRITE);
  await expect(page.getByText("Le manuscrit est encore vierge")).toBeVisible();
  await expect(page.getByRole("link", { name: "Construire le plan" })).toHaveAttribute("href", `/projects/${SAMPLE_ID}/plan`);
  await page.getByRole("button", { name: "Écrire librement" }).click();
  await editor(page).fill("Il était une fois un phare.");
  await expect.poll(async () => (await readProject(page, SAMPLE_ID))?.manuscript).toBe("Il était une fois un phare.");
});
