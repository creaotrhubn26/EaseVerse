import { trimAudioToWavBlob } from "./trim-audio";
import { MAX_AUDITION_BYTES, type DraftSource } from "./audition-drafts";

type CaptureVideo = HTMLVideoElement & { captureStream?: () => MediaStream };
export function canTrimAudition(contentType: string) {
  if (typeof window === "undefined") return false;
  if (contentType.startsWith("audio/")) return Boolean(window.AudioContext);
  return (
    typeof MediaRecorder !== "undefined" &&
    typeof (document.createElement("video") as CaptureVideo).captureStream ===
      "function"
  );
}
export async function trimAuditionCopy(
  url: string,
  filename: string,
  contentType: string,
  start: number,
  end: number,
  signal: AbortSignal,
): Promise<{ source: DraftSource; release: () => void }> {
  const name = filename.replace(/\.[^.]+$/, "") + " – utsnitt.";
  if (contentType.startsWith("audio/")) {
    const blob = await trimAudioToWavBlob(url, start, end, { requireInBounds: true });
    return {
      source: { blob, filename: name + "wav", contentType: "audio/wav" },
      release: () => {},
    };
  }
  if (!canTrimAudition(contentType))
    throw new Error("Denne nettleseren støtter ikke lokal videotrimming.");
  const video = document.createElement("video") as CaptureVideo;
  video.playsInline = true;
  video.muted = true;
  video.preload = "auto";
  const timeout = AbortSignal.timeout(
    Math.max(30000, (end - start + 25) * 1000),
  );
  const cancel = AbortSignal.any([timeout, signal]);
  const wait = (event: string) =>
    new Promise<void>((resolve, reject) => {
      function cleanup() {
        video.removeEventListener(event, ok);
        video.removeEventListener("error", fail);
        cancel.removeEventListener("abort", fail);
      }
      function ok() {
        cleanup();
        resolve();
      }
      function fail() {
        cleanup();
        reject(
          new Error("Videokopien kunne ikke lages. Originalen er beholdt."),
        );
      }
      if (cancel.aborted) {
        fail();
        return;
      }
      video.addEventListener(event, ok, { once: true });
      video.addEventListener("error", fail, { once: true });
      cancel.addEventListener("abort", fail, { once: true });
    });
  let stream: MediaStream | undefined, stop: undefined | (() => void);
  let watcher: ReturnType<typeof setInterval> | undefined;
  try {
    const ready = wait("loadeddata");
    video.src = url;
    await ready;
    if (
      !Number.isFinite(start) ||
      !Number.isFinite(end) ||
      start < 0 ||
      end <= start ||
      (Number.isFinite(video.duration) && end > video.duration + 0.04)
    )
      throw new Error("Velg et utsnitt innenfor videoens varighet.");
    if (start > 0) {
      const seek = wait("seeked");
      video.currentTime = start;
      await seek;
    }
    stream = video.captureStream!();
    if (!stream.getVideoTracks().length)
      throw new Error("Videoformatet kan ikke trimmes i denne nettleseren.");
    const mime = ["video/webm;codecs=vp8,opus", "video/mp4", "video/webm"].find(
      (t) => MediaRecorder.isTypeSupported(t),
    );
    const recorder = new MediaRecorder(stream, {
      ...(mime ? { mimeType: mime } : {}),
      videoBitsPerSecond: 2500000,
    });
    const chunks: Blob[] = [];
    let bytes = 0;
    const done = new Promise<Blob>((resolve, reject) => {
      recorder.ondataavailable = ({ data }) => {
        if (data.size) {
          bytes += data.size;
          chunks.push(data);
          if (bytes > MAX_AUDITION_BYTES) stop?.();
        }
      };
      recorder.onerror = () =>
        reject(new Error("Videokopien kunne ikke eksporteres."));
      recorder.onstop = () => {
        if (cancel.aborted || bytes <= 0 || bytes > MAX_AUDITION_BYTES)
          reject(new Error("Eksporten ble avbrutt eller passerte 128 MiB."));
        else
          resolve(new Blob(chunks, { type: recorder.mimeType.split(";")[0] }));
      };
    });
    stop = () => {
      video.pause();
      if (recorder.state !== "inactive") recorder.stop();
    };
    video.onended = stop;
    cancel.addEventListener("abort", stop, { once: true });
    recorder.start(250);
    try {
      await video.play();
    } catch (error) {
      stop();
      await done.catch(() => {});
      throw error;
    }
    watcher = setInterval(() => {
      if (video.currentTime >= end) stop?.();
    }, 12);
    const blob = await done;
    if (video.currentTime + 0.08 < end)
      throw new Error("Sluttiden ligger etter videoens slutt.");
    return {
      source: {
        blob,
        filename: name + (blob.type === "video/mp4" ? "mp4" : "webm"),
        contentType: blob.type,
      },
      release: () => {},
    };
  } finally {
    if (stop) cancel.removeEventListener("abort", stop);
    clearInterval(watcher);
    stop?.();
    stream?.getTracks().forEach((t) => t.stop());
    video.pause();
    video.removeAttribute("src");
    video.load();
  }
}
