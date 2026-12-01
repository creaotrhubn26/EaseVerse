import React, { useEffect, useRef, useState } from "react";
import { Alert, AppState, Linking, Platform, StyleSheet } from "react-native";
import {
  CameraView,
  useCameraPermissions,
  useMicrophonePermissions,
} from "expo-camera";
import { File } from "expo-file-system";
import * as ImagePicker from "expo-image-picker";
import { MAX_AUDITION_BYTES } from "@/lib/audition-drafts";
import { useAuditionInputLevel } from "@/lib/use-audition-input-level";
import RecorderSurface from "./RecorderSurface";
import type { CaptureProps } from "./StudioControls";

type AuditionCamera = CameraView & {
  getAuditionRecordedDurationAsync?: () => Promise<number | null>;
};
const MAX_RECORDING_SECONDS = 180;

export default function Capture({
  title,
  projectName,
  instructions,
  lyrics,
  onBack,
  onLibrary,
  issue,
  disabled,
  autoOpen,
  videoOnly,
  onRecordingChange,
  onSave,
  onError,
}: CaptureProps) {
  const [cam, askCamera, checkCamera] = useCameraPermissions();
  const [mic, askMic, checkMic] = useMicrophonePermissions();
  const ref = useRef<CameraView>(null),
    activeRecording = useRef<AuditionCamera | null>(null);
  const readyCamera = useRef<CameraView | null>(null);
  const checkingPermissions = useRef(false);
  const alive = useRef(true),
    opening = useRef(false),
    requestedAuto = useRef(false),
    openOnForeground = useRef(false);
  const [active, setActive] = useState(false),
    [ready, setReady] = useState(false),
    [starting, setStarting] = useState(false);
  const [facing, setFacing] = useState<"front" | "back">("front");
  const currentFacing = useRef<"front" | "back">("front");
  const [saving, setSaving] = useState(false);
  const [recording, setRecording] = useState(false),
    [voiceEnabled, setVoiceEnabled] = useState(false);
  const [recordingStartedAt, setRecordingStartedAt] = useState<number | null>(
    null
  );
  const voice = useAuditionInputLevel({
    enabled: ready || recording,
    followVoice: voiceEnabled && Boolean(lyrics.trim()),
    recording,
    camera: ref,
  });
  const canOpenSettings =
    (cam?.canAskAgain === false && !cam.granted) ||
    (mic?.canAskAgain === false && !mic.granted);

  useEffect(() => {
    alive.current = true;
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "background") {
        readyCamera.current = null;
        activeRecording.current?.stopRecording();
        if (!activeRecording.current) {
          setActive(false);
          setReady(false);
          setStarting(false);
        }
      }
      if (state === "active") {
        void Promise.all([checkCamera(), checkMic()])
          .then(([camera, microphone]) => {
            if (
              alive.current &&
              openOnForeground.current &&
              camera.granted &&
              microphone.granted &&
              AppState.currentState === "active"
            ) {
              openOnForeground.current = false;
              setActive(true);
              setReady(false);
              setStarting(true);
            }
          })
          .catch(() => {});
      }
    });
    return () => {
      alive.current = false;
      readyCamera.current = null;
      sub.remove();
      activeRecording.current?.stopRecording();
    };
  }, [checkCamera, checkMic]);

  useEffect(() => {
    if (
      !disabled &&
      autoOpen &&
      !requestedAuto.current &&
      cam?.granted &&
      mic?.granted &&
      AppState.currentState === "active"
    ) {
      requestedAuto.current = true;
      setActive(true);
      setReady(false);
      setStarting(true);
    }
    if ((cam && !cam.granted) || (mic && !mic.granted)) {
      readyCamera.current = null;
      activeRecording.current?.stopRecording();
      setActive(false);
      setReady(false);
      setStarting(false);
    }
  }, [autoOpen, disabled, cam, mic]);

  async function openCamera() {
    if (disabled || opening.current || activeRecording.current) return;
    opening.current = true;
    requestedAuto.current = true;
    setStarting(true);
    onError("");
    try {
      const cameraPermission = await checkCamera();
      const c =
        cameraPermission.granted || !cameraPermission.canAskAgain
          ? cameraPermission
          : await askCamera();
      if (!c.granted)
        throw new Error("Gi EaseVerse tilgang til kameraet for å spille inn.");
      const micPermission = await checkMic();
      const m =
        micPermission.granted || !micPermission.canAskAgain
          ? micPermission
          : await askMic();
      if (!m.granted)
        throw new Error(
          "Gi EaseVerse tilgang til mikrofonen for å spille inn."
        );
      if (alive.current && AppState.currentState === "active") {
        setReady(false);
        setActive(true);
      } else if (alive.current) {
        openOnForeground.current = true;
        setStarting(false);
      }
    } catch (err) {
      if (alive.current) {
        setStarting(false);
        onError((err as Error).message);
      }
    } finally {
      opening.current = false;
    }
  }
  function flip() {
    if (disabled || !ready || activeRecording.current) return;
    const next = facing === "front" ? "back" : "front";
    currentFacing.current = next;
    readyCamera.current = null;
    setReady(false);
    setStarting(true);
    setFacing(next);
  }
  async function record() {
    if (activeRecording.current) {
      activeRecording.current.stopRecording();
      return;
    }
    const camera: AuditionCamera | null = ref.current;
    if (
      disabled ||
      !ready ||
      !camera ||
      readyCamera.current !== camera ||
      AppState.currentState !== "active" ||
      !cam?.granted ||
      !mic?.granted
    )
      return;
    // Access can change in system settings during a countdown. Re-read it
    // without requesting a new permission or starting a replacement camera.
    if (checkingPermissions.current) return;
    checkingPermissions.current = true;
    try {
      const [cameraAccess, microphoneAccess] = await Promise.all([
        checkCamera(),
        checkMic(),
      ]);
      if (
        !alive.current ||
        readyCamera.current !== camera ||
        AppState.currentState !== "active"
      )
        return;
      if (!cameraAccess.granted || !microphoneAccess.granted) {
        readyCamera.current = null;
        setReady(false);
        setActive(false);
        onError(
          "Tilgangen til kamera eller mikrofon ble fjernet. Åpne kameraet på nytt."
        );
        return;
      }
    } catch {
      if (alive.current)
        onError("Kunne ikke kontrollere tilgangen til kamera og mikrofon.");
      return;
    } finally {
      checkingPermissions.current = false;
    }

    let startedAt: number | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let checkingStart = true;
    // AVFoundation and CameraX begin writing after recordAsync has been invoked.
    async function findCaptureStart() {
      try {
        const elapsed = await camera?.getAuditionRecordedDurationAsync?.();
        if (!checkingStart || !alive.current) return;
        if (
          typeof elapsed === "number" &&
          Number.isFinite(elapsed) &&
          elapsed >= 0
        ) {
          startedAt = Date.now() - elapsed * 1000;
          setRecordingStartedAt(startedAt);
          return;
        }
        if (camera?.getAuditionRecordedDurationAsync) {
          timer = setTimeout(() => void findCaptureStart(), 100);
        }
      } catch {
        // File duration is still supplied by the recorder when the take finishes.
      }
    }
    activeRecording.current = camera;
    setRecording(true);
    onRecordingChange(true);
    onError("");
    try {
      const pending = camera.recordAsync({
        maxDuration: MAX_RECORDING_SECONDS,
        maxFileSize: MAX_AUDITION_BYTES,
      });
      void findCaptureStart();
      const result = (await pending) as
        | { uri: string; durationSec?: number }
        | undefined;
      checkingStart = false;
      clearTimeout(timer);
      const measured = result?.durationSec;
      const durationSec =
        typeof measured === "number" &&
        Number.isFinite(measured) &&
        measured > 0
          ? measured
          : typeof startedAt === "number"
          ? Math.max(0, (Date.now() - startedAt) / 1000)
          : undefined;
      if (result?.uri && alive.current) {
        // Stop the clock and microphone before copying the completed take.
        setRecording(false);
        setRecordingStartedAt(null);
        readyCamera.current = null;
        setReady(false);
        setActive(false);
        setSaving(true);
        const mov = /\.mov(?:$|\?)/i.test(result.uri);
        await onSave({
          uri: result.uri,
          filename: mov ? "Kamera.mov" : "Kamera.mp4",
          durationSec,
          contentType: mov ? "video/quicktime" : "video/mp4",
        });
      } else if (alive.current) onError("Opptaket ble avbrutt. Prøv igjen.");
    } catch (err) {
      if (alive.current) onError((err as Error).message);
    } finally {
      checkingStart = false;
      clearTimeout(timer);
      activeRecording.current = null;
      readyCamera.current = null;
      onRecordingChange(false);
      if (alive.current) {
        setSaving(false);
        setRecording(false);
        setRecordingStartedAt(null);
        setReady(false);
        setActive(false);
        setStarting(false);
      }
    }
  }
  async function pick(gallery: boolean) {
    if (disabled || activeRecording.current) return;
    try {
      if (gallery) {
        const result = await ImagePicker.launchImageLibraryAsync({
          mediaTypes: ["videos"],
          allowsEditing: Platform.OS === "ios",
          videoMaxDuration: 0,
        });
        if (!result.canceled && alive.current) {
          const a = result.assets[0];
          await onSave({
            uri: a.uri,
            filename: a.fileName || a.uri.split("/").pop() || "Video.mp4",
            contentType: a.mimeType || "",
            durationSec:
              typeof a.duration === "number" &&
              Number.isFinite(a.duration) &&
              a.duration > 0
                ? a.duration / 1000
                : undefined,
          });
        }
      } else {
        const result = await File.pickFileAsync(
          undefined,
          videoOnly ? "video/*" : undefined
        );
        const file = Array.isArray(result) ? result[0] : result;
        if (file && alive.current)
          await onSave({
            uri: file.uri,
            filename: file.name,
            contentType: file.type,
          });
      }
    } catch (err) {
      if (alive.current && !/cancel/i.test(String(err)))
        onError((err as Error).message);
    }
  }
  return (
    <RecorderSurface
      title={title}
      projectName={projectName}
      instructions={instructions}
      lyrics={lyrics}
      ready={ready}
      starting={starting}
      recording={recording}
      recordingStartedAt={recordingStartedAt}
      inputLevel={voice.inputLevel}
      disabled={disabled || saving}
      facing={facing === "front" ? "user" : "environment"}
      onBack={onBack}
      onLibrary={onLibrary}
      onOpenCamera={() => void openCamera()}
      onFlip={flip}
      onRecord={() => void record()}
      onImport={() =>
        Alert.alert(
          videoOnly ? "Velg video" : "Velg en lyd- eller videofil",
          undefined,
          [
            { text: "Bilder", onPress: () => void pick(true) },
            { text: "Filer", onPress: () => void pick(false) },
            { text: "Avbryt", style: "cancel" },
          ]
        )
      }
      onOpenSettings={
        canOpenSettings
          ? () =>
              void Linking.openSettings().catch(() =>
                onError("Kunne ikke åpne Innstillinger.")
              )
          : undefined
      }
      issue={issue}
      voiceEnabled={voiceEnabled}
      onVoiceChange={setVoiceEnabled}
      voiceAvailable={voice.status !== "unavailable"}
      voiceCue={voice.voiceCue}
      voiceUnavailableReason={
        voice.status === "unavailable"
          ? "Dette kameraet gir ikke et brukbart lydnivå. Du kan bla mellom linjene manuelt."
          : undefined
      }
      preview={
        active ? (
          <CameraView
            key={facing}
            ref={ref}
            style={StyleSheet.absoluteFill}
            facing={facing}
            mode="video"
            videoQuality="720p"
            onCameraReady={() => {
              if (
                currentFacing.current === facing &&
                alive.current &&
                AppState.currentState === "active"
              ) {
                readyCamera.current = ref.current;
                setReady(Boolean(ref.current));
                setStarting(false);
              }
            }}
            onMountError={() => {
              if (currentFacing.current === facing && alive.current) {
                readyCamera.current = null;
                setActive(false);
                setReady(false);
                setStarting(false);
                onError(
                  "Kameraet kunne ikke startes. Velg en video eller prøv igjen."
                );
              }
            }}
          />
        ) : null
      }
    />
  );
}
