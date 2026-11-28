import { expect, test } from "@playwright/test";
import { SAMPLE_ID, sampleProject } from "./fixture";
import { readProject, seedProjects } from "./helpers";

test("the project sidebar leads to every step of the journey", async ({ page }) => {
  await seedProjects(page, [sampleProject()]);
  await page.goto(`/projects/${SAMPLE_ID}`);
  const nav = page.getByRole("navigation");
  for (const label of ["Vue d'ensemble", "Brief", "Personnages", "Univers", "Plan", "Manuscrit", "Révision", "Livre"]) {
    await expect(nav.getByRole("link", { name: label, exact: true })).toBeVisible();
  }
  await expect(page.locator(".sidebar-book-title")).toHaveText("Le dernier signal");
});

test("an unknown project shows a helpful message instead of a blank page", async ({ page }) => {
  await seedProjects(page, []);
  await page.goto("/projects/does-not-exist");
  await expect(page.getByText("Ce roman est introuvable")).toBeVisible();
});

test("the assistant route streams a proposal from the mock provider", async ({ page, request }) => {
  await seedProjects(page, [sampleProject()]);
  const project = await readProject(page, SAMPLE_ID);
  const response = await request.post("/api/ai/chat", {
    data: { project, documentId: "scene-1", selection: { text: "Le couloir était vide.", start: 0, end: 0 }, messages: [{ role: "user", content: "Rends ce passage plus inquiétant" }], locale: "fr" },
  });
  expect(response.ok()).toBeTruthy();
  const text = await response.text();
  expect(text).toContain("<modification>");
  expect(text).toContain("<original>Le couloir était vide.</original>");
});
