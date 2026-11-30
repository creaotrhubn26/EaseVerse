import { useAuth } from '@/lib/creatorhub-auth';
import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { StyleSheet, Text, View, Pressable, Platform, ScrollView } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { useIsFocused } from '@react-navigation/native';
import { useMetronome } from '@/lib/useMetronome';
import { validBpm } from '@/lib/tempo';
import Colors from '@/constants/colors';
import { getGenreProfile, getGenreCoachHints, getWordTipForGenre } from '@/constants/genres';
import CoachPill from '@/components/CoachPill';
import SongPickerModal from '@/components/SongPickerModal';
import { SingStartScreen } from '@/components/SingStartScreen';
import Toast from '@/components/Toast';
import { MicPermissionRationale } from '@/components/MicPermissionRationale';
import { OnboardingChecklist, type ChecklistStep } from '@/components/OnboardingChecklist';
import { InlineLyricsEditor } from '@/components/InlineLyricsEditor';
import { PostureReminder } from '@/components/PostureReminder';
import { AUTH_CONFIGURED } from '@/lib/use-app-user';
import { WhatsNewBanner } from '@/components/WhatsNewBanner';
import { StudioOnboardingChecklist } from '@/components/StudioOnboardingChecklist';
import { PitchOverlay } from '@/components/PitchOverlay';
import { usePitchDetection } from '@/lib/usePitchDetection';
import { useVibratoDetection } from '@/lib/useVibratoDetection';
import { useApp } from '@/lib/AppContext';
import { buildLiveLyricLines, getLiveLyricProgress } from '@/lib/live-lyrics';
import * as Storage from '@/lib/storage';
import { resolveSpeechRecognitionLang, resolveSttLanguageCode } from '@/lib/language';
import { useRecording } from '@/lib/useRecording';
import { analyzeSessionRecording } from '@/lib/session-scoring-client';
import { CLOUD_PRACTICE_ANALYSIS_ENABLED } from '@/lib/release-features';
import { ingestSessionLearningEvent } from '@/lib/learning-client';
import { matchLyricTranscript } from '@/shared/lyric-match';
import type { LyricLine, SignalQuality, Session, Song } from '@/lib/types';
import { downloadBlob } from '@/lib/trim-audio';
import { useResponsiveLayout } from '@/lib/responsive';

import { StudioColumns, StudioHero } from '@/components/StudioSurface';
import { useStudioIntro } from '@/components/StudioIntro';
import { SingTransport } from '@/components/SingTransport';
import { SingWarmup } from '@/components/SingWarmup';
import { SingDemo } from '@/components/SingDemo';
import { SingLyricsPanel } from '@/components/SingLyricsPanel';

const missingTempoMessage = 'Your producer has not set a BPM for this song yet. Open the shared song from Sessions or contact your producer.';

