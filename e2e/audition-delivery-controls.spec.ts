import { resolve } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import type { Audition } from "../lib/audition-client";
import { mockStudioAccess, skipStudioIntro } from "./helpers/launch";

const id = "f989c7f3-5f5c-40fd-9907-cdb124813741";
const project = { id: "button-qa-project", name: "Kveldsøving" };
const song: Audition = {
  id,
  projectId: project.id,
  title: "Gitarintro",
  instructions: "Spill åtte takter.",
  lyrics: "",
  requestedTakes: 1,
  deadlineAt: "2099-01-01T16:00:00Z",
  status: "open",
  recipientMemberId: "member",
  recipientName: "Gitarist",
  submissions: [],
};
const movie = resolve("assets/videos/studio-mobile.mp4");
const playableUrl = "https://audition-preview.example.test/gitar.mp4";
const detailUrl = "/audition/" + id + "?projectId=" + project.id;
const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });

test.use({
  viewport: { width: 390, height: 844 },
  permissions: ["camera", "microphone"],
});
test.afterEach(async ({ page }) => {
  expect((await page.pageErrors()).map((error) => error.message)).toEqual([]);
});

async function setup(page: Page, audition: Audition = song) {
  const requests: string[] = [];
  const state = {
    failedLists: 0,
    denyNextUpload: false,
    failNextPlayback: false,
  };
  await page.route("**/api/**", async (route) => {
    const { pathname } = new URL(route.request().url());
    if (pathname === "/api/projects")
      return route.fulfill({ json: { projects: [project] } });
    if (pathname === "/api/projects/detail")
      return route.fulfill({
        json: {
          project,
          members: [],
          viewerRole: "band_member",
          coverUrl: null,
          creatorhubLink: { externalTrackId: "track" },
        },
      });
    if (pathname !== "/api/sound-room/auditions")
      return route.fulfill({ status: 404, json: {} });
    const data = route.request().postDataJSON();
    expect(data.projectId).toBe(project.id);
    requests.push(data.action);
    if (data.action === "list") {
      if (state.failedLists > 0) {
        state.failedLists--;
        return route.fulfill({ status: 503, json: {} });
      }
      return route.fulfill({ json: { auditions: [audition] } });
    }
    expect(data.auditionId).toBe(id);
    if (data.action === "playback") {
      expect(data.takeId).toBe("recorded-take");
      if (state.failNextPlayback) {
        state.failNextPlayback = false;
        return route.fulfill({ status: 503, json: {} });
      }
      return route.fulfill({ json: { url: playableUrl } });
    }
    if (data.action === "upload" && state.denyNextUpload) {
      state.denyNextUpload = false;
      return route.fulfill({ status: 415, json: {} });
    }
    throw new Error("Unexpected delivery action: " + data.action);
  });
  await mockStudioAccess(page, { projectIds: [project.id] });
  await page.route(playableUrl, (route) =>
    route.fulfill({ path: movie, contentType: "video/mp4" })
  );
  return { state, requests };
}

test("inbox refresh, detail retry and back return to the correct screens", async ({
  page,
}) => {
  const { state } = await setup(page);
  state.failedLists = 1;
  await page.goto("/");
  await skipStudioIntro(page);
  await button(page, "Auditions").click();
  await expect(page.getByRole("alert")).toContainText("Kunne ikke hente");
  await button(page, "Oppdater forespørsler").click();
  const invitation = button(page, "Gitarintro, Invitert");
  await expect(invitation).toBeVisible();
  state.failedLists = 1;
  await invitation.click();
  await expect(page.getByRole("alert")).toBeVisible();
  await button(page, "Oppdater audition").click();
  await expect(page.getByTestId("audition-brief")).toContainText(
    song.instructions
  );
  await button(page, "Tilbake").click();
  await expect(page).toHaveURL(/\/audition$/);
  await button(page, "Tilbake til Sing").click();
  await expect(button(page, "Ta opp en vokalidé")).toBeVisible();
});

