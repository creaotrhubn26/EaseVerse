import React, { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { router } from 'expo-router';
import Colors from '@/constants/colors';
import { CLOUD_PRACTICE_ANALYSIS_ENABLED } from '@/lib/release-features';
import type { UserSettings } from '@/lib/types';

const languageNames: Record<string, string> = {
  English: 'Engelsk', Norwegian: 'Norsk', Swedish: 'Svensk', Danish: 'Dansk', Finnish: 'Finsk',
  Icelandic: 'Islandsk', Spanish: 'Spansk', French: 'Fransk', German: 'Tysk', Italian: 'Italiensk',
  Portuguese: 'Portugisisk', Japanese: 'Japansk', Korean: 'Koreansk',
};
const accentNames: Record<string, string> = {
  US: 'Amerikansk (US)', UK: 'Britisk (UK)', AU: 'Australsk (AU)', Standard: 'Standard',
};
type Choice = 'language' | 'accentGoal';
type Props = { settings: UserSettings; update: (settings: Partial<UserSettings>) => void };

function Options<T extends string | number>({ title, hint, options, value, onChange, wide }: {
  title: string; hint: string; wide: boolean; options: readonly (readonly [T, string])[];
  value: T; onChange: (value: T) => void;
}) {
  return (
    <View style={[s.preference, wide && s.preferenceWide]}>
      <View style={s.copy}><Text style={s.label}>{title}</Text><Text style={s.hint}>{hint}</Text></View>
      <View accessibilityRole="radiogroup" accessibilityLabel={title} style={s.choices}>
        {options.map(([key, label]) => (
          <Pressable key={key} accessibilityRole="radio" accessibilityLabel={label}
            accessibilityState={{ checked: value === key }} aria-checked={value === key}
            onPress={() => onChange(key)} style={[s.option, value === key && s.selected]}>
            <Text style={[s.optionText, value === key && s.selectedText]}>{label}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

export default function ProfilePreferences({ settings, update }: Props) {
  const [view, setView] = useState<'voice' | 'timing'>('voice');
  const [choice, setChoice] = useState<Choice | null>(null);
  const [width, setWidth] = useState(0);
  const wide = width >= 565;
  const choices = choice === 'language' ? languageNames : accentNames;
  function picker(key: Choice, title: string, hint: string, icon: 'globe' | 'mic') {
    const label = (key === 'language' ? languageNames : accentNames)[settings[key]] ?? settings[key];
    return (
      <View style={[s.field, width >= 430 && s.fieldWide]}>
        <Text style={s.label}>{title}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel={title + ': ' + label} accessibilityHint={hint}
          onPress={() => setChoice(key)} style={s.picker}>
          <Feather name={icon} color={Colors.gradientMid} size={16} />
          <Text style={s.fieldValue}>{label}</Text>
          <Feather name="chevron-down" color={Colors.textTertiary} size={16} />
        </Pressable>
        <Text style={s.hint}>{hint}</Text>
      </View>
    );
  }
  return (
    <View style={s.panel} onLayout={event => setWidth(event.nativeEvent.layout.width)}>
      <View style={s.head}>
        <Text accessibilityRole="header" style={s.heading}>Øvingsinnstillinger</Text>
        <View style={s.status}><Feather name="check-circle" size={13} color="#8fb7a3" />
          <Text style={s.statusText}>Lagres lokalt</Text></View>
      </View>
      <View accessibilityRole="tablist" accessibilityLabel="Øvingsinnstillinger" style={s.tabs}>
        {([['voice', 'Stemme og språk', 'mic'], ['timing', 'Opptak og timing', 'sliders']] as const).map(([key, title, icon]) => (
          <Pressable key={key} accessibilityRole="tab" accessibilityLabel={title} accessibilityState={{ selected: view === key }} aria-selected={view === key}
            onPress={() => setView(key)} style={[s.tab, view === key && s.activeTab]}>
            {width > 350 && <Feather name={icon} size={14} color={view === key ? Colors.gradientMid : Colors.textTertiary} />}
            <Text style={[s.tabText, view === key && s.selectedText]}>{title}</Text>
          </Pressable>
        ))}
      </View>
      <View style={s.pane}>
        {view === 'voice' ? <>
          <View style={[s.pickers, width >= 430 && s.sideBySide]}>
            {picker('language', 'Øvingsspråk', 'Språket du synger og øver på.', 'globe')}
            {picker('accentGoal', 'Uttalemål', 'Uttalen du vil øve mot.', 'mic')}
          </View>
          <Options wide={wide} title="Tilbakemelding" hint="Hvor mye veiledning du får under øving."
            options={[[ 'low', 'Lav' ], [ 'medium', 'Middels' ], [ 'high', 'Høy' ]] as const}
            value={settings.feedbackIntensity} onChange={feedbackIntensity => update({ feedbackIntensity })} />
          <Options wide={wide} title="Veiledningsstemme" hint="Stemmen du hører i fokusøvelsene."
            options={[[ 'female', 'Kvinne' ], [ 'male', 'Mann' ]] as const} value={settings.narrationVoice}
            onChange={narrationVoice => update({ narrationVoice })} />
        </> : <>
          <Options wide={wide} title="Inntelling" hint="Antall slag før opptaket starter i Sing."
            options={[[0, 'Av'], [2, '2 slag'], [4, '4 slag']] as const} value={settings.countIn} onChange={countIn => update({ countIn })} />
          <Options wide={wide} title="Tekstfølging" hint="Hvor raskt neste ord markeres ved livegjenkjenning."
            options={[[ 'slow', 'Sakte' ], [ 'normal', 'Normal' ], [ 'fast', 'Rask' ]] as const} value={settings.lyricsFollowSpeed}
            onChange={lyricsFollowSpeed => update({ lyricsFollowSpeed })} />
          <Options wide={wide} title="Talegjenkjenning" hint="Velg mellom sikrere ordtreff og raskere respons."
            options={[[ 'stability', 'Stabil' ], [ 'speed', 'Rask' ]] as const} value={settings.liveMode}
            onChange={liveMode => update({ liveMode })} />
          <View style={[s.preference, s.preferenceWide]}>
            <View style={s.copy}><Text style={s.label}>Metronomvibrasjon</Text><Text style={s.hint}>Vibrasjon sammen med klikk på støttede enheter.</Text></View>
            <Switch accessibilityLabel="Metronomvibrasjon" value={settings.metronomeHaptics} onValueChange={metronomeHaptics => update({ metronomeHaptics })}
              trackColor={{ true: Colors.gradientMid, false: '#42424a' }} />
          </View>
          {CLOUD_PRACTICE_ANALYSIS_ENABLED && <View style={[s.preference, s.preferenceWide]}>
            <View style={s.copy}><Text style={s.label}>Øvingsanalyse i skyen</Text>
              <Text style={s.hint}>Med ditt samtykke sendes opptak, sangtekster og øvingshistorikk til EaseVerse for analyse. OpenAI kan transkribere opptakene.</Text></View>
            <Switch accessibilityLabel="Øvingsanalyse i skyen" value={settings.cloudAnalysisEnabled === true}
              onValueChange={cloudAnalysisEnabled => update({ cloudAnalysisEnabled })} trackColor={{ true: Colors.gradientMid }} />
          </View>}
          <Pressable style={s.link} accessibilityRole="button" accessibilityLabel="Tren timing i EasePocket" onPress={() => router.push('/easepocket')}>
            <Feather name="activity" size={16} color={Colors.gradientMid} /><Text style={s.selectedText}>Tren timing i EasePocket</Text>
          </Pressable>
        </>}
      </View>
      <Modal visible={choice !== null} transparent animationType="fade" onRequestClose={() => setChoice(null)}>
        <View style={s.overlay}><View style={s.dialog} accessibilityViewIsModal>
          <Text accessibilityRole="header" style={s.heading}>{choice === 'language' ? 'Velg øvingsspråk' : 'Velg uttalemål'}</Text>
          <ScrollView>{Object.entries(choices).map(([key, label]) => {
            const selected = choice !== null && settings[choice] === key;
            return <Pressable key={key} accessibilityRole="radio" accessibilityState={{ checked: selected }} aria-checked={selected}
              accessibilityLabel={label} style={[s.dialogRow, selected && s.selected]}
              onPress={() => { if (choice) update({ [choice]: key }); setChoice(null); }}>
              <Text style={s.label}>{label}</Text>{selected && <Feather name="check" size={18} color={Colors.gradientMid} />}
            </Pressable>;
          })}</ScrollView>
          <Pressable accessibilityRole="button" onPress={() => setChoice(null)} style={s.cancel}><Text style={s.label}>Avbryt</Text></Pressable>
        </View></View>
      </Modal>
    </View>
  );
}

const s = StyleSheet.create({
  panel: { backgroundColor: '#15171f', borderColor: '#2d2e38', borderWidth: 1, borderRadius: 12, minWidth: 0 },
  head: { paddingHorizontal: 18, paddingTop: 19, paddingBottom: 10, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 7 },
  heading: { fontSize: 19, fontFamily: 'Inter_600SemiBold', letterSpacing: -.55, color: '#f2efe9' },
  status: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  statusText: { fontSize: 11, color: '#b9c4bf' },
  tabs: { flexDirection: 'row', paddingHorizontal: 16, borderBottomWidth: 1, borderColor: '#2d2e38' },
  tab: { minHeight: 46, paddingHorizontal: 7, justifyContent: 'center', flexDirection: 'row', alignItems: 'center', gap: 6, borderBottomWidth: 2, borderColor: 'transparent', flexShrink: 1 },
  tabText: { color: Colors.textTertiary, fontFamily: 'Inter_600SemiBold', fontSize: 13, flexShrink: 1 },
  activeTab: { borderColor: Colors.gradientMid },
  pane: { paddingHorizontal: 18, paddingBottom: 3 },
  pickers: { paddingVertical: 17, gap: 14 },
  sideBySide: { flexDirection: 'row' },
  field: { minWidth: 0, gap: 6 }, fieldWide: { flex: 1 },
  label: { color: '#f2efe9', fontSize: 14, lineHeight: 21, fontFamily: 'Inter_600SemiBold' },
  hint: { fontSize: 12, lineHeight: 18, color: '#aaa9b4' },
  picker: { minHeight: 44, paddingHorizontal: 11, gap: 9, flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: '#393a45', backgroundColor: '#101117', borderRadius: 7 },
  fieldValue: { flex: 1, minWidth: 0, color: Colors.textPrimary, fontSize: 13 },
  preference: { borderTopWidth: 1, borderColor: '#2d2e38', paddingVertical: 13, gap: 9 },
  preferenceWide: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 14 },
  copy: { flexGrow: 1, flexShrink: 1, minWidth: 0, gap: 2 },
  choices: { flexDirection: 'row', padding: 3, gap: 2, alignSelf: 'flex-start', borderRadius: 8, backgroundColor: '#101117', borderWidth: 1, borderColor: '#32333e' },
  option: { minHeight: 40, minWidth: 44, paddingHorizontal: 8, justifyContent: 'center', alignItems: 'center', borderRadius: 5, borderWidth: 1, borderColor: 'transparent' },
  selected: { backgroundColor: '#342820', borderColor: '#77513c' },
  optionText: { color: '#c1bfc8', fontSize: 12, fontFamily: 'Inter_500Medium' },
  selectedText: { color: '#ffb17e', fontFamily: 'Inter_600SemiBold' },
  link: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44, borderTopWidth: 1, borderColor: '#2d2e38' },
  overlay: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 20, backgroundColor: 'rgba(0,0,0,0.7)' },
  dialog: { padding: 18, gap: 10, maxHeight: '85%', width: '100%', maxWidth: 410, backgroundColor: '#191b24', borderRadius: 14, borderColor: '#393a45', borderWidth: 1 },
  dialogRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 46, paddingHorizontal: 10, borderRadius: 7 },
  cancel: { minHeight: 46, borderRadius: 7, borderWidth: 1, borderColor: '#393a45', justifyContent: 'center', alignItems: 'center' },
});
