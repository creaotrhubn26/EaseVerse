/** Levels are dBFS from the camera microphone. No PCM leaves the local analyser. */
export type AuditionLevelSample = { db: number; peakDb: number | null };
export type AuditionInputLevel = {
  status: "idle" | "checking" | "live" | "quiet" | "silent" | "unavailable";
  db: number | null;
  level: number;
  clipping: boolean;
};

export function emptyInputLevel(
  status: "idle" | "checking" | "unavailable"
): AuditionInputLevel {
  return { status, db: null, level: 0, clipping: false };
}

/** Warnings require consecutive observations. A suspended timer, denied
 * route or missing sample must never become a silence/clipping warning. */
export function createInputMeter() {
  let previous: number | undefined;
  let lowSince: number | undefined;
  let silentSince: number | undefined;
  let hotSince: number | undefined;
  let holdUntil = -1;
  let missingSince: number | undefined;
  return (
    sample: AuditionLevelSample | null,
    now: number
  ): AuditionInputLevel => {
    if (previous !== undefined && (now < previous || now - previous > 450)) {
      lowSince = silentSince = hotSince = undefined;
      holdUntil = -1;
    }
    previous = now;
    if (!sample || !Number.isFinite(sample.db)) {
      lowSince = silentSince = hotSince = undefined;
      holdUntil = -1;
      missingSince ??= now;
      return emptyInputLevel(
        now - missingSince >= 1500 ? "unavailable" : "checking"
      );
    }
    missingSince = undefined;
    const db = Math.min(0, Math.max(-100, sample.db));
    const peak =
      sample.peakDb !== null && Number.isFinite(sample.peakDb)
        ? Math.max(db, Math.min(0, sample.peakDb))
        : null;
    const displayDb = peak ?? db;
    lowSince = db <= -46 && displayDb <= -34 ? lowSince ?? now : undefined;
    silentSince = displayDb <= -76 ? silentSince ?? now : undefined;
    hotSince = peak !== null && peak >= -1 ? hotSince ?? now : undefined;
    if (hotSince !== undefined && now - hotSince >= 380) holdUntil = now + 500;
    const status =
      silentSince !== undefined && now - silentSince >= 2200
        ? "silent"
        : lowSince !== undefined && now - lowSince >= 1400
        ? "quiet"
        : "live";
    return {
      status,
      db,
      level: Math.max(0, (displayDb + 60) / 60),
      clipping: now < holdUntil,
    };
  };
}
