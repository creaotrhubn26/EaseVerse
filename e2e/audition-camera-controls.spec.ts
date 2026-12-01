import { resolve } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import type { Audition } from "../lib/audition-client";
import { mockStudioAccess } from "./helpers/launch";

test.use({
  permissions: ["camera", "microphone"],
  viewport: { width: 390, height: 844 },
  launchOptions: {
    args: ["--use-fake-device-for-media-stream=device-count=2"],
  },
});

const id = "87878787-8787-4787-8787-878787878787";
const projectId = "camera-qa";
const lines = ["Første linje", "Andre linje", "Tredje linje", "Siste linje"];
const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });

async function enter(
  page: Page,
  { lyrics = "", direct = false, takes = 2 } = {}
) {
  const audition: Audition = {
    id,
    projectId,
    recipientMemberId: "audition-musician",
    recipientName: "Testmusiker",
    title: "Studie i D",
    instructions: "Spill fire takter i D.",
    lyrics,
    requestedTakes: takes,
    deadlineAt: null,
    status: "open",
    submissions: [],
  };
  await page.route("**/api/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/sound-room/auditions") {
      expect(route.request().postDataJSON()).toEqual({
        action: "list",
        projectId,
      });
      return route.fulfill({ json: { auditions: [audition] } });
    }
    if (path === "/api/projects/detail")
      return route.fulfill({
        json: {
          project: { id: projectId, name: "Lokalt teststudio" },
          viewerRole: "band_member",
          members: [],
        },
      });
    return route.fulfill({ status: 404, json: {} });
  });
  await mockStudioAccess(page, { projectIds: [projectId] });
  await page.goto(
    "/audition/" + id + "?projectId=" + projectId + (direct ? "&capture=1" : "")
  );
  if (!direct) await page.getByTestId("audition-tab-record").click();
  await expect(page.getByTestId("audition-viewfinder")).toBeVisible();
}

async function open(page: Page) {
  await button(page, "Åpne kamera").click();
  await expect(button(page, "Start opptak")).toBeVisible();
}

const testSound = resolve("assets/sounds/metronome-click.wav");

test("instrument brief, library, both real browser cameras, countdown modes, stop and private thumbnail", async ({
  page,
}) => {
  await enter(page);
  await expect(page.getByRole("switch")).toHaveCount(0);
  await expect(button(page, "Neste")).toHaveCount(0);
  await button(page, "Oppgave").click();
  await expect(
    page.getByRole("heading", { name: "Oppgave", exact: true })
  ).toBeVisible();
  await expect(
    page.getByText("Spill fire takter i D.", { exact: true }).last()
  ).toBeVisible();
  await button(page, "Lukk").click();
  await button(page, "Tilbake til audition").click();
  await expect(page.getByTestId("audition-brief")).toBeVisible();
  await page.getByTestId("audition-tab-record").click();
  await button(page, "Til opptak").click();
  await expect(
    page.getByRole("heading", { name: "Mine private opptak" })
  ).toBeVisible();
  await button(page, "Gå til opptak").click();
  await open(page);
  const currentDevice = () =>
    page
      .locator("video")
      .first()
      .evaluate(
        (v: HTMLVideoElement) =>
          (v.srcObject as MediaStream).getVideoTracks()[0].getSettings()
            .deviceId
      );
  const first = await currentDevice();
  const flip = button(page, "Bytt kamera");
  await expect(flip).toBeEnabled();
  await flip.click();
  await expect(flip).toContainText("Bakkamera");
  await expect(flip).toBeEnabled();
  expect(await currentDevice()).not.toBe(first);
  await flip.click();
  await expect(flip).toContainText("Frontkamera");
  await expect(flip).toBeEnabled();
  expect(await currentDevice()).toBe(first);
  await button(page, "Opptaksstart").click();
  await button(page, "5 sekunder").click();
  await button(page, "Start opptak").click();
  await expect(page.getByTestId("audition-countdown")).toBeVisible();
  await button(page, "Avbryt nedtelling").click();
  await expect(page.getByTestId("audition-countdown")).toHaveCount(0);
  await button(page, "Opptaksstart").click();
  await button(page, "Start straks").click();
  await button(page, "Start opptak").click();
  await expect(flip).toBeDisabled();
  await expect(button(page, "Til opptak")).toBeDisabled();
  await expect(button(page, "Tilbake til audition")).toBeDisabled();
  await expect(button(page, "Opptaksstart")).toBeDisabled();
  await expect(page.getByTestId("audition-record-time")).toHaveText(
    /0:0[1-9] \/ 3:00/
  );
  await button(page, "Stopp og lagre opptak").click();
  const saved = page.getByTestId("audition-summary-1");
  await expect(saved).toContainText("Opptak 1");
  await expect(saved.getByTestId("audition-take-thumbnail")).toBeVisible();
});