test("the project auditions panel retries and opens the invitation", async ({
  page,
}) => {
  const { state } = await setup(page);
  state.failedLists = 1;
  await page.goto("/projects/" + project.id);
  const panel = page.getByTestId("project-auditions");
  await panel.getByRole("button", { name: "Prøv igjen" }).click();
  await panel.getByRole("button", { name: "Gitarintro, Invitert" }).click();
  await expect(page.getByTestId("audition-brief")).toContainText(
    song.instructions
  );
});

test("import, trim, compare, keep, reselect and change a rejected delivery", async ({
  page,
}) => {
  const { state, requests } = await setup(page);
  await page.goto(detailUrl);
  await page.getByTestId("audition-tab-takes").click();
  await expect(page.getByTestId("audition-review")).toBeDisabled();
  await button(page, "Gå til opptak").click();
  const chooserEvent = page.waitForEvent("filechooser");
  await button(page, "Importer opptak").click();
  await (await chooserEvent).setFiles(movie);
  await expect(page.getByTestId("audition-summary-1")).toContainText(
    "studio-mobile.mp4"
  );
  await button(page, "Trim videokopi").click();
  await button(page, "Lukk trimming").click();
  await button(page, "Trim videokopi").click();
  await page.getByLabel("Starttid i sekunder").fill("4");
  await page.getByLabel("Sluttid i sekunder").fill("1");
  await button(page, "Lagre trimmet kopi").click();
  await expect(page.getByRole("alert")).toContainText(
    "start- og sluttidspunkt"
  );
  await page.getByLabel("Starttid i sekunder").fill("0,2");
  await page.getByLabel("Sluttid i sekunder").fill("1,4");
  await button(page, "Lagre trimmet kopi").click();
  await expect(page.getByTestId("audition-summary-2")).toContainText(
    "Opptak 2 · 0:01"
  );
  await expect(page.getByTestId("audition-summary-1")).toBeVisible();
  await expect(page.getByRole("alert")).toHaveCount(0);
  await button(page, "Lukk avspilling").click();
  await button(page, "Spill av opptak 2").click();
  await expect
    .poll(() =>
      page
        .getByLabel("Forhåndsvis opptak")
        .evaluate((v: HTMLVideoElement) => v.currentTime)
    )
    .toBeGreaterThan(0);
  await button(page, "Slett opptak 2").click();
  await button(page, "Behold opptak").click();
  await expect(page.getByTestId("audition-summary-2")).toBeVisible();
  const choice = page.getByRole("checkbox", { name: "Velg opptak 2" });
  await choice.check();
  await choice.uncheck();
  await expect(page.getByTestId("audition-review")).toBeDisabled();
  await choice.check();
  await page.getByTestId("audition-review").click();
  await expect(
    page.getByText("Mottaker: produsenten i " + project.name)
  ).toBeVisible();
  await button(page, "Endre valg").click();
  await expect(choice).toBeChecked();
  await page.getByTestId("audition-review").click();
  state.denyNextUpload = true;
  await page.getByTestId("audition-send").click();
  await expect(page.getByRole("alert")).toContainText("filformatet");
  await button(page, "Endre valgte opptak").click();
  await expect(page.getByTestId("audition-review")).toBeDisabled();
  await expect(choice).not.toBeChecked();
  expect(requests.filter((action) => action === "submit")).toHaveLength(0);
});

test("declined artist reads the exact producer reply and can play a timecoded note", async ({ page }) => {
  const message = "Hei, Nordlys!\n\nDere oppfyller dessverre ikke kravene til denne auditionen.";
  await setup(page, { ...song, status: "declined", submissions: [{
    id: "declined-submission", submittedAt: "2026-10-15T10:00:00Z", reviewedAt: "2026-10-15T13:00:00Z",
    reviewStatus: "declined", revisionNote: null, declineMessage: message, takes: [{
      id: "recorded-take", filename: "Gitar.mp4", contentType: "video/mp4",
      comments: [{ id: "note", positionMs: 500, body: "Hør på anslaget.", createdAt: "2026-10-15T12:00:00Z" }],
    }],
  }] });
  await page.goto(detailUrl);
  await expect(page.getByTestId("audition-decline-message").getByText(message)).toBeVisible();
  await expect(page.getByTestId("audition-tab-record")).toHaveCount(0);
  await expect(page.getByRole("tab", {name:"Mine opptak"})).toBeVisible();
  await expect(button(page, "Forbered ny levering")).toHaveCount(0);
  await button(page, "Spill fra 0:00. Hør på anslaget.").click();
  await expect.poll(() => page.getByLabel("Forhåndsvis opptak").evaluate((v: HTMLVideoElement) => v.currentTime)).toBeGreaterThanOrEqual(.5);
});

