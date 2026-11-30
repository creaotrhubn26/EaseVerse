import { rememberStudioEntry } from '@/lib/studio-entry';
import React, { useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import C from '@/constants/colors';
import { getGenreProfile } from '@/constants/genres';
import { TakesSection } from '@/components/TakesSection';
import { StudioColumns, StudioHero } from '@/components/StudioSurface';
import SwipeableSessionCard from '@/components/SwipeableSessionCard';
import SessionLibraryPlayer from '@/components/SessionLibraryPlayer';
import { useApp } from '@/lib/AppContext';
import { selectLibrarySessions, sessionLyricMatch, type SessionLibraryFilter } from '@/lib/session-library';
import type { Session } from '@/lib/types';

const cover = require('@/assets/images/sessions-studio-headphones.webp');
const filters = [
  { key: 'latest', label: 'Nyeste' },
  { key: 'match', label: 'Teksttreff' },
  { key: 'favorites', label: 'Favoritter' },
] as const;
function clock(sec: number) {
  return Number.isFinite(sec) && sec >= 0
    ? Math.floor(sec / 60) + ':' + String(Math.floor(sec % 60)).padStart(2, '0')
    : '—';
}
function date(time: number) {
  return Number.isFinite(time)
    ? new Date(time).toLocaleDateString('nb-NO', { day: 'numeric', month: 'short' })
    : '—';
}
function metadata(take: Session) {
  const genre = take.genre ? getGenreProfile(take.genre).label : '';
  const labels = new Map<string, string>();
  for (const tag of [genre, ...(Array.isArray(take.tags) ? take.tags : [])]) {
    if (typeof tag !== 'string') continue;
    const value = tag.trim();
    const label = value.toLowerCase() === 'practice' ? 'Øving' : value;
    const key = label.toLocaleLowerCase('nb-NO');
    if (key && !labels.has(key)) labels.set(key, label);
  }
  return [...labels.values()].join(' · ');
}
function Action({
  label,
  icon,
  onPress,
  primary = false,
}: {
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  onPress: () => void;
  primary?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={[s.action, primary && s.cta]}
    >
      <Ionicons name={icon} size={17} color={primary ? '#21160F' : C.textSecondary} />
      <Text style={[s.actionText, primary && s.ctaText]}>{label}</Text>
    </Pressable>
  );
}
export default function SessionsScreen() {
  const { sessions, songs, toggleFavorite, removeSession, isLoading } = useApp();
  const { width } = useWindowDimensions();
  const scroll = useRef<ScrollView>(null);
  const [query, setQuery] = useState(''),
    [filter, setFilter] = useState<SessionLibraryFilter>('latest'),
    [selectedId, setSelectedId] = useState<string>();
  const [playRequest, setPlayRequest] = useState<{ id: string; counter: number }>(),
    [playing, setPlaying] = useState(false);
  const [limit, setLimit] = useState(40),
    [pending, setPending] = useState<Session | null>(null),
    [notice, setNotice] = useState('');
  const all = useMemo(() => selectLibrarySessions(sessions, 'latest', ''), [sessions]);
  const selected = all.find((t) => t.id === selectedId) ?? all[0];
  const visible = useMemo(() => selectLibrarySessions(sessions, filter, query), [sessions, filter, query]);
  const match = selected ? sessionLyricMatch(selected) : null;
  const excerpt = selected?.lyrics
    ?.split('\n')
    .filter((line) => line.trim() && !/^\s*\[.*\]\s*$/.test(line))
    .slice(0, 2)
    .join('\n');
  const compact = width < 630;
  const record = () => { rememberStudioEntry('sing'); router.push('/(tabs)'); };
  const review = (take: Session) => router.push({ pathname: '/session/[id]', params: { id: take.id } });
  const select = (take: Session, play = false) => {
    if (take.id !== selected?.id) setPlaying(false);
    setSelectedId(take.id);
    if (compact) scroll.current?.scrollTo({ y: 0, animated: false });
    if (play && take.recordingUri) setPlayRequest((r) => ({ id: take.id, counter: (r?.counter ?? 0) + 1 }));
    else if (take.id !== selected?.id) setPlayRequest(undefined);
  };
  const library = (
    <View style={s.card}>
      <View style={s.cardHead}>
        <Text accessibilityRole="header" style={s.title}>
          Mine opptak
        </Text>
        <Text testID="sessions-local-count" style={s.meta}>
          {sessions.length} opptak · på denne enheten
        </Text>
      </View>
      {!!sessions.length && (
        <>
          <View style={s.controls}>
            <View style={s.filters}>
              {filters.map((f) => (
                <Pressable
                  key={f.key}
                  accessibilityRole="button"
                  accessibilityLabel={f.label}
                  accessibilityState={{ selected: f.key === filter }}
                  aria-pressed={f.key === filter}
                  onPress={() => {
                    setFilter(f.key);
                    setLimit(40);
                  }}
                  style={[s.chip, f.key === filter && s.chipOn]}
                >
                  <Text style={[s.label, f.key === filter && s.accent]}>{f.label}</Text>
                </Pressable>
              ))}
            </View>
            <View style={s.search}>
              <Ionicons name="search-outline" size={15} color={C.textTertiary} />
              <TextInput
                placeholder="Søk i opptak"
                accessibilityLabel="Søk i opptak"
                value={query}
                onChangeText={(v) => {
                  setQuery(v);
                  setLimit(40);
                }}
                placeholderTextColor={C.textTertiary}
                style={s.searchInput}
              />
              {!!query && (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Tøm søk"
                  onPress={() => setQuery('')}
                  style={s.icon}
                >
                  <Ionicons name="close-circle" size={17} color={C.textTertiary} />
                </Pressable>
              )}
            </View>
          </View>
          {!compact && visible.length > 0 && (
            <View style={s.tablehead}>
              <Text style={[s.kicker, s.fill]}>OPPTAK</Text>
              <Text style={[s.kicker, s.date]}>DATO</Text>
              <Text style={[s.kicker, s.duration]}>LENGDE</Text>
              <View style={{ width: 86 }} />
            </View>
          )}
        </>
      )}
      {isLoading ? (
        <ActivityIndicator color={C.gradientMid} style={s.block} />
      ) : (
        visible.slice(0, limit).map((t) => {
          const chosen = t.id === selected?.id;
          return (
            <SwipeableSessionCard
              key={t.id}
              session={t}
              onPress={() => review(t)}
              onFavorite={() => toggleFavorite(t.id)}
              onDelete={() => setPending(t)}
            >
              <View style={[s.row, chosen && s.rowOn]}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={(chosen && playing ? 'Pause ' : 'Spill av ') + t.title}
                  disabled={!t.recordingUri}
                  style={s.playSquare}
                  onPress={() => select(t, true)}
                >
                  <Ionicons
                    name={chosen && playing ? 'pause' : 'play-outline'}
                    size={17}
                    color={chosen ? C.gradientMid : C.textSecondary}
                  />
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ selected: chosen }}
                  accessibilityLabel={'Velg opptak ' + t.title}
                  onPress={() => select(t)}
                  style={s.copy}
                >
                  <Text numberOfLines={2} style={s.takeTitle}>
                    {t.title}
                  </Text>
                  <Text numberOfLines={2} style={s.meta}>
                    {[compact && date(t.date), metadata(t)].filter(Boolean).join(' · ')}
                  </Text>
                </Pressable>
                {!compact && <Text style={[s.meta, s.date]}>{date(t.date)}</Text>}
                <Text style={[s.meta, !compact && s.duration]}>{clock(t.duration)}</Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={(t.favorite ? 'Fjern favoritt ' : 'Favoritt ') + t.title}
                  accessibilityState={{ selected: t.favorite }}
                  aria-pressed={t.favorite}
                  onPress={() => toggleFavorite(t.id)}
                  style={s.icon}
                >
                  <Ionicons
                    name={t.favorite ? 'heart' : 'heart-outline'}
                    size={18}
                    color={t.favorite ? C.gradientMid : C.textTertiary}
                  />
                </Pressable>
                {!compact && (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={'Åpne detaljer for ' + t.title}
                    onPress={() => review(t)}
                    style={s.icon}
                  >
                    <Ionicons name="chevron-forward" size={18} color={C.textTertiary} />
                  </Pressable>
                )}
              </View>
            </SwipeableSessionCard>
          );
        })
      )}
      {!isLoading && !visible.length && (
        <View style={s.block}>
          <Text style={s.title}>
            {!sessions.length ? 'Ditt første opptak' : query ? 'Ingen treff' : 'Ingen favoritter ennå'}
          </Text>
          <Text style={s.copytext}>
            {!sessions.length
              ? 'Når du lagrer et opptak i Sing, finner du det her.'
              : query
              ? 'Prøv en annen låttittel, sjanger eller tagg.'
              : 'Trykk på hjertet ved et opptak for å lagre det her.'}
          </Text>
          {!sessions.length ? (
            <Action label="Spill inn ditt første opptak" icon="mic-outline" primary onPress={record} />
          ) : (
            <Action
              label="Vis alle opptak"
              icon="list"
              onPress={() => {
                setQuery('');
                setFilter('latest');
              }}
            />
          )}
        </View>
      )}
      {visible.length > limit && (
        <Action label="Vis flere opptak" icon="add" onPress={() => setLimit((n) => n + 40)} />
      )}
    </View>
  );
  const details = (
    <View style={s.stack}>
      {selected && (
        <View style={[s.card, s.block]}>
          <View style={s.line}>
            <Text style={s.title} accessibilityRole="header">
              Teksttreff
            </Text>
            <Ionicons name="text-outline" size={20} color={C.textTertiary} />
          </View>
          <Text numberOfLines={2} style={s.meta}>
            {selected.title}
          </Text>
          {match !== null ? (
            <>
              <Text style={s.metric}>{Math.round(match)} %</Text>
              <View style={s.meter}>
                <View style={{ width: `${match}%`, height: 4, backgroundColor: C.gradientMid }} />
              </View>
              <Text style={s.copytext}>Andel ord i opptaket som samsvarer med sangteksten.</Text>
            </>
          ) : (
            <Text style={s.copytext}>
              {selected.lyrics?.trim()
                ? 'Teksttreff er ikke målt for dette opptaket.'
                : 'Dette opptaket har ingen sangtekst.'}
            </Text>
          )}
          {!!excerpt && (
            <Text style={s.quote} numberOfLines={4}>
              {excerpt}
            </Text>
          )}
          <Action label="Åpne opptaksdetaljer" icon="headset-outline" onPress={() => review(selected)} />
          <Action label="Slett valgt opptak" icon="trash-outline" onPress={() => setPending(selected)} />
        </View>
      )}
      <TakesSection horizontalMargin={0} collapsible />
    </View>
  );
  return (
    <>
      <ScrollView
        ref={scroll}
        style={s.screen}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={[s.shell, { paddingHorizontal: width < 600 ? 14 : 26 }]}
      >
        <View style={s.toolbar}>
          <Action label="Lyrics" icon="create-outline" onPress={() => router.push('/(tabs)/lyrics')} />
          <Action label="Nytt opptak" icon="add" primary onPress={record} />
        </View>
        <View style={s.hero}>
          <StudioHero
            title={selected?.title ?? 'Sessions'}
            eyebrow={selected ? 'Valgt opptak' : 'Opptaksbibliotek'}
            subtitle={selected ? metadata(selected) : undefined}
            image={cover} projectId={selected?.soundRoomProjectId ?? songs.find(song => song.id === selected?.songId)?.soundRoomProjectId}
          />
          {selected && (
            <SessionLibraryPlayer
              key={selected.id}
              session={selected}
              request={playRequest?.id === selected.id ? playRequest.counter : 0}
              onPlaying={setPlaying}
            />
          )}
        </View>
        <StudioColumns primaryFlex={2.5} primary={library} secondary={details} />
        {!!notice && (
          <Text style={s.copytext} accessibilityLiveRegion="polite">
            {notice}
          </Text>
        )}
      </ScrollView>
      <Modal
        visible={!!pending}
        transparent
        animationType="fade"
        onRequestClose={() => setPending(null)}
        accessibilityViewIsModal
      >
        <View style={s.overlay}>
          <View style={[s.card, s.block, s.dialog]}>
            <Text accessibilityRole="header" style={s.title}>
              Slette dette opptaket?
            </Text>
            <Text style={s.copytext}>{pending?.title}</Text>
            <Text style={s.meta}>Opptaket fjernes fra denne enheten.</Text>
            <View style={s.controls}>
              <Action label="Behold opptaket" icon="close" onPress={() => setPending(null)} />
              <Action
                label="Bekreft sletting"
                icon="trash-outline"
                onPress={async () => {
                  if (!pending) return;
                  try {
                    await removeSession(pending.id);
                    setNotice('Opptaket er slettet.');
                  } catch {
                    setNotice('Kunne ikke slette opptaket. Prøv igjen.');
                  } finally {
                    setPending(null);
                  }
                }}
              />
            </View>
          </View>
        </View>
      </Modal>
    </>
  );
}
const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: C.background },
  shell: { width: '100%', maxWidth: 1270, alignSelf: 'center', gap: 20, paddingTop: 10, paddingBottom: 120 },
  toolbar: { flexDirection: 'row', justifyContent: 'flex-end', gap: 10 },
  hero: { gap: 2 },
  stack: { gap: 15 },
  card: {
    backgroundColor: C.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: C.borderGlass,
    overflow: 'hidden',
  },
  cardHead: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 10, padding: 18 },
  title: { fontFamily: 'Inter_600SemiBold', fontSize: 18, color: C.textPrimary },
  meta: { fontSize: 11, lineHeight: 16, color: C.textTertiary },
  controls: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 8,
    paddingHorizontal: 12,
    paddingBottom: 10,
  },
  filters: { flexDirection: 'row', alignItems: 'center' },
  chip: { paddingHorizontal: 9, minHeight: 44, justifyContent: 'center', borderRadius: 6 },
  chipOn: { backgroundColor: C.accentSubtle },
  label: { fontSize: 12, color: C.textSecondary, fontFamily: 'Inter_500Medium' },
  accent: { color: C.gradientMid },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingLeft: 10,
    paddingRight: 5,
    minWidth: 140,
    minHeight: 44,
    borderWidth: 1,
    borderColor: C.borderGlass,
    borderRadius: 7,
    backgroundColor: C.background,
  },
  searchInput: { color: C.textPrimary, minWidth: 85, maxWidth: 140, fontSize: 13, paddingVertical: 9 },
  row: {
    minHeight: 69,
    paddingHorizontal: 8,
    flexDirection: 'row',
    gap: 6,
    alignItems: 'center',
    borderTopWidth: 1,
    borderColor: C.borderGlass,
    borderLeftWidth: 2,
    borderLeftColor: 'transparent',
  },
  rowOn: { backgroundColor: '#242025', borderLeftColor: C.gradientMid },
  tablehead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingLeft: 62,
    paddingRight: 8,
    paddingVertical: 10,
    borderTopWidth: 1,
    borderColor: C.borderGlass,
  },
  date: { width: 70 },
  duration: { width: 46 },
  fill: { flex: 1 },
  kicker: { fontSize: 9, letterSpacing: 1, color: C.textTertiary, fontFamily: 'Inter_600SemiBold' },
  copy: { flex: 1, minWidth: 0, minHeight: 52, justifyContent: 'center', gap: 2 },
  takeTitle: { color: C.textPrimary, fontSize: 14, fontFamily: 'Inter_600SemiBold' },
  playSquare: {
    minWidth: 44,
    minHeight: 44,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: C.surfaceGlass,
  },
  icon: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  action: {
    alignSelf: 'flex-start',
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingHorizontal: 10,
  },
  actionText: { color: C.textPrimary, fontSize: 13, fontFamily: 'Inter_600SemiBold' },
  cta: { backgroundColor: C.gradientMid, borderRadius: 8, paddingHorizontal: 16 },
  ctaText: { color: '#21160F' },
  block: { padding: 18, gap: 12 },
  line: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  metric: { fontSize: 53, lineHeight: 60, color: '#F5EEE5', fontFamily: 'InstrumentSerif' },
  meter: { height: 4, backgroundColor: C.borderGlass, borderRadius: 3, overflow: 'hidden' },
  copytext: { fontSize: 14, lineHeight: 21, color: C.textSecondary },
  quote: {
    borderLeftWidth: 2,
    borderLeftColor: C.accentBorder,
    paddingLeft: 10,
    color: '#F4EADD',
    fontSize: 23,
    lineHeight: 28,
    fontFamily: 'InstrumentSerif',
  },
  overlay: {
    flex: 1,
    padding: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,.7)',
  },
  dialog: { maxWidth: 440, width: '100%' },
});
