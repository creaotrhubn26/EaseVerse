export const MAX_AUDITION_BYTES = 128 * 1024 * 1024;

const extensionTypes: Record<string, string> = {
  mov: "video/quicktime",
  mp4: "video/mp4",
  m4v: "video/x-m4v",
  webm: "video/webm",
  mpg: "video/mpeg",
  mpeg: "video/mpeg",
  m4a: "audio/mp4",
  aac: "audio/aac",
  wav: "audio/wav",
  mp3: "audio/mpeg",
  flac: "audio/flac",
  aif: "audio/aiff",
  aiff: "audio/aiff",
  ogg: "audio/ogg",
  oga: "audio/ogg",
  opus: "audio/ogg",
};
const acceptedTypes = new Set([
  ...Object.values(extensionTypes),
  "audio/webm",
  "audio/x-wav",
  "audio/wave",
  "audio/vnd.wave",
  "audio/x-aiff",
  "audio/x-flac",
  "audio/x-m4a",
]);

export type AuditionTakeInfo = { durationSec?: number; thumbnailUri?: string };
export type AuditionDraft = AuditionTakeInfo & {
  takeNumber?: number;
  id: string;
  filename: string;
  contentType: string;
  sizeBytes: number;
  createdAt: number;
};
export type DraftSource = {
  filename: string;
  contentType: string;
  durationSec?: number;
  uri?: string;
  blob?: Blob;
};
export type PendingAudition = {
  round: string;
  clientRequestId: string;
  draftIds: string[];
  uploaded: Record<string, string>;
  submissionAttempted?: boolean;
  rejectedStatus?: number;
};

export function auditionDraftScope(
  owner: string,
  projectId: string,
  auditionId: string
): string {
  return [owner, projectId, auditionId]
    .map((part) =>
      encodeURIComponent(part).replace(/[.!]/g, (char) =>
        char === "." ? "%2E" : "%21"
      )
    )
    .join("!");
}

export function auditionFileInfo(source: DraftSource) {
  const filename =
    source.filename.split(/[\\/]/).pop()?.trim().slice(-150) || "Opptak";
  const extension = filename.split(".").pop()?.toLowerCase() || "";
  let contentType = source.contentType.split(";")[0].trim().toLowerCase();
  if (contentType === "audio/m4a") contentType = "audio/mp4";
  if (!contentType || contentType === "application/octet-stream")
    contentType = extensionTypes[extension];
  if (!acceptedTypes.has(contentType))
    throw new Error(
      "Velg en lyd- eller videofil i et støttet format, for eksempel MP4, MOV, WebM, WAV eller MP3."
    );
  return { filename, contentType };
}

export function describeDraft(
  id: string,
  source: DraftSource,
  size: number
): AuditionDraft {
  const { filename, contentType } = auditionFileInfo(source);
  if (!Number.isSafeInteger(size) || size <= 0)
    throw new Error("Filen er tom eller kunne ikke leses.");
  if (size > MAX_AUDITION_BYTES)
    throw new Error("Opptaket er større enn 128 MiB. Velg et kortere opptak.");
  const durationSec = source.durationSec;
  return {
    id,
    filename,
    contentType,
    sizeBytes: size,
    createdAt: Date.now(),
    ...(durationSec && Number.isFinite(durationSec) && durationSec > 0
      ? { durationSec }
      : {}),
  };
}

/** Keep take numbers across deletions. Older local drafts receive them once, in recording order. */
export function numberAuditionDrafts(drafts: AuditionDraft[], counter: number) {
  const sorted = [...drafts].sort(
    (a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id)
  );
  let lastNumber = Math.max(0, Number.isSafeInteger(counter) ? counter : 0);
  for (const draft of sorted) {
    if (draft.takeNumber) lastNumber = Math.max(lastNumber, draft.takeNumber);
  }
  const numbered = sorted.map((draft) =>
    draft.takeNumber ? draft : { ...draft, takeNumber: ++lastNumber }
  );
  return { numbered, lastNumber };
}

export function auditionTakeLabel(draft: AuditionDraft) {
  return draft.takeNumber ? `Opptak ${draft.takeNumber}` : draft.filename;
}

export function auditionDurationLabel(seconds?: number) {
  if (!seconds || !Number.isFinite(seconds) || seconds < 0) return null;
  const length = Math.max(1, Math.round(seconds));
  return Math.floor(length / 60) + ":" + String(length % 60).padStart(2, "0");
}

export function auditionDeliveryFilename(draft: AuditionDraft) {
  const camera = /^Kamera\.(mov|mp4|webm)$/i.exec(draft.filename);
  return camera && draft.takeNumber
    ? auditionTakeLabel(draft) + "." + camera[1]
    : draft.filename;
}

export function validateAuditionSelection(
  ids: string[],
  drafts: AuditionDraft[],
  requested: number
) {
  return (
    requested >= 1 &&
    requested <= 5 &&
    ids.length === requested &&
    new Set(ids).size === requested &&
    ids.every((id) => drafts.some((draft) => draft.id === id)) &&
    drafts.some(
      (draft) =>
        ids.includes(draft.id) && draft.contentType.startsWith("video/")
    )
  );
}

export function mayReplaceAuditionAttempt(attempt: PendingAudition) {
  if (
    attempt.rejectedStatus &&
    [400, 409, 413, 415, 422].includes(attempt.rejectedStatus)
  )
    return true;
  if (attempt.submissionAttempted === undefined) {
    // A legacy outbox with a full set of files may already have reached submit.
    return attempt.draftIds.some((id) => !attempt.uploaded[id]);
  }
  return !attempt.submissionAttempted;
}

export async function deliverAudition<T>(
  pending: PendingAudition,
  actions: {
    upload: (id: string) => Promise<string>;
    persist: (state: PendingAudition) => Promise<void>;
    submit: (requestId: string, takeIds: string[]) => Promise<T>;
  }
): Promise<T> {
  let checkpoint = pending;
  await actions.persist(checkpoint);
  for (const id of pending.draftIds) {
    if (checkpoint.uploaded[id]) continue;
    const takeId = await actions.upload(id);
    checkpoint = {
      ...checkpoint,
      uploaded: { ...checkpoint.uploaded, [id]: takeId },
    };
    await actions.persist(checkpoint);
  }
  checkpoint = {
    ...checkpoint,
    submissionAttempted: true,
    rejectedStatus: undefined,
  };
  await actions.persist(checkpoint);
  return actions.submit(
    checkpoint.clientRequestId,
    pending.draftIds.map((id) => checkpoint.uploaded[id])
  );
}
