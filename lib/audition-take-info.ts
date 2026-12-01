import type { AuditionDraft, AuditionTakeInfo } from "./audition-drafts";
import { cacheAuditionTakeInfo, openAuditionDraft } from "./audition-media";
import { inspectAuditionTake } from "./audition-take-inspect";

// Opening many full video decoders at once can exhaust a phone's decoder pool.
let nextDecode: Promise<unknown> = Promise.resolve();
const pending = new Map<string, Promise<AuditionTakeInfo>>();
export function loadAuditionTakeInfo(
  scope: string,
  draft: AuditionDraft
): Promise<AuditionTakeInfo> {
  const video = draft.contentType.startsWith("video/");
  if (draft.durationSec && (!video || draft.thumbnailUri))
    return Promise.resolve(draft);
  const key = JSON.stringify([scope, draft.id]);
  const active = pending.get(key);
  if (active) return active;
  const read = nextDecode
    .then(async () => {
      const file = await openAuditionDraft(scope, draft);
      try {
        const info = await inspectAuditionTake(
          file.url,
          video,
          draft.durationSec
        );
        if (Object.keys(info).length)
          await cacheAuditionTakeInfo(scope, draft.id, info);
        return info;
      } finally {
        file.release();
      }
    })
    .catch((): AuditionTakeInfo => ({}))
    .finally(() => pending.delete(key));
  pending.set(key, read);
  nextDecode = read;
  return read;
}
