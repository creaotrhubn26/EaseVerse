import test from "node:test";
import assert from "node:assert/strict";
import { createInputMeter } from "../lib/audition-input-level";
import { openAuditionVoiceSource } from "../lib/audition-voice-source.native";
import { pollVoiceLevels } from "../lib/audition-voice-phrases";

test("a live meter works before recording and warns only on sustained signal conditions", () => {
  const measure = createInputMeter();
  const read = (db: number, peakDb: number, t: number) =>
    measure({ db, peakDb }, t);
  for (let t = 0; t < 1360; t += 85)
    assert.equal(read(-50, -46, t).status, "live");
  assert.equal(read(-50, -46, 1450).status, "quiet");
  for (let t = 1500; t < 3700; t += 85) read(-100, -100, t);
  assert.equal(read(-100, -100, 3780).status, "silent");
  assert.deepEqual(read(-18, -6, 3865), {
    db: -18,
    level: 0.9,
    clipping: false,
    status: "live",
  });
});

test("a single transient, missing peaks and stale data cannot raise a clipping alert", () => {
  const meter = createInputMeter();
  const hot = { db: -9, peakDb: -0.5 };
  assert.equal(meter(hot, 0).clipping, false);
  assert.equal(meter({ db: -8, peakDb: -1.5 }, 85).clipping, false);
  for (let t = 170; t <= 510; t += 85)
    assert.equal(meter(hot, t).clipping, false);
  assert.equal(meter(hot, 595).clipping, true);
  assert.equal(meter({ db: -22, peakDb: -13 }, 680).clipping, true);
  assert.equal(meter(null, 765).clipping, false);
  for (let t = 800; t <= 1800; t += 85)
    assert.equal(meter({ db: -0.1, peakDb: null }, t).clipping, false);
  meter(hot, 1880);
  assert.equal(meter(hot, 5200).clipping, false);
});

test("missing, suspended or invalid input is never silence, and a genuine input can recover", () => {
  const meter = createInputMeter();
  assert.equal(meter(null, 0).status, "checking");
  assert.equal(meter({ db: NaN, peakDb: -100 }, 500).status, "checking");
  assert.deepEqual(meter(null, 1600), {
    status: "unavailable",
    db: null,
    level: 0,
    clipping: false,
  });
  assert.equal(meter({ db: -12, peakDb: -6 }, 1685).status, "live");
  assert.equal(meter(null, 1770).status, "checking");
});

test("native preview yields only scalars, follows the record hand-off and releases on unmount", async () => {
  const permissions: boolean[] = [];
  let preview = true,
    stops = 0;
  const source = openAuditionVoiceSource({
    enabled: true,
    recording: false,
    allowPreview: () => preview,
    camera: {
      current: {
        async getAuditionInputLevelAsync(allow: boolean) {
          permissions.push(allow);
          return { db: -18, peakDb: -9 };
        },
        async stopAuditionInputMeterAsync() {
          stops++;
        },
      },
    },
  });
  assert.deepEqual(await source?.read(), { db: -18, peakDb: -9 });
  preview = false;
  await source?.read();
  source?.stop();
  assert.deepEqual(permissions, [true, false]);
  assert.equal(stops, 1);
  assert.equal(
    openAuditionVoiceSource({
      enabled: true,
      recording: false,
      camera: { current: {} },
    }),
    null
  );
});

test("one sampling loop updates the meter in preview; only enabled recording can advance lyrics", async () => {
  let stamp = 0,
    db = -15,
    recording = false,
    cues = 0,
    reads = 0,
    count = 0;
  let tick: (() => void) | undefined;
  const end = pollVoiceLevels(
    {
      read: () => {
        reads++;
        return { db, peakDb: db + 3 };
      },
      stop() {},
    },
    () => cues++,
    () => {},
    () => stamp,
    (callback) => {
      tick = callback;
      return 0 as unknown as ReturnType<typeof setTimeout>;
    },
    () => count++,
    () => recording
  );
  await Promise.resolve();
  const advance = async (level: number, polls: number) => {
    db = level;
    for (let i = 0; i < polls; i++) {
      stamp += 85;
      tick!();
      await Promise.resolve();
    }
  };
  await advance(-15, 10);
  await advance(-80, 12);
  assert.equal(cues, 0);
  recording = true;
  await advance(-15, 10);
  await advance(-80, 12);
  assert.equal(cues, 1);
  assert.equal(count, reads);
  end();
});
