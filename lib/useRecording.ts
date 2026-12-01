import { preserveNewLocalRecordingUri } from './local-recordings';
import {generateId} from './id';
import { useRef, useState, useCallback, useEffect } from 'react';
import {
  useAudioRecorder,
  RecordingPresets,
  requestRecordingPermissionsAsync,
  AudioModule,
} from 'expo-audio';
import { Platform } from 'react-native';
import type { RecordingStatus } from 'expo-audio';

export interface RecordingState {
  isRecording: boolean;
  isPaused: boolean;
  hasPermission: boolean | null;
  audioLevel: number;
  duration: number;
  error: string | null;
}

export function useRecording({ audioRequired = false }: { audioRequired?: boolean } = {}) {
  const [isRecording, setIsRecording] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [hasPermission, setHasPermission] = useState<boolean | null>(null);
  const [audioLevel, setAudioLevel] = useState(0);
  const [duration, setDuration] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const meteringIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const durationRef = useRef(0);
  const recordingActiveRef = useRef(false);
  const engineRef = useRef<'expo' | 'fallback' | null>(null);
  const startEpochMsRef = useRef<number | null>(null);
  const elapsedMsRef = useRef(0);
  const takeIdRef=useRef<string|null>(null);
  const startInFlightRef=useRef(false);
  const stopInFlightRef = useRef(false);

  const handleStatusUpdate = useCallback((status: RecordingStatus) => {
    if (status.isFinished && status.url) {
      recordingActiveRef.current = false;
    }
  }, []);

  const recorder = useAudioRecorder(
    {
      ...RecordingPresets.HIGH_QUALITY,
      isMeteringEnabled: true,
    },
    handleStatusUpdate
  );

  // Expo 55's web AudioRecorder keeps its authorized capture stream on the recorder.
  // Native recorders own their own microphone lifecycle.
  const inputStream = Platform.OS === 'web'
    ? (recorder as unknown as { stream?: MediaStream | null }).stream ?? null
    : null;

  const stopMetering = useCallback(() => {
    if (meteringIntervalRef.current) {
      clearInterval(meteringIntervalRef.current);
      meteringIntervalRef.current = null;
    }
  }, []);

  const getElapsedSecondsNow = useCallback((): number => {
    const elapsedMs =
      startEpochMsRef.current !== null
        ? Date.now() - startEpochMsRef.current
        : elapsedMsRef.current;
    return Math.max(0, Math.floor(elapsedMs / 1000));
  }, []);

  useEffect(() => {
    return () => {
      stopMetering();
      if (recordingActiveRef.current) {
        if (engineRef.current === 'expo') {
          try { void recorder.stop(); } catch {}
        }
        recordingActiveRef.current = false;
      }
    };
  }, [recorder, stopMetering]);

  const requestPermission = useCallback(async () => {
    try {
      const { granted } = await requestRecordingPermissionsAsync();
      setHasPermission(granted);
      if (!granted) {
        setError('Microphone permission is off. Enable it in settings and try again.');
      } else {
        setError(null);
      }
      return granted;
    } catch {
      setHasPermission(false);
      setError('Microphone permission is off. Enable it in settings and try again.');
      return false;
    }
  }, []);

  const startMetering = useCallback(() => {
    stopMetering();
    meteringIntervalRef.current = setInterval(() => {
      if (!recordingActiveRef.current) return;

      const secsFromClock = getElapsedSecondsNow();
      if (secsFromClock >= durationRef.current) {
        durationRef.current = secsFromClock;
        setDuration(secsFromClock);
      }

      try {
        const state = recorder.getStatus();
        if (state.isRecording && state.metering !== undefined) {
          const db = state.metering;
          const normalized = Math.max(0, Math.min(1, (db + 60) / 60));
          setAudioLevel(normalized);
        }
        if (state.isRecording) {
          const secsFromStatus = Math.floor(state.durationMillis / 1000);
          const secs = Math.max(secsFromStatus, secsFromClock);
          if (secs >= durationRef.current) {
            durationRef.current = secs;
            setDuration(secs);
          }
        }
      } catch {
        // Ignore recorder status errors; clock-based duration still updates.
      }
    }, 100);
  }, [getElapsedSecondsNow, recorder, stopMetering]);

  const start = useCallback(async () => {
    if(startInFlightRef.current||recordingActiveRef.current)return false;
    startInFlightRef.current=true;
    try {
      let permitted = hasPermission;
      if (permitted === null || permitted === false) {
        permitted = await requestPermission();
      }
      if (!permitted) return false;
      // iOS needs the audio session to explicitly allow recording — without
      // allowsRecording the session stays playback-only and recorder.record()
      // throws, surfacing as "Unable to start recording" even though the mic
      // permission was just granted.
      await AudioModule.setAudioModeAsync({
        allowsRecording: true,
        playsInSilentMode: true,
      });

      // Passing options creates a fresh AVAudioRecorder/file on iOS. With no
      // options Expo may prepare the previous file again and overwrite it.
      await recorder.prepareToRecordAsync({...RecordingPresets.HIGH_QUALITY,isMeteringEnabled:true});
      takeIdRef.current=generateId();
      recorder.record();

      engineRef.current = 'expo';
      recordingActiveRef.current = true;
      elapsedMsRef.current = 0;
      startEpochMsRef.current = Date.now();
      durationRef.current = 0;
      setDuration(0);
      setIsRecording(true);
      setIsPaused(false);
      setError(null);
      startMetering();
      return true;
    } catch (err) {
      console.error('Failed to start recording:', err);
      if (Platform.OS === 'web') {
        const acquired = (recorder as unknown as {stream?: MediaStream | null}).stream;
        acquired?.getTracks().forEach(track => track.stop());
      }
      if (Platform.OS === 'web' && !audioRequired) {
        // Web fallback: allow transcript-only practice (SpeechRecognition) + timer even when
        // the audio recorder is unavailable.
        engineRef.current = 'fallback';
        recordingActiveRef.current = true;
        elapsedMsRef.current = 0;
        startEpochMsRef.current = Date.now();
        durationRef.current = 0;
        setDuration(0);
        setAudioLevel(0);
        setIsRecording(true);
        setIsPaused(false);
        setError('Microphone recording is unavailable on this device. Live transcript will continue.');
        startMetering();
        return true;
      }
      setError('Unable to start recording. Check microphone permission and try again.');
      return false;
    } finally {startInFlightRef.current=false;}
  }, [audioRequired, hasPermission, requestPermission, startMetering, recorder]);

  const pause = useCallback(async () => {
    if (!recordingActiveRef.current || stopInFlightRef.current || startEpochMsRef.current === null) return;
    try {
      if (engineRef.current === 'expo') {
        recorder.pause();
      }
      elapsedMsRef.current = Date.now() - startEpochMsRef.current;
      startEpochMsRef.current = null;
      setIsPaused(true);
      stopMetering();
      setAudioLevel(0);
    } catch (err) {
      console.error('Failed to pause recording:', err);
      setError('Unable to pause recording. Try again.');
    }
  }, [stopMetering, recorder]);

  const resume = useCallback(async () => {
    if (!recordingActiveRef.current || stopInFlightRef.current || startEpochMsRef.current !== null) return;
    try {
      if (engineRef.current === 'expo') {
        recorder.record();
      }
      startEpochMsRef.current = Date.now() - elapsedMsRef.current;
      setIsPaused(false);
      startMetering();
    } catch (err) {
      console.error('Failed to resume recording:', err);
      setError('Unable to resume recording. Try again.');
    }
  }, [startMetering, recorder]);

  const stop = useCallback(async (): Promise<{ uri: string | null; durationSeconds: number }> => {
    if(stopInFlightRef.current)return {uri:null,durationSeconds:0};
    stopMetering();
    setAudioLevel(0);
    const elapsed = Math.max(durationRef.current, getElapsedSecondsNow());

    if (!recordingActiveRef.current) {
      setIsRecording(false);
      setIsPaused(false);
      return { uri: null, durationSeconds: 0 };
    }

    stopInFlightRef.current=true;
    try {
      let uri: string | null = null;
      if (engineRef.current === 'expo') {
        await recorder.stop();
        const state = recorder.getStatus();
        uri = state.url&&takeIdRef.current ? await preserveNewLocalRecordingUri(state.url,takeIdRef.current) : null;
      }
      recordingActiveRef.current = false;
      setIsRecording(false);
      setIsPaused(false);
      engineRef.current = null;
      startEpochMsRef.current = null;
      elapsedMsRef.current = 0;
      durationRef.current = 0;
      setDuration(0);

      // Restore playback routing now that recording has stopped.
      await AudioModule.setAudioModeAsync({
        allowsRecording: false,
        playsInSilentMode: true,
      });

      return { uri, durationSeconds: elapsed };
    } catch (err) {
      console.error('Failed to stop recording:', err);
      setError('Unable to stop recording. Try again.');
      recordingActiveRef.current = false;
      setIsRecording(false);
      setIsPaused(false);
      engineRef.current = null;
      startEpochMsRef.current = null;
      elapsedMsRef.current = 0;
      return { uri: null, durationSeconds: elapsed };
    } finally { stopInFlightRef.current=false; }
  }, [getElapsedSecondsNow, stopMetering, recorder]);

  const togglePause = useCallback(async () => {
    if (isPaused) {
      await resume();
    } else {
      await pause();
    }
  }, [isPaused, pause, resume]);

  return {
    isRecording,
    isPaused,
    hasPermission,
    inputStream,
    audioLevel,
    duration,
    durationRef,
    error,
    start,
    stop,
    pause,
    resume,
    togglePause,
    requestPermission,
  };
}
