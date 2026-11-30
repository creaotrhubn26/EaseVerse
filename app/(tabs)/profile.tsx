import React, { ComponentProps, useCallback, useEffect, useMemo, useState } from 'react';
import {
  StyleSheet,
  Text,
  View,
  ScrollView,
  Pressable,
  ActivityIndicator,
  Linking,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons, Feather } from '@expo/vector-icons';
import Constants from 'expo-constants';
import { router } from 'expo-router';
import Colors from '@/constants/colors';
import { useApp } from '@/lib/AppContext';
import Toast from '@/components/Toast';
import HowToUseEaseVerse from '@/components/HowToUseEaseVerse';
import { AccountSection } from '@/components/AccountSection';
import { CostDashboardCard } from '@/components/CostDashboardCard';
import { AUTH_CONFIGURED, useAppUser } from '@/lib/use-app-user';
import { apiRequest, getApiUrl } from '@/lib/query-client';
import { parseSongSections } from '@/lib/lyrics-sections';
import { fetchLearningRecommendations } from '@/lib/learning-client';
import { useResponsiveLayout } from '@/lib/responsive';
import { useAuth } from '@/lib/creatorhub-auth';
import ProfilePreferences from '@/components/ProfilePreferences';
import { StudioHero, StudioColumns } from '@/components/StudioSurface';
import {
  buildLyricsSyncRoute,
  buildSongTitleCandidatesMap,
  dedupeCollabItems,
  normalizeTitle,
  parseCollabItem,
  parseIsoTimestampMs,
  type CollabLyricsItem,
  resolveLyricsSyncConfig,
} from '@/lib/collab-lyrics';
import * as Storage from '@/lib/storage';
import type { Song } from '@/lib/types';

type DiffLine = {
  type: 'added' | 'removed' | 'context';
  text: string;
};

type LyricsSyncChange = {
  songId: string;
  title: string;
  externalTrackId: string;
  updatedAt?: string;
  addedLines: number;
  removedLines: number;
  lines: DiffLine[];
  isTruncated: boolean;
};

type AmbiguousLyricsMatch = {
  externalTrackId: string;
  title: string;
  candidateCount: number;
};

type LearningRecommendationsView = {
  focusWords: string[];
  globalChallengeWords: string[];
  practicePlan: {
    type: 'lyrics' | 'timing';
    title: string;
    reason: string;
    targetMode?: string;
  }[];
};

const DIFF_PREVIEW_LIMIT = 18;
const DIFF_MAX_CELLS = 200000;
function buildLineDiff(
  previousLyrics: string,
  nextLyrics: string,
  maxPreviewLines = DIFF_PREVIEW_LIMIT
): { lines: DiffLine[]; addedLines: number; removedLines: number; isTruncated: boolean } {
  const previousLines = previousLyrics.replace(/\r\n/g, '\n').split('\n');
  const nextLines = nextLyrics.replace(/\r\n/g, '\n').split('\n');
  const n = previousLines.length;
  const m = nextLines.length;

  const rawLines: DiffLine[] = [];
  let addedLines = 0;
  let removedLines = 0;

  if (n * m > DIFF_MAX_CELLS) {
    let i = 0;
    let j = 0;
    while (i < n && j < m) {
      if (previousLines[i] === nextLines[j]) {
        rawLines.push({ type: 'context', text: previousLines[i] });
      } else {
        rawLines.push({ type: 'removed', text: previousLines[i] });
        rawLines.push({ type: 'added', text: nextLines[j] });
        removedLines += 1;
        addedLines += 1;
      }
      i += 1;
      j += 1;
    }

    while (i < n) {
      rawLines.push({ type: 'removed', text: previousLines[i] });
      removedLines += 1;
      i += 1;
    }
    while (j < m) {
      rawLines.push({ type: 'added', text: nextLines[j] });
      addedLines += 1;
      j += 1;
    }
  } else {
    const dp: number[][] = Array.from({ length: n + 1 }, () => Array(m + 1).fill(0));
    for (let i = n - 1; i >= 0; i -= 1) {
      for (let j = m - 1; j >= 0; j -= 1) {
        if (previousLines[i] === nextLines[j]) {
          dp[i][j] = 1 + dp[i + 1][j + 1];
        } else {
          dp[i][j] = Math.max(dp[i + 1][j], dp[i][j + 1]);
        }
      }
    }

    let i = 0;
    let j = 0;

    while (i < n && j < m) {
      if (previousLines[i] === nextLines[j]) {
        rawLines.push({ type: 'context', text: previousLines[i] });
        i += 1;
        j += 1;
        continue;
      }

      if (dp[i + 1][j] >= dp[i][j + 1]) {
        rawLines.push({ type: 'removed', text: previousLines[i] });
        removedLines += 1;
        i += 1;
      } else {
        rawLines.push({ type: 'added', text: nextLines[j] });
        addedLines += 1;
        j += 1;
      }
    }

    while (i < n) {
      rawLines.push({ type: 'removed', text: previousLines[i] });
      removedLines += 1;
      i += 1;
    }
    while (j < m) {
      rawLines.push({ type: 'added', text: nextLines[j] });
      addedLines += 1;
      j += 1;
    }
  }

  const changedIndices = rawLines
    .map((line, index) => (line.type === 'context' ? -1 : index))
    .filter((index) => index >= 0);

  if (changedIndices.length === 0) {
    return {
      lines: rawLines.slice(0, maxPreviewLines),
      addedLines,
      removedLines,
      isTruncated: rawLines.length > maxPreviewLines,
    };
  }

  const selectedIndices = new Set<number>();
  for (const index of changedIndices) {
    selectedIndices.add(index);
    if (index > 0) selectedIndices.add(index - 1);
    if (index + 1 < rawLines.length) selectedIndices.add(index + 1);
  }

  const previewIndices = Array.from(selectedIndices)
    .sort((a, b) => a - b)
    .slice(0, maxPreviewLines);

  return {
    lines: previewIndices.map((index) => rawLines[index]),
    addedLines,
    removedLines,
    isTruncated: previewIndices.length < selectedIndices.size || previewIndices.length < rawLines.length,
  };
}