test("lyric navigation, all font and tempo choices, timed turns, and import from settings", async ({
  page,
}) => {
  await enter(page, { lyrics: lines.join("\n") });
  const cue = page.getByTestId("audition-current-line");
  await expect(button(page, "Forrige")).toBeDisabled();
  await button(page, "Neste").click();
  await expect(cue).toHaveText(lines[1]);
  await button(page, "Forrige").click();
  await expect(cue).toHaveText(lines[0]);
  await button(page, "Sangtekst").click();
  await button(page, "Vis oppgave").click();
  await button(page, "Lukk").click();
  await expect(page.getByTestId("audition-current-brief")).toHaveText(
    "Spill fire takter i D."
  );
  await button(page, "Oppgave").click();
  await button(page, "Vis sangtekst").click();
  await button(page, "Linje 4: Siste linje").click();
  await expect(cue).toHaveText(lines[3]);
  await expect(button(page, "Neste")).toBeDisabled();
  await button(page, "Sangtekst").click();
  await button(page, "Linje 1: Første linje").click();
  const fonts = [];
  for (const choice of ["Liten", "Middels", "Stor"]) {
    await button(page, "Tekst og tempo").click();
    await button(page, choice).click();
    await button(page, "Lukk").click();
    fonts.push(
      await cue.evaluate((el) => parseFloat(getComputedStyle(el).fontSize))
    );
  }
  expect(fonts[0]).toBeLessThan(fonts[1]);
  expect(fonts[1]).toBeLessThan(fonts[2]);
  await open(page);
  await button(page, "Start opptak").click();
  for (const [i, delay] of [3, 5, 8].entries()) {
    await button(page, "Tekst og tempo").click();
    await button(page, delay + " sek").click();
    await button(page, "Lukk").click();
    await expect(cue).toHaveText(lines[i]);
    await expect(cue).toHaveText(lines[i + 1], { timeout: (delay + 2) * 1000 });
  }
  await button(page, "Tekst og tempo").click();
  await button(page, "Av").click();
  await button(page, "Lukk").click();
  await button(page, "Stopp og lagre opptak").click();
  await expect(page.getByTestId("audition-summary-1")).toBeVisible();
  await button(page, "Ta opp eller importer en ny take").click();
  await button(page, "Tekst og tempo").click();

  const choose = page.waitForEvent("filechooser");
  await button(page, "Importer opptak").click();
  await (await choose).setFiles(testSound);
  await expect(page.getByTestId("audition-summary-2")).toContainText(
    "metronome-click.wav"
  );
});

for (const permission of ["camera", "microphone"] as const) {
  test(`denied ${permission} leaves the library, picker and retry available`, async ({
    page,
    context,
    baseURL,
  }) => {
    await context.grantPermissions(
      permission === "camera" ? ["microphone"] : ["camera"],
      { origin: baseURL! }
    );
    await enter(page);
    await button(page, "Åpne kamera").click();
    await expect(
      page.getByRole("alert").filter({ hasText: /tilgang.{0,25}kamera/i })
    ).toBeVisible();
    await expect(button(page, "Bytt kamera")).toBeDisabled();
    await expect(button(page, "Start opptak")).toHaveCount(0);
    if (permission === "camera") {
      const choose = page.waitForEvent("filechooser");
      await button(page, "Importer opptak").click();
      await (await choose).setFiles(testSound);
      await expect(page.getByTestId("audition-summary-1")).toContainText(
        "metronome-click.wav"
      );
    } else {
      await context.grantPermissions(["camera", "microphone"], {
        origin: baseURL!,
      });
      await open(page);
      await expect(
        page.getByRole("alert").filter({ hasText: "Gi tilgang" })
      ).toHaveCount(0);
      const cdp = await context.newCDPSession(page);
      const { targetInfo } = await cdp.send("Target.getTargetInfo");
      await cdp.send("Browser.setPermission", {
        browserContextId: targetInfo.browserContextId,
        origin: baseURL!,
        permission: { name: "microphone" },
        setting: "denied",
      });
      await cdp.detach();
      await expect(button(page, "Åpne kamera")).toBeVisible();
      await expect(
        page.locator('video[aria-label="Forhåndsvisning fra kamera"]')
      ).toHaveCount(0);
      await button(page, "Til opptak").click();
      await expect(
        page.getByRole("heading", { name: "Mine private opptak" })
      ).toBeVisible();
    }
  });
}

