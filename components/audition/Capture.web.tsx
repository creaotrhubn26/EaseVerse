import React, { useCallback, useEffect, useRef, useState } from "react";
import { View } from "react-native";
import { MAX_AUDITION_BYTES } from "@/lib/audition-drafts";
import type { CaptureProps } from "./StudioControls";
import RecorderSurface from "./RecorderSurface";
import { useAuditionInputLevel } from "@/lib/use-audition-input-level";

type Facing = "user" | "environment";
const MAX_RECORDING_SECONDS = 180;

export default function Capture({
  title,
  projectName,
  instructions,
  onBack,
  onLibrary,
  issue,
  lyrics,
  disabled,
  autoOpen,
  videoOnly,
  onRecordingChange,
  onSave,
  onError,
}: CaptureProps) {
  const [stream, setStream] = useState<MediaStream | null>(null),
    [active, setActive] = useState(false);
  const [starting, setStarting] = useState(false);
  const [saving, setSaving] = useState(false);
  const current = useRef<MediaStream | null>(null),
    rec = useRef<MediaRecorder | null>(null);
  const video = useRef<HTMLVideoElement>(null),
    files = useRef<HTMLInputElement>(null);
  const alive = useRef(true),
    timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [facing, setFacing] = useState<Facing>("user"),
    [ready, setReady] = useState(false),
    [cameraCount, setCameraCount] = useState(0);
  const desiredFacing = useRef<Facing>("user");
  const [voiceEnabled, setVoiceEnabled] = useState(false);
  const [recordingStartedAt, setRecordingStartedAt] = useState<number | null>(
    null
  );
  const voice = useAuditionInputLevel({
    enabled: ready || active,
    followVoice: voiceEnabled && Boolean(lyrics.trim()),
    recording: active,
    stream,
  });
  const cameraLease = useRef(0);
  const invalidateCameraRequest = useCallback(() => {
    cameraLease.current += 1;
  }, []);
  const closeCamera = useCallback(() => {
    current.current?.getTracks().forEach((t) => t.stop());
    current.current = null;
    if (alive.current) {
      setStream(null);
      setReady(false);
    }
  }, []);
  useEffect(() => {
    alive.current = true;
    const hide = () => {
      if (!document.hidden) return;
      invalidateCameraRequest();
      if (rec.current?.state === "recording") rec.current.stop();
      else closeCamera();
    };
    document.addEventListener("visibilitychange", hide);
    return () => {
      alive.current = false;
      invalidateCameraRequest();
      document.removeEventListener("visibilitychange", hide);
      clearTimeout(timer.current);
      if (rec.current?.state === "recording") rec.current.stop();
      closeCamera();
    };
  }, [closeCamera, invalidateCameraRequest]);
  useEffect(() => {
    if (video.current) video.current.srcObject = stream;
  }, [stream]);
  useEffect(() => {
    if (!stream || !navigator.permissions?.query) return;
    const subscriptions: (() => void)[] = [];
    let cancelled = false;
    for (const name of ["camera", "microphone"]) {
      void navigator.permissions
        .query({ name: name as PermissionName })
        .then((permission) => {
          if (cancelled) return;
          const wasGranted = permission.state === "granted";
          const revoked = () => {
            if (
              current.current !== stream ||
              permission.state === "granted" ||
              (permission.state === "prompt" && !wasGranted)
            )
              return;
            if (rec.current?.state === "recording") rec.current.stop();
            closeCamera();
            onError(
              "Tilgangen til kamera eller mikrofon ble fjernet. Åpne kameraet på nytt."
            );
          };
          permission.addEventListener("change", revoked);
          subscriptions.push(() =>
            permission.removeEventListener("change", revoked)
          );
          revoked();
        })
        .catch(() => {});
    }
    return () => {
      cancelled = true;
      subscriptions.forEach((remove) => remove());
    };
  }, [stream, closeCamera, onError]);
  const autoAttempted = useRef(false),
    opening = useRef(false);
  const prepare = useCallback(
    async (changeCamera = false) => {
      if (opening.current || rec.current) return;
      const lease = ++cameraLease.current;
      opening.current = true;
      autoAttempted.current = true;
      setStarting(true);
      onError("");
      let acquired: MediaStream | null = null;
      try {
        if (
          !navigator.mediaDevices?.getUserMedia ||
          typeof MediaRecorder === "undefined"
        )
          throw new Error(
            "Kameraopptak krever en nettleser med kamerastøtte. Du kan også velge en fil."
          );
        let constraint: MediaTrackConstraints = {
          facingMode: { ideal: desiredFacing.current },
        };
        if (changeCamera) {
          const cameras = (
            await navigator.mediaDevices.enumerateDevices()
          ).filter((d) => d.kind === "videoinput");
          const oldId = current.current
            ?.getVideoTracks()[0]
            ?.getSettings().deviceId;
          const alternatives = cameras.filter(
            (d) => d.deviceId && d.deviceId !== oldId
          );
          const target: Facing =
            desiredFacing.current === "user" ? "environment" : "user";
          const preferred =
            target === "environment"
              ? /rear|back|environment|bak/i
              : /front|user|facetime/i;
          const next =
            alternatives.find((d) => preferred.test(d.label)) ||
            alternatives[0];
          if (!next) {
            setCameraCount(cameras.length);
            return;
          }
          constraint = { deviceId: { exact: next.deviceId } };
          desiredFacing.current = target;
          closeCamera();
        }
        acquired = await navigator.mediaDevices.getUserMedia({
          audio: true,
          video: {
            ...constraint,
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
        });
        if (
          !alive.current ||
          lease !== cameraLease.current ||
          document.hidden
        ) {
          acquired.getTracks().forEach((t) => t.stop());
          return;
        }
        const track = acquired.getVideoTracks()[0];
        if (!track || !acquired.getAudioTracks().length)
          throw new Error("Opptaket trenger både kamera og mikrofon.");
        const actual = track.getSettings().facingMode;
        if (actual === "user" || actual === "environment")
          desiredFacing.current = actual;
        const next = acquired;
        for (const t of next.getTracks())
          t.addEventListener(
            "ended",
            () => {
              if (!alive.current || current.current !== next) return;
              if (rec.current?.state === "recording") rec.current.stop();
              else closeCamera();
            },
            { once: true }
          );
        current.current = next;
        setReady(false);
        setFacing(desiredFacing.current);
        setStream(next);
        void navigator.mediaDevices
          .enumerateDevices()
          .then((ds) => {
            if (alive.current && current.current === next)
              setCameraCount(ds.filter((d) => d.kind === "videoinput").length);
          })
          .catch(() => {});
      } catch (err) {
        acquired?.getTracks().forEach((t) => t.stop());
        if (alive.current && lease === cameraLease.current)
          onError(
            (err as Error).name === "NotAllowedError"
              ? "Gi tilgang til kamera og mikrofon i nettleseren, eller velg en fil."
              : (err as Error).message
          );
      } finally {
        opening.current = false;
        if (alive.current) setStarting(false);
      }
    },
    [closeCamera, onError]
  );
  useEffect(() => {
    if (!autoOpen || disabled || !navigator.permissions?.query) return;
    let cancelled = false;
    Promise.all(
      ["camera", "microphone"].map((name) =>
        navigator.permissions.query({ name: name as PermissionName })
      )
    )
      .then((permissions) => {
        if (!cancelled && permissions.every((p) => p.state === "granted"))
          if (!autoAttempted.current && alive.current) void prepare();
      })
      .catch(() => {}); // Browsers without permission queries keep the explicit open button.
    return () => {
      cancelled = true;
    };
  }, [autoOpen, disabled, prepare]);
  function record() {
    const input = current.current;
    if (
      !input ||
      stream !== input ||
      rec.current ||
      !ready ||
      disabled ||
      document.hidden ||
      !input
        .getTracks()
        .every((track) => track.readyState === "live" && track.enabled)
    )
      return;
    onError("");
    try {
      const type = [
        "video/webm;codecs=vp8,opus",
        "video/mp4",
        "video/webm",
      ].find((t) => MediaRecorder.isTypeSupported(t));
      const recorder = new MediaRecorder(input, {
        ...(type ? { mimeType: type } : {}),
        videoBitsPerSecond: 2500000,
      });
      rec.current = recorder;
      const chunks: Blob[] = [];
      let started: number | null = null;
      const stamp = (event: Event) =>
        event.timeStamp > 0 && event.timeStamp <= performance.now()
          ? event.timeStamp
          : performance.now();
      recorder.onstart = (event) => {
        if (!alive.current || rec.current !== recorder) return;
        started = stamp(event);
        setRecordingStartedAt(Date.now() - (performance.now() - started));
      };
      let bytes = 0,
        failed = false;
      recorder.ondataavailable = (e) => {
        if (!e.data.size) return;
        bytes += e.data.size;
        if (bytes > MAX_AUDITION_BYTES) {
          failed = true;
          if (recorder.state === "recording") recorder.stop();
          return;
        }
        chunks.push(e.data);
      };
      recorder.onerror = () => {
        failed = true;
        if (alive.current)
          onError("Nettleseren klarte ikke å ta opp. Prøv igjen.");
      };
      recorder.onstop = async (event) => {
        const durationSec =
          started === null
            ? undefined
            : Math.max(0, (stamp(event) - started) / 1000);
        clearTimeout(timer.current);
        rec.current = null;
        closeCamera();
        if (!alive.current) return;
        setActive(false);
        setRecordingStartedAt(null);
        onRecordingChange(false);
        if (failed || !chunks.length) {
          onError("Kunne ikke beholde opptaket. Prøv et kortere opptak.");
          return;
        }
        const mime = (recorder.mimeType || chunks[0].type).split(";")[0];
        setSaving(true);
        try {
          await onSave({
            filename: mime === "video/mp4" ? "Kamera.mp4" : "Kamera.webm",
            contentType: mime,
            durationSec,
            blob: new Blob(chunks, { type: mime }),
          });
        } catch (err) {
          if (alive.current) onError((err as Error).message);
        } finally {
          if (alive.current) setSaving(false);
        }
      };
      recorder.start(1000);
      setActive(true);
      onRecordingChange(true);
      timer.current = setTimeout(() => {
        if (recorder.state === "recording") recorder.stop();
      }, MAX_RECORDING_SECONDS * 1000);
    } catch (err) {
      rec.current = null;
      onError((err as Error).message);
    }
  }
  return (
    <View style={{ flex: 1, backgroundColor: "#101013" }}>
      <input
        ref={files}
        type="file"
        aria-label="Velg auditionfil"
        accept={videoOnly ? "video/*" : "audio/*,video/*"}
        style={{ display: "none" }}
        onChange={async (e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) {
            try {
              await onSave({
                blob: file,
                filename: file.name,
                contentType: file.type,
              });
            } catch (err) {
              onError((err as Error).message);
            }
          }
        }}
      />
      <RecorderSurface
        title={title}
        projectName={projectName}
        instructions={instructions}
        lyrics={lyrics}
        preview={
          stream ? (
            <video
              ref={video}
              muted
              autoPlay
              playsInline
              aria-label="Forhåndsvisning fra kamera"
              onLoadedData={() => {
                if (current.current === stream) setReady(true);
              }}
              onError={() => {
                if (current.current === stream) {
                  closeCamera();
                  onError("Nettleseren kunne ikke vise kameraet.");
                }
              }}
              style={{
                position: "absolute",
                inset: 0,
                width: "100%",
                height: "100%",
                objectFit: "cover",
                background: "#101013",
                transform: facing === "user" ? "scaleX(-1)" : undefined,
              }}
            />
          ) : null
        }
        ready={ready}
        recording={active}
        recordingStartedAt={recordingStartedAt}
        inputLevel={voice.inputLevel}
        starting={starting || Boolean(stream && !ready)}
        disabled={disabled || saving}
        facing={facing}
        onBack={onBack}
        onLibrary={onLibrary}
        onRecord={() => (active ? rec.current?.stop() : record())}
        onFlip={() => void prepare(true)}
        canFlip={ready && cameraCount > 1}
        onImport={() => files.current?.click()}
        onOpenCamera={() => void prepare()}
        issue={issue}
        voiceAvailable={voice.status !== "unavailable"}
        voiceEnabled={voiceEnabled}
        onVoiceChange={setVoiceEnabled}
        voiceCue={voice.voiceCue}
        voiceUnavailableReason={
          voice.status === "unavailable"
            ? "Lydnivået fra kameraet kunne ikke leses. Du kan bla i teksten manuelt."
            : undefined
        }
      />
    </View>
  );
}