export default function SingScreen() {
  const { getToken } = useAuth();
  const { setRecordingBusy } = useStudioIntro();
  const [markers, setMarkers] = useState<number[]>([]);
  const [takeSnapshot, setTakeSnapshot] = useState<{ song: Song; language: string; accentGoal: string } | null>(null);
  const [warmupPlaying, setWarmupPlaying] = useState(false);
  const [demoOpen, setDemoOpen] = useState(false);
  const responsive = useResponsiveLayout();
  const { activeSong, songs, sessions, setActiveSong, addSession, addSong, settings, updateSettings, updateSong } =
    useApp();
  const studioSong = takeSnapshot?.song ?? activeSong;
  const takeLanguage = takeSnapshot?.language ?? settings.language;
  const takeAccentGoal = takeSnapshot?.accentGoal ?? settings.accentGoal;
  const recording = useRecording();
  const {start: startClick, stop: stopMetronome, error: metronomeError} = useMetronome();
  const [metronomePreview, setMetronomePreview] = useState(false);
  const [preparingRecording, setPreparingRecording] = useState(false);
  const recordPressBusy = useRef(false);
  const [quality, setQuality] = useState<SignalQuality>('good');
  const [coachHint, setCoachHint] = useState<string | null>(null);
  const [toast, setToast] = useState<{ visible: boolean; message: string }>(
    { visible: false, message: '' }
  );
  const lastToastErrorRef = useRef<string | null>(null);
  const [countInRemaining, setCountInRemaining] = useState<number | null>(null);
  const [lines, setLines] = useState<LyricLine[]>([]);
  const [showSongPicker, setShowSongPicker] = useState(false);
  const [showMicRationale, setShowMicRationale] = useState(false);
  const [showInlineEditor, setShowInlineEditor] = useState(false);
  const [showPreparation, setShowPreparation] = useState(false);
  const [unsavedTake, setUnsavedTake] = useState<(Session & { recordingUri: string }) | null>(null);
  const [recoveringTake, setRecoveringTake] = useState(false);
  const [recoveredDraft, setRecoveredDraft] = useState<Storage.DraftSession | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const draft = await Storage.getDraftSession();
        if (!cancelled && draft) {
          const ageMs = Date.now() - draft.lastUpdatedAt;
          if (ageMs < 24 * 60 * 60 * 1000 && draft.durationSeconds >= 3) {
            setRecoveredDraft(draft);
          } else {
            await Storage.clearDraftSession();
          }
        }
      } catch {
        // Ignore.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const micRationaleSeenRef = useRef<boolean | null>(null);
  const [onboardingFlags, setOnboardingFlags] = useState<Storage.OnboardingFlags | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const flags = await Storage.getOnboardingFlags();
        if (!cancelled) {
          micRationaleSeenRef.current = flags.micRationaleShown;
          setOnboardingFlags(flags);
        }
      } catch {
        if (!cancelled) {
          micRationaleSeenRef.current = false;
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);
  const [liveTranscript, setLiveTranscript] = useState('');
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [liveTrackingSupported, setLiveTrackingSupported] = useState(false);
  const coachTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const cancelCountInRef = useRef(false);
  const coachHintTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const coachHintIndexRef = useRef(0);
  const liveRecognizerRef = useRef<any>(null);
  const liveRecognizerActiveRef = useRef(false);
  const liveRecognizerRestartRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const isRecording = recording.isRecording;
  const isPaused = recording.isPaused;
  useEffect(() => {
    setRecordingBusy(preparingRecording || isRecording || countInRemaining !== null || warmupPlaying || demoOpen);
    return () => setRecordingBusy(false);
  }, [setRecordingBusy, preparingRecording, isRecording, countInRemaining, warmupPlaying, demoOpen]);
  const screenFocused = useIsFocused();
  const duration = recording.duration;
  const pitchReading = usePitchDetection(isRecording && !isPaused);
  const vibratoReading = useVibratoDetection(pitchReading);

  const draftProgress = useRef({ transcript: '', duration: 0, markers: [] as number[] });
  useEffect(() => { draftProgress.current = { transcript: liveTranscript, duration, markers }; }, [liveTranscript, duration, markers]);
  useEffect(() => {
    if (!isRecording || !takeSnapshot) return;
    const startedAt = Date.now();
    const song = takeSnapshot.song;
    const interval = setInterval(() => {
      const progress = draftProgress.current;
      void Storage.saveDraftSession({
        songId: song.id, songTitle: song.title, startedAt, lastUpdatedAt: Date.now(),
        genre: song.genre, bpm: song.bpm, markers: progress.markers,
        transcript: progress.transcript, lyrics: song.lyrics, durationSeconds: progress.duration,
      });
    }, 5000);
    return () => clearInterval(interval);
  }, [isRecording, takeSnapshot]);

  const lyricsText = studioSong?.lyrics || '';
  const lyricsLines = useMemo(
    () => lyricsText.split('\n').filter(l => l.trim()),
    [lyricsText]
  );
  const bpmValue = validBpm(studioSong?.bpm);
  const beatMs = bpmValue ? 60000 / bpmValue : 700;
  const genre = studioSong?.genre || 'pop';
  const genreProfile = useMemo(() => getGenreProfile(genre), [genre]);
  const genreHints = useMemo(() => getGenreCoachHints(genre), [genre]);

  const feedbackThresholds = useMemo(() => {
    const baseConfirmed =
      settings.feedbackIntensity === 'high'
        ? 0.42
        : settings.feedbackIntensity === 'low'
          ? 0.28
          : 0.35;
    const baseUnclear =
      settings.feedbackIntensity === 'high'
        ? 0.2
        : settings.feedbackIntensity === 'low'
          ? 0.09
          : 0.12;
    const modeDelta = settings.liveMode === 'stability' ? 0.03 : -0.03;

    return {
      confirmed: Math.min(0.65, Math.max(0.2, baseConfirmed + modeDelta)),
      unclear: Math.min(0.45, Math.max(0.04, baseUnclear + modeDelta / 2)),
    };
  }, [settings.feedbackIntensity, settings.liveMode]);

  const coachIntervalMs =
    settings.feedbackIntensity === 'high'
      ? 2500
      : settings.feedbackIntensity === 'low'
        ? 6500
        : 4000;

  const liveProgress = useMemo(
    () =>
      getLiveLyricProgress(
        lyricsText,
        liveTranscript,
        settings.liveMode,
        settings.lyricsFollowSpeed
      ),
    [lyricsText, liveTranscript, settings.liveMode, settings.lyricsFollowSpeed]
  );
  const activeLineIndex = liveProgress.activeLineIndex;
  const activeWordIndex = liveProgress.activeWordIndex;

  const startMetronome = useCallback(async () => {
    if (bpmValue !== null) await startClick(bpmValue);
  }, [bpmValue, startClick]);

  useEffect(() => {
    if (!screenFocused) {
      setMetronomePreview(false);
      cancelCountInRef.current = true;
    }
    const shouldRun = screenFocused && settings.metronomeEnabled && bpmValue !== null &&
      !isPaused && !isAnalyzing && (metronomePreview || preparingRecording || isRecording);
    if (shouldRun) void startMetronome().catch(() => setMetronomePreview(false));
    else stopMetronome();
  }, [bpmValue, isAnalyzing, isPaused, isRecording, metronomePreview, preparingRecording, screenFocused, settings.metronomeEnabled, startMetronome, stopMetronome]);

  useEffect(() => {
    if (metronomeError) setToast({visible:true, message:metronomeError});
  }, [metronomeError]);

  // Haptics are an optional tactile cue; the audio runs on its own native clock.
  useEffect(() => {
    if (!settings.metronomeHaptics || !settings.metronomeEnabled ||
      !screenFocused || !isRecording || isPaused || bpmValue === null) return;
    const timer = setInterval(() => { void Haptics.selectionAsync(); }, beatMs);
    return () => clearInterval(timer);
  }, [beatMs, bpmValue, isPaused, isRecording, screenFocused, settings.metronomeEnabled, settings.metronomeHaptics]);

  useEffect(() => {
    if (lyricsText) {
      setLines(
        buildLiveLyricLines({
          lyrics: lyricsText,
          activeFlatIndex: liveProgress.activeFlatIndex,
          confirmedIndices: liveProgress.confirmedIndices,
          genre,
        })
      );
    } else {
      setLines([]);
    }
  }, [genre, liveProgress.activeFlatIndex, liveProgress.confirmedIndices, lyricsText]);

  useEffect(() => {
    const webGlobal = globalThis as {
      SpeechRecognition?: new () => any;
      webkitSpeechRecognition?: new () => any;
    };
    const SpeechRecognitionCtor =
      webGlobal.SpeechRecognition || webGlobal.webkitSpeechRecognition;
    setLiveTrackingSupported(Boolean(Platform.OS === 'web' && SpeechRecognitionCtor));
  }, []);

  useEffect(() => {
    if (Platform.OS !== 'web') {
      return;
    }

    const webGlobal = globalThis as {
      SpeechRecognition?: new () => any;
      webkitSpeechRecognition?: new () => any;
    };
    const SpeechRecognitionCtor =
      webGlobal.SpeechRecognition || webGlobal.webkitSpeechRecognition;

    if (!SpeechRecognitionCtor) {
      return;
    }

    const shouldTrack = isRecording && !isPaused;
    if (!shouldTrack) {
      if (liveRecognizerRestartRef.current) {
        clearTimeout(liveRecognizerRestartRef.current);
        liveRecognizerRestartRef.current = null;
      }
      if (liveRecognizerRef.current && liveRecognizerActiveRef.current) {
        try {
          liveRecognizerRef.current.stop();
        } catch {
          // Ignore stop errors from browser speech APIs.
        }
      }
      liveRecognizerActiveRef.current = false;
      return;
    }

    const recognizer = liveRecognizerRef.current ?? new SpeechRecognitionCtor();
    recognizer.continuous = true;
    recognizer.interimResults = true;
    recognizer.lang = resolveSpeechRecognitionLang(takeLanguage, takeAccentGoal);
    recognizer.onresult = (event: any) => {
      let transcript = '';
      for (let i = 0; i < event.results.length; i += 1) {
        const candidate = event.results[i]?.[0]?.transcript;
        if (typeof candidate === 'string') {
          transcript += `${candidate} `;
        }
      }
      setLiveTranscript(transcript.trim());
    };
    recognizer.onerror = () => {
      // Errors are expected in noisy environments and when permissions change.
    };
    recognizer.onend = () => {
      liveRecognizerActiveRef.current = false;
      if (!(isRecording && !isPaused)) {
        return;
      }
      if (liveRecognizerRestartRef.current) {
        clearTimeout(liveRecognizerRestartRef.current);
      }
      liveRecognizerRestartRef.current = setTimeout(() => {
        try {
          recognizer.start();
          liveRecognizerActiveRef.current = true;
        } catch {
          // Ignore restarts blocked by browser speech recognition state.
        }
      }, 200);
    };

    liveRecognizerRef.current = recognizer;
    if (!liveRecognizerActiveRef.current) {
      try {
        recognizer.start();
        liveRecognizerActiveRef.current = true;
      } catch {
        // Ignore start errors when browser speech recognition is busy.
      }
    }

    return () => {
      if (liveRecognizerRestartRef.current) {
        clearTimeout(liveRecognizerRestartRef.current);
        liveRecognizerRestartRef.current = null;
      }
      if (liveRecognizerRef.current && liveRecognizerActiveRef.current) {
        try {
          liveRecognizerRef.current.stop();
        } catch {
          // Ignore stop errors from browser speech APIs.
        }
        liveRecognizerActiveRef.current = false;
      }
    };
  }, [isPaused, isRecording, takeAccentGoal, takeLanguage]);

  useEffect(() => {
    if (isRecording && !isPaused) {
      coachTimerRef.current = setInterval(() => {
        const currentLine = lyricsLines[activeLineIndex] || '';
        const words = currentLine.split(' ').filter(w => w.trim());
        const currentWord = words[activeWordIndex] || '';
        const wordTip = currentWord ? getWordTipForGenre(currentWord, genre) : null;
        const fallbackHint =
          genreHints.length > 0
            ? genreHints[coachHintIndexRef.current % genreHints.length]
            : 'Keep airflow steady and diction clear';
        coachHintIndexRef.current += 1;
        const baseHint = wordTip || fallbackHint;
        const hint =
          settings.feedbackIntensity === 'high'
            ? `Focus: ${baseHint}`
            : settings.feedbackIntensity === 'low'
              ? baseHint.replace('! ', '')
              : baseHint;
        setCoachHint(hint);
        if (coachHintTimeoutRef.current) {
          clearTimeout(coachHintTimeoutRef.current);
        }
        coachHintTimeoutRef.current = setTimeout(() => setCoachHint(null), 2500);
      }, coachIntervalMs);
    } else {
      if (coachTimerRef.current) clearInterval(coachTimerRef.current);
      if (coachHintTimeoutRef.current) {
        clearTimeout(coachHintTimeoutRef.current);
        coachHintTimeoutRef.current = null;
      }
      setCoachHint(null);
    }
    return () => {
      if (coachTimerRef.current) clearInterval(coachTimerRef.current);
      if (coachHintTimeoutRef.current) {
        clearTimeout(coachHintTimeoutRef.current);
        coachHintTimeoutRef.current = null;
      }
    };
  }, [
    isRecording,
    isPaused,
    genreHints,
    genre,
    activeLineIndex,
    activeWordIndex,
    lyricsLines,
    coachIntervalMs,
    settings.feedbackIntensity,
  ]);

  useEffect(() => {
    if (!recording.error) return;
    if (recording.error === lastToastErrorRef.current) return;
    lastToastErrorRef.current = recording.error;
    setToast({ visible: true, message: recording.error });
  }, [recording.error]);

  useEffect(() => {
    if (isRecording && !isPaused) {
      const level = recording.audioLevel;
      if (level > feedbackThresholds.confirmed) {
        setQuality('good');
      } else if (level > feedbackThresholds.unclear) {
        setQuality('ok');
      } else {
        setQuality('poor');
      }
    }
  }, [isRecording, isPaused, recording.audioLevel, feedbackThresholds]);

  const recordingRedirectRef = useRef<'session' | 'practice'>('session');

  const handleStop = useCallback(async () => {
    const result = await recording.stop();
    if (liveRecognizerRestartRef.current) {
      clearTimeout(liveRecognizerRestartRef.current);
      liveRecognizerRestartRef.current = null;
    }
    if (liveRecognizerRef.current && liveRecognizerActiveRef.current) {
      try {
        liveRecognizerRef.current.stop();
      } catch {
        // Ignore stop errors from browser speech APIs.
      }
      liveRecognizerActiveRef.current = false;
    }

    const elapsed = result.durationSeconds;
    // `useRecording` tracks duration in whole seconds, so `> 3` effectively
    // requires 4+ seconds. Treat 3 seconds as the minimum valid take length.
    if (elapsed >= 3 && result.uri) {
      const sessionId = Storage.generateId();
      const take = {
        id: sessionId, songId: studioSong?.id, genre, bpm: bpmValue ?? undefined,
        title: `${studioSong?.title || 'Recording'} - Take`, duration: elapsed, date: Date.now(),
        recordingUri: result.uri, tags: ['practice', genreProfile.label.toLowerCase()],
        favorite: false, lyrics: lyricsText, markers,
        insights: { textAccuracy: 0, pronunciationClarity: 0, timingConsistency: 'low' as const, topToFix: [], analysisAvailable: false },
      };
      let audioSaved = false;
      try {
        setIsAnalyzing(true);
        // Persist the original audio before optional analysis or navigation.
        const audio = await Storage.saveRecordedSession(take);
        const { recordingUri } = audio;
        audioSaved = true;
        let resolvedAnalysis: Session['analysis'];

        let resolvedInsights: Session['insights'] | null = null;
        let resolvedTranscript = liveTranscript.trim();

        if (CLOUD_PRACTICE_ANALYSIS_ENABLED && recordingUri && settings.cloudAnalysisEnabled) {
          const scored = await analyzeSessionRecording({
            recordingUri,
            token: await getToken(),
            lyrics: lyricsText,
            durationSeconds: elapsed,
            language: resolveSttLanguageCode(takeLanguage),
            accentGoal: takeAccentGoal,
          });
          if (scored) {
            resolvedInsights = scored.insights;
            resolvedTranscript = scored.transcript;
            resolvedAnalysis = {provider:'openai',language:takeLanguage,analysedAt:Date.now(),comparison:scored.comparison};
          }
        }

        if (!resolvedInsights && liveTranscript.trim() && lyricsText.trim()) {
          try {
            const comparison = matchLyricTranscript(lyricsText, liveTranscript);
            resolvedInsights = {textAccuracy:comparison.score,pronunciationClarity:0,
              timingConsistency:'low',analysisAvailable:true,
              topToFix:comparison.wordsToCheck.map(word=>({word,reason:'Not matched in the transcript. Listen back and check this word.'}))};
            resolvedAnalysis={provider:'browser-speech',language:takeLanguage,analysedAt:Date.now(),comparison};
          } catch { /* Unusable recognition leaves the take available for a manual retry. */ }
        }

        if (!resolvedInsights) {
          resolvedInsights = {
            textAccuracy: 0, pronunciationClarity: 0,
            timingConsistency: 'low', topToFix: [], analysisAvailable: false,
          };
        }
        resolvedInsights.analysisAvailable = Boolean(resolvedAnalysis);
        if (!resolvedInsights.analysisAvailable) resolvedInsights.topToFix = [];

        const session: Session = {
          ...take,
          ...audio,
          insights: resolvedInsights,
          transcript: resolvedTranscript || undefined,
          analysis: resolvedAnalysis,
        };
        addSession(session);
        // Persist immediately so a hard navigation doesn't drop the new session.
        await Storage.saveSession(session);
        void Storage.clearDraftSession();
        void ingestSessionLearningEvent({ session });
        const dest = recordingRedirectRef.current;
        recordingRedirectRef.current = 'session';
        if (dest === 'practice') {
          router.push({ pathname: '/practice/[id]', params: { id: session.id } });
        } else {
          router.push({ pathname: '/session/[id]', params: { id: session.id, fromRecording: '1' } });
        }
      } catch {
        if (audioSaved) {
          setToast({ visible: true, message: 'Your recording is saved in Sessions. Open it there to review it.' });
        } else {
          setUnsavedTake(take);
          setToast({ visible: true, message: 'Could not save this take. Keep this screen open to recover it.' });
        }
      } finally {
        setIsAnalyzing(false);
      }
    } else {
      setToast({
        visible: true,
        message: result.uri?'Record at least 3 seconds to save a take.':'No recording was returned. Please try again.',
      });
    }

    setLiveTranscript('');
    setMarkers([]);
    setTakeSnapshot(null);
    setCountInRemaining(null);
  }, [
    studioSong, bpmValue,
    getToken,
    addSession,
    genre,
    genreProfile.label,
    markers,
    liveTranscript,
    lyricsText,
    recording,
    takeAccentGoal,
    settings.cloudAnalysisEnabled,
    takeLanguage,
  ]);

  const handleRecordPress = async (restart = false) => {
    if (unsavedTake) {
      setToast({ visible: true, message: 'Save the previous take before recording again.' });
      return;
    }
    if (isAnalyzing) {
      return;
    }

    if (countInRemaining !== null) {
      cancelCountInRef.current = true;
      setCountInRemaining(null);
      stopMetronome();
      return;
    }
    if (recordPressBusy.current) return;

    if (!isRecording || restart) {
      const isAutomatedBrowser =
        Platform.OS === 'web' &&
        typeof navigator !== 'undefined' &&
        (navigator as Navigator & { webdriver?: boolean }).webdriver === true;
      if (
        !isAutomatedBrowser &&
        recording.hasPermission !== true &&
        micRationaleSeenRef.current === false
      ) {
        micRationaleSeenRef.current = true;
        void Storage.updateOnboardingFlags({ micRationaleShown: true });
        setShowMicRationale(true);
        return;
      }

      if (!studioSong) return;
      const snapshot = restart && takeSnapshot ? takeSnapshot : {
        song: { ...studioSong }, language: settings.language, accentGoal: settings.accentGoal,
      };
      setTakeSnapshot(snapshot);
      let started = false;
      recordPressBusy.current = true;
      setPreparingRecording(true);
      setMetronomePreview(false);
      cancelCountInRef.current = false;
      try {
      setLiveTranscript('');
      coachHintIndexRef.current = 0;

      if (settings.metronomeEnabled && bpmValue) {
        await startMetronome();
      }

      if (settings.countIn > 0) {
        for (let beat = settings.countIn; beat > 0; beat -= 1) {
          setCountInRemaining(beat);
          if (!settings.metronomeEnabled || !bpmValue) {
            Haptics.selectionAsync();
          }
          await new Promise((resolve) => setTimeout(resolve, beatMs));
          if (cancelCountInRef.current) {
            return;
          }
        }
      }

      if (cancelCountInRef.current) return;
      setCountInRemaining(null);
      setMarkers([]);
      started = await recording.start();
      if (!started) stopMetronome();
      } catch (error) {
        stopMetronome();
        setToast({visible:true, message:error instanceof Error ? error.message : 'Could not start recording.'});
      } finally {
        if (!started) setTakeSnapshot(null);
        recordPressBusy.current = false;
        setPreparingRecording(false);
        setCountInRemaining(null);
      }
    } else {
      await recording.togglePause();
    }
  };

  const handleRestart = async () => {
    try {
      await recording.stop();
    } catch {
      // Ignore stop errors while discarding take.
    }
    if (liveRecognizerRestartRef.current) {
      clearTimeout(liveRecognizerRestartRef.current);
      liveRecognizerRestartRef.current = null;
    }
    if (liveRecognizerRef.current && liveRecognizerActiveRef.current) {
      try {
        liveRecognizerRef.current.stop();
      } catch {
        // Ignore.
      }
      liveRecognizerActiveRef.current = false;
    }
    setLiveTranscript('');
    setCoachHint(null);
    coachHintIndexRef.current = 0;
    void Storage.clearDraftSession();
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    await handleRecordPress(true);
  };

  const handleMarker = () => {
    if (!isRecording || isPaused) return;
    setMarkers(previous => previous.includes(duration) ? previous : [...previous, duration]);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  };

  const formatTime = (s: number) => {
    const m = Math.floor(s / 60);
    const sec = s % 60;
    return `${m}:${sec.toString().padStart(2, '0')}`;
  };

  const recoverTake = async (download: boolean) => {
    if (!unsavedTake || recoveringTake) return;
    setRecoveringTake(true);
    try {
      if (download) {
        const response = await fetch(unsavedTake.recordingUri);
        if (!response.ok) throw new Error('Could not read recording');
        const blob = await response.blob();
        const extension = blob.type.includes('mp4') ? 'm4a' : blob.type.includes('ogg') ? 'ogg' : 'webm';
        downloadBlob(blob, `easeverse-${unsavedTake.id}.${extension}`);
      } else {
        const audio = await Storage.saveRecordedSession(unsavedTake);
        addSession({ ...unsavedTake, ...audio });
        router.push({ pathname: '/session/[id]', params: { id: unsavedTake.id } });
      }
      setUnsavedTake(null);
      void Storage.clearDraftSession();
    } catch {
      setToast({ visible: true, message: 'This take is still open. Free up storage and try again.' });
    } finally {
      setRecoveringTake(false);
    }
  };

  const takeRecovery = unsavedTake && (
    <View style={styles.draftBanner}>
      <View style={{ flex: 1 }}>
        <Text accessibilityRole="alert" style={styles.draftBannerTitle}>Your take could not be saved</Text>
        <Text style={styles.draftBannerSubtitle}>Keep this screen open until you have a copy.</Text>
        <Pressable accessibilityRole="button" disabled={recoveringTake} onPress={() => void recoverTake(false)} style={{ minHeight: 44, justifyContent: 'center' }}>
          <Text style={styles.draftBannerTitle}>Retry saving take</Text>
        </Pressable>
        {Platform.OS === 'web' && <Pressable accessibilityRole="button" disabled={recoveringTake} onPress={() => void recoverTake(true)} style={{ minHeight: 44, justifyContent: 'center' }}>
          <Text style={styles.draftBannerTitle}>Download audio file</Text>
        </Pressable>}
      </View>
    </View>
  );

  const prepareVoiceMemo = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    const now = Date.now();
    const memo: Song = {
      id: Storage.generateId(),
      title: `Vokalidé · ${new Date(now).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`,
      lyrics: '', genre: 'pop', sections: [], createdAt: now, updatedAt: now,
    };
    addSong(memo);
    setActiveSong(memo);
  };
  const personalSetup = onboardingFlags && !onboardingFlags.checklistDismissed ? (
        <OnboardingChecklist
          collapsible
          steps={[
            {
              id: 'language',
              label: `Choose language (${settings.language})`,
              done: onboardingFlags.languageConfirmed,
              onPress: () => {
                void Storage.updateOnboardingFlags({ languageConfirmed: true }).then(
                  setOnboardingFlags,
                );
                router.push('/(tabs)/profile');
              },
            },
            {
              id: 'accent',
              label: `Choose accent goal (${settings.accentGoal})`,
              done: onboardingFlags.accentConfirmed,
              onPress: () => {
                void Storage.updateOnboardingFlags({ accentConfirmed: true }).then(
                  setOnboardingFlags,
                );
                router.push('/(tabs)/profile');
              },
            },
            {
              id: 'firstTake',
              label: 'Record your first take',
              done: sessions.length > 0,
              onPress: !activeSong ? prepareVoiceMemo : undefined,
            },
          ] satisfies ChecklistStep[]}
          onDismiss={() => {
            void Storage.updateOnboardingFlags({ checklistDismissed: true }).then(
              setOnboardingFlags,
            );
          }}
        />
      ) : null;

  const draftNotice = recoveredDraft ? (
            <View style={styles.draftBanner}>
              <Ionicons aria-hidden name="time-outline" size={18} color={Colors.gradientMid} />
              <View style={{flex: 1}}><Text style={styles.draftBannerTitle}>Draft recovered</Text>
                <Text style={styles.draftBannerSubtitle}>Your last take{recoveredDraft.songTitle ? ` of “${recoveredDraft.songTitle}”` : ''} ran about {Math.round(recoveredDraft.durationSeconds)}s.</Text></View>
              <Pressable accessibilityRole="button" accessibilityLabel="Dismiss draft recovery"
                style={{minHeight:44,minWidth:44,alignItems:'center',justifyContent:'center'}}
                onPress={() => {void Storage.clearDraftSession();setRecoveredDraft(null);}}>
                <Ionicons aria-hidden name="close" size={20} color={Colors.textSecondary} />
              </Pressable>
            </View>
          ) : null;

  if (!studioSong && !isRecording && !isAnalyzing && countInRemaining === null) {
    return (
      <View style={styles.container}>
        <SingStartScreen onDemo={() => setDemoOpen(true)} onCaptureIdea={prepareVoiceMemo} onChooseSong={() => setShowSongPicker(true)}
          onboarding={<>{personalSetup}{AUTH_CONFIGURED ? <StudioOnboardingChecklist /> : null}</>}
          notices={<>{takeRecovery}{AUTH_CONFIGURED ? <WhatsNewBanner /> : null}{draftNotice}</>}
        />
        {demoOpen && <SingDemo onClose={() => setDemoOpen(false)}/>}
        <SongPickerModal visible={showSongPicker} songs={songs} onSelect={setActiveSong} onClose={() => setShowSongPicker(false)} />
      </View>
    );
  }

  const wide = responsive.width >= 900;
  const locked = preparingRecording || isRecording || isAnalyzing || countInRemaining !== null;
  const switchMetronome = () => {
    if (!bpmValue) {
      setToast({ visible: true, message: missingTempoMessage });
      return;
    }
    const enabled = !settings.metronomeEnabled;
    updateSettings({ metronomeEnabled: enabled });
    void Haptics.selectionAsync();
    setMetronomePreview(enabled);
    if (enabled) void startMetronome().catch(() => setMetronomePreview(false));
    else stopMetronome();
  };

  const transport = <SingTransport isRecording={isRecording} isPaused={isPaused} busy={preparingRecording || isAnalyzing}
    countIn={countInRemaining} state={recording.error ? 'Mikrofonfeil' : countInRemaining !== null ? 'Inntelling · ' + countInRemaining
      : isAnalyzing ? 'Behandler' : isPaused ? 'På pause' : isRecording ? 'Tar opp' : 'Klar'}
    time={formatTime(isRecording ? duration : 0)} level={recording.audioLevel} quality={quality}
    feedback={recording.error || (isAnalyzing ? 'Lagrer opptaket …' : isPaused ? 'Fortsett opptaket, eller trykk Stopp for å høre gjennom.' : null)}
    markerCount={markers.length} onRecord={handleRecordPress} onMarker={handleMarker} onRestart={handleRestart}
    onStop={() => { recordingRedirectRef.current = 'session'; void handleStop(); }}
    onPractice={() => { recordingRedirectRef.current = 'practice'; void handleStop(); }} />;

  const recordingSetup = <View style={styles.panel}>
    <View style={styles.panelHeading}><Text accessibilityRole="header" style={styles.panelTitle}>Opptaksoppsett</Text>
      <Ionicons aria-hidden name="options-outline" size={20} color={Colors.textSecondary}/></View>
    <Text style={styles.field}>Lydkilde</Text>
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}><View style={styles.source}><Ionicons aria-hidden name="mic-outline" size={19} color={Colors.gradientMid}/><Text style={styles.label}>Mikrofon</Text></View>
      <Pressable accessibilityRole="button" accessibilityLabel="Prøv demolyd" disabled={locked} style={styles.heroAction}
        onPress={() => { setMetronomePreview(false); stopMetronome(); setDemoOpen(true); }}>
        <Ionicons aria-hidden name="musical-notes-outline" size={17} color={Colors.gradientMid}/><Text style={styles.link}>Prøv demolyd</Text></Pressable></View>
    <Text style={styles.detail}>{recording.hasPermission ? 'Mikrofonen er tilgjengelig.' : 'Gi mikrofontilgang når du starter det første opptaket.'}</Text>
    <View style={styles.setupLine}><Text style={styles.label}>Låttempo</Text>
      <Text style={styles.detail}>{bpmValue ? bpmValue + ' BPM' : 'Ikke angitt'}</Text></View>
    <View style={styles.setupLine}><Text style={styles.label}>Inntelling</Text>
      <View style={styles.choiceRow}>{([0, 2, 4] as const).map(count => <Pressable key={count} accessibilityRole="button"
        accessibilityLabel={count ? count + ' slag' : 'Ingen inntelling'} accessibilityState={{ selected: settings.countIn === count, disabled: locked }}
        aria-pressed={settings.countIn === count} disabled={locked} style={[styles.beatChoice, count === settings.countIn && styles.selected]}
        onPress={() => updateSettings({ countIn: count })}><Text style={styles.label}>{count || 'Av'}</Text></Pressable>)}</View></View>
    <View style={styles.setupLine}><Text style={styles.label}>Metronom</Text>
      <Pressable accessibilityRole="switch" accessibilityLabel="Metronom" accessibilityState={{ checked: !!bpmValue && settings.metronomeEnabled, disabled: locked }}
        aria-checked={!!bpmValue && settings.metronomeEnabled} onPress={switchMetronome} disabled={locked} style={styles.switchTarget}>
        <View style={[styles.switchTrack, bpmValue && settings.metronomeEnabled ? styles.trackOn : null]}><View style={styles.switchDot}/></View>
      </Pressable></View>
  </View>;

  const prepare = <View style={styles.panel}>
    <Pressable accessibilityRole="button" accessibilityLabel="Før du synger" accessibilityState={{ expanded: showPreparation, disabled: locked }} aria-expanded={showPreparation}
      disabled={locked} onPress={() => setShowPreparation(!showPreparation)} style={styles.panelHeading}>
      <Ionicons aria-hidden name="pulse-outline" size={22} color={Colors.gradientMid}/><Text style={[styles.panelTitle, { flex: 1 }]}>Før du synger</Text>
      <Ionicons aria-hidden name={showPreparation ? 'chevron-up' : 'chevron-down'} size={17} color={Colors.textSecondary}/></Pressable>
    {showPreparation && <>
      {([
        ['Oppvarming', 'mic-outline', '/warmup'],
        ['Finn fokus', 'leaf-outline', '/mindfulness'],
        ['Timing med EasePocket', 'timer-outline', '/easepocket'],
      ] as const).map(([title, icon, href]) => <Pressable accessibilityRole="button" accessibilityLabel={title} disabled={locked} key={href}
        style={styles.shortcut} onPress={() => router.push(href)}>
        <Ionicons aria-hidden name={icon} size={19} color={Colors.gradientMid}/><Text style={styles.label}>{title}</Text>
      </Pressable>)}
      {personalSetup}
      {AUTH_CONFIGURED && <><StudioOnboardingChecklist/><WhatsNewBanner/></>}
      {onboardingFlags && !onboardingFlags.postureReminderDismissed && <PostureReminder onDismiss={() => {
        void Storage.updateOnboardingFlags({ postureReminderDismissed: true }).then(setOnboardingFlags);
      }}/>}
    </>}
  </View>;

  return (
    <View style={styles.container}>
      <Toast visible={toast.visible} message={toast.message} variant={toast.message === missingTempoMessage ? 'info' : 'error'}
        duration={toast.message === missingTempoMessage ? 8000 : 2800} onHide={() => setToast(current => ({ ...current, visible: false }))}/>
      <ScrollView style={styles.scroll} contentContainerStyle={[styles.scrollContent, { paddingHorizontal: responsive.contentPadding }]}
        testID="sing-content" keyboardShouldPersistTaps="handled">
        <View style={styles.workspace}>
          {takeRecovery}
          {draftNotice}
          <StudioHero title={studioSong?.title || 'Vokalidé'} eyebrow="Valgt låt"
            image={require('@/assets/images/studio-preparation-amber-v1.jpg')}>
            <View style={styles.songActions}>
              <Text style={styles.meta}>{genreProfile.label}{bpmValue ? ' · ' + bpmValue + ' BPM' : ''}</Text>
              <Pressable accessibilityRole="button" accessibilityLabel="Bytt låt" disabled={locked} style={styles.heroAction} onPress={() => setShowSongPicker(true)}>
                <Ionicons aria-hidden name="swap-vertical" size={16} color={Colors.gradientMid}/><Text style={styles.link}>Bytt låt</Text></Pressable>
              <Pressable accessibilityRole="button" accessibilityLabel="Ny vokalidé" disabled={locked || !!unsavedTake} style={styles.heroAction} onPress={prepareVoiceMemo}>
                <Ionicons aria-hidden name="mic-outline" size={16} color={Colors.gradientMid}/><Text style={styles.link}>Ny vokalidé</Text></Pressable>
            </View>
          </StudioHero>
          <StudioColumns primary={<>
            <SingLyricsPanel key={studioSong?.id} lines={lines} liveLine={activeLineIndex}
              followsVoice={isRecording && liveTrackingSupported && !!liveTranscript.trim()} editable={!locked} onEdit={() => setShowInlineEditor(true)}/>
            {isRecording && !isPaused && <PitchOverlay reading={pitchReading} vibrato={vibratoReading}/>}
            {!!coachHint && <CoachPill hint={coachHint} visible/>}
            {wide && transport}
          </>} secondary={<>{recordingSetup}{!locked && !demoOpen && screenFocused && <SingWarmup onPlaying={setWarmupPlaying}/>}{prepare}</>}/>
        </View>
      </ScrollView>
      {!wide && <View style={styles.dock}>{transport}</View>}
      {demoOpen && screenFocused && <SingDemo onClose={() => setDemoOpen(false)}/>}
      <SongPickerModal
        visible={showSongPicker}
        songs={songs}
        activeSongId={activeSong?.id}
        onSelect={(song) => setActiveSong(song)}
        onClose={() => setShowSongPicker(false)}
      />

      {activeSong ? (
        <InlineLyricsEditor
          visible={showInlineEditor}
          initialLyrics={activeSong.lyrics}
          title={activeSong.title}
          onCancel={() => setShowInlineEditor(false)}
          onSave={(lyrics) => {
            updateSong({ ...activeSong, lyrics, updatedAt: Date.now() });
            setShowInlineEditor(false);
          }}
        />
      ) : null}

      <MicPermissionRationale
        visible={showMicRationale}
        onAllow={() => {
          setShowMicRationale(false);
          void recording.requestPermission().then((granted) => {
            if (granted) {
              void handleRecordPress();
            }
          });
        }}
        onCancel={() => setShowMicRationale(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, minHeight: 0, backgroundColor: Colors.background },
  scroll: { flex: 1 },
  scrollContent: { paddingTop: 14, paddingBottom: 18 },
  workspace: { width: '100%', maxWidth: 1210, alignSelf: 'center', gap: 15 },
  panel: { minWidth: 0, borderRadius: 14, borderWidth: 1, borderColor: Colors.borderGlass, backgroundColor: Colors.surface, paddingHorizontal: 16, paddingBottom: 8 },
  panelHeading: { minHeight: 52, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 9 },
  panelTitle: { color: Colors.textPrimary, fontFamily: 'Inter_600SemiBold', fontSize: 17 },
  field: { color: Colors.textSecondary, fontFamily: 'Inter_600SemiBold', fontSize: 12, marginBottom: 8 },
  source: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 11, minHeight: 40, backgroundColor: Colors.accentSubtle, borderColor: Colors.accentBorder, borderWidth: 1, borderRadius: 8, marginBottom: 6 },
  label: { color: Colors.textPrimary, fontSize: 13, fontFamily: 'Inter_600SemiBold' },
  detail: { color: Colors.textTertiary, fontSize: 12, lineHeight: 18, marginVertical: 4 },
  setupLine: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 51, borderTopWidth: 1, borderColor: Colors.borderGlass, marginTop: 5, gap: 5 },
  choiceRow: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  beatChoice: { minWidth: 44, minHeight: 44, borderRadius: 8, justifyContent: 'center', alignItems: 'center' },
  selected: { backgroundColor: Colors.accentSubtle, borderWidth: 1, borderColor: Colors.accentBorder },
  switchTarget: { width: 48, minHeight: 44, justifyContent: 'center', alignItems: 'flex-end' },
  switchTrack: { width: 37, height: 22, borderRadius: 12, backgroundColor: '#454248', justifyContent: 'center', paddingHorizontal: 3 },
  trackOn: { backgroundColor: Colors.gradientMid, alignItems: 'flex-end' },
  switchDot: { width: 16, height: 16, borderRadius: 8, backgroundColor: '#f8eee4' },
  songActions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 12 },
  heroAction: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 44 },
  meta: { color: Colors.textSecondary, fontSize: 14 },
  link: { color: Colors.gradientMid, fontSize: 13, fontFamily: 'Inter_600SemiBold' },
  shortcut: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 46, borderTopWidth: 1, borderColor: Colors.borderGlass },
  dock: { backgroundColor: Colors.background, paddingHorizontal: 10, paddingVertical: 5 },
  draftBanner: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: 10, backgroundColor: Colors.accentSubtle },
  draftBannerTitle: { color: Colors.textPrimary, fontFamily: 'Inter_600SemiBold', fontSize: 14 },
  draftBannerSubtitle: { color: Colors.textSecondary, fontSize: 12, lineHeight: 18 },
});