test("revision receipt retries playback with one press and leads to a new recording", async ({
  page,
}) => {
  const note = "La den siste tonen klinge ut.";
  const { state } = await setup(page, {
    ...song,
    status: "revision_requested",
    submissions: [
      {
        id: "receipt-1",
        submittedAt: "2026-10-15T10:00:00Z",
        reviewedAt: "2026-10-15T12:00:00Z",
        reviewStatus: "revision_requested",
        revisionNote: note,
        takes: [
          {
            id: "recorded-take",
            filename: "Gitar.mp4",
            contentType: "video/mp4",
          },
        ],
      },
    ],
  });
  await page.goto(detailUrl);
  await button(page, "Kvittering og svar").click();
  await expect(page.getByTestId("audition-receipt")).toContainText(note);
  state.failNextPlayback = true;
  await button(page, "Spill av Gitar.mp4").click();
  await expect(page.getByRole("alert")).toContainText("Kunne ikke kontakte");
  await button(page, "Spill av Gitar.mp4").click();
  const player = page.getByLabel("Forhåndsvis opptak");
  await expect
    .poll(() => player.evaluate((v: HTMLVideoElement) => v.currentTime))
    .toBeGreaterThan(0);
  await expect(page.getByRole("alert")).toHaveCount(0);
  await button(page, "Lukk innsendt opptak").click();
  await expect(player).toHaveCount(0);
  await button(page, "Forbered ny levering").click();
  await expect(page.getByTestId("audition-brief")).toContainText(note);
  await button(page, "Gå til opptak").click();
  await expect(page.getByTestId("audition-viewfinder")).toBeVisible();
});

test("a band can listen, trim audio and select the required video with it", async ({
  page,
}) => {
  const { requests } = await setup(page, { ...song, requestedTakes: 2 });
  await page.goto(detailUrl);
  await button(page, "Gå til opptak").click();
  await page
    .getByLabel("Velg auditionfil")
    .setInputFiles(resolve("assets/audio/warmups/humming.mp3"));
  await expect(page.getByTestId("audition-summary-1")).toContainText(
    "humming.mp3"
  );
  await button(page, "Lukk avspilling").click();
  await button(page, "Spill av opptak 1").click();
  await expect
    .poll(() =>
      page
        .getByLabel("Lytt til opptak")
        .evaluate((v: HTMLAudioElement) => v.currentTime)
    )
    .toBeGreaterThan(0);
  await button(page, "Trim lydkopi").click();
  await page.getByLabel("Sluttid i sekunder").fill("10000");
  await button(page, "Lagre trimmet kopi").click();
  await expect(page.getByRole("alert")).toContainText(
    "innenfor lydopptakets varighet"
  );
  await page.getByLabel("Sluttid i sekunder").fill("1");
  await button(page, "Lagre trimmet kopi").click();
  await expect(page.getByTestId("audition-summary-2")).toContainText("0:01");
  const check = (n: number) =>
    page.getByRole("checkbox", { name: "Velg opptak " + n });
  await check(1).check();
  await check(2).check();
  await expect(page.getByTestId("audition-review")).toBeDisabled();
  await check(1).uncheck();
  await button(page, "Ta opp eller importer en ny take").click();
  await page.getByLabel("Velg auditionfil").setInputFiles(movie);
  await check(3).check();
  await page.getByTestId("audition-review").click();
  await expect(
    page.getByRole("heading", { name: "Kontroller innsendingen" })
  ).toBeVisible();
  await expect(page.getByTestId("audition-summary-2")).toBeVisible();
  await expect(page.getByTestId("audition-summary-3")).toBeVisible();
  expect(requests).not.toContain("upload");
});
