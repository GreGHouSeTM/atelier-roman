import { expect, test, type Page } from "@playwright/test";
import { SAMPLE_ID, sampleProject } from "../e2e/fixture";
import { readProject, seedProjects } from "../e2e/helpers";

/**
 * The web version (static site, no server), served like GitHub Pages under /atelier-roman/.
 * Built with the mock AI: NEXT_PUBLIC_AI_PROVIDER=mock npm run build:web — see playwright.web.config.ts.
 */

const BASE = "/atelier-roman";

async function sceneText(page: Page, sceneId: string) {
  const project = await readProject(page, SAMPLE_ID);
  return project?.chapters.flatMap((chapter) => chapter.scenes).find((scene) => scene.id === sceneId)?.text ?? "";
}

test.beforeEach(async ({ page }) => {
  await seedProjects(page, [sampleProject()]);
});

test("the library opens a novel and the sidebar keeps it across screens", async ({ page }) => {
  await page.goto(`${BASE}/`);
  await page.getByRole("link", { name: /Le dernier signal/ }).first().click();
  await expect(page).toHaveURL(/\/atelier-roman\/projects\/_\/\?p=sample-novel/);
  await expect(page.locator(".sidebar-book-title")).toHaveText("Le dernier signal");
  await page.getByRole("navigation").getByRole("link", { name: "Plan", exact: true }).click();
  await expect(page).toHaveURL(/\/projects\/_\/plan\/\?p=sample-novel/);
  await expect(page.getByRole("heading", { name: "Plan" })).toBeVisible();
  await page.reload();
  await expect(page.locator(".sidebar-book-title")).toHaveText("Le dernier signal");
});

test("the assistant runs in the browser and its proposal is applied", async ({ page }) => {
  await page.goto(`${BASE}/projects/_/write/?p=${SAMPLE_ID}&scene=scene-1`);
  const editor = page.getByLabel("Texte du manuscrit");
  const original = await sceneText(page, "scene-1");
  await expect(editor).toHaveValue(original);
  await editor.evaluate((element) => {
    const input = element as HTMLTextAreaElement;
    const start = input.value.indexOf("Le couloir était vide.");
    input.focus();
    input.setSelectionRange(start, start + "Le couloir était vide.".length);
    input.dispatchEvent(new Event("select", { bubbles: true }));
  });
  await page.getByRole("toolbar", { name: "Actions sur la sélection" }).getByRole("button", { name: "Raccourcir" }).click();
  const card = page.getByRole("article", { name: "Modification" });
  await expect(card).toContainText("presque irréel");
  await card.getByRole("button", { name: "Accepter", exact: true }).click();
  await expect.poll(() => sceneText(page, "scene-1")).toBe(original.replace("Le couloir était vide.", "Le couloir était vide, presque irréel."));
});

test("AI keys are kept in this browser and never shown in clear", async ({ page }) => {
  await page.goto(`${BASE}/settings/`);
  await expect(page.getByRole("heading", { name: "Mises à jour" })).toHaveCount(0);
  await page.getByPlaceholder("Collez ici votre clé Gemini").fill("AIzaTestKey1234567890abcd");
  await page.getByRole("button", { name: "Enregistrer la clé" }).first().click();
  await expect(page.getByText("••••abcd")).toBeVisible();
  await page.reload();
  await expect(page.getByText("••••abcd")).toBeVisible();
  await expect(page.getByText("AIzaTestKey1234567890abcd")).toHaveCount(0);
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem("atelier-roman-ai-settings") || "{}"));
  expect(stored.GEMINI_API_KEY).toBe("AIzaTestKey1234567890abcd");
});

test("Mistral, OpenRouter and NVIDIA NIM keys can be configured in web settings", async ({ page }) => {
  await page.goto(`${BASE}/settings/`);

  const providers = [
    { placeholder: "Collez ici votre clé Mistral", key: "MISTRAL_API_KEY", value: "MistralTestKey1234567890", suffix: "7890" },
    { placeholder: "Collez ici votre clé OpenRouter", key: "OPENROUTER_API_KEY", value: "OpenRouterTestKey1234567890", suffix: "7890" },
    { placeholder: "Collez ici votre clé NVIDIA NIM", key: "NVIDIA_NIM_API_KEY", value: "NvidiaNimTestKey1234567890", suffix: "7890" },
  ];

  for (const provider of providers) {
    await page.getByPlaceholder(provider.placeholder).fill(provider.value);
    await page.getByPlaceholder(provider.placeholder).press("Enter");
    await expect(page.getByText("••••" + provider.suffix).last()).toBeVisible();
  }

  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem("atelier-roman-ai-settings") || "{}"));
  for (const provider of providers) expect(stored[provider.key]).toBe(provider.value);
});

test("the backups section asks for a folder, and the library says novels are only in the browser", async ({ page }) => {
  await page.goto(`${BASE}/`);
  await expect(page.getByText(/choisissez un dossier de sauvegarde/)).toBeVisible();
  await page.goto(`${BASE}/settings/#backup`);
  await expect(page.getByRole("button", { name: "Choisir un dossier" })).toBeVisible();
});

test("the finished book is exported as an EPUB without any server", async ({ page }) => {
  await page.goto(`${BASE}/projects/_/publish/?p=${SAMPLE_ID}`);
  const button = page.getByRole("button", { name: "Exporter en EPUB" });
  await expect(button).toBeEnabled();
  const [download] = await Promise.all([page.waitForEvent("download"), button.click()]);
  expect(download.suggestedFilename()).toMatch(/\.epub$/);
});

test("a new novel is created and opened at its web address", async ({ page }) => {
  await page.goto(`${BASE}/projects/new/`);
  await page.getByLabel("Votre idée").fill("Une écrivaine qui rédige son roman en cachette au bureau.");
  await page.getByRole("button", { name: /Commencer sans l/ }).click();
  const title = page.getByLabel("Titre provisoire");
  await title.fill("Roman du bureau");
  await page.getByRole("button", { name: /Créer le roman/ }).click();
  await expect(page).toHaveURL(/\/projects\/_\/\?p=/);
  await expect(page.locator(".sidebar-book-title")).toHaveText("Roman du bureau");
});