test("voice switch follows real microphone phrases only during recording and yields to the producer brief", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const acquire = navigator.mediaDevices.getUserMedia.bind(
      navigator.mediaDevices
    );
    navigator.mediaDevices.getUserMedia = async (constraints) => {
      const stream = await acquire(constraints);
      const ctx = new AudioContext(),
        tone = ctx.createOscillator(),
        gain = ctx.createGain(),
        dest = ctx.createMediaStreamDestination();
      tone.frequency.value = 210;
      gain.gain.value = 0;
      tone.connect(gain);
      gain.connect(dest);
      tone.start();
      await ctx.resume();
      for (const audio of stream.getAudioTracks()) {
        stream.removeTrack(audio);
        audio.stop();
      }
      stream.addTrack(dest.stream.getAudioTracks()[0]);
      window.addEventListener("audition-test-gain", (event) => {
        gain.gain.value = (event as CustomEvent<number>).detail;
      });
      return stream;
    };
  });
  const signal = async (level: number) =>
    page.evaluate(
      (n) =>
        dispatchEvent(new CustomEvent("audition-test-gain", { detail: n })),
      level
    );
  const meter = page.getByTestId("audition-meter-status"),
    cue = page.getByTestId("audition-current-line");
  await enter(page, { lyrics: lines.join("\n") });
  const follow = page.getByRole("switch", { name: "Følg stemmen" });
  await expect(follow).toBeDisabled();
  await open(page);
  await follow.check();
  await signal(1);
  await expect(meter).toHaveText("Nivået klipper");
  await signal(0);
  await expect(meter).toHaveText("Ingen lyd inn");
  await expect(cue).toHaveText(lines[0]);
  await button(page, "Start opptak").click();
  await signal(1);
  await expect(meter).toHaveText("Nivået klipper");
  await signal(0);
  await expect(cue).toHaveText(lines[1]);
  await follow.uncheck();
  await signal(1);
  await expect(meter).toHaveText("Nivået klipper");
  await signal(0);
  await expect(meter).toHaveText("Ingen lyd inn");
  await expect(cue).toHaveText(lines[1]);
  await follow.check();
  await signal(1);
  await expect(meter).toHaveText("Nivået klipper");
  await signal(0);
  await expect(cue).toHaveText(lines[2]);
  await button(page, "Sangtekst").click();
  await button(page, "Vis oppgave").click();
  await button(page, "Lukk").click();
  await expect(follow).toHaveCount(0);
  await button(page, "Oppgave").click();
  await button(page, "Vis sangtekst").click();
  await button(page, "Lukk").click();
  await expect(follow).not.toBeChecked();
  await expect(cue).toHaveText(lines[2]);
  await button(page, "Stopp og lagre opptak").click();
  await expect(page.getByTestId("audition-summary-1")).toBeVisible();
});

test("holding the open-camera button through automatic camera warmup never starts a recording", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const query = navigator.permissions.query.bind(navigator.permissions);
    const release = new Promise<void>((resolve) =>
      window.addEventListener("audition-enable-camera", () => resolve(), {
        once: true,
      })
    );
    navigator.permissions.query = async (descriptor) => {
      if ((descriptor.name as string) === "camera") await release;
      return query(descriptor);
    };
    const startRecording = MediaRecorder.prototype.start;
    MediaRecorder.prototype.start = function (...args) {
      document.body.dataset.captureStarted = "yes";
      return startRecording.apply(this, args);
    };
  });
  await enter(page, { direct: true });
  const target = button(page, "Åpne kamera");
  const box = await target.boundingBox();
  expect(box).toBeTruthy();
  await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2);
  await page.mouse.down();
  await page.evaluate(() => dispatchEvent(new Event("audition-enable-camera")));
  await expect(button(page, "Start opptak")).toBeVisible();
  await page.mouse.up();
  await expect(button(page, "Start opptak")).toBeVisible();
  await expect(page.locator("body")).not.toHaveAttribute(
    "data-capture-started",
    "yes"
  );
  await button(page, "Start opptak").focus();
  await page.keyboard.press("Space");
  await expect(button(page, "Stopp og lagre opptak")).toBeFocused();
  await page.keyboard.press("Space");
  await expect(button(page, "Stopp og lagre opptak")).toHaveCount(0);
});

test("a single camera disables flip and a video-only request explains unsupported imports", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const enumerate = navigator.mediaDevices.enumerateDevices.bind(
      navigator.mediaDevices
    );
    navigator.mediaDevices.enumerateDevices = async () => {
      const devices = await enumerate();
      const camera = devices.find((device) => device.kind === "videoinput");
      return devices.filter(
        (device) => device.kind !== "videoinput" || device === camera
      );
    };
  });
  await enter(page, { takes: 1 });
  const choose = page.waitForEvent("filechooser");
  await button(page, "Importer opptak").click();
  const dialog = await choose;
  expect(await dialog.element().getAttribute("accept")).toBe("video/*");
  await dialog.setFiles(testSound);
  await expect(
    page
      .getByRole("alert")
      .filter({ hasText: "Denne auditionen ber om én video" })
  ).toBeVisible();
  await open(page);
  await expect(button(page, "Bytt kamera")).toBeDisabled();
  await expect(button(page, "Start opptak")).toBeEnabled();
  await button(page, "Tilbake til audition").click();
  await expect(page.getByTestId("audition-brief")).toBeVisible();
});
