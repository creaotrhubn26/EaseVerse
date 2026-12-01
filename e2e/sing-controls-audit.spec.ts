import { expect, test, type Page } from "@playwright/test";
import { mockStudioAccess, skipStudioIntro } from "./helpers/launch";

const song = {
  id: "sing-kontroll",
  title: "Nordlys",
  lyrics: "[Vers]\nØv nå\nHør sjøen\n[Refreng]\nVi går hjem",
  bpm: 120,
  genre: "pop",
  sections: [],
  createdAt: 1,
  updatedAt: 1,
};
const button = (p: Page, name: string) =>
  p.getByRole("button", { name, exact: true });

type SingProbe = {
  starts: number;
  streams: MediaStream[];
  speechStarts: number;
  failAudio: boolean;
  say: (text: string) => void;
};
declare global {
  interface Window {
    singProbe: SingProbe;
  }
}

test.beforeEach(async ({ page }) => {
  await page.route("**/api/**", (route) =>
    route.fulfill({ status: 404, json: {} })
  );
  await mockStudioAccess(page);
  await page.addInitScript((song) => {
    Object.assign(window, { __E2E_API_BASE__: location.origin });
    if (!localStorage.getItem("@lyricflow_songs")) {
      localStorage.setItem("@lyricflow_songs", JSON.stringify([song]));
      localStorage.setItem(
        "@lyricflow_settings",
        JSON.stringify({
          countIn: 0,
          liveMode: "stability",
          cloudAnalysisEnabled: false,
        })
      );
    }
    const qa: SingProbe = {
      starts: 0,
      streams: [],
      speechStarts: 0,
      failAudio: false,
      say() {},
    };
    window.singProbe = qa;
    const getInput = navigator.mediaDevices.getUserMedia.bind(
      navigator.mediaDevices
    );
    navigator.mediaDevices.getUserMedia = async (...parameters) => {
      const stream = await getInput(...parameters);
      qa.streams.push(stream);
      return stream;
    };
    const recorderStart = MediaRecorder.prototype.start;
    MediaRecorder.prototype.start = function (...args) {
      if (qa.failAudio)
        throw new DOMException(
          "Test device became unavailable",
          "NotReadableError"
        );
      qa.starts++;
      return recorderStart.apply(this, args);
    };
    class TestSpeech extends EventTarget {
      onresult?: (e: Event) => void;
      onend?: (e: Event) => void;
      start() {
        qa.speechStarts++;
        qa.say = (text: string) => {
          const event = Object.assign(new Event("result"), {
            resultIndex: 0,
            results: [
              Object.assign([{ transcript: text, confidence: 1 }], {
                isFinal: true,
              }),
            ],
          });
          this.onresult?.(event);
          this.dispatchEvent(event);
        };
      }
      stop() {
        setTimeout(() => {
          const event = new Event("end");
          this.onend?.(event);
          this.dispatchEvent(event);
        }, 30);
      }
      abort() {
        this.stop();
      }
    }
    Object.assign(window, {
      SpeechRecognition: TestSpeech,
      webkitSpeechRecognition: TestSpeech,
    });
  }, song);
  await page.goto("/");
  await skipStudioIntro(page);
  await expect(
    page.getByRole("heading", { name: song.title, exact: true })
  ).toBeVisible();
});

