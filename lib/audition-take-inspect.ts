import type { AuditionTakeInfo } from "./audition-drafts";

/** Decode the local file offscreen. No playback or network request is needed. */
export function inspectAuditionTake(
  url: string,
  video: boolean,
  knownDuration?: number
): Promise<AuditionTakeInfo> {
  return new Promise((resolve) => {
    const media = video
      ? document.createElement("video")
      : document.createElement("audio");
    const info: AuditionTakeInfo = {};
    let measuringEnd = false;
    let lookingForFrame = false;
    let finished = false;
    const timeout = setTimeout(finish, 4500);

    function finish() {
      if (finished) return;
      finished = true;
      clearTimeout(timeout);
      if (Number.isFinite(media.duration) && media.duration > 0)
        info.durationSec = media.duration;
      if (
        media instanceof HTMLVideoElement &&
        media.readyState >= 2 &&
        media.videoWidth &&
        media.videoHeight
      ) {
        const scale = Math.min(
          1,
          240 / Math.max(media.videoWidth, media.videoHeight)
        );
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(scale * media.videoWidth));
        canvas.height = Math.max(1, Math.round(scale * media.videoHeight));
        const context = canvas.getContext("2d");
        if (context) {
          try {
            context.drawImage(media, 0, 0, canvas.width, canvas.height);
            info.thumbnailUri = canvas.toDataURL("image/jpeg", 0.68);
          } catch {
            /* The local file may use an unsupported decoder. */
          }
        }
      }
      media.onloadeddata =
        media.onloadedmetadata =
        media.onseeked =
        media.onerror =
          null;
      media.removeAttribute("src");
      media.load();
      resolve(info);
    }

    function chooseFrame() {
      if (lookingForFrame || finished) return;
      lookingForFrame = true;
      const duration = info.durationSec ?? knownDuration;
      if (!video) return finish();
      const target = duration ? Math.min(0.45, duration / 3) : 0;
      if (target > 0 && Math.abs(media.currentTime - target) > 0.01) {
        media.currentTime = target;
      } else if (media.readyState >= 2) finish();
    }

    media.muted = true;
    media.preload = "auto";
    if (media instanceof HTMLVideoElement) media.playsInline = true;
    media.onerror = finish;
    media.onloadedmetadata = () => {
      if (Number.isFinite(media.duration) && media.duration > 0)
        info.durationSec = media.duration;
      if (info.durationSec || knownDuration) return chooseFrame();
      // Older MediaRecorder WebMs omit a duration header. A seek past EOF discovers their actual end.
      measuringEnd = true;
      media.currentTime = 1e9;
    };
    media.onseeked = () => {
      if (measuringEnd) {
        measuringEnd = false;
        const end = Number.isFinite(media.duration)
          ? media.duration
          : media.currentTime;
        if (end > 0 && end < 1e9) info.durationSec = end;
        chooseFrame();
      } else if (lookingForFrame) finish();
    };
    media.onloadeddata = () => {
      if (lookingForFrame && !media.seeking) finish();
    };
    media.src = url;
  });
}
