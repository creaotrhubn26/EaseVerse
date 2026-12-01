import type {
  VoiceFollowInput,
  VoiceLevelSource,
} from "./audition-voice-phrases";

type MeteredCamera = {
  getAuditionInputLevelAsync?(
    allowPreview: boolean
  ): Promise<{ db: number; peakDb?: number } | null>;
  stopAuditionInputMeterAsync?(): Promise<void>;
  getAuditionAudioLevelAsync?(): Promise<number | null>;
};

export function openAuditionVoiceSource({
  camera,
  recording,
  allowPreview,
}: VoiceFollowInput): VoiceLevelSource | null {
  const view = camera?.current as MeteredCamera | null | undefined;
  if (view?.getAuditionInputLevelAsync) {
    return {
      async read() {
        const sample = await view.getAuditionInputLevelAsync!(
          allowPreview?.() ?? !recording
        );
        return sample ? { db: sample.db, peakDb: sample.peakDb ?? null } : null;
      },
      stop() {
        void view.stopAuditionInputMeterAsync?.().catch(() => {});
      },
    };
  }
  if (!recording || !view?.getAuditionAudioLevelAsync) return null;
  return { read: () => view.getAuditionAudioLevelAsync!(), stop() {} };
}
