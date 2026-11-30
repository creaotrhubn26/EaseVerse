import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { StudioColumns, StudioHero } from './StudioSurface';
import SongPickerModal from './SongPickerModal';
import { parseSectionHeader } from '@/lib/lyrics-sections';
import { genreList, getGenreProfile } from '@/constants/genres';
import type { Song, SongSection } from '@/lib/types';
import C from '@/constants/colors';

export const untitledManuscript = 'Uten tittel';
const cover = require('@/assets/images/lyrics-studio-tram.webp');
const names = {
  verse: 'Vers',
  chorus: 'Refreng',
  bridge: 'Bro',
  'pre-chorus': 'Førrefreng',
  'final-chorus': 'Siste refreng',
  intro: 'Intro',
  outro: 'Outro',
};
const headers = {
  verse: 'Verse',
  chorus: 'Chorus',
  bridge: 'Bridge',
  'pre-chorus': 'Pre-Chorus',
  'final-chorus': 'Final Chorus',
  intro: 'Intro',
  outro: 'Outro',
};
const colors = {
  verse: '#FFA45F',
  chorus: '#C2ADEA',
  bridge: '#8BCCB7',
  'pre-chorus': '#AAC9EC',
  'final-chorus': '#CFB9ED',
  intro: '#92B9BA',
  outro: '#92B9BA',
};
type Part = {
  type: SongSection['type'];
  label: string;
  header: string;
  start: number;
  next?: number;
  value: string;
};
function manuscript(text: string): Part[] {
  const boundaries: {
    start: number;
    body: number;
    type: SongSection['type'];
    header: string;
    number: number | null;
  }[] = [];
  let offset = 0;
  for (const line of text.split('\n')) {
    const header = parseSectionHeader(line);
    if (header)
      boundaries.push({
        start: offset,
        body: Math.min(text.length, offset + line.length + 1),
        type: header.type,
        header: line,
        number: header.explicitNumber,
      });
    offset += line.length + 1;
  }
  if (!boundaries.length || boundaries[0].start > 0)
    boundaries.unshift({ start: 0, body: 0, type: 'verse', header: '', number: null });
  const counts = new Map<string, number>();
  return boundaries.map((entry, index) => {
    const n = entry.number ?? (counts.get(entry.type) ?? 0) + 1;
    counts.set(entry.type, n);
    const next = boundaries[index + 1]?.start;
    let end = next ?? text.length;
    // Keep the separator before the next header outside the editable range.
    if (next !== undefined) {
      const separator = text.slice(entry.body, next).match(/\n{1,2}$/);
      end -= separator?.[0].length ?? 0;
    }
    return {
      type: entry.type,
      label: n > 1 || entry.type === 'verse' ? names[entry.type] + ' ' + n : names[entry.type],
      header: entry.header,
      start: entry.body,
      next,
      value: text.slice(entry.body, end),
    };
  });
}
const tabs = [
  { key: 'write', name: 'Skriv', icon: 'create-outline' },
  { key: 'structure', name: 'Struktur', icon: 'git-branch-outline' },
  { key: 'import', name: 'Importer', icon: 'download-outline' },
  { key: 'tools', name: 'Verktøy', icon: 'options-outline' },
] as const;
type Tab = (typeof tabs)[number]['key'];
type Props = {
  title: string;
  text: string;
  note: string;
  genre: Song['genre'];
  bpm?: number;
  songs: Song[];
  songId?: string;
  projectId?: string;
  saved: string;
  lastSaved: string;
  onTitle: (title: string) => void;
  onText: (text: string) => void;
  onNote: (note: string) => void;
  onGenre: (genre: Song['genre']) => void;
  onSelect: (song: Song | null) => void;
  onRehearse: () => void;
  onAdvanced: () => void;
};
function Action({
  name,
  icon,
  onPress,
  primary = false,
  disabled = false,
}: {
  name: string;
  icon: keyof typeof Ionicons.glyphMap;
  onPress: () => void;
  primary?: boolean;
  disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={name}
      disabled={disabled}
      accessibilityState={{ disabled }}
      onPress={onPress}
      style={[s.action, primary && s.primary, disabled && s.disabled]}
    >
      <Ionicons name={icon} color={primary ? '#24170E' : C.gradientMid} size={17} />
      <Text style={[s.actionText, primary && s.primaryText]}>{name}</Text>
    </Pressable>
  );
}
export default function LyricsManuscript(p: Props) {
  const [tab, setTab] = useState<Tab>('write'),
    [focus, setFocus] = useState(false),
    [library, setLibrary] = useState(false);
  const [dialog, setDialog] = useState<'add' | 'song' | null>(null),
    [pasted, setPasted] = useState(''),
    [index, setIndex] = useState(0);
  const fields = useRef<(TextInput | null)[]>([]);
  const [focusPart, setFocusPart] = useState<number | null>(null);
  const { width } = useWindowDimensions();
  const parts = useMemo(() => manuscript(p.text), [p.text]);
  const active = Math.min(index, parts.length - 1);
  const lines = parts.flatMap((part) => part.value.split('\n')).filter((line) => line.trim());
  const words = lines.join(' ').trim().split(/\s+/).filter(Boolean).length;
  const selectSong = (song: Song | null) => {
    p.onSelect(song);
    setLibrary(false);
    setDialog(null);
    setIndex(0);
    setTab('write');
  };
  useEffect(() => {
    if (focusPart === null || tab !== 'write' || dialog !== null) return;
    const frame = requestAnimationFrame(() => {
      const field = fields.current[focusPart];
      field?.focus();
      if (Platform.OS === 'web') (field as unknown as HTMLElement | null)?.scrollIntoView?.({ block: 'center' });
      setFocusPart(null);
    });
    return () => cancelAnimationFrame(frame);
  }, [focusPart, tab, dialog]);
  const jump = (i: number) => {
    setTab('write');
    setIndex(i);
    setFocusPart(i);
  };
  const add = (type: SongSection['type']) => {
    const prior = p.text.trimEnd();
    const next = prior ? (parts.length === 1 && !parts[0].header ? '[Verse]\n' + prior : prior) + '\n\n' : '';
    p.onText(next + '[' + headers[type] + ']\n');
    setDialog(null);
    jump(prior ? parts.length : 0);
  };
  const move = (i: number, d: number) => {
    const copy = parts.slice(),
      to = i + d;
    if (to < 0 || to >= copy.length) return;
    [copy[i], copy[to]] = [copy[to], copy[i]];
    p.onText(
      copy
        .map((part) => (part.header || '[' + headers[part.type] + ']') + '\n' + part.value)
        .join('\n\n')
    );
    setIndex(to);
  };
  const noteField = (
    <TextInput
      multiline
      value={p.note}
      onChangeText={p.onNote}
      accessibilityLabel="Skrivenotat"
      placeholder="Skriv en idé til låten …"
      placeholderTextColor={C.textTertiary}
      style={[s.noteInput, { minHeight: 76 }]}
    />
  );
  const side = (
    <View style={s.stack}>
      <View style={s.panel}>
        <View style={s.panelHead}>
          <Text style={s.h2}>Låtstruktur</Text>
          <Text style={s.muted}>
            {parts.length} {parts.length === 1 ? 'del' : 'deler'}
          </Text>
        </View>
        <View style={s.map}>
          {parts.map((v, i) => (
            <View
              key={i}
              style={{
                height: 5,
                flex: Math.max(1, v.value.split('\n').length),
                backgroundColor: colors[v.type],
                borderRadius: 3,
              }}
            />
          ))}
        </View>
        {parts.map((v, i) => (
          <Pressable
            key={i}
            onPress={() => jump(i)}
            accessibilityRole="button"
            accessibilityLabel={'Gå til ' + v.label}
            style={[s.outline, i === active && s.selected]}
          >
            <View style={[s.marker, { backgroundColor: colors[v.type] }]} />
            <Text style={s.muted}>{String(i + 1).padStart(2, '0')}</Text>
            <Text style={s.item}>{v.label}</Text>
          </Pressable>
        ))}
      </View>
      {tab !== 'tools' && (
        <View style={[s.panel, s.note]}>
          <Text style={s.h2}>Skrivenotat</Text>
          {noteField}
        </View>
      )}
    </View>
  );
  const panel = (
    <View style={s.panel}>
      <View style={s.panelHead}>
        <Text accessibilityRole="header" style={s.h2}>
          {
            {
              write: 'Sangtekst',
              structure: 'Låtstruktur',
              import: 'Importer sangtekst',
              tools: 'Skriveverktøy',
            }[tab]
          }
        </Text>
        <Text testID="lyrics-save-indicator" accessibilityLiveRegion="polite" style={s.muted}>
          {p.saved}
        </Text>
      </View>
      {tab === 'write' && (
        <>
          {(!p.text || !p.songId) && (
            <TextInput
              value={p.title}
              onChangeText={p.onTitle}
              accessibilityLabel="Låttittel"
              placeholder="Låttittel"
              placeholderTextColor={C.textTertiary}
              style={s.input}
            />
          )}
          {p.songId && p.text && p.title === untitledManuscript ? (
            <Action name="Gi låten en tittel" icon="pencil" onPress={() => setDialog('song')} />
          ) : null}
          {parts.map((part, i) => {
            const lineCount = part.value.split('\n').filter((v) => v.trim()).length;
            return (
              <View key={i} style={s.part}>
                <View style={s.panelHead}>
                  <Text style={[s.kicker, { color: colors[part.type] }]}>▪ {part.label.toUpperCase()}</Text>
                  <Text style={s.muted}>
                    {lineCount} {lineCount === 1 ? 'linje' : 'linjer'}
                  </Text>
                </View>
                <View style={{ position: 'relative' }}>
                  <Text
                    accessible={false}
                    importantForAccessibility="no-hide-descendants"
                    aria-hidden
                    style={[
                      s.poem,
                      {
                        opacity: 0,
                        fontSize: width < 600 ? 23 : 28,
                        lineHeight: width < 600 ? 30 : 36,
                        minHeight: 64,
                      },
                    ]}
                  >
                    {part.value + ' '}
                  </Text>
                  <TextInput
                    ref={(field) => {
                      fields.current[i] = field;
                    }}
                    multiline
                    scrollEnabled={false}
                    accessibilityLabel={'Sangtekst, ' + part.label}
                    placeholder="Skriv sangteksten her …"
                    placeholderTextColor={C.textTertiary}
                    onFocus={() => setIndex(i)}
                    value={part.value}
                    onChangeText={(value) => {
                      let before = p.text.slice(0, part.start);
                      if (part.header && !before.endsWith('\n')) before += '\n';
                      const after = part.next === undefined ? '' : '\n\n' + p.text.slice(part.next);
                      p.onText(before + value + after);
                    }}
                    style={[
                      s.poem,
                      StyleSheet.absoluteFill,
                      { height: '100%', fontSize: width < 600 ? 23 : 28, lineHeight: width < 600 ? 30 : 36 },
                    ]}
                  />
                </View>
              </View>
            );
          })}
          <View style={s.panelHead}>
            <Text style={s.muted}>
              {words} ord · {lines.length} linjer
            </Text>
            <Action name="Legg til del" icon="add" onPress={() => setDialog('add')} />
          </View>
        </>
      )}
      {tab === 'structure' && (
        <>
          {parts.map((v, i) => (
            <View key={i} style={s.outline}>
              <View style={[s.marker, { backgroundColor: colors[v.type] }]} />
              <Text style={s.item}>{v.label}</Text>
              <Pressable
                style={s.icon}
                accessibilityRole="button"
                disabled={!i}
                accessibilityLabel={'Flytt ' + v.label + ' opp'}
                onPress={() => move(i, -1)}
              >
                <Ionicons name="arrow-up" size={18} color={i ? C.textSecondary : C.borderGlass} />
              </Pressable>
              <Pressable
                style={s.icon}
                accessibilityRole="button"
                disabled={i === parts.length - 1}
                accessibilityLabel={'Flytt ' + v.label + ' ned'}
                onPress={() => move(i, 1)}
              >
                <Ionicons
                  name="arrow-down"
                  size={18}
                  color={i === parts.length - 1 ? C.borderGlass : C.textSecondary}
                />
              </Pressable>
            </View>
          ))}
          <Action name="Legg til del" icon="add" onPress={() => setDialog('add')} />
        </>
      )}
      {tab === 'import' && (
        <>
          <TextInput
            multiline
            value={pasted}
            onChangeText={setPasted}
            placeholder="Lim inn sangtekst"
            placeholderTextColor={C.textTertiary}
            accessibilityLabel="Lim inn sangtekst"
            style={[s.input, { minHeight: 140 }]}
          />
          <Action
            name="Legg til sangtekst"
            icon="add"
            disabled={!pasted.trim()}
            onPress={() => {
              const prefix = p.text.trimEnd();
              p.onText((prefix ? prefix + '\n\n' : '') + pasted.trim());
              setPasted('');
              setTab('write');
            }}
          />
          {!p.title.trim() && (
            <Action name="Gi låten en tittel" icon="pencil" onPress={() => setDialog('song')} />
          )}
        </>
      )}
      {tab === 'tools' && (
        <>
          <Text style={s.metric}>
            {words} ord · {lines.length} linjer · {parts.length} deler
          </Text>
          <Text style={s.h2}>Skrivenotat</Text>
          {noteField}
          <Action name="Låtinnstillinger" icon="options" onPress={() => setDialog('song')} />
          <Action name="Åpne avansert redigering" icon="create-outline" onPress={p.onAdvanced} />
          <Text style={s.muted} testID="lyrics-last-saved">
            {p.lastSaved}
          </Text>
        </>
      )}
    </View>
  );
  return (
    <>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        // React Native Web treats a programmatic scroll to a part as a drag and blurs its editor.
        keyboardDismissMode={Platform.OS === 'web' ? 'none' : 'on-drag'}
        contentContainerStyle={[s.shell, { paddingHorizontal: width < 600 ? 14 : 26 }]}
      >
        {!focus && (
          <>
            <View style={s.toolbar}>
              <Action name="Låtbibliotek" icon="library-outline" onPress={() => setLibrary(true)} />
              <Action
                name="Øv i Sing"
                icon="mic-outline"
                primary
                onPress={p.onRehearse}
                disabled={!lines.length}
              />
            </View>
            <StudioHero
              title={p.title.trim() || (p.text.trim() ? untitledManuscript : 'Ny låt')}
              eyebrow="Låtutkast"
              subtitle={[getGenreProfile(p.genre).label, p.bpm && p.bpm + ' BPM']
                .filter(Boolean)
                .join('  ·  ')}
              image={cover} projectId={p.projectId}
            />
          </>
        )}
        <View style={s.tabs} accessibilityRole="tablist">
          {tabs.map((t, i) => (
            <Pressable
              key={t.key}
              accessibilityRole="tab"
              accessibilityLabel={t.name}
              accessibilityState={{ selected: tab === t.key }}
              aria-selected={tab === t.key}
              onPress={() => setTab(t.key)}
              style={[s.tab, tab === t.key && s.activeTab]}
              {...(Platform.OS === 'web'
                ? {
                    onKeyDown: (e: React.KeyboardEvent<HTMLElement>) => {
                      const k = e.key,
                        idx =
                          k === 'ArrowRight'
                            ? (i + 1) % 4
                            : k === 'ArrowLeft'
                            ? (i + 3) % 4
                            : k === 'Home'
                            ? 0
                            : k === 'End'
                            ? 3
                            : -1;
                      if (idx >= 0) {
                        e.preventDefault();
                        setTab(tabs[idx].key);
                        e.currentTarget.parentElement
                          ?.querySelectorAll<HTMLElement>('[role="tab"]')
                          [idx]?.focus();
                      }
                    },
                  }
                : {})}
            >
              {width >= 600 && (
                <Ionicons name={t.icon} color={tab === t.key ? C.gradientMid : C.textTertiary} size={17} />
              )}
              <Text style={[s.tabText, tab === t.key && s.accent]}>{t.name}</Text>
            </Pressable>
          ))}
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ selected: focus }}
            accessibilityLabel="Fokusmodus"
            onPress={() => setFocus(!focus)}
            style={s.focus}
          >
            <Ionicons
              name={focus ? 'contract-outline' : 'expand-outline'}
              size={18}
              color={focus ? C.gradientMid : C.textSecondary}
            />
          </Pressable>
        </View>
        {focus ? panel : <StudioColumns primaryFlex={2.5} primary={panel} secondary={side} />}
      </ScrollView>
      <SongPickerModal
        visible={library}
        songs={p.songs}
        activeSongId={p.songId}
        onClose={() => setLibrary(false)}
        onSelect={selectSong}
        onNew={() => selectSong(null)}
      />
      {dialog !== null && <Modal
        visible
        transparent
        animationType="fade"
        onRequestClose={() => setDialog(null)}
        accessibilityViewIsModal
      >
        <View style={s.veil}>
          <Pressable style={StyleSheet.absoluteFill} accessible={false} importantForAccessibility="no" onPress={() => setDialog(null)} />
          <ScrollView keyboardShouldPersistTaps="handled" style={s.dialog}>
            <Text accessibilityRole="header" style={s.h2}>
              {dialog === 'add' ? 'Legg til del' : 'Låtinnstillinger'}
            </Text>
            {dialog === 'add' ? (
              Object.entries(names).map(([key, label]) => (
                <Action key={key} name={label} icon="add" onPress={() => add(key as SongSection['type'])} />
              ))
            ) : (
              <>
                <TextInput
                  value={p.title}
                  onChangeText={p.onTitle}
                  accessibilityLabel="Låttittel"
                  placeholder="Låttittel"
                  placeholderTextColor={C.textTertiary}
                  style={s.input}
                />
                <View style={s.genres}>
                  {genreList.map((g) => (
                    <Pressable
                      key={g.id}
                      onPress={() => p.onGenre(g.id)}
                      accessibilityRole="button"
                      accessibilityState={{ selected: g.id === p.genre }}
                      style={s.action}
                    >
                      <Text style={[s.actionText, g.id === p.genre && s.accent]}>{g.label}</Text>
                    </Pressable>
                  ))}
                </View>
              </>
            )}
            <Action name="Ferdig" icon="close" onPress={() => setDialog(null)} />
          </ScrollView>
        </View>
      </Modal>}
    </>
  );
}
const s = StyleSheet.create({
  shell: { width: '100%', maxWidth: 1270, alignSelf: 'center', gap: 18, paddingTop: 10, paddingBottom: 120 },
  stack: { gap: 15 },
  toolbar: { flexDirection: 'row', justifyContent: 'flex-end', gap: 10 },
  action: {
    minHeight: 44,
    paddingHorizontal: 10,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 6,
    alignSelf: 'flex-start',
  },
  actionText: { color: C.textPrimary, fontSize: 13, fontFamily: 'Inter_600SemiBold' },
  primary: { backgroundColor: C.gradientMid, borderRadius: 8, paddingHorizontal: 16 },
  primaryText: { color: '#24170E' },
  disabled: { opacity: 0.48 },
  tabs: { borderBottomWidth: 1, borderColor: C.borderGlass, flexDirection: 'row', alignItems: 'center' },
  tab: {
    minHeight: 44,
    paddingHorizontal: 7,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    borderBottomWidth: 2,
    borderBottomColor: 'transparent',
  },
  activeTab: { borderBottomColor: C.gradientMid },
  tabText: { fontSize: 13, color: C.textSecondary, fontFamily: 'Inter_500Medium' },
  accent: { color: C.gradientMid },
  focus: { marginLeft: 'auto', width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  panel: {
    backgroundColor: C.surface,
    borderWidth: 1,
    borderColor: C.borderGlass,
    borderRadius: 12,
    padding: 18,
    gap: 12,
  },
  panelHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    flexWrap: 'wrap',
  },
  h2: { fontSize: 18, color: C.textPrimary, fontFamily: 'Inter_600SemiBold' },
  muted: { fontSize: 12, color: C.textTertiary },
  input: {
    borderWidth: 1,
    borderColor: C.borderGlass,
    borderRadius: 8,
    color: C.textPrimary,
    padding: 12,
    minHeight: 44,
    fontSize: 16,
  },
  part: { borderTopWidth: 1, borderColor: C.borderGlass, paddingTop: 18, gap: 9 },
  kicker: { fontSize: 11, fontFamily: 'Inter_700Bold', letterSpacing: 1.25 },
  poem: {
    color: '#F7EFE4',
    fontFamily: 'InstrumentSerif',
    textAlignVertical: 'top',
    borderLeftWidth: 1,
    borderLeftColor: C.borderGlass,
    paddingLeft: 12,
    paddingVertical: 0,
  },
  map: { flexDirection: 'row', gap: 4 },
  outline: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 8,
    borderRadius: 6,
  },
  selected: { backgroundColor: C.accentSubtle },
  marker: { width: 3, height: 17, borderRadius: 2 },
  item: { flex: 1, color: C.textSecondary, fontSize: 13 },
  note: { backgroundColor: '#201E21' },
  noteInput: {
    fontFamily: 'InstrumentSerif',
    fontSize: 22,
    lineHeight: 28,
    color: '#E9DAC7',
    textAlignVertical: 'top',
  },
  metric: { fontSize: 16, color: C.textSecondary, marginVertical: 8 },
  genres: { flexDirection: 'row', flexWrap: 'wrap' },
  icon: { width: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  veil: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: 'rgba(0,0,0,.65)',
    padding: 18,
  },
  dialog: {
    flexGrow: 0,
    width: '100%',
    maxWidth: 460,
    maxHeight: '88%',
    padding: 20,
    borderRadius: 14,
    backgroundColor: C.surface,
  },
});
