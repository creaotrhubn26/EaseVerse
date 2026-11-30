import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Colors from '@/constants/colors';
import RecordButton from './RecordButton';
import VUMeter from './VUMeter';
import QualityPill from './QualityPill';
import type { SignalQuality } from '@/lib/types';

type Props = {
  isRecording: boolean; isPaused: boolean; busy: boolean; countIn: number | null;
  state: string; time: string; feedback?: string | null; quality: SignalQuality;
  level: number; markerCount: number; onRecord: () => void; onStop: () => void;
  onMarker: () => void; onRestart: () => void; onPractice: () => void;
};

export function SingTransport(props: Props) {
  const { isRecording, isPaused, busy, countIn, feedback } = props;
  return <View testID="sing-transport" style={s.panel}>
    <View style={s.header} testID="sing-recording-status">
      <Text accessibilityRole="header" style={s.title}>Opptak</Text>
      <View style={[s.dot, isRecording && !isPaused && s.live]} />
      <Text style={s.state} accessibilityLiveRegion="polite">{props.state}</Text>
      <Text style={s.time}>{props.time}</Text>
    </View>
    <View style={s.actions}>
      <RecordButton isRecording={isRecording} isPaused={isPaused} disabled={busy && countIn === null} countIn={countIn} onPress={props.onRecord} />
      <Control icon="square-outline" title="Stopp" id="stop-button" disabled={!isRecording} onPress={props.onStop} />
      <Control icon="flag-outline" title={props.markerCount ? 'Markør · ' + props.markerCount : 'Markør'} label="Legg til markør" disabled={!isRecording || isPaused} onPress={props.onMarker}/>
      {isRecording && <>
        <Control icon="refresh" label="Start opptaket på nytt" id="restart-button" onPress={props.onRestart}/>
        <Control icon="repeat" label="Øv på denne delen" id="practice-from-recording-button" onPress={props.onPractice}/>
      </>}
    </View>
    {isRecording && !isPaused && <View style={s.meter}><VUMeter isActive audioLevel={props.level} barCount={16}/><QualityPill quality={props.quality}/></View>}
    {feedback ? <Text style={s.hint} accessibilityLiveRegion="polite">{feedback}</Text> : null}
  </View>;
}

function Control({ icon, title, label, id, disabled, onPress }: {
  icon: React.ComponentProps<typeof Ionicons>['name']; title?: string; label?: string; id?: string;
  disabled?: boolean; onPress: () => void;
}) {
  return <Pressable testID={id} accessibilityRole="button" accessibilityLabel={label ?? title}
    accessibilityState={{ disabled: !!disabled }} disabled={disabled} onPress={onPress}
    style={({ pressed }) => [s.control, (disabled || pressed) && { opacity: disabled ? 0.45 : 0.75 }]}>
    <Ionicons aria-hidden name={icon} size={17} color={Colors.textPrimary}/>{title && <Text style={s.label}>{title}</Text>}</Pressable>;
}

const s = StyleSheet.create({
  panel: { borderRadius: 13, borderColor: '#493b35', borderWidth: 1, backgroundColor: '#221e20', paddingHorizontal: 14, paddingVertical: 11, gap: 8 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  title: { fontSize: 18, fontFamily: 'Inter_600SemiBold', color: Colors.textPrimary, marginRight: 4 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: Colors.textTertiary },
  live: { backgroundColor: Colors.gradientMid },
  state: { flex: 1, color: Colors.textSecondary, fontSize: 12 },
  time: { color: Colors.textPrimary, fontFamily: 'Inter_600SemiBold', fontVariant: ['tabular-nums'], fontSize: 18 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  control: { minHeight: 45, minWidth: 44, paddingHorizontal: 9, borderRadius: 8, borderWidth: 1, borderColor: '#514747', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4 },
  label: { fontSize: 12, color: Colors.textPrimary, fontFamily: 'Inter_600SemiBold' },
  meter: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  hint: { fontSize: 12, lineHeight: 17, color: Colors.textSecondary },
});
