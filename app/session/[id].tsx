import { PracticeAnalysisPanel } from '@/components/PracticeAnalysisPanel';
import React, { useMemo, useState, useEffect } from 'react';
import {
  StyleSheet,
  Text,
  View,
  ScrollView,
  Pressable,
  Platform,
  ActivityIndicator,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLocalSearchParams, router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';
import { useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import Colors from '@/constants/colors';
import { getGenreProfile } from '@/constants/genres';
import WaveformTimeline from '@/components/WaveformTimeline';
import Toast from '@/components/Toast';
import { downloadBlob, trimAudioToWavBlob } from '@/lib/trim-audio';
import { useApp } from '@/lib/AppContext';
import { useSessionAudioUri } from '@/lib/useSessionAudioUri';
import { goBackWithFallback } from '@/lib/navigation';
import { usePronunciationCoach } from '@/lib/usePronunciationCoach';
import { scaledIconSize, tierValue, useResponsiveLayout } from '@/lib/responsive';
import { useIsFocused } from '@react-navigation/native';
import { hasNoSharedLyricWords } from '@/shared/lyric-match';

function InsightCard({ label, value, color }: { label: string; value: string; color: string }) {
  return (
    <View style={styles.insightCard} accessible accessibilityLabel={`${label}: ${value}`} testID={`session-insight-${label.toLowerCase().replace(/ /g, "-")}`}>
      <Text style={styles.insightLabel}>{label}</Text>
      <Text style={[styles.insightValue, { color }]}>{value}</Text>
    </View>
  );
}

function FixItem({ word, reason, index, onPronounce, isActive, coachState, coachResult, coachError }: {
  word: string;
  reason: string;
  index: number;
  onPronounce: (word: string) => void;
  isActive: boolean;
  coachState: string;
  coachResult: { phonetic: string; tip: string; slow: string } | null;
  coachError:string|null;
}) {
  const responsive = useResponsiveLayout();
  const iconSize = Math.max(24,scaledIconSize(16, responsive));
  const detailIconSize = scaledIconSize(10, responsive);
  const replayIconSize = scaledIconSize(9, responsive);

  return (
    <View>
      <Pressable
        style={({pressed})=>[styles.fixItem,pressed&&{backgroundColor:Colors.accentSubtle}]}
        onPress={() => {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
          onPronounce(word);
        }}
        accessibilityRole="button"
        accessibilityLabel={isActive&&(coachState==='playing'||coachState==='loading')?`Stop pronunciation example for ${word}`:`Hear pronunciation example for ${word}`}
        accessibilityHint="Speaks an example using your device’s speech voice. This is not a clip from your recording."
      >
        <View style={styles.fixIndex}>
          <Text style={styles.fixIndexText}>{index + 1}</Text>
        </View>
        <View style={styles.fixContent}>
          <Text style={styles.fixWord}>{word}</Text>
          <Text style={styles.fixReason}>{reason}</Text>
        </View>
        {isActive && coachState === 'loading' ? (
          <ActivityIndicator size="small" color={Colors.gradientStart} />
        ) : (
          <Ionicons name={isActive&&coachState==='playing'?'stop-circle-outline':'volume-high-outline'} size={iconSize} color={Colors.gradientStart} />
        )}
      </Pressable>
      {isActive&&(coachState==='loading'||coachState==='playing')&&<View style={styles.coachPanel} accessibilityLiveRegion="polite"><Text style={styles.coachTip}>{coachState==='loading'?'Preparing example pronunciation…':'Playing example pronunciation…'} Tap the word again to stop.</Text></View>}
      {isActive&&coachError&&<View style={styles.coachPanel}><Text style={styles.coachError} accessibilityRole="alert">{coachError}</Text><Pressable style={styles.replayBtn} onPress={()=>onPronounce(word)} accessibilityRole="button" accessibilityLabel={`Retry pronunciation for ${word}`}><Text style={styles.replayText}>Try again</Text></Pressable></View>}
      {isActive && coachResult && (
        <View style={styles.coachPanel}>
          {!!coachResult.phonetic&&<View style={styles.coachPhoneticRow}>
            <Ionicons name="ear-outline" size={detailIconSize} color={Colors.gradientEnd} />
            <Text style={styles.coachPhonetic}>{coachResult.phonetic}</Text>
            {coachState === 'playing' && (
              <View style={styles.speakingIndicator}>
                <View style={[styles.speakingBar, styles.speakingBar1]} />
                <View style={[styles.speakingBar, styles.speakingBar2]} />
                <View style={[styles.speakingBar, styles.speakingBar3]} />
              </View>
            )}
          </View>}
          <Text style={styles.coachTip}>{coachResult.tip}</Text>
          <Pressable
            style={styles.replayBtn}
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
              onPronounce(word);
            }}
            accessibilityRole="button"
            accessibilityLabel={`Replay pronunciation for ${word}`}
            accessibilityHint="Plays the pronunciation guidance again"
          >
            <Ionicons name="reload" size={replayIconSize} color={Colors.gradientStart} />
            <Text style={styles.replayText}>Replay</Text>
          </Pressable>
        </View>
      )}
    </View>
  );
}

