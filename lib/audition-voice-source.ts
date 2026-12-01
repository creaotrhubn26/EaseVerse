import type {
  VoiceFollowInput,
  VoiceLevelSource,
} from "./audition-voice-phrases";

/** Reuse the already-authorized camera stream. Never stop its tracks or send
 * audio samples anywhere. The analyser is not connected to the speakers. */
export function openAuditionVoiceSource({
  stream,
}: VoiceFollowInput): VoiceLevelSource | null {
  if (!stream?.getAudioTracks().some((t) => t.readyState === "live"))
    return null;
  const Ctx =
    globalThis.AudioContext ??
    (
      globalThis as typeof globalThis & {
        webkitAudioContext?: typeof AudioContext;
      }
    ).webkitAudioContext;
  if (!Ctx) return null;
  const context = new Ctx();
  let input: MediaStreamAudioSourceNode;
  let analyser: AnalyserNode;
  try {
    input = context.createMediaStreamSource(stream);
    analyser = context.createAnalyser();
    analyser.fftSize = 1024;
    input.connect(analyser);
  } catch {
    void context.close().catch(() => {});
    return null;
  }
  const samples = new Float32Array(analyser.fftSize);
  const wake = () => {
    if (context.state === "suspended") void context.resume().catch(() => {});
  };
  wake();
  globalThis.addEventListener?.("pointerdown", wake);
  globalThis.addEventListener?.("keydown", wake);
  return {
    read() {
      if (
        context.state !== "running" ||
        !stream
          .getAudioTracks()
          .some((t) => t.readyState === "live" && !t.muted && t.enabled)
      )
        return null;
      analyser.getFloatTimeDomainData(samples);
      let energy = 0;
      let peak = 0;
      for (const sample of samples) {
        energy += sample * sample;
        peak = Math.max(peak, Math.abs(sample));
      }
      return {
        db: 10 * Math.log10(Math.max(1e-10, energy / samples.length)),
        peakDb: 20 * Math.log10(Math.max(1e-5, peak)),
      };
    },
    stop() {
      globalThis.removeEventListener?.("pointerdown", wake);
      globalThis.removeEventListener?.("keydown", wake);
      input.disconnect();
      analyser.disconnect();
      void context.close().catch(() => {});
    },
  };
}