function SettingRow({icon,label,value,onPress,accessibilityHint}: {
  icon: ComponentProps<typeof Feather>['name'];label:string;value:string;onPress?:()=>void;accessibilityHint?:string;
}) {
  const content=<><View style={styles.iconContainer}><Feather name={icon} size={18} color={Colors.gradientMid}/></View>
    <View style={styles.settingCopy}><Text style={styles.settingLabel}>{label}</Text><Text style={styles.settingValue}>{value}</Text></View>
    {onPress&&<Ionicons name="chevron-forward" size={18} color={Colors.textTertiary}/>}</>;
  return onPress?<Pressable style={({pressed})=>[styles.settingRow,pressed&&styles.settingRowPressed]} onPress={onPress}
    accessibilityRole="button" accessibilityLabel={`${label}: ${value}`} accessibilityHint={accessibilityHint}>{content}</Pressable>
    :<View style={styles.settingRow}>{content}</View>;
}
function ProfileGroup({ title, summary, icon, children, embedded }: {
  title: string; summary?: string; icon: ComponentProps<typeof Ionicons>['name']; children: React.ReactNode; embedded?: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  return <View style={!embedded && styles.group}>
    <Pressable accessibilityRole="button" accessibilityLabel={title} accessibilityState={{ expanded }} aria-expanded={expanded}
      accessibilityHint={summary} onPress={() => setExpanded(previous => !previous)}
      style={({ pressed }) => [styles.groupHeader, embedded && styles.inlineHeader, pressed && styles.settingRowPressed]}>
      <Ionicons name={icon} size={embedded ? 16 : 21} color={embedded ? Colors.textSecondary : Colors.gradientMid} />
      <View style={styles.settingCopy}><Text style={embedded ? styles.inlineTitle : styles.groupTitle}>{title}</Text>
        {!!summary && <Text style={styles.groupSummary}>{summary}</Text>}</View>
      <Ionicons name={expanded ? 'chevron-up' : 'chevron-forward'} size={16} color={Colors.textTertiary} />
    </Pressable>
    {expanded && <View style={styles.groupBody}>{children}</View>}
  </View>;
}

function AdminLinkRow({ sectionPadding }: { sectionPadding: number }) {
  const { user } = useAppUser();
  if (!user || user.status !== 'admin') return null;
  return (
    <Pressable
      onPress={() => router.push('/admin')}
      style={({ pressed }) => [
        {
          marginHorizontal: sectionPadding,
          marginTop: 12,
          padding: 14,
          borderRadius: 14,
          backgroundColor: Colors.surface,
          borderWidth: 1,
          borderColor: Colors.gradientStart + '55',
          flexDirection: 'row' as const,
          alignItems: 'center' as const,
          gap: 10,
        },
        pressed && { opacity: 0.7 },
      ]}
      accessibilityRole="button"
      accessibilityLabel="Open admin dashboard"
    >
      <Ionicons name="shield-checkmark" size={18} color={Colors.gradientStart} />
      <View style={{ flex: 1 }}>
        <Text style={{ color: Colors.textPrimary, fontFamily: 'Inter_700Bold', fontSize: 14 }}>
          Admin dashboard
        </Text>
        <Text style={{ color: Colors.textTertiary, fontFamily: 'Inter_500Medium', fontSize: 12, marginTop: 2 }}>
          Manage users, approvals and usage.
        </Text>
      </View>
      <Ionicons name="chevron-forward" size={16} color={Colors.textTertiary} />
    </Pressable>
  );
}

export default function ProfileScreen() {
  const insets = useSafeAreaInsets();
  const {isSignedIn}=useAuth();
  const responsive = useResponsiveLayout();
  const {
    settings,
    updateSettings,
    sessions,
    songs,
    isLoading,
    activeSong,
    updateSong,
    setActiveSong,
  } = useApp();
  const [resource, setResource] = useState<'practice' | 'help' | null>(null);
  const [learningError,setLearningError]=useState('');
  const [syncingLyrics, setSyncingLyrics] = useState(false);
  const [syncChanges, setSyncChanges] = useState<LyricsSyncChange[]>([]);
  const [lastLyricsSyncAt, setLastLyricsSyncAt] = useState<number | null>(null);
  const [syncSummary, setSyncSummary] = useState({
    changed: 0,
    unchanged: 0,
    unmatched: 0,
    ambiguous: 0,
  });
  const [ambiguousMatches, setAmbiguousMatches] = useState<AmbiguousLyricsMatch[]>([]);
  const [learningLoading, setLearningLoading] = useState(false);
  const [learningRecommendations, setLearningRecommendations] = useState<LearningRecommendationsView | null>(null);
  const [toast, setToast] = useState<{
    visible: boolean;
    message: string;
    variant?: 'success' | 'error' | 'info';
  }>({
    visible: false,
    message: '',
    variant: 'info',
  });

  const wide = responsive.width >= 900;
  const apiBaseUrl = useMemo(() => getApiUrl(), []);
  const lyricsSyncConfig = useMemo(() => resolveLyricsSyncConfig(), []);
  const lyricsSyncFilterLabel = useMemo(() => {
    const filters: string[] = [];
    if (lyricsSyncConfig.source) {
      filters.push(`source=${lyricsSyncConfig.source}`);
    }
    if (lyricsSyncConfig.projectId) {
      filters.push(`projectId=${lyricsSyncConfig.projectId}`);
    }
    return filters.length > 0 ? filters.join(', ') : 'all drafts';
  }, [lyricsSyncConfig.projectId, lyricsSyncConfig.source]);
  const apiHost = useMemo(() => {
    try {
      const parsed = new URL(apiBaseUrl);
      return parsed.host;
    } catch {
      return apiBaseUrl.replace(/^https?:\/\//, '').replace(/\/$/, '');
    }
  }, [apiBaseUrl]);

  const openUrl = useCallback(
    async (url: string) => {
      try {
        await Linking.openURL(url);
      } catch (error) {
        console.warn('Failed to open URL:', url, error);
        setToast({
          visible: true,
          message: 'Kunne ikke åpne lenken på denne enheten.',
          variant: 'error',
        });
      }
    },
    [setToast]
  );

  const handleOpenApiCatalog = useCallback(() => {
    const url = new URL('/api/v1', apiBaseUrl).toString();
    void openUrl(url);
  }, [apiBaseUrl, openUrl]);

  const handleOpenOpenApiJson = useCallback(() => {
    const url = new URL('/api/v1/openapi.json', apiBaseUrl).toString();
    void openUrl(url);
  }, [apiBaseUrl, openUrl]);

  const handleOpenPrivacy = useCallback(() => {
    router.push('/privacy');
  }, []);

  const handleOpenAccountDeletion = useCallback(() => {
    router.push('/account-deletion');
  }, []);

  const totalDuration=sessions.reduce((sum,item)=>sum+(Number.isFinite(item.duration)?Math.max(0,item.duration):0),0);
  const formatDuration = (secs: number) => {
    const h = Math.floor(secs / 3600);
    const m = Math.floor((secs % 3600) / 60);
    if (h > 0) return `${h} t ${m} min`;
    return secs<60?`${Math.floor(secs)} s`:`${m} min`;
  };

  const formatSyncTime = useCallback((timestamp: number | null) => {
    if (!timestamp || !Number.isFinite(timestamp)) {
      return 'Aldri';
    }
    return new Date(timestamp).toLocaleString();
  }, []);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const snapshots = await Storage.getLyricsSnapshots();
      const snapshotValues = Object.values(snapshots);
      if (cancelled || snapshotValues.length === 0) {
        return;
      }
      const latest = Math.max(...snapshotValues.map((snapshot) => snapshot.syncedAt || 0));
      if (Number.isFinite(latest) && latest > 0) {
        setLastLyricsSyncAt(latest);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  const handleSyncLatestLyrics = useCallback(async () => {
    if (syncingLyrics) {
      return;
    }

    setSyncingLyrics(true);
    try {
      const response = await apiRequest('GET', buildLyricsSyncRoute(lyricsSyncConfig));
      const payload = (await response.json()) as { items?: unknown[] };
      const remoteItems = Array.isArray(payload.items)
        ? dedupeCollabItems(
            payload.items
              .map(parseCollabItem)
              .filter((item): item is CollabLyricsItem => Boolean(item))
          )
        : [];

      if (remoteItems.length === 0) {
        setSyncSummary({ changed: 0, unchanged: 0, unmatched: 0, ambiguous: 0 });
        setAmbiguousMatches([]);
        setSyncChanges([]);
        setLastLyricsSyncAt(Date.now());
        setToast({
          visible: true,
          message: `Ingen delte tekstutkast (${lyricsSyncFilterLabel}).`,
          variant: 'info',
        });
        return;
      }

      const snapshots = await Storage.getLyricsSnapshots();
      const nextSnapshots: Storage.LyricsSnapshotMap = { ...snapshots };
      const pendingSongUpdates = new Map<string, Song>();
      const changes: LyricsSyncChange[] = [];
      const songsById = new Map(songs.map((song) => [song.id, song]));
      const songsByTitle = buildSongTitleCandidatesMap(songs);
      const songIdBySourceTrackId = new Map<string, string>();
      const ambiguousItems: AmbiguousLyricsMatch[] = [];
      for (const [songId, snapshot] of Object.entries(nextSnapshots)) {
        if (snapshot.sourceTrackId) {
          songIdBySourceTrackId.set(snapshot.sourceTrackId, songId);
        }
      }
      let changed = 0;
      let unchanged = 0;
      let unmatched = 0;
      let ambiguous = 0;

      for (const item of remoteItems) {
        const snapshotSongId = songIdBySourceTrackId.get(item.externalTrackId);
        let matchedSong =
          (snapshotSongId ? songsById.get(snapshotSongId) : undefined) ??
          songsById.get(item.externalTrackId);

        if (!matchedSong) {
          const titleCandidates = songsByTitle.get(normalizeTitle(item.title)) ?? [];
          if (titleCandidates.length === 1) {
            matchedSong = titleCandidates[0];
          } else if (titleCandidates.length > 1) {
            ambiguous += 1;
            ambiguousItems.push({
              externalTrackId: item.externalTrackId,
              title: item.title,
              candidateCount: titleCandidates.length,
            });
            continue;
          }
        }

        if (!matchedSong) {
          unmatched += 1;
          continue;
        }

        const incomingLyrics = item.lyrics.replace(/\r\n/g, '\n');
        const incomingBpm =
          typeof item.bpm === 'number' && Number.isFinite(item.bpm)
            ? Math.max(20, Math.min(400, item.bpm))
            : undefined;

        const snapshotLyrics = nextSnapshots[matchedSong.id]?.lyrics ?? matchedSong.lyrics;
        const snapshotBpm = nextSnapshots[matchedSong.id]?.bpm ?? matchedSong.bpm;
        const hasLyricsDiffSinceLastSession = snapshotLyrics !== incomingLyrics;
        const hasTempoDiffSinceLastSession =
          typeof incomingBpm === 'number' && incomingBpm !== snapshotBpm;
        const hasDiffSinceLastSession =
          hasLyricsDiffSinceLastSession || hasTempoDiffSinceLastSession;

        const shouldUpdateLyrics = matchedSong.lyrics !== incomingLyrics;
        const shouldUpdateTempo =
          typeof incomingBpm === 'number' && incomingBpm !== matchedSong.bpm;

        if (shouldUpdateLyrics || shouldUpdateTempo) {
          pendingSongUpdates.set(matchedSong.id, {
            ...matchedSong,
            ...(shouldUpdateLyrics
              ? {
                  lyrics: incomingLyrics,
                  sections: parseSongSections(incomingLyrics),
                }
              : {}),
            ...(shouldUpdateTempo ? { bpm: incomingBpm } : {}),
            updatedAt: Date.now(),
          });
        }

        if (hasDiffSinceLastSession) {
          changed += 1;
          if (hasLyricsDiffSinceLastSession) {
            const diff = buildLineDiff(snapshotLyrics, incomingLyrics);
            changes.push({
              songId: matchedSong.id,
              title: matchedSong.title,
              externalTrackId: item.externalTrackId,
              updatedAt: item.updatedAt,
              addedLines: diff.addedLines,
              removedLines: diff.removedLines,
              lines: diff.lines,
              isTruncated: diff.isTruncated,
            });
          } else {
            const beforeLabel = typeof snapshotBpm === 'number' ? `${snapshotBpm} BPM` : 'unset';
            const afterLabel = typeof incomingBpm === 'number' ? `${incomingBpm} BPM` : 'unset';
            changes.push({
              songId: matchedSong.id,
              title: matchedSong.title,
              externalTrackId: item.externalTrackId,
              updatedAt: item.updatedAt,
              addedLines: 0,
              removedLines: 0,
              lines: [{ type: 'context', text: `Tempo updated: ${beforeLabel} -> ${afterLabel}` }],
              isTruncated: false,
            });
          }
        } else {
          unchanged += 1;
        }

        nextSnapshots[matchedSong.id] = {
          lyrics: incomingLyrics,
          bpm:
            typeof incomingBpm === 'number'
              ? incomingBpm
              : nextSnapshots[matchedSong.id]?.bpm ?? matchedSong.bpm,
          syncedAt: Date.now(),
          remoteUpdatedAt: item.updatedAt,
          sourceTrackId: item.externalTrackId,
        };
        songIdBySourceTrackId.set(item.externalTrackId, matchedSong.id);
      }

      for (const updatedSong of pendingSongUpdates.values()) {
        updateSong(updatedSong);
        if (activeSong?.id === updatedSong.id) {
          setActiveSong(updatedSong);
        }
      }

      await Storage.saveLyricsSnapshots(nextSnapshots);
      setSyncSummary({ changed, unchanged, unmatched, ambiguous });
      setAmbiguousMatches(ambiguousItems.slice(0, 5));
      setSyncChanges(changes);
      setLastLyricsSyncAt(Date.now());

      const skipped = ambiguous ? ` Hoppet over ${ambiguous} utkast med flere treff på tittel.` : '';
      setToast({
        visible: true,
        message: changed
          ? `Sangtekstene er hentet. ${changed} ${changed === 1 ? 'låt er oppdatert' : 'låter er oppdatert'}.${skipped}`
          : `Sangtekstene er hentet. Ingen nye endringer.${skipped}`,
        variant: changed ? 'success' : 'info',
      });
    } catch (error) {
      console.error('Lyrics sync failed:', error);
      setToast({
        visible: true,
        message: 'Kunne ikke hente sangtekstene. Sjekk tilkoblingen og prøv igjen.',
        variant: 'error',
      });
    } finally {
      setSyncingLyrics(false);
    }
  }, [
    activeSong?.id,
    lyricsSyncConfig,
    lyricsSyncFilterLabel,
    setActiveSong,
    songs,
    syncingLyrics,
    updateSong,
  ]);

  const handleRefreshLearning = useCallback(async () => {
    if(learningLoading)return;
    setLearningLoading(true);setLearningError('');
    try {
      const payload = await fetchLearningRecommendations();
      const rawRecommendations =
        payload &&
        typeof payload === 'object' &&
        !Array.isArray(payload) &&
        'recommendations' in payload
          ? (payload as { recommendations?: unknown }).recommendations
          : null;

      if (
        !rawRecommendations ||
        typeof rawRecommendations !== 'object' ||
        Array.isArray(rawRecommendations)
      ) {
        setLearningRecommendations(null);setLearningError('Øvingsforslag er utilgjengelige. Prøv igjen senere.');
        return;
      }

      const focusWords = Array.isArray((rawRecommendations as { focusWords?: unknown }).focusWords)
        ? ((rawRecommendations as { focusWords: unknown[] }).focusWords
            .filter((value): value is string => typeof value === 'string')
            .slice(0, 6))
        : [];

      const globalChallengeWords = Array.isArray(
        (rawRecommendations as { globalChallengeWords?: unknown }).globalChallengeWords
      )
        ? ((rawRecommendations as { globalChallengeWords: unknown[] }).globalChallengeWords
            .filter((value): value is string => typeof value === 'string')
            .slice(0, 6))
        : [];

      const practicePlan = Array.isArray((rawRecommendations as { practicePlan?: unknown }).practicePlan)
        ? ((rawRecommendations as { practicePlan: unknown[] }).practicePlan
            .reduce<LearningRecommendationsView['practicePlan']>((accumulator, item) => {
              if (!item || typeof item !== 'object' || Array.isArray(item)) {
                return accumulator;
              }
              const row = item as Record<string, unknown>;
              if (typeof row.title !== 'string' || typeof row.reason !== 'string') {
                return accumulator;
              }

              accumulator.push({
                type: row.type === 'timing' ? 'timing' : 'lyrics',
                title: row.title,
                reason: row.reason,
                targetMode: typeof row.targetMode === 'string' ? row.targetMode : undefined,
              });
              return accumulator;
            }, [])
            .slice(0, 5))
        : [];

      setLearningRecommendations({
        focusWords,
        globalChallengeWords,
        practicePlan,
      });
    } catch {
      setLearningError('Kunne ikke hente øvingsforslag. Prøv igjen.');
    } finally {
      setLearningLoading(false);
    }
  }, [learningLoading]);

  const sortedSyncChanges = useMemo(
    () =>
      [...syncChanges].sort((a, b) => {
        const aTime = parseIsoTimestampMs(a.updatedAt);
        const bTime = parseIsoTimestampMs(b.updatedAt);
        return bTime - aTime;
      }),
    [syncChanges]
  );

  const studio = <>
    <AccountSection>
      <ProfileGroup embedded title="Delte sangtekster" icon="sync-outline">
          <Text accessibilityRole="header" style={styles.preferenceTitle}>Hent delte sangtekster</Text>
          <View style={styles.settingsCard}>
            <SettingRow
              icon="refresh-cw"
              label="Synkroniser sangtekster"
              value={syncingLyrics ? 'Henter …' : 'Hent nå'}
              onPress={syncingLyrics ? undefined : handleSyncLatestLyrics}
              accessibilityHint="Henter nye tekstutkast og viser endringer siden sist"
            />
            <View style={styles.divider} />
            <SettingRow
              icon="clock"
              label="Sist synkronisert"
              value={formatSyncTime(lastLyricsSyncAt)}
            />
            <View style={styles.divider} />
            <SettingRow
              icon="git-merge"
              label="Endrede låter siden sist"
              value={String(syncSummary.changed)}
            />
            {syncingLyrics && (
              <View style={styles.syncingRow}>
                <ActivityIndicator size="small" color={Colors.gradientStart} />
                <Text style={styles.syncingText}>Henter utkast og sammenligner sangtekstene …</Text>
              </View>
            )}
          </View>

          {syncSummary.unmatched > 0 && (
            <Text style={styles.modeHint}>
              {syncSummary.unmatched} utkast mangler en tilsvarende lokal låt.
            </Text>
          )}

          {syncSummary.ambiguous > 0 && (
            <Text style={styles.modeHint}>
              Hoppet over {syncSummary.ambiguous} utkast fordi flere lokale låter har samme tittel.
            </Text>
          )}

          {ambiguousMatches.length > 0 && (
            <View style={styles.ambiguousList}>
              {ambiguousMatches.map((item) => (
                <Text key={item.externalTrackId} style={styles.ambiguousItem}>
                  - {item.title} ({item.externalTrackId}) har {item.candidateCount} mulige lokale treff.
                </Text>
              ))}
            </View>
          )}

          {(syncSummary.changed > 0 || syncSummary.unchanged > 0) && (
            <Text style={styles.modeHint}>
              Sist hentet · {syncSummary.changed} endret, {syncSummary.unchanged} uendret, {syncSummary.ambiguous} med flere treff og {syncSummary.unmatched} uten treff.
            </Text>
          )}

          <Text style={styles.modeHint}>
            Aktive filtre: {lyricsSyncFilterLabel}.
          </Text>

          {sortedSyncChanges.length > 0 && (
            <View style={styles.diffList}>
              {sortedSyncChanges.map((change) => (
                <View key={`${change.songId}-${change.externalTrackId}`} style={styles.diffCard}>
                  <View style={styles.diffHeader}>
                    <Text style={styles.diffTitle}>{change.title}</Text>
                    <Text style={styles.diffStats}>+{change.addedLines} / -{change.removedLines}</Text>
                  </View>
                  <Text style={styles.diffMeta}>
                    Kilde: {change.externalTrackId}
                    {change.updatedAt ? ` · Oppdatert ${new Date(change.updatedAt).toLocaleString()}` : ''}
                  </Text>
                  <View style={styles.diffLines}>
                    {change.lines.map((line, index) => (
                      <Text
                        key={`${change.songId}-${index}`}
                        style={[
                          styles.diffLine,
                          line.type === 'added'
                            ? styles.diffLineAdded
                            : line.type === 'removed'
                              ? styles.diffLineRemoved
                              : styles.diffLineContext,
                        ]}
                      >
                        {line.type === 'added' ? '+ ' : line.type === 'removed' ? '- ' : '  '}
                        {line.text || ' '}
                      </Text>
                    ))}
                    {change.isTruncated && (
                      <Text style={styles.diffTruncated}>… flere linjer er endret</Text>
                    )}
                  </View>
                </View>
              ))}
            </View>
          )}

      </ProfileGroup>
    </AccountSection>
    <ProfileGroup title="Pro Tools" summary="CreatorHub Review Console · AAX" icon="git-network-outline">
      <Text style={styles.aboutText}>Produsenten kobler låten til riktig Sound Room i CreatorHub Review Console (AAX) i Pro Tools og velger hvilken miks som skal deles.</Text>
      <Text style={styles.aboutText}>Åpne den personlige invitasjonen fra produsenten for å lytte til miksen og gi tilbakemelding i Sound Room.</Text>
    </ProfileGroup>
    {AUTH_CONFIGURED && isSignedIn && <ProfileGroup title="Bruk og administrasjon" summary="Forbruk og kontotilgang" icon="bar-chart-outline">
      <AdminLinkRow sectionPadding={0} /><CostDashboardCard horizontalMargin={0} />
    </ProfileGroup>}
  </>;
  const resources = <View style={styles.resourcePanel}>
    <Text accessibilityRole="header" style={styles.panelHeading}>Verktøy og hjelp</Text>
    <View style={[styles.resourceButtons, responsive.width > 600 && styles.resourceButtonsWide]}>
      {([['practice', 'Øvingsforslag', 'activity'], ['help', 'Hjelp og personvern', 'shield']] as const).map(([key, title, icon]) =>
        <Pressable key={key} accessibilityRole="button" accessibilityLabel={title} accessibilityState={{ expanded: resource === key }} aria-expanded={resource === key}
          onPress={() => setResource(current => current === key ? null : key)} style={styles.resourceButton}>
          <Feather name={icon} color={Colors.gradientMid} size={17} /><Text style={styles.resourceLabel}>{title}</Text>
          <Feather name={resource === key ? 'chevron-up' : 'chevron-right'} color={Colors.textTertiary} size={15} />
        </Pressable>)}
    </View>
    {resource === 'practice' && <View style={styles.details}>
          <Text style={styles.modeHint}>Hent forslag til ord og fraser fra de siste øvingene dine.</Text>
          <SettingRow icon="refresh-cw" label="Hent øvingsforslag" value={learningLoading?'Henter …':'Hent nå'} onPress={learningLoading?undefined:()=>void handleRefreshLearning()}/>
          {learningLoading&&<ActivityIndicator accessibilityLabel="Henter øvingsforslag" color={Colors.gradientMid}/>}
          {!!learningError&&<Text accessibilityRole="alert" style={styles.errorText}>{learningError}</Text>}
          {learningRecommendations&&!learningRecommendations.focusWords.length&&!learningRecommendations.practicePlan.length&&<Text style={styles.modeHint}>Ingen forslag ennå. Lagre et opptak og prøv igjen.</Text>}
          {learningRecommendations && (
            <View style={styles.learningCard}>
              {learningRecommendations.focusWords.length > 0 && (
                <View style={styles.learningBlock}>
                  <Text style={styles.learningTitle}>Ord å øve på</Text>
                  <View style={styles.learningTagRow}>
                    {learningRecommendations.focusWords.map((word) => (
                      <View key={word} style={styles.learningTag}>
                        <Text style={styles.learningTagText}>{word}</Text>
                      </View>
                    ))}
                  </View>
                </View>
              )}

              {learningRecommendations.globalChallengeWords.length > 0 && (
                <View style={styles.learningBlock}>
                  <Text style={styles.learningTitle}>Vanlige utfordringer</Text>
                  <Text style={styles.learningHint}>
                    {learningRecommendations.globalChallengeWords.join(', ')}
                  </Text>
                </View>
              )}

              {learningRecommendations.practicePlan.length > 0 && (
                <View style={styles.learningBlock}>
                  <Text style={styles.learningTitle}>Neste øvelser</Text>
                  {learningRecommendations.practicePlan.map((item, index) => (
                    <Text key={`${item.title}-${index}`} style={styles.learningPlanLine}>
                      {index + 1}. {item.title} - {item.reason}
                    </Text>
                  ))}
                </View>
              )}
            </View>
          )}

    </View>}
    {resource === 'help' && <View style={styles.details}>
          <Text accessibilityRole="header" style={styles.preferenceTitle}>Slik bruker du EaseVerse</Text>
          <HowToUseEaseVerse onNavigate={route=>router.push(route)}/>
          <View style={styles.aboutCard}>
            <Text style={styles.aboutTitle}>EaseVerse</Text><Text style={styles.aboutText}>Skriv tekster, ta opp vokal og samarbeid med produsenten i Sound Room.</Text>
            <Text style={styles.modeHint}>Versjon {Constants.expoConfig?.version??'Unknown'}</Text>
          </View>
          <SettingRow icon="shield" label="Personvern" value="Les" onPress={handleOpenPrivacy}/>
          <SettingRow icon="trash-2" label="Slett konto og data" value="Se alternativer" onPress={handleOpenAccountDeletion} accessibilityHint="Viser hvordan du kan be om sletting"/>
          <ProfileGroup title="Tekniske detaljer" summary="Tjenesteadresse og API-dokumentasjon" icon="code-slash-outline">
            <SettingRow icon="globe" label="API Server" value={apiHost||'Unknown'}/>
            <SettingRow icon="link" label="API Catalog" value="Open" onPress={handleOpenApiCatalog}/>
            <SettingRow icon="file-text" label="OpenAPI Spec" value="Open" onPress={handleOpenOpenApiJson}/>
          </ProfileGroup>
    </View>}
  </View>;

  return <View style={styles.container}>
    <Toast visible={toast.visible} message={toast.message} variant={toast.variant ?? 'info'}
      sound={toast.variant === 'success' ? 'lyricsUpdated' : 'none'} onHide={() => setToast(current => ({ ...current, visible: false }))} />
    <ScrollView contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 20) + 96 }}>
      <View style={[styles.shell, { paddingHorizontal: responsive.contentPadding }]}>
        <StudioHero title="Min profil" eyebrow="På denne enheten" imagePlacement="right" image={require('@/assets/images/profile-studio-controls-amber-v1.jpg')}>
          <View style={styles.stats}>
            {[['Egne låter', songs.length], ['Lagrede opptak', sessions.length], ['Innspilt tid', formatDuration(totalDuration)]].map(([label, value], index) =>
              <View key={label} style={[styles.stat, wide && styles.statWide, index > 0 && styles.nextStat]}>
                <Text style={styles.statValue}>{isLoading ? '–' : value}</Text><Text style={styles.statLabel}>{label}</Text>
              </View>)}
          </View>
        </StudioHero>
        <StudioColumns primaryFlex={2.45} primary={<>
          {isLoading ? <ActivityIndicator accessibilityLabel="Laster innstillinger" color={Colors.gradientMid} /> : <ProfilePreferences settings={settings} update={updateSettings} />}
          {wide && resources}
        </>} secondary={studio} />
        {!wide && resources}
      </View>
    </ScrollView>
  </View>;
}

