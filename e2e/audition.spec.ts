import { expect, test } from "@playwright/test";
import { mockStudioAccess } from "./helpers/launch";
import type { Audition } from "../lib/audition-client";

const projectId = "audition-project";
const requestId = "11111111-1111-4111-8111-111111111111";
const takeId = "22222222-2222-4222-8222-222222222222";
const receiptId = "33333333-3333-4333-8333-333333333333";
const signedUrl = "https://storage.example.test/private/audition";
const brief: Audition = {
  id: requestId,
  projectId: "producer-project",
  recipientMemberId: "recipient",
  recipientName: "Artist",
  title: "Bass til refrenget",
  instructions: "Spill åtte takter bass til refrenget.",
  lyrics: "",
  deadlineAt: null,
  requestedTakes: 1,
  status: "open",
  submissions: [],
};

test.use({
  permissions: ["camera", "microphone"],
  viewport: { width: 390, height: 844 },
});

test("invited musician records an instrumental take without lyrics and sends it once after retry", async ({
  page,
}) => {
  let audition = brief;
  let uploads = 0,
    size = 0,
    stored = 0;
  let contentType = "",
    filename = "";
  const submissionKeys: string[] = [];
  await page.route("**/api/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/booth")
      return route.fulfill({
        json: {
          trackId: "track",
          projectId,
          project: { id: projectId, name: "Studio A" },
          canReceiveAuditions: true,
          lyrics: { title: "Siste trikk", lyrics: brief.lyrics },
          takes: [],
          referenceTrack: null,
        },
      });
    if (path === "/api/projects/detail")
      return route.fulfill({
        json: {
          project: { id: projectId, name: "Studio A" },
          members: [],
          viewerRole: "band_member",
          coverUrl: null,
        },
      });
    if (path !== "/api/sound-room/auditions")
      return route.fulfill({ status: 404, json: {} });
    const body = route.request().postDataJSON();
    expect(body.projectId).toBe(projectId);
    if (body.action === "list")
      return route.fulfill({ json: { auditions: [audition] } });
    expect(body.auditionId).toBe(requestId);
    if (body.action === "upload") {
      uploads++;
      size = body.sizeBytes;
      contentType = body.contentType;
      filename = body.filename;
      return route.fulfill({
        json: {
          takeId,
          uploadUrl: signedUrl,
          headers: { "if-none-match": "*", "content-type": contentType },
          expiresInSeconds: 300,
        },
      });
    }
    if (body.action === "submit") {
      expect(body.takeIds).toEqual([takeId]);
      submissionKeys.push(body.clientRequestId);
      if (submissionKeys.length === 1)
        return route.fulfill({ status: 503, json: {} });
      const receipt = {
        id: receiptId,
        submittedAt: "2026-11-30T12:00:00Z",
        takes: [{ id: takeId, filename, contentType }],
        reviewStatus: "pending" as const,
        revisionNote: null,
        reviewedAt: null,
      };
      audition = { ...brief, status: "submitted", submissions: [receipt] };
      return route.fulfill({ json: { audition, receipt } });
    }
    throw new Error("Unexpected operation " + body.action);
  });
  await mockStudioAccess(page, { projectIds: [projectId] });
  await page.route(signedUrl, (route) => {
    if (route.request().method() === "OPTIONS")
      return route.fulfill({
        status: 204,
        headers: {
          "access-control-allow-origin": "*",
          "access-control-allow-methods": "PUT",
          "access-control-allow-headers": "*",
        },
      });
    const request = route.request();
    expect(request.method()).toBe("PUT");
    expect(request.headers()["if-none-match"]).toBe("*");
    expect(request.headers().authorization).toBeUndefined();
    const bytes = request.postDataBuffer()!;
    expect(bytes.length).toBe(size);
    expect(bytes.length).toBeGreaterThan(500);
    expect(contentType).toMatch(/^video\/(mp4|webm)$/);
    stored++;
    return route.fulfill({
      status: 200,
      headers: { "access-control-allow-origin": "*" },
      body: "",
    });
  });
  await page.goto("/booth/track?projectId=" + projectId);
  await page
    .getByRole("button", { name: "Bass til refrenget, Invitert" })
    .click();
  await expect(page.getByTestId("audition-brief")).toContainText(
    brief.instructions
  );
  await page.getByTestId("audition-tab-record").click();
  await expect(page.getByTestId("audition-viewfinder")).toContainText(
    brief.instructions
  );
  await expect(page.getByRole("switch", { name: "Følg stemmen" })).toHaveCount(
    0
  );
  await expect(
    page.getByRole("button", { name: "Oppgave", exact: true })
  ).toBeVisible();
  await expect(page.getByTestId("audition-line-next")).toHaveCount(0);
  await page.getByRole("button", { name: "Åpne kamera", exact: true }).click();
  await page.getByRole("button", { name: "Start opptak", exact: true }).click();
  // Capture enough real frames and audio packets for MediaRecorder to produce a playable clip.
  await page
    .locator('video[aria-label="Forhåndsvisning fra kamera"]')
    .evaluate(async (video: HTMLVideoElement) => {
      const started = video.currentTime;
      while (video.currentTime - started < 1.2)
        await new Promise((resolve) => setTimeout(resolve, 50));
    });
  await page.getByRole("button", { name: "Stopp og lagre opptak" }).click();
  const saved = page.getByRole("checkbox", { name: "Velg opptak 1" });
  await expect(page.getByTestId("audition-summary-1")).toContainText(
    /Opptak 1 · 0:\d{2}/
  );
  await expect(page.getByTestId("audition-take-thumbnail")).toBeVisible();
  await expect(saved).toBeVisible();
  await page.reload();
  await page.getByTestId("audition-tab-takes").click();
  await saved.click();
  await page.getByTestId("audition-review").click();
  expect(uploads).toBe(0);
  await page.getByTestId("audition-send").click();
  await expect(page.getByTestId("audition-retry")).toBeEnabled();
  await page.reload();
  await page.getByTestId("audition-retry").click();
  await expect(page.getByTestId("audition-receipt")).toContainText(receiptId);
  expect(uploads).toBe(1);
  expect(stored).toBe(1);
  expect(submissionKeys).toHaveLength(2);
  expect(submissionKeys[1]).toBe(submissionKeys[0]);
  await expect(page.getByTestId("audition-tab-record")).toBeDisabled();
});

