import { test, expect, type Locator } from "@playwright/test";
import { mockStudioAccess, skipStudioIntro } from "./helpers/launch";

async function centerX(element: Locator) {
  const box = await element.boundingBox();
  if (!box) throw new Error("The control is not visible");
  return box.x + box.width / 2;
}

test.use({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
  permissions: ["microphone"],
});

test("the centered Sing recorder keeps its position and keyboard focus through start, pause, resume and stop", async ({
  page,
}, testInfo) => {
  const song = {
    id: "sing-transport-qa",
    title: "Siste trikk hjem",
    lyrics:
      "[Vers]\nLyset fra den siste trikken\nTegner striper over vann\n\n[Refreng]\nVi blir her litt til",
    sections: [],
    genre: "pop",
    bpm: 92,
    createdAt: 1,
    updatedAt: 1,
  };
  await page.route("**/api/**", (route) =>
    route.fulfill({ status: 404, json: {} })
  );
  await mockStudioAccess(page);
  await page.addInitScript((song) => {
    localStorage.setItem("@lyricflow_songs", JSON.stringify([song]));
    localStorage.setItem(
      "@lyricflow_settings",
      JSON.stringify({ countIn: 0, cloudAnalysisEnabled: false })
    );
  }, song);
  await page.goto("/");
  await skipStudioIntro(page);
  await expect(page.getByRole("heading", { name: song.title })).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  const panel = page.getByTestId("sing-transport");
  const record = panel.getByRole("button", { name: "Ta opp", exact: true });
  const stop = panel.getByRole("button", { name: "Stopp", exact: true });
  const pause = panel.getByRole("button", { name: "Sett opptak på pause" });
  const resume = panel.getByRole("button", { name: "Fortsett opptak" });
  const marker = panel.getByRole("button", { name: "Legg til markør" });
  await expect(pause).toBeDisabled();
  await expect(marker).toBeDisabled();
  const center = await centerX(panel);
  expect(Math.abs((await centerX(record)) - center)).toBeLessThan(1.5);
  await page.screenshot({ path: testInfo.outputPath("sing-klar.png") });
  await panel.screenshot({ path: testInfo.outputPath("kontroller-klar.png") });
  await record.focus();
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Tab");
  await expect(record).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(stop).toBeFocused();
  expect(Math.abs((await centerX(stop)) - center)).toBeLessThan(1.5);
  expect(await centerX(pause)).toBeLessThan(center);
  expect(await centerX(marker)).toBeGreaterThan(center);
  await marker.click();
  await expect(marker).toContainText("Markør · 1");
  await expect(panel.getByText("0:03", { exact: true })).toBeVisible({
    timeout: 12000,
  });
  await panel.screenshot({
    path: testInfo.outputPath("kontroller-opptak.png"),
  });
  await pause.click();
  await expect(resume).toBeEnabled();
  await expect(marker).toBeDisabled();
  await expect(panel.getByText("På pause", { exact: true })).toBeVisible();
  await panel.screenshot({ path: testInfo.outputPath("kontroller-pause.png") });
  await resume.click();
  await expect(pause).toBeEnabled();
  await stop.click();
  await expect(
    page.getByRole("heading", { name: "Session Review", exact: true })
  ).toBeVisible();
  const saved = await page.evaluate(
    () => JSON.parse(localStorage.getItem("@lyricflow_sessions") || "[]")[0]
  );
  expect(saved.songId).toBe(song.id);
  expect(saved.duration).toBeGreaterThanOrEqual(3);
  expect(saved.markers).toHaveLength(1);
});