const styles = StyleSheet.create({
  shell: { width: '100%', maxWidth: 1310, alignSelf: 'center', paddingTop: 18, gap: 16 },
  container: { flex: 1, backgroundColor: Colors.background },
  settingCopy: { flex: 1, minWidth: 0, gap: 3 },
  group: { borderRadius: 12, borderWidth: 1, borderColor: '#2d2e38', backgroundColor: '#15171f' },
  groupHeader: { minHeight: 66, padding: 15, flexDirection: 'row', alignItems: 'center', gap: 12 },
  inlineHeader: { paddingHorizontal: 0, minHeight: 47, paddingVertical: 7, gap: 9 },
  inlineTitle: { fontFamily: 'Inter_500Medium', fontSize: 13, color: '#edeae6' },
  groupTitle: { fontSize: 16, lineHeight: 23, color: Colors.textPrimary, fontFamily: 'Inter_600SemiBold' },
  groupSummary: { fontSize: 12, lineHeight: 18, color: Colors.textTertiary },
  groupBody: { padding: 12, paddingTop: 2, gap: 12 },
  preferenceTitle: { fontSize: 14, lineHeight: 21, color: Colors.textPrimary, fontFamily: 'Inter_600SemiBold' },
  errorText: { fontSize: 13, lineHeight: 20, color: Colors.dangerUnderline },
  stats: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', rowGap: 6, marginTop: 4 },
  stat: { gap: 2 }, statWide: { flexDirection: 'row', alignItems: 'baseline', gap: 7 },
  nextStat: { paddingLeft: 10, marginLeft: 10, borderLeftWidth: 1, borderColor: '#675448' },
  statValue: { fontSize: 17, fontFamily: 'Inter_600SemiBold', color: '#fff1df' },
  statLabel: { fontSize: 11, lineHeight: 16, color: '#d3c9c0' },
  resourcePanel: { borderWidth: 1, borderColor: '#2d2e38', backgroundColor: '#15171f', borderRadius: 12, padding: 16, gap: 14 },
  panelHeading: { fontSize: 19, fontFamily: 'Inter_600SemiBold', letterSpacing: -.55, color: '#f2efe9' },
  resourceButtons: { gap: 9 }, resourceButtonsWide: { flexDirection: 'row' },
  resourceButton: { flexGrow: 1, flexShrink: 1, flexDirection: 'row', alignItems: 'center', gap: 9, minHeight: 46, borderWidth: 1, borderColor: '#32333e', borderRadius: 8, paddingHorizontal: 12 },
  resourceLabel: { flex: 1, color: '#e9e7e3', fontSize: 13, fontFamily: 'Inter_500Medium' },
  details: { gap: 12 },
  settingsCard: {
    backgroundColor: Colors.surface,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: Colors.borderGlass,
    overflow: 'hidden',
  },
  aboutCard: {
    backgroundColor: Colors.surface,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: Colors.borderGlass,
    padding: 14,
    marginBottom: 12,
  },
  aboutTitle: {
    color: Colors.textPrimary,
    fontSize: 16,
    fontFamily: 'Inter_700Bold',
  },
  aboutText: {
    color: Colors.textTertiary,
    fontSize: 13,
    lineHeight: 18,
    fontFamily: 'Inter_400Regular',
  },
  settingRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 14,
    minHeight:60,
    gap:12,
  },
  settingRowPressed: {
    backgroundColor: 'rgba(255,255,255,0.03)',
  },
  iconContainer: {
    width: 32,
    height: 32,
    borderRadius: 8,
    backgroundColor: Colors.accentSubtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  settingLabel: {
    color: Colors.textPrimary,
    fontSize: 14,
    lineHeight:21,
    fontFamily: 'Inter_500Medium',
  },
  settingValue: {
    color: Colors.textTertiary,
    fontSize: 12,
    lineHeight:18,
    fontFamily: 'Inter_400Regular',
  },
  divider: {
    height: 1,
    backgroundColor: Colors.borderGlass,
    marginLeft: 60,
  },
  modeHint: {
    color: Colors.textTertiary,
    fontSize: 13,
    fontFamily: 'Inter_400Regular',
    lineHeight: 18,
  },
  syncingRow: {
    marginTop: 8,
    marginHorizontal: 16,
    marginBottom: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  syncingText: {
    color: Colors.textTertiary,
    fontSize: 13,
    fontFamily: 'Inter_400Regular',
    flex: 1,
  },
  ambiguousList: {
    marginTop: -2,
    gap: 2,
  },
  ambiguousItem: {
    color: Colors.textTertiary,
    fontSize: 12,
    lineHeight: 17,
    fontFamily: 'Inter_400Regular',
  },
  diffList: {
    gap: 10,
  },
  diffCard: {
    backgroundColor: Colors.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Colors.borderGlass,
    padding: 12,
    gap: 8,
  },
  diffHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  diffTitle: {
    color: Colors.textPrimary,
    fontSize: 15,
    fontFamily: 'Inter_600SemiBold',
    flex: 1,
  },
  diffStats: {
    color: Colors.textTertiary,
    fontSize: 12,
    fontFamily: 'Inter_500Medium',
  },
  diffMeta: {
    color: Colors.textTertiary,
    fontSize: 12,
    fontFamily: 'Inter_400Regular',
  },
  diffLines: {
    backgroundColor: Colors.surfaceGlassLyrics,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: Colors.borderGlass,
    paddingVertical: 8,
    paddingHorizontal: 10,
    gap: 2,
  },
  diffLine: {
    fontSize: 12,
    lineHeight: 18,
    fontFamily: 'Inter_400Regular',
  },
  diffLineAdded: {
    color: Colors.successUnderline,
  },
  diffLineRemoved: {
    color: Colors.dangerUnderline,
  },
  diffLineContext: {
    color: Colors.textTertiary,
  },
  diffTruncated: {
    color: Colors.textTertiary,
    fontSize: 11,
    lineHeight: 16,
    fontFamily: 'Inter_400Regular',
    marginTop: 2,
  },
  learningCard: {
    backgroundColor: Colors.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Colors.borderGlass,
    padding: 12,
    gap: 12,
  },
  learningBlock: {
    gap: 8,
  },
  learningTitle: {
    color: Colors.textPrimary,
    fontSize: 13,
    fontFamily: 'Inter_600SemiBold',
  },
  learningHint: {
    color: Colors.textTertiary,
    fontSize: 12,
    lineHeight: 17,
    fontFamily: 'Inter_400Regular',
  },
  learningTagRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  learningTag: {
    backgroundColor: Colors.accentSubtle,
    borderWidth: 1,
    borderColor: Colors.accentBorder,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  learningTagText: {
    color: Colors.textSecondary,
    fontSize: 12,
    fontFamily: 'Inter_500Medium',
  },
  learningPlanLine: {
    color: Colors.textSecondary,
    fontSize: 12,
    lineHeight: 17,
    fontFamily: 'Inter_400Regular',
  },
});