test("cancel a count-in and leave another without opening the microphone offscreen", async ({
  page,
}) => {
  const starts = () => page.evaluate(() => window.singProbe.starts);
  await button(page, "4 slag").click();
  await button(page, "Ta opp").click();
  await button(page, "Avbryt inntelling").click();
  await expect(button(page, "Ta opp")).toBeEnabled();
  await button(page, "Ta opp").click();
  await expect(button(page, "Avbryt inntelling")).toBeVisible();
  await page.evaluate(() => {
    Object.defineProperties(document, {
      hidden: { configurable: true, get: () => true },
      visibilityState: { configurable: true, get: () => "hidden" },
    });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await page.waitForTimeout(2250);
  expect(await starts()).toBe(0);
  await page.evaluate(() => {
    Reflect.deleteProperty(document, "hidden");
    Reflect.deleteProperty(document, "visibilityState");
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await button(page, "Ta opp").click();
  await expect(button(page, "Avbryt inntelling")).toBeVisible();
  await page.getByRole("tab", { name: "Lyrics tab" }).click();
  await expect(page.getByRole("tab", { name: "Lyrics tab" })).toHaveAttribute(
    "aria-selected",
    "true"
  );
  // Let all four real metronome beats elapse before re-entering Sing.
  await page.waitForTimeout(2250);
  expect(await starts()).toBe(0);
  await page.getByRole("tab", { name: "Sing tab" }).click();
  await expect(button(page, "Stopp")).toHaveCount(0);
  await expect(button(page, "Sett opptak på pause")).toBeDisabled();
  await button(page, "2 slag").click();
  await button(page, "Ta opp").click();
  await expect.poll(starts).toBe(1);
  await expect(button(page, "Stopp")).toBeEnabled();
  await button(page, "Stopp").click();
  await expect(
    page.getByText("Record at least 3 seconds to save a take.")
  ).toBeVisible();
});

test("lyric following skips section names, preserves Norwegian words and stops following during a pause", async ({
  page,
}) => {
  await button(page, "Ta opp").click();
  await expect
    .poll(() => page.evaluate(() => window.singProbe.speechStarts))
    .toBe(1);
  await expect
    .poll(() =>
      page.evaluate(
        () => window.singProbe.streams.filter((stream) => stream.active).length
      )
    )
    .toBe(1);
  await page.evaluate(() => window.singProbe.say("øv nå"));
  await expect(page.getByText("Linje 2 av 3", { exact: true })).toBeVisible();
  await page.evaluate(() => window.singProbe.say("øv nå hør sjøen"));
  await expect(page.getByText("Linje 3 av 3", { exact: true })).toBeVisible();
  await button(page, "Sett opptak på pause").click();
  await expect(button(page, "Forrige linje")).toBeEnabled();
  await button(page, "Forrige linje").click();
  await expect(page.getByText("Linje 2 av 3", { exact: true })).toBeVisible();
  await page.waitForTimeout(350);
  expect(await page.evaluate(() => window.singProbe.speechStarts)).toBe(1);
  await button(page, "Fortsett opptak").click();
  await expect
    .poll(() => page.evaluate(() => window.singProbe.speechStarts))
    .toBe(2);
  await page.evaluate(() => window.singProbe.say("vi går hjem"));
  await expect(page.getByText("Linje 3 av 3", { exact: true })).toBeVisible();
  await expect(page.getByText("0:03", { exact: true })).toBeVisible({
    timeout: 10000,
  });
  await button(page, "Stopp").click();
  await expect(
    page.getByRole("heading", { name: "Session Review", exact: true })
  ).toBeVisible();
  const transcript = await page.evaluate(
    () => JSON.parse(localStorage.getItem("@lyricflow_sessions")!)[0].transcript
  );
  expect(transcript).toBe("øv nå hør sjøen vi går hjem");
});

test("a failed audio recorder stays stopped and can be retried", async ({
  page,
}) => {
  await page.evaluate(() => {
    window.singProbe.failAudio = true;
  });
  await button(page, "Ta opp").click();
  await expect(page.getByTestId("sing-recording-status")).toContainText(
    "Mikrofonfeil"
  );
  await expect(button(page, "Stopp")).toHaveCount(0);
  await expect(button(page, "Sett opptak på pause")).toBeDisabled();
  expect(await page.evaluate(() => window.singProbe.speechStarts)).toBe(0);
  expect(
    await page.evaluate(() =>
      window.singProbe.streams.filter((stream) => stream.active)
    )
  ).toHaveLength(0);
  await page.evaluate(() => {
    window.singProbe.failAudio = false;
  });
  await button(page, "Ta opp").click();
  await expect(button(page, "Stopp")).toBeEnabled();
  await expect(page.getByTestId("sing-recording-status")).toContainText(
    "Tar opp"
  );
  expect(await page.evaluate(() => window.singProbe.starts)).toBe(1);
});

test("restarting discards the previous markers and Practice receives only the new recording", async ({
  page,
}) => {
  await button(page, "Ta opp").click();
  await expect(button(page, "Bytt låt")).toBeDisabled();
  await expect(button(page, "Rediger sangtekst")).toBeDisabled();
  await expect(button(page, "4 slag")).toBeDisabled();
  await expect(page.getByRole("switch", { name: "Metronom" })).toBeDisabled();
  await button(page, "Legg til markør").click();
  await expect(page.getByText("Markør · 1")).toBeVisible();
  await button(page, "Sett opptak på pause").click();
  await expect(button(page, "Legg til markør")).toBeDisabled();
  await button(page, "Start opptaket på nytt").click();
  await expect.poll(() => page.evaluate(() => window.singProbe.starts)).toBe(2);
  await expect(page.getByText("Markør · 1")).toHaveCount(0);
  await expect(page.getByText("0:03", { exact: true })).toBeVisible({
    timeout: 10000,
  });
  await button(page, "Øv på denne delen").click();
  await expect(
    page.getByRole("heading", { name: "Practice Loop", exact: true })
  ).toBeVisible();
  const sessions = await page.evaluate(() =>
    JSON.parse(localStorage.getItem("@lyricflow_sessions")!)
  );
  expect(sessions).toHaveLength(1);
  expect(sessions[0]).toMatchObject({
    songId: song.id,
    lyrics: song.lyrics,
    markers: [],
  });
});

test("inline song editing can cancel, insert a looked-up word and save changes", async ({
  page,
}) => {
  await page.route("https://api.datamuse.com/words?**", (route) =>
    route.fulfill({
      json: ["kveld", "fjell", "selv", "likevel"].map((word) => ({ word })),
    })
  );
  const edit = button(page, "Rediger sangtekst");
  await edit.click();
  const editor = page.getByRole("textbox", { name: "Lyrics editor" });
  await editor.fill("Skal ikke lagres");
  await button(page, "Cancel").click();
  await edit.click();
  await expect(editor).toHaveValue(song.lyrics);
  await editor.fill("[Vers]\nEn rolig");
  await button(page, "Find rhymes or synonyms").click();
  await expect(page.getByRole("textbox", { name: "Lookup word" })).toHaveValue(
    "rolig"
  );
  await page.getByRole("tab", { name: "Synonyms", exact: true }).click();
  await button(page, "Insert kveld").click();
  await expect(editor).toHaveValue("[Vers]\nEn rolig kveld");
  await button(page, "Speak to add lyrics").click();
  await expect(button(page, "Add captured text to lyrics")).toBeDisabled();
  await expect
    .poll(() => page.evaluate(() => window.singProbe.speechStarts))
    .toBeGreaterThan(0);
  await page.evaluate(() => window.singProbe.say("med deg"));
  await button(page, "Add captured text to lyrics").click();
  await expect(editor).toHaveValue("[Vers]\nEn rolig kveld\nmed deg");
  await button(page, "Save lyrics").click();
  await expect(page.getByLabel("med deg", { exact: true })).toBeVisible();
  await expect
    .poll(() =>
      page.evaluate(
        () => JSON.parse(localStorage.getItem("@lyricflow_songs")!)[0].lyrics
      )
    )
    .toBe("[Vers]\nEn rolig kveld\nmed deg");
});

test("the producer's backing track plays, pauses and seeks from the song booth", async ({
  page,
}) => {
  await page.route("**/api/booth?**", (route) =>
    route.fulfill({
      json: {
        projectId: "qa-project",
        trackId: song.id,
        project: { id: "qa-project", name: "Nordlys Studio" },
        lyrics: song,
        takes: [
          {
            id: "vokal",
            filename: "Vokal.wav",
            audioUrl: "/fixtures/vokal.wav",
            producerNote: "",
            regions: [],
            consensus: { agree: 0, disagree: 0 },
            status: "done",
            uploadedAt: "2026-10-22T09:40:00Z",
            durationSec: 20,
          },
        ],
        referenceTrack: {
          name: "Produsentens instrumental",
          url: "/fixtures/instrumental.wav",
          durationSec: 20,
        },
        recordingRequests: [],
      },
    })
  );
  const sampleRate = 8000,
    frames = 20 * sampleRate;
  await page.route("**/fixtures/*.wav", (route) => {
    const frequency = route.request().url().endsWith("/vokal.wav") ? 330 : 220;
    const pcm = Buffer.alloc(44 + frames * 2);
    pcm.write("RIFF");
    pcm.writeUInt32LE(pcm.length - 8, 4);
    pcm.write("WAVEfmt ", 8);
    pcm.writeUInt32LE(16, 16);
    pcm.writeUInt16LE(1, 20);
    pcm.writeUInt16LE(1, 22);
    pcm.writeUInt32LE(sampleRate, 24);
    pcm.writeUInt32LE(sampleRate * 2, 28);
    pcm.writeUInt16LE(2, 32);
    pcm.writeUInt16LE(16, 34);
    pcm.write("data", 36);
    pcm.writeUInt32LE(frames * 2, 40);
    for (let i = 0; i < frames; i++)
      pcm.writeInt16LE(
        Math.round(1200 * Math.sin((2 * Math.PI * frequency * i) / sampleRate)),
        44 + 2 * i
      );
    const requested = /bytes=(\d+)-(\d*)/.exec(
      route.request().headers().range || ""
    );
    const headers = { "Accept-Ranges": "bytes" };
    if (!requested)
      return route.fulfill({ contentType: "audio/wav", headers, body: pcm });
    const start = Number(requested[1]),
      end = requested[2]
        ? Math.min(Number(requested[2]), pcm.length - 1)
        : pcm.length - 1;
    return route.fulfill({
      status: 206,
      contentType: "audio/wav",
      headers: {
        ...headers,
        "Content-Range": "bytes " + start + "-" + end + "/" + pcm.length,
      },
      body: pcm.subarray(start, end + 1),
    });
  });
  await page.addInitScript(() => {
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () {
      Object.assign(window, { singPlaying: this });
      return play.call(this);
    };
  });
  await page.goto("/booth/" + song.id + "?projectId=qa-project&takeId=vokal");
  await button(page, "Reference mix").click();
  await expect(page.getByTestId("booth-session-recording")).toHaveText(
    "Produsentens instrumental"
  );
  await button(page, "Play").click();
  const media = () =>
    page.evaluate(() => {
      const element = (window as Window & { singPlaying?: HTMLMediaElement })
        .singPlaying;
      return {
        src: element?.currentSrc,
        position: element?.currentTime ?? 0,
        paused: element?.paused,
      };
    });
  await expect
    .poll(async () => (await media()).src)
    .toContain("/fixtures/instrumental.wav");
  await expect.poll(async () => (await media()).position).toBeGreaterThan(0.2);
  await button(page, "Pause").click();
  await expect.poll(async () => (await media()).paused).toBe(true);
  await button(page, "Forward ten seconds").click();
  await expect
    .poll(async () => (await media()).position)
    .toBeGreaterThanOrEqual(10);
  await button(page, "Back ten seconds").click();
  await expect.poll(async () => (await media()).position).toBeLessThan(1);
  await button(page, "Vocal take").click();
  await expect(page.getByTestId("booth-session-recording")).toHaveText(
    "Vokal.wav"
  );
  await button(page, "Play").click();
  await expect
    .poll(async () => (await media()).src)
    .toContain("/fixtures/vokal.wav");
});
