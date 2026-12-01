import type { AuditionLevelSample } from "./audition-input-level";

/** A sustained voiced phrase followed by a breath-length pause advances one cue.
 * All inputs are transient decibel levels from the camera microphone. */
export function makePhraseFollower() {
  let last = -1,
    voicedMs = 0,
    quietMs = 0,
    active = false;
  let floor = -60;
  let phrasePeak = -100;
  return (level: number, now: number): boolean => {
    const elapsed = now - last;
    if (!Number.isFinite(level) || last < 0 || elapsed <= 0 || elapsed > 480) {
      last = now;
      active = false;
      voicedMs = 0;
      quietMs = 0;
      return false;
    }
    last = now;
    const db = Math.max(-100, Math.min(0, level));
    // Hysteresis holds a sustained soft vowel but does not re-arm from a breath.
    const onset = Math.max(-49, Math.min(-20, floor + 13));
    if (!active && db < onset) {
      floor += (Math.min(db, -32) - floor) * (db < floor ? 0.12 : 0.025);
    }
    // A voice can end above the absolute noise gate in a live room. Track
    // the drop relative to its recent peak as well as the quiet-room floor.
    const threshold = active ? Math.max(onset - 5, phrasePeak - 18) : onset;
    if (db >= threshold) {
      phrasePeak = active ? Math.max(db, phrasePeak - elapsed / 600) : db;
      active = true;
      quietMs = 0;
      voicedMs += Math.min(180, elapsed);
      return false;
    }
    if (!active) return false;
    quietMs += elapsed;
    if (quietMs < 680) return false;
    const complete = voicedMs >= 360;
    if (complete) floor = Math.min(-32, db);
    active = false;
    quietMs = 0;
    voicedMs = 0;
    return complete;
  };
}

export type VoiceStatus = "idle" | "listening" | "unavailable";
export type VoiceLevelSource = {
  read():
    | number
    | AuditionLevelSample
    | null
    | Promise<number | AuditionLevelSample | null>;
  stop(): void;
};
export interface VoiceFollowInput {
  enabled: boolean;
  recording: boolean;
  allowPreview?: () => boolean;
  stream?: MediaStream | null;
  camera?: { current: object | null };
}

/** One in-flight read per session. A late sample from an unmounted camera can
 * neither advance a new take nor change its status. */
export function pollVoiceLevels(
  source: VoiceLevelSource,
  onPhrase: () => void,
  onStatus: (status: VoiceStatus) => void,
  now = () => performance.now(),
  schedule = (f: () => void) => setTimeout(f, 85),
  onSample?: (sample: AuditionLevelSample | null, stamp: number) => void,
  followPhrase = () => true
) {
  let stopped = false,
    timer: ReturnType<typeof setTimeout> | undefined;
  let lastStatus: VoiceStatus = "idle",
    lastGood = now(),
    detector = makePhraseFollower(),
    following = false;
  const status = (v: VoiceStatus) => {
    if (v !== lastStatus) {
      lastStatus = v;
      onStatus(v);
    }
  };
  const tick = async () => {
    let value: Awaited<ReturnType<VoiceLevelSource["read"]>>;
    try {
      value = await source.read();
    } catch {
      value = null;
    }
    if (stopped) return;
    const stamp = now();
    const sample =
      typeof value === "number" ? { db: value, peakDb: null } : value;
    const level = sample?.db;
    onSample?.(sample && Number.isFinite(sample.db) ? sample : null, stamp);
    if (typeof level === "number" && Number.isFinite(level)) {
      lastGood = stamp;
      status("listening");
      const shouldFollow = followPhrase();
      if (following && !shouldFollow) detector = makePhraseFollower();
      following = shouldFollow;
      if (following && detector(level, stamp)) onPhrase();
    } else {
      detector = makePhraseFollower();
      if (stamp - lastGood > 1500) status("unavailable");
    }
    if (!stopped)
      timer = schedule(() => {
        void tick();
      });
  };
  void tick();
  return () => {
    stopped = true;
    if (timer !== undefined) clearTimeout(timer);
    source.stop();
  };
}
