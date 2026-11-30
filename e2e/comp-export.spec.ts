import { expect, test } from "@playwright/test";
import { readFile } from "node:fs/promises";

function testWav(amplitude: number): Buffer {
  const rate = 16000;
  const samples = rate * 4;
  const bytes = Buffer.alloc(44 + samples * 2);
  bytes.write("RIFF"); bytes.writeUInt32LE(bytes.length - 8, 4);
  bytes.write("WAVEfmt ", 8); bytes.writeUInt32LE(16, 16);
  bytes.writeUInt16LE(1, 20); bytes.writeUInt16LE(1, 22);
  bytes.writeUInt32LE(rate, 24); bytes.writeUInt32LE(rate * 2, 28);
  bytes.writeUInt16LE(2, 32); bytes.writeUInt16LE(16, 34);
  bytes.write("data", 36); bytes.writeUInt32LE(samples * 2, 40);
  for (let sample = 0; sample < samples; sample++) bytes.writeInt16LE(amplitude, 44 + sample * 2);
  return bytes;
}

test("comp exports both artists in order and reports unavailable or short audio without downloading", async ({ page }) => {
  const ids = ["11111111-1111-4111-a111-111111111111", "22222222-2222-4222-a222-222222222222"];
  const takes = ids.map((id, index) => ({
    id, filename: `Artist ${index + 1}.wav`, durationSec: 4, storageUrl: `/api/takes/${id}/audio`,
  }));
  const segments = [
    { takeId: ids[0], startSec: 0, endSec: 1.25 },
    { takeId: ids[1], startSec: 1.5, endSec: 3.25 },
  ];
  const media = [testWav(8192), testWav(-8192)];
  let available = takes;
  let refusePlayback = false;
  const credentialsSentToMedia: string[] = [];
  await page.route("https://comp-media.example.test/**", route => {
    const request = route.request();
    if (request.headers().authorization || request.headers()["x-api-key"]) credentialsSentToMedia.push(request.url());
    const index = Number(new URL(request.url()).pathname.slice(1));
    return route.fulfill({ contentType: "audio/wav", headers: { "access-control-allow-origin": "*" }, body: media[index] });
  });
  await page.route("**/api/**", route => {
    const url = new URL(route.request().url());
    if (url.pathname === "/api/auth/session") return route.fulfill({ json: { authenticated: true, user: { id: "artist-1", name: "Artist 1", email: "artist-1@example.test" } } });
    if (url.pathname === "/api/users/me") return route.fulfill({ json: { userId: "artist-1", status: "approved", studioAccess: { canProduce: false, projectIds: ["studio"] } } });
    if (url.pathname === "/api/takes/comps") return route.fulfill({ json: {
      comp: { id: "duet", name: "Duet", projectId: "studio", externalTrackId: "song" }, segments, takes: available,
    } });
    if (url.pathname === "/api/takes/sections") return route.fulfill({ json: { sections: [] } });
    if (url.pathname === "/api/takes/rank") return route.fulfill({ json: { ranked: [], suggestion: null } });
    const index = ids.findIndex(id => url.pathname === `/api/takes/${id}/audio`);
    if (index >= 0 && url.searchParams.get("format") === "json") {
      if (refusePlayback && index === 1) return route.fulfill({ status: 403, json: { error: "Unavailable" } });
      return route.fulfill({ json: { url: `https://comp-media.example.test/${index}` } });
    }
    return route.fulfill({ status: 404, json: {} });
  });

  await page.goto("/comp/duet");
  const exportWav = page.getByRole("button", { name: "Export comp as WAV" });
  const downloads: string[] = [];
  page.on("download", file => downloads.push(file.suggestedFilename()));
  const [download] = await Promise.all([page.waitForEvent("download"), exportWav.click()]);
  const file = await readFile((await download.path())!);
  expect(file.toString("ascii", 8, 12)).toBe("WAVE");
  const rate = file.readUInt32LE(24);
  const bytesPerFrame = file.readUInt16LE(32);
  expect(file.readUInt32LE(40) / rate / bytesPerFrame).toBe(3);
  expect(file.readInt16LE(44 + Math.floor(rate * 0.5) * bytesPerFrame)).toBeGreaterThan(4000);
  expect(file.readInt16LE(44 + Math.floor(rate * 2) * bytesPerFrame)).toBeLessThan(-4000);

  available = [takes[0]];
  await exportWav.click();
  await expect(page.getByRole("alert")).toContainText("Audio for segment 2 is unavailable");
  available = takes;
  refusePlayback = true;
  await exportWav.click();
  await expect(page.getByRole("alert")).toContainText("Could not load audio for segment 2");
  refusePlayback = false;
  segments[1].endSec = 5;
  await page.reload();
  await exportWav.click();
  await expect(page.getByRole("alert")).toContainText("Segment 2 does not fit its source audio");
  expect(downloads).toEqual(["Duet-comp.wav"]);
  expect(credentialsSentToMedia).toEqual([]);
});