test("camera shortcut still requires a matching producer request", async ({
  page,
}) => {
  await page.route("**/api/**", (route) => {
    if (route.request().url().includes("/api/sound-room/auditions")) {
      expect(route.request().postDataJSON().action).toBe("list");
      return route.fulfill({ json: { auditions: [] } });
    }
    return route.fulfill({
      json: {
        project: { id: projectId, name: "Studio A" },
        viewerRole: "band_member",
        members: [],
      },
    });
  });
  await mockStudioAccess(page, { projectIds: [projectId] });
  await page.goto(
    "/audition/" + requestId + "?projectId=" + projectId + "&capture=1"
  );
  await expect(
    page
      .getByRole("alert")
      .filter({ hasText: "Auditionen er ikke tilgjengelig" })
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Start opptak" })).toHaveCount(
    0
  );
});

for (const viewport of [
  { width: 402, height: 874 },
  { width: 320, height: 568 },
]) {
  test(`recording controls and song sheet fit at ${viewport.width} × ${viewport.height}`, async ({
    page,
  }) => {
    const lyrics = "Vi lar den siste trikken gå\nEt vindu lyser fortsatt";
    await page.setViewportSize(viewport);
    await page.route("**/api/**", (route) => {
      const url = new URL(route.request().url());
      if (url.pathname === "/api/sound-room/auditions") {
        expect(route.request().postDataJSON()).toEqual({
          action: "list",
          projectId,
        });
        return route.fulfill({ json: { auditions: [{ ...brief, lyrics }] } });
      }
      if (url.pathname === "/api/projects/detail") {
        return route.fulfill({
          json: {
            project: { id: projectId, name: "Nordlys" },
            viewerRole: "band_member",
            members: [],
            coverUrl: null,
          },
        });
      }
      return route.fulfill({ status: 404, json: {} });
    });
    await mockStudioAccess(page, { projectIds: [projectId] });
    await page.goto(
      "/audition/" + requestId + "?projectId=" + projectId + "&capture=1"
    );
    const stage = page.getByTestId("audition-viewfinder");
    await expect(stage).toBeVisible();
    const controls = [
      page.getByRole("button", { name: "Sangtekst", exact: true }),
      stage,
      page.getByRole("switch", { name: "Følg stemmen" }),
      page.getByRole("button", { name: "Til opptak", exact: true }),
      page.getByTestId("audition-record"),
      page.getByTestId("audition-flip"),
      page.getByRole("button", { name: "Tekst og tempo", exact: true }),
    ];
    for (const control of controls) {
      const box = await control.boundingBox();
      expect(box).toBeTruthy();
      expect(box!.y).toBeGreaterThanOrEqual(-1);
      expect(box!.y + box!.height).toBeLessThanOrEqual(viewport.height + 1);
      expect(box!.x + box!.width).toBeLessThanOrEqual(viewport.width + 1);
    }
    await expect(page.getByTestId("audition-line-prev")).toBeDisabled();
    await page.getByTestId("audition-line-next").click();
    await expect(page.getByTestId("audition-current-line")).toHaveText(
      "Et vindu lyser fortsatt"
    );
    await expect(page.getByTestId("audition-line-next")).toBeDisabled();
    await page.getByRole("button", { name: "Sangtekst", exact: true }).click();
    await page
      .getByRole("button", { name: "Vis oppgave", exact: true })
      .click();
    await page.getByRole("button", { name: "Lukk", exact: true }).click();
    await expect(page.getByTestId("audition-current-brief")).toHaveText(
      brief.instructions
    );
    await expect(
      page.getByRole("switch", { name: "Følg stemmen" })
    ).toHaveCount(0);
    await page.getByRole("button", { name: "Oppgave", exact: true }).click();
    await page
      .getByRole("button", { name: "Vis sangtekst", exact: true })
      .click();
    await page.getByRole("button", { name: /^Linje 1/ }).click();
    await expect(page.getByTestId("audition-current-line")).toHaveText(
      "Vi lar den siste trikken gå"
    );
    await page
      .getByRole("button", { name: "Tekst og tempo", exact: true })
      .click();
    await page.getByRole("button", { name: "Stor", exact: true }).click();
    await page.getByRole("button", { name: "3 sek", exact: true }).click();
    await page.getByRole("button", { name: "Lukk", exact: true }).click();
    await page.getByRole("button", { name: "Til opptak", exact: true }).click();
    await expect(
      page.getByRole("heading", { name: "Mine private opptak" })
    ).toBeVisible();
  });
}

