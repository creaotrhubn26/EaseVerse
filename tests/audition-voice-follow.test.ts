import test from "node:test";
import assert from "node:assert/strict";
import {
  makePhraseFollower,
  pollVoiceLevels,
} from "../lib/audition-voice-phrases";
import { openAuditionVoiceSource } from "../lib/audition-voice-source.native";

function sequence(segments: [number, number][]) {
  const detector = makePhraseFollower();
  let t = 0;
  const ends: number[] = [];
  for (const [db, duration] of segments)
    for (let i = 0; i < duration; i += 80) {
      if (detector(db, t)) ends.push(t);
      t += 80;
    }
  return ends;
}
test("two sung phrases with a long held vowel, vibrato and short syllable gaps advance exactly twice", () => {
  assert.equal(
    sequence([
      [-62, 500],
      [-24, 720],
      [-28, 800],
      [-65, 320],
      [-29, 640],
      [-65, 1120],
      [-38, 1200],
      [-64, 1600],
    ]).length,
    2
  );
});
test("leading silence, short bumps and sustained background never keep turning pages", () => {
  assert.deepEqual(
    sequence([
      [-75, 1600],
      [-19, 160],
      [-75, 1600],
      [-20, 80],
      [-75, 1700],
    ]),
    []
  );
  assert.deepEqual(sequence([[-39, 4000]]), []);
  assert.equal(
    sequence([
      [-39, 640],
      [-18, 1000],
      [-39, 1800],
      [-24, 1000],
      [-39, 1200],
    ]).length,
    2
  );
});
test("a suspended recording cannot finish an old phrase after a pause in sampling", () => {
  const f = makePhraseFollower();
  for (let t = 0; t < 1000; t += 80) f(-16, t);
  for (let t = 4000; t < 6000; t += 80) assert.equal(f(-80, t), false);
});
test("old camera builds fall back cleanly, supported cameras use the recording view's meter", async () => {
  assert.equal(
    openAuditionVoiceSource({
      enabled: true,
      recording: true,
      camera: { current: {} },
    }),
    null
  );
  let polls = 0;
  const src = openAuditionVoiceSource({
    enabled: true,
    recording: true,
    camera: {
      current: {
        async getAuditionAudioLevelAsync() {
          polls++;
          return -37;
        },
      },
    },
  });
  assert.equal(await src?.read(), -37);
  src?.stop();
  assert.equal(polls, 1);
});
test("late reads after switching takes cannot advance or revive an old recording", async () => {
  let deliver: ((db: number) => void) | undefined,
    changes = 0,
    stops = 0,
    schedules = 0;
  const end = pollVoiceLevels(
    {
      read: () =>
        new Promise((r) => {
          deliver = r;
        }),
      stop: () => {
        stops++;
      },
    },
    () => changes++,
    () => changes++,
    () => 0,
    () => {
      schedules++;
      return 0 as unknown as ReturnType<typeof setTimeout>;
    }
  );
  end();
  deliver!(-15);
  await Promise.resolve();
  await Promise.resolve();
  assert.deepEqual([stops, changes, schedules], [1, 0, 0]);
});
test("unsupported audio routes report unavailable and recover only after a fresh sample", async () => {
  let stamp = 0,
    index = 0,
    next: (() => void) | undefined;
  const states: string[] = [];
  const samples = [null, null, -22, null];
  const stop = pollVoiceLevels(
    { read: () => samples[index++], stop() {} },
    () => assert.fail(),
    (v) => states.push(v),
    () => stamp,
    (cb) => {
      next = cb;
      return 0 as unknown as ReturnType<typeof setTimeout>;
    }
  );
  await Promise.resolve();
  stamp = 1700;
  next!();
  await Promise.resolve();
  stamp = 1800;
  next!();
  await Promise.resolve();
  stop();
  assert.deepEqual(states, ["unavailable", "listening"]);
});
