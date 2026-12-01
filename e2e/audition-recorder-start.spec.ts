import { expect, test } from "@playwright/test";
import { mockStudioAccess } from "./helpers/launch";
import type { Audition } from "../lib/audition-client";

test.use({
  permissions: ["camera", "microphone"],
  viewport: { width: 320, height: 568 },
});

test("instrumentalist can cancel a silent count-in, finish it once, or leave without starting a take", async ({
  page,
}) => {
  const projectId = "count-in-project";
  const audition: Audition = {
    id: "11111111-1111-4111-8111-111111111111",
    projectId,
    recipientMemberId: "invited",
    recipientName: "Musiker",
    title: "Åtte takter",
    instructions: "Spill temaet på cello.",
    lyrics: "",
    requestedTakes: 1,
    status: "open",
    deadlineAt: null,
    submissions: [],
  };
  await page.route("**/api/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/sound-room/auditions")
      return route.fulfill({ json: { auditions: [audition] } });
    if (path === "/api/projects/detail")
      return route.fulfill({
        json: {
          project: { id: projectId, name: "Studio A" },
          viewerRole: "band_member",
          members: [],
        },
      });
    return route.fulfill({ status: 404, json: {} });
  });
  await mockStudioAccess(page, { projectIds: [projectId] });
  await page.addInitScript(() => {
    const original = MediaRecorder.prototype.start;
    MediaRecorder.prototype.start = function (...args) {
      const counts = document.documentElement.dataset;
      counts.captureStarts = String(Number(counts.captureStarts ?? 0) + 1);
      return original.apply(this, args);
    };
  });
  await page.clock.install();
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const startCount = async () =>
    (await page.locator("html").getAttribute("data-capture-starts")) ?? "0";
  const url =
    "/audition/" + audition.id + "?projectId=" + projectId + "&capture=1";
  await page.goto(url);
  await expect(button("Start opptak")).toBeVisible();
  await button("Opptaksstart").click();
  await button("5 sekunder").click();
  await button("Start opptak").click();
  await page.clock.runFor(2200);
  await expect(page.getByTestId("audition-countdown")).toContainText("3");
  expect(await startCount()).toBe("0");
  await button("Avbryt nedtelling").click();
  await page.clock.runFor(5200);
  expect(await startCount()).toBe("0");
  await button("Start opptak").click();
  await button("Til opptak").click();
  await expect(
    page.getByRole("heading", { name: "Mine private opptak" })
  ).toBeVisible();
  await page.clock.runFor(5200);
  expect(await startCount()).toBe("0");

  await page.goto(url);
  await expect(button("Start opptak")).toBeVisible();
  await button("Opptaksstart").click();
  await button("5 sekunder").click();
  await button("Start opptak").click();
  await page.clock.runFor(3000);
  expect(await startCount()).toBe("0");
  await page.clock.runFor(2100);
  await expect(button("Stopp og lagre opptak")).toBeVisible();
  expect(await startCount()).toBe("1");
  await expect(page.getByTestId("audition-record-time")).toHaveText(
    /0:0[01] \/ 3:00/
  );
});