test("existing private videos gain thumbnails, duration and persistent take numbers", async ({
  page,
}) => {
  const { resolve } = await import("node:path");
  const movie = resolve("assets/videos/studio-mobile.mp4");
  await page.route("**/qa-take.mp4", (route) =>
    route.fulfill({ path: movie, contentType: "video/mp4" })
  );
  await page.route("**/api/**", (route) => {
    if (
      new URL(route.request().url()).pathname === "/api/sound-room/auditions"
    ) {
      expect(route.request().postDataJSON().action).toBe("list");
      return route.fulfill({ json: { auditions: [brief] } });
    }
    return route.fulfill({
      json: {
        project: { id: projectId, name: "Nordlys" },
        viewerRole: "band_member",
        members: [],
        coverUrl: null,
      },
    });
  });
  await mockStudioAccess(page, { projectIds: [projectId] });
  await page.goto("/offline.html");
  await page.evaluate(async (scope) => {
    const blob = await (await fetch("/qa-take.mp4")).blob();
    const request = indexedDB.open("easeverse-audition-drafts", 1);
    request.onupgradeneeded = () =>
      request.result.createObjectStore("takes").createIndex("byScope", "scope");
    await new Promise<void>((resolve, reject) => {
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result;
        const tx = db.transaction("takes", "readwrite");
        for (const [i, id] of ["older", "newer"].entries()) {
          tx.objectStore("takes").put(
            {
              scope,
              blob,
              draft: {
                id,
                createdAt: i + 1,
                filename: "Kamera.mp4",
                contentType: "video/mp4",
                sizeBytes: blob.size,
              },
            },
            [scope, id]
          );
        }
        tx.oncomplete = () => {
          db.close();
          resolve();
        };
        tx.onabort = () => reject(tx.error);
      };
    });
  }, ["qa-artist", projectId, requestId].join("!"));
  await page.goto("/audition/" + requestId + "?projectId=" + projectId);
  await page.getByTestId("audition-tab-takes").click();
  for (const number of [1, 2]) {
    const card = page.getByTestId("audition-summary-" + number);
    await expect(card).toContainText(
      new RegExp("Opptak " + number + " · 0:\\d{2}")
    );
    await expect(card.getByTestId("audition-take-thumbnail")).toBeVisible();
  }
  await page.getByRole("button", { name: "Slett opptak 1" }).click();
  await page.getByRole("button", { name: "Ja, slett" }).click();
  await expect(page.getByTestId("audition-summary-1")).toHaveCount(0);
  await page.reload();
  await page.getByTestId("audition-tab-takes").click();
  await expect(page.getByTestId("audition-summary-1")).toHaveCount(0);
  await expect(page.getByTestId("audition-summary-2")).toBeVisible();
  await page.getByRole("button", { name: "Spill av opptak 2" }).click();
  await expect
    .poll(() =>
      page.getByLabel("Forhåndsvis opptak").evaluate((v: HTMLVideoElement) => v.currentTime)
    )
    .toBeGreaterThan(0);
  await page
    .getByRole("button", { name: "Ta opp eller importer en ny take" })
    .click();
  await page.getByLabel("Velg auditionfil").setInputFiles(movie);
  await expect(page.getByTestId("audition-summary-3")).toContainText(
    "studio-mobile.mp4"
  );
  await expect(
    page
      .getByTestId("audition-summary-3")
      .getByTestId("audition-take-thumbnail")
  ).toBeVisible();
});
