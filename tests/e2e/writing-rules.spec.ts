import { expect, test } from "@playwright/test";
import { SAMPLE_ID, sampleProject } from "./fixture";
import { readProject, seedProjects } from "./helpers";

test("writing rules are set in the brief and saved", async ({ page }) => {
  await seedProjects(page, [sampleProject()]);
  await page.goto(`/projects/${SAMPLE_ID}/brief`);
  const box = page.getByRole("checkbox", { name: /Pas de tiret long/ });
  // The section remembers whether it was open: open it only if it is still closed once the page has settled.
  const openVoice = () => expect(async () => {
    if (!(await box.isVisible())) await page.locator("button[aria-expanded]", { hasText: "La voix" }).click();
    await expect(box).toBeVisible({ timeout: 1000 });
  }).toPass();
  await openVoice();
  await box.check();
  await page.getByLabel("Autres consignes").fill("Pas de « soudain ».");
  await expect.poll(async () => (await readProject(page, SAMPLE_ID))?.writingRules).toEqual({ avoidEmDash: true, instructions: "Pas de « soudain »." });
  await page.reload();
  await openVoice();
  await expect(box).toBeChecked();
});

test("the AI never returns the characters the author forbids", async ({ request }) => {
  const ask = async (writingRules?: object) => {
    const response = await request.post("/api/ai/chat", {
      data: { project: sampleProject({ writingRules }), documentId: "scene-1", messages: [{ role: "user", content: "Continue la scène" }], locale: "fr" },
    });
    expect(response.ok()).toBeTruthy();
    return response.text();
  };
  const free = await ask();
  expect(free).toContain("—");
  expect(free).toContain("…");
  const ruled = await ask({ avoidEmDash: true, avoidEllipsisChar: true });
  expect(ruled).not.toMatch(/[—–…]/);
  expect(ruled).toContain("Elle resta immobile, un long moment, à écouter le silence reprendre sa place... Puis elle fit un pas.");
});
