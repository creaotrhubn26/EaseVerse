import { useEffect, useRef, useState } from "react";
import { createInputMeter, emptyInputLevel } from "./audition-input-level";
import {
  pollVoiceLevels,
  type VoiceFollowInput,
  type VoiceStatus,
} from "./audition-voice-phrases";
import { openAuditionVoiceSource } from "./audition-voice-source";

/** One analyser per camera preview. Recording and lyric mode only control
 * phrase advancement, so toggling either never reacquires the microphone. */
export function useAuditionInputLevel({
  enabled,
  recording,
  followVoice,
  camera,
  stream,
}: VoiceFollowInput & { followVoice: boolean }) {
  const follow = useRef(false);
  const allowPreview = useRef(!recording);
  const [inputLevel, setInputLevel] = useState(() => emptyInputLevel("idle"));
  const [voiceCue, setVoiceCue] = useState(0);
  const [status, setStatus] = useState<VoiceStatus>("idle");
  useEffect(() => {
    follow.current = recording && followVoice;
    allowPreview.current = !recording;
  }, [recording, followVoice]);
  useEffect(() => {
    setInputLevel(emptyInputLevel(enabled ? "checking" : "idle"));
    setStatus("idle");
    if (!enabled) return;
    try {
      const source = openAuditionVoiceSource({
        enabled,
        recording: false,
        allowPreview: () => allowPreview.current,
        camera,
        stream,
      });
      if (source) {
        const measure = createInputMeter();
        return pollVoiceLevels(
          source,
          () => setVoiceCue((i) => i + 1),
          setStatus,
          undefined,
          undefined,
          (sample, now) => {
            const next = measure(sample, now);
            setInputLevel((old) =>
              old.status === next.status &&
              old.level === next.level &&
              old.db === next.db &&
              old.clipping === next.clipping
                ? old
                : next
            );
          },
          () => follow.current
        );
      }
    } catch {
      // Permission or route can change while the camera is open.
    }
    setInputLevel(emptyInputLevel("unavailable"));
    setStatus("unavailable");
  }, [enabled, camera, stream]);
  return { inputLevel, voiceCue, status };
}