export default function SessionReviewScreen() {
  const insets = useSafeAreaInsets();
  const responsive = useResponsiveLayout();
  const { id, fromRecording } = useLocalSearchParams<{ id: string; fromRecording?: string }>();
  const { sessions, toggleFavorite, updateSession, settings } = useApp();
  const coach = usePronunciationCoach();
  const [showGenreTips, setShowGenreTips] = useState(false);
  const [activeFixWord, setActiveFixWord] = useState<string | null>(null);
  const [showAddedToast, setShowAddedToast] = useState(false);
  const [waveformProgress, setWaveformProgress] = useState(0);
  const [playbackError, setPlaybackError] = useState('');
  const [footerHeight,setFooterHeight]=useState(100);
  const [audioAttempt, setAudioAttempt] = useState(0);
  const focused = useIsFocused();
  type TrimMarks = { start: number | null; end: number | null };
  const [trimMarks, setTrimMarks] = useState<TrimMarks>({ start: null, end: null });
  const [trimHistory, setTrimHistory] = useState<TrimMarks[]>([]);
  const [trimRedo, setTrimRedo] = useState<TrimMarks[]>([]);
  const trimStartSec = trimMarks.start;
  const trimEndSec = trimMarks.end;
  const commitTrim = (next: TrimMarks) => {
    setTrimHistory((prev) => [...prev, trimMarks].slice(-20));
    setTrimRedo([]);
    setTrimMarks(next);
  };
  const undoTrim = () => {
    setTrimHistory((prev) => {
      if (prev.length === 0) return prev;
      const last = prev[prev.length - 1];
      setTrimRedo((r) => [trimMarks, ...r].slice(0, 20));
      setTrimMarks(last);
      return prev.slice(0, -1);
    });
  };
  const redoTrim = () => {
    setTrimRedo((prev) => {
      if (prev.length === 0) return prev;
      const next = prev[0];
      setTrimHistory((h) => [...h, trimMarks].slice(-20));
      setTrimMarks(next);
      return prev.slice(1);
    });
  };
  const [trimBusy, setTrimBusy] = useState(false);
  const [trimError, setTrimError] = useState<string | null>(null);

  useEffect(() => {
    if (fromRecording === '1') {
      setShowAddedToast(true);
    }
  }, [fromRecording]);

  const session = useMemo(() => sessions.find(s => s.id === id), [sessions, id]);

  const handlePronounce = (word: string) => {
    if(activeFixWord===word&&(coach.state==='playing'||coach.state==='loading')){coach.dismiss();setActiveFixWord(null);return;}
    player.pause();
    setActiveFixWord(word);
    coach.pronounce(word, undefined, session?.genre);
  };

  const playbackUri = useSessionAudioUri(session?.id, session?.recordingUri, session?.recordingStorage === 'indexeddb', audioAttempt);
  const sessionAudioSource = useMemo(() => playbackUri ? { uri: playbackUri } : null, [playbackUri]);
  const player = useAudioPlayer(sessionAudioSource);
  const playerStatus = useAudioPlayerStatus(player);
  const genreProfile = useMemo(() => session?.genre ? getGenreProfile(session.genre) : null, [session?.genre]);

  const webTopInset = 0;
  const webBottomInset = Platform.OS === 'web' ? 34 : 0;
  const hasRecording = Boolean(session?.recordingUri);
  const hasWebLocalRecordingUri =
    Platform.OS === 'web' &&
    typeof session?.recordingUri === 'string' &&
    /^(file|content):\/\//i.test(session.recordingUri);
  const canPlayRecording = hasRecording && !hasWebLocalRecordingUri;
  useEffect(() => {
    if (!focused) { try { player.pause(); } catch {} }
  }, [focused, player]);
  useEffect(() => {
    setPlaybackError('');
    if (!canPlayRecording || playerStatus.isLoaded) return;
    const timer = setTimeout(() => setPlaybackError('Could not load this recording. Try again.'), 10000);
    return () => clearTimeout(timer);
  }, [canPlayRecording, playerStatus.isLoaded, session?.id, audioAttempt]);
  const horizontalInset = responsive.contentPadding;
  const contentMaxWidth = responsive.contentMaxWidth;
  const sectionWrapStyle = useMemo(
    () => ({ width: '100%' as const, maxWidth: contentMaxWidth, alignSelf: 'center' as const }),
    [contentMaxWidth]
  );
  const backIconSize = tierValue(responsive.tier, [30, 34, 38, 44, 52, 62, 74]);
  const scaledIcon = useMemo(
    () => (size: number) => scaledIconSize(size, responsive),
    [responsive]
  );

  useEffect(() => {
    const effectiveDuration =
      playerStatus.duration && playerStatus.duration > 0
        ? playerStatus.duration
        : session?.duration ?? 0;
    if (!effectiveDuration || !Number.isFinite(effectiveDuration)) {
      return;
    }
    const next = Math.max(
      0,
      Math.min(1, (playerStatus.currentTime || 0) / effectiveDuration)
    );
    setWaveformProgress(next);
  }, [playerStatus.currentTime, playerStatus.duration, session?.duration]);

  if (!session) {
    return (
      <View style={[styles.container, { paddingTop: insets.top + webTopInset }]}>
        <View style={[styles.topBar, sectionWrapStyle, { paddingHorizontal: horizontalInset }]}>
          <Pressable
            onPress={() => goBackWithFallback(router, '/sessions')}
            hitSlop={12}
            style={styles.backButton}
            accessibilityRole="button"
            accessibilityLabel="Go back"
            accessibilityHint="Returns to the previous screen"
          >
            <Ionicons name="arrow-back" size={backIconSize} color={Colors.textPrimary} />
          </Pressable>
        </View>
        <View style={styles.notFound}>
          <Text style={styles.notFoundText}>Session not found</Text>
        </View>
      </View>
    );
  }

  const formatDuration = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${m}:${s.toString().padStart(2, '0')}`;
  };

  const formatDate = (ts: number) => {
    return new Date(ts).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  const getAccuracyColor = (v: number) => {
    if (v >= 85) return Colors.successUnderline;
    if (v >= 70) return Colors.warningUnderline;
    return Colors.dangerUnderline;
  };
  const noSharedWords = hasNoSharedLyricWords(session.analysis?.comparison);


  return (
    <View style={[styles.container, { paddingTop: insets.top + webTopInset }]}>
      <View style={[styles.topBar, sectionWrapStyle, { paddingHorizontal: horizontalInset }]}>
        <Pressable
            onPress={() => goBackWithFallback(router, '/sessions')}
          hitSlop={12}
          style={styles.backButton}
          accessibilityRole="button"
          accessibilityLabel="Go back"
          accessibilityHint="Returns to sessions"
        >
          <Ionicons name="arrow-back" size={backIconSize} color={Colors.textPrimary} />
        </Pressable>
        <Text style={styles.topBarTitle} numberOfLines={1} accessibilityRole="header">Session Review</Text>
        <Pressable
          onPress={() => {
            Haptics.selectionAsync();
            toggleFavorite(session.id);
          }}
          style={({ pressed }) => [
            { width: 44, height: 44, alignItems: 'center' as const, justifyContent: 'center' as const },
            pressed && { opacity: 0.6 },
          ]}
          accessibilityRole="button"
          accessibilityLabel={session.favorite ? 'Remove from favorites' : 'Mark as favorite'}
          accessibilityState={{ selected: session.favorite }}
          testID="favorite-toggle"
        >
          <Ionicons
            name={session.favorite ? 'star' : 'star-outline'}
            size={backIconSize}
            color={session.favorite ? Colors.warningUnderline : Colors.textPrimary}
          />
        </Pressable>
      </View>

      {showAddedToast && (
        <Toast
          visible={showAddedToast}
          message="Added to sessions"
          variant="success"
          onHide={() => setShowAddedToast(false)}
        />
      )}

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: footerHeight + 24 }}
      >
        <View style={{ width: '100%' as const, maxWidth: contentMaxWidth, alignSelf: 'center' as const }}>
        <View style={[styles.sessionHeader, { paddingHorizontal: horizontalInset }]}>
          <Text style={styles.sessionTitle}>{session.title}</Text>
          <View style={styles.sessionMeta}>
            <Text style={styles.metaText}>{formatDate(session.date)}</Text>
            <View style={styles.dot} />
            <Text style={styles.metaText}>{formatDuration(session.duration)}</Text>
          </View>
        </View>

        <View style={[styles.waveformSection, { paddingHorizontal: horizontalInset }]}>
          <WaveformTimeline
            progress={waveformProgress}
            duration={playerStatus.duration || session.duration}
            interactive={canPlayRecording && playerStatus.isLoaded}
            onSeek={(seekPos) => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
              setWaveformProgress(seekPos);
              if (session.recordingUri) {
                const effectiveDuration =
                  playerStatus.duration && playerStatus.duration > 0
                    ? playerStatus.duration
                    : session.duration;
                void player.seekTo(Math.max(0, Math.min(effectiveDuration, seekPos * effectiveDuration))).catch(() => setPlaybackError('Could not change playback position. Try again.'));
              }
            }}
          />
          <View style={styles.waveformControls}>
            <Pressable
              disabled={!canPlayRecording || !playerStatus.isLoaded}
              onPress={() => {
                if (!canPlayRecording) {
                  Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
                  return;
                }
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                if (playerStatus.playing) {
                  void player.pause();
                } else {
                  coach.dismiss();
                  setPlaybackError('');
                  const duration = playerStatus.duration || session.duration;
                  void (async () => {
                    try {
                      if (playerStatus.didJustFinish || playerStatus.currentTime >= duration - 0.05) await player.seekTo(0);
                      player.play();
                    } catch { setPlaybackError('Could not play this recording. Try again.'); }
                  })();
                }
              }}
              style={[styles.waveformPlayBtn, (!canPlayRecording || !playerStatus.isLoaded) && {opacity:0.45}]}
              accessibilityRole="button"
              accessibilityLabel={playerStatus.playing ? 'Pause session audio' : 'Play session audio'}
              accessibilityHint="Plays or pauses the recorded take"
            >
              <Ionicons name={playerStatus.playing ? 'pause' : 'play'} size={24} color="#111318" />
              <Text style={styles.waveformPlayText}>{playerStatus.playing ? 'Pause' : 'Play'}</Text>
            </Pressable>
            {!hasRecording && (
              <Text style={styles.waveformHintText}>Audio not saved for this session.</Text>
            )}
            {hasWebLocalRecordingUri && (
              <Text style={styles.waveformHintText}>
                This recording was saved on device and cannot be played in web.
              </Text>
            )}
          </View>
          {!!session.markers?.length && <View style={{flexDirection:'row', flexWrap:'wrap', gap:8}}>
            {session.markers.map((seconds, index) => <Pressable key={index} accessibilityRole="button"
              accessibilityLabel={`Hopp til markør ${index + 1}, ${formatDuration(seconds)}`}
              disabled={!canPlayRecording || !playerStatus.isLoaded} style={[styles.trimMarkBtn, { minHeight: 44 }]}
              onPress={() => { void player.seekTo(seconds).catch(() => setPlaybackError('Kunne ikke hoppe til markøren.')); }}>
              <Ionicons name="flag-outline" size={16} color={Colors.gradientMid}/>
              <Text style={styles.trimMarkText}>{formatDuration(seconds)}</Text>
            </Pressable>)}
          </View>}
          {canPlayRecording && !playerStatus.isLoaded && !playbackError && <Text style={styles.waveformHintText}>Loading recording…</Text>}
          {!!playbackError && <View>
            <Text accessibilityRole="alert" style={styles.waveformHintText}>{playbackError}</Text>
            <Pressable accessibilityRole="button" accessibilityLabel="Retry session audio" style={{minHeight:44,justifyContent:'center'}}
              onPress={() => {setAudioAttempt(value=>value+1);setPlaybackError('');try{player.replace(sessionAudioSource);}catch{setPlaybackError('Could not load this recording. Try again.');}}}>
              <Text style={{color:Colors.gradientMid}}>Try again</Text>
            </Pressable>
          </View>}
          {hasRecording && Platform.OS === 'web' && !hasWebLocalRecordingUri ? (
            <View style={styles.trimRow}>
              <View style={styles.trimMarkRow}>
                <Pressable
                  style={styles.trimMarkBtn}
                  onPress={() => {
                    const t = playerStatus.currentTime || 0;
                    commitTrim({ start: t, end: trimMarks.end });
                    setTrimError(null);
                  }}
                  accessibilityRole="button"
                  accessibilityLabel="Mark trim start at current position"
                >
                  <Ionicons name="enter-outline" size={12} color={Colors.textSecondary} />
                  <Text style={styles.trimMarkText}>
                    Start {trimStartSec !== null ? `${trimStartSec.toFixed(2)}s` : '–'}
                  </Text>
                </Pressable>
                <Pressable
                  style={styles.trimMarkBtn}
                  onPress={() => {
                    const t = playerStatus.currentTime || 0;
                    commitTrim({ start: trimMarks.start, end: t });
                    setTrimError(null);
                  }}
                  accessibilityRole="button"
                  accessibilityLabel="Mark trim end at current position"
                >
                  <Ionicons name="exit-outline" size={12} color={Colors.textSecondary} />
                  <Text style={styles.trimMarkText}>
                    End {trimEndSec !== null ? `${trimEndSec.toFixed(2)}s` : '–'}
                  </Text>
                </Pressable>
                {(trimStartSec !== null || trimEndSec !== null) && (
                  <Pressable
                    style={styles.trimMarkBtn}
                    onPress={() => {
                      commitTrim({ start: null, end: null });
                      setTrimError(null);
                    }}
                    accessibilityRole="button"
                    accessibilityLabel="Reset trim region"
                  >
                    <Ionicons name="close" size={12} color={Colors.textSecondary} />
                    <Text style={styles.trimMarkText}>Reset</Text>
                  </Pressable>
                )}
                <Pressable
                  style={[styles.trimMarkBtn, trimHistory.length === 0 && { opacity: 0.4 }]}
                  onPress={undoTrim}
                  disabled={trimHistory.length === 0}
                  accessibilityRole="button"
                  accessibilityLabel="Undo trim mark"
                >
                  <Ionicons name="arrow-undo-outline" size={12} color={Colors.textSecondary} />
                  <Text style={styles.trimMarkText}>Undo</Text>
                </Pressable>
                <Pressable
                  style={[styles.trimMarkBtn, trimRedo.length === 0 && { opacity: 0.4 }]}
                  onPress={redoTrim}
                  disabled={trimRedo.length === 0}
                  accessibilityRole="button"
                  accessibilityLabel="Redo trim mark"
                >
                  <Ionicons name="arrow-redo-outline" size={12} color={Colors.textSecondary} />
                  <Text style={styles.trimMarkText}>Redo</Text>
                </Pressable>
              </View>
              <Pressable
                style={[
                  styles.trimExportBtn,
                  (trimStartSec === null || trimEndSec === null || trimBusy) && styles.trimExportBtnDisabled,
                ]}
                disabled={trimStartSec === null || trimEndSec === null || trimBusy}
                onPress={async () => {
                  if (!playbackUri || trimStartSec === null || trimEndSec === null) return;
                  setTrimError(null);
                  setTrimBusy(true);
                  try {
                    const blob = await trimAudioToWavBlob(playbackUri, trimStartSec, trimEndSec);
                    downloadBlob(blob, `easeverse-${session.id}-trim.wav`);
                  } catch (err) {
                    setTrimError((err as Error).message || 'Trim export failed');
                  } finally {
                    setTrimBusy(false);
                  }
                }}
                accessibilityRole="button"
                accessibilityLabel="Export trimmed audio"
              >
                <Ionicons
                  name={trimBusy ? 'hourglass' : 'download-outline'}
                  size={14}
                  color="#fff"
                />
                <Text style={styles.trimExportText}>
                  {trimBusy ? 'Rendering…' : 'Export trim'}
                </Text>
              </Pressable>
              {trimError ? <Text style={styles.trimErrorText}>{trimError}</Text> : null}
            </View>
          ) : null}
        </View>

        <View style={[styles.insightsRow, { paddingHorizontal: horizontalInset }]}>
          <InsightCard
            label="Lyric match"
            value={session.insights.analysisAvailable===false?'Not analysed':noSharedWords?'No word matches':`${session.insights.textAccuracy}%`}
            color={session.insights.analysisAvailable===false||noSharedWords?Colors.textSecondary:getAccuracyColor(session.insights.textAccuracy)}
          />
          <InsightCard
            label="Pronunciation"
            value="Not measured"
            color={Colors.textSecondary}
          />
          <InsightCard
            label="Timing"
            value="Not measured"
            color={Colors.textSecondary}
          />
        </View>

        <View style={{paddingHorizontal:horizontalInset}}><PracticeAnalysisPanel session={{ ...session, recordingUri: playbackUri }} language={settings.language} accentGoal={settings.accentGoal} onResult={patch=>updateSession(session.id,patch)}/></View>

        {genreProfile && (
          <View style={[styles.genreCoachSection, { paddingHorizontal: horizontalInset }]}>
            <Pressable onPress={() => setShowGenreTips(value => !value)} style={styles.genreCoachHeader}
              accessibilityRole="button" accessibilityLabel={`General ${genreProfile.label} practice tips`}
              accessibilityState={{ expanded: showGenreTips }} aria-expanded={showGenreTips}>
              <View style={[styles.genreCoachBadge, { backgroundColor: genreProfile.accentColor, borderColor: genreProfile.color }]}>
                <Ionicons name={genreProfile.icon} size={scaledIcon(9)} color={genreProfile.color} />
                <Text style={[styles.genreCoachBadgeText, { color: genreProfile.color }]}>{genreProfile.label} · practice tips</Text>
              </View>
              <Ionicons name={showGenreTips ? 'chevron-up' : 'chevron-down'} size={18} color={Colors.textSecondary}/>
            </Pressable>
            <Text style={styles.genreCoachDisclaimer}>General genre suggestions, not an assessment of this recording. No producer or AI has reviewed your voice for these tips.</Text>
            {showGenreTips && <View style={styles.genreCoachCard}>

              <View style={styles.genreCoachRow}>
                <Ionicons name="mic-outline" size={scaledIcon(10)} color={genreProfile.color} />
                <View style={styles.genreCoachInfo}>
                  <Text style={styles.genreCoachLabel}>Vocal Style</Text>
                  <Text style={styles.genreCoachValue}>{genreProfile.vocalStyle}</Text>
                </View>
              </View>
              <View style={styles.genreCoachDivider} />
              <View style={styles.genreCoachRow}>
                <Ionicons name="time-outline" size={scaledIcon(10)} color={genreProfile.color} />
                <View style={styles.genreCoachInfo}>
                  <Text style={styles.genreCoachLabel}>Timing</Text>
                  <Text style={styles.genreCoachValue}>{genreProfile.timingStyle}</Text>
                </View>
              </View>
              <View style={styles.genreCoachDivider} />
              <View style={styles.genreCoachRow}>
                <Ionicons name="leaf-outline" size={scaledIcon(10)} color={genreProfile.color} />
                <View style={styles.genreCoachInfo}>
                  <Text style={styles.genreCoachLabel}>Breathing</Text>
                  <Text style={styles.genreCoachValue}>{genreProfile.breathingTip}</Text>
                </View>
              </View>
              {genreProfile.techniques.length > 0 && (
                <>
                  <View style={styles.genreCoachDivider} />
                  <Text style={styles.techniquesSectionLabel}>Key Techniques</Text>
                  {genreProfile.techniques.map((t, i) => (
                    <View key={i} style={styles.techniqueRow}>
                      <View style={[styles.techniqueDot, { backgroundColor: genreProfile.color }]} />
                      <View style={styles.techniqueInfo}>
                        <Text style={styles.techniqueName}>{t.name}</Text>
                        <Text style={styles.techniqueDesc}>{t.description}</Text>
                      </View>
                    </View>
                  ))}
                </>
              )}
            </View>}
          </View>
        )}

        {!noSharedWords && session.insights.topToFix.length>0 && <View style={[styles.fixSection, { paddingHorizontal: horizontalInset }]}>
          <View style={styles.fixSectionHeader}>
            <Text style={styles.fixSectionTitle}>Words to check</Text>
            <View style={styles.fixSectionHint}>
              <Ionicons name="volume-high-outline" size={scaledIcon(8)} color={Colors.textTertiary} />
              <Text style={styles.fixSectionHintText}>Hear an example</Text>
            </View>
          </View>
          <View style={styles.fixList}>
            {session.insights.topToFix.map((item, i) => (
              <FixItem
                key={i}
                word={item.word}
                reason={item.reason}
                index={i}
                onPronounce={handlePronounce}
                isActive={activeFixWord === item.word}
                coachState={activeFixWord === item.word ? coach.state : 'idle'}
                coachResult={activeFixWord === item.word ? coach.result : null}
                coachError={activeFixWord === item.word ? coach.errorMessage : null}
              />
            ))}
          </View>
        </View>}

        {session.lyrics && (
          <View style={[styles.lyricsSection, { paddingHorizontal: horizontalInset }]}>
            <Text style={styles.fixSectionTitle}>Lyrics</Text>
            <View style={styles.lyricsCard}>
              <Text style={styles.lyricsText}>{session.lyrics}</Text>
            </View>
          </View>
        )}
        </View>
      </ScrollView>

      <View
        onLayout={event=>setFooterHeight(event.nativeEvent.layout.height)}
        style={[
          styles.bottomAction,
          {
            paddingBottom: Math.max(insets.bottom, webBottomInset) + 16,
          },
        ]}
      >
       <View style={[sectionWrapStyle,{paddingHorizontal:horizontalInset}]}>
        <Pressable
          onPress={() => {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
            router.push({ pathname: '/practice/[id]', params: { id: session.id } });
          }}
          style={styles.practicePressable}
          accessibilityRole="button"
          accessibilityLabel="Open practice loop"
          accessibilityHint="Starts focused looping practice for this session"
        >
          <LinearGradient
            colors={[Colors.gradientStart, Colors.gradientMid, Colors.gradientEnd]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
            style={styles.practiceBtn}
          >
            <Ionicons name="repeat" size={24} color="#111318" />
            <Text style={styles.practiceBtnText}>Practice Loop</Text>
          </LinearGradient>
        </Pressable>
       </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 12,
  },
  backButton: {
    minWidth: 44,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topBarTitle: {
    color: Colors.textPrimary,
    fontSize: 17,
    fontFamily: 'Inter_600SemiBold',
    flex: 1,
    textAlign: 'center',
  },
  notFound: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  notFoundText: {
    color: Colors.textTertiary,
    fontSize: 16,
    fontFamily: 'Inter_500Medium',
  },
  sessionHeader: {
    paddingHorizontal: 20,
    paddingBottom: 16,
    gap: 4,
  },
  sessionTitle: {
    color: Colors.textPrimary,
    fontSize: 24,
    fontFamily: 'Inter_700Bold',
  },
  sessionMeta: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
  },
  metaText: {
    color: Colors.textTertiary,
    fontSize: 14,
    fontFamily: 'Inter_400Regular',
  },
  dot: {
    width: 3,
    height: 3,
    borderRadius: 1.5,
    backgroundColor: Colors.textTertiary,
  },
  waveformSection: {
    paddingHorizontal: 20,
    marginBottom: 20,
    gap: 10,
  },
  trimRow: {
    marginTop: 10,
    gap: 8,
  },
  trimMarkRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    flexWrap: 'wrap' as const,
    gap: 6,
  },
  trimMarkBtn: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 8,
    backgroundColor: Colors.surfaceGlass,
    borderWidth: 1,
    borderColor: Colors.borderGlass,
  },
  trimMarkText: {
    color: Colors.textSecondary,
    fontFamily: 'Inter_500Medium',
    fontSize: 11,
  },
  trimExportBtn: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    alignSelf: 'flex-start' as const,
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: Colors.gradientStart,
  },
  trimExportBtnDisabled: {
    opacity: 0.55,
  },
  trimExportText: {
    color: '#fff',
    fontFamily: 'Inter_700Bold',
    fontSize: 12,
  },
  trimErrorText: {
    color: Colors.dangerUnderline,
    fontFamily: 'Inter_500Medium',
    fontSize: 11,
  },
  waveformControls: {
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  waveformPlayBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent:'center',
    minHeight:52,
    minWidth:148,
    gap: 8,
    backgroundColor: Colors.gradientStart,
    borderRadius: 999,
    paddingHorizontal: 24,
    paddingVertical: 12,
  },
  waveformPlayText: {
    color: '#111318',
    fontSize: 16,
    fontFamily: 'Inter_600SemiBold',
  },
  waveformHintText: {
    color: Colors.textTertiary,
    fontSize: 12,
    fontFamily: 'Inter_400Regular',
  },
  insightsRow: {
    paddingHorizontal: 20,
    gap: 8,
    marginBottom: 24,
  },
  insightCard: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    backgroundColor: Colors.surface,
    borderRadius: 14,
    paddingHorizontal: 16,
    paddingVertical: 14,
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderColor: Colors.borderGlass,
  },
  insightValue: {
    flexGrow: 1,
    flexBasis: 130,
    fontSize: 16,
    lineHeight: 23,
    fontFamily: 'Inter_600SemiBold',
    textAlign: 'right',
  },
  insightLabel: {
    flexGrow: 1,
    flexBasis: 120,
    color: Colors.textSecondary,
    fontSize: 13,
    lineHeight: 20,
    fontFamily: 'Inter_500Medium',
  },
  genreCoachSection: {
    paddingHorizontal: 20,
    marginBottom: 24,
    gap: 10,
  },
  genreCoachDisclaimer: { color: Colors.textSecondary, fontSize: 13, lineHeight: 20, fontFamily: 'Inter_400Regular' },
  genreCoachHeader: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    gap: 10,
    alignItems: 'center',
  },
  genreCoachBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 12,
    borderWidth: 1,
  },
  genreCoachBadgeText: {
    fontSize: 13,
    fontFamily: 'Inter_600SemiBold',
  },
  genreCoachCard: {
    backgroundColor: Colors.surface,
    borderRadius: 14,
    padding: 16,
    borderWidth: 1,
    borderColor: Colors.borderGlass,
    gap: 12,
  },
  genreCoachRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  genreCoachInfo: {
    flex: 1,
    gap: 2,
  },
  genreCoachLabel: {
    color: Colors.textTertiary,
    fontSize: 11,
    fontFamily: 'Inter_600SemiBold',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  genreCoachValue: {
    color: Colors.textPrimary,
    fontSize: 14,
    fontFamily: 'Inter_400Regular',
    lineHeight: 20,
  },
  genreCoachDivider: {
    height: 1,
    backgroundColor: Colors.borderGlass,
  },
  techniquesSectionLabel: {
    color: Colors.textSecondary,
    fontSize: 12,
    fontFamily: 'Inter_600SemiBold',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    marginTop: 2,
  },
  techniqueRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    paddingLeft: 2,
  },
  techniqueDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    marginTop: 6,
  },
  techniqueInfo: {
    flex: 1,
    gap: 1,
  },
  techniqueName: {
    color: Colors.textPrimary,
    fontSize: 14,
    fontFamily: 'Inter_600SemiBold',
  },
  techniqueDesc: {
    color: Colors.textTertiary,
    fontSize: 13,
    fontFamily: 'Inter_400Regular',
  },
  fixSection: {
    paddingHorizontal: 20,
    marginBottom: 24,
    gap: 10,
  },
  fixSectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  fixSectionTitle: {
    color: Colors.textSecondary,
    fontSize: 13,
    fontFamily: 'Inter_600SemiBold',
    textTransform: 'uppercase',
    letterSpacing: 0.8,
  },
  fixSectionHint: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  fixSectionHintText: {
    color: Colors.textTertiary,
    fontSize: 11,
    fontFamily: 'Inter_400Regular',
  },
  fixList: {
    backgroundColor: Colors.surface,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: Colors.borderGlass,
    overflow: 'hidden',
  },
  fixItem: {
    minHeight:76,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 16,
    borderBottomWidth: 1,
    borderBottomColor: Colors.borderGlass,
    gap: 12,
  },
  fixIndex: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: Colors.accentSubtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fixIndexText: {
    color: Colors.gradientStart,
    fontSize: 12,
    fontFamily: 'Inter_600SemiBold',
  },
  fixContent: {
    flex: 1,
    minWidth:0,
    gap: 2,
  },
  fixWord: {
    color: Colors.textPrimary,
    fontSize: 17,
    fontFamily: 'Inter_600SemiBold',
  },
  fixReason: {
    color: Colors.textTertiary,
    fontSize: 13,
    lineHeight:20,
    fontFamily: 'Inter_400Regular',
  },
  lyricsSection: {
    paddingHorizontal: 20,
    marginBottom: 24,
    gap: 10,
  },
  lyricsCard: {
    backgroundColor: Colors.surface,
    borderRadius: 14,
    padding: 16,
    borderWidth: 1,
    borderColor: Colors.borderGlass,
  },
  lyricsText: {
    color: Colors.textSecondary,
    fontSize: 15,
    fontFamily: 'Inter_400Regular',
    lineHeight: 24,
  },
  bottomAction: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    paddingTop: 12,
    backgroundColor: Colors.background,
  },
  practicePressable: {
    width:'100%',
    minHeight:56,
    borderRadius: 14,
    overflow: 'hidden',
    boxShadow: `0px 4px 12px ${Colors.accentGlow}`,
    elevation: 6,
  },
  practiceBtn: {
    minHeight:56,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 16,
    paddingHorizontal:20,
    borderRadius: 14,
  },
  practiceBtnText: {
    color: '#111318',
    textAlign:'center',
    flexShrink:1,
    fontSize: 16,
    fontFamily: 'Inter_600SemiBold',
  },
  coachPanel: {
    backgroundColor: Colors.accentSubtle,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: Colors.borderGlass,
    gap: 8,
  },
  coachPhoneticRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  coachPhonetic: {
    color: Colors.gradientEnd,
    fontSize: 18,
    fontFamily: 'Inter_700Bold',
    flex: 1,
  },
  coachTip: {
    color: Colors.textSecondary,
    fontSize: 13,
    fontFamily: 'Inter_400Regular',
    lineHeight: 18,
  },
  coachError:{color:Colors.dangerUnderline,fontSize:14,lineHeight:21,fontFamily:'Inter_500Medium'},
  replayBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    alignSelf: 'flex-start',
    minHeight: 48,
    minWidth:120,
    paddingVertical: 12,
    paddingHorizontal:12,
  },
  replayText: {
    color: Colors.gradientStart,
    fontSize: 12,
    fontFamily: 'Inter_600SemiBold',
  },
  speakingIndicator: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 2,
    height: 14,
  },
  speakingBar: {
    width: 3,
    borderRadius: 1.5,
    backgroundColor: Colors.gradientStart,
  },
  speakingBar1: {
    height: 6,
  },
  speakingBar2: {
    height: 12,
  },
  speakingBar3: {
    height: 8,
  },
});
