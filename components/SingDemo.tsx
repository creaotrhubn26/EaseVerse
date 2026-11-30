import React, { useEffect, useState } from 'react';
import { AppState, Modal, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AudioModule, useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import Colors from '@/constants/colors';

const demo = require('@/assets/audio/sing-demo.mp3');
const clock = (seconds: number) => '0:' + String(Math.floor(seconds)).padStart(2, '0');

export function SingDemo({ onClose }: { onClose: () => void }) {
  const player = useAudioPlayer(demo, { updateInterval: 100 });
  const status = useAudioPlayerStatus(player);
  const [cues, setCues] = useState<number[]>([]);
  const [error, setError] = useState('');
  const position = status.currentTime || 0;
  const ready = status.isLoaded;
  const percent = status.duration ? Math.min(100, position / status.duration * 100) : 0;

  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => { if (state !== 'active') player.pause(); });
    return () => subscription.remove();
  }, [player]);

  const play = async () => {
    try {
      setError('');
      if (status.playing) { player.pause(); return; }
      if (Platform.OS !== 'web') await AudioModule.setAudioModeAsync({ playsInSilentMode: true });
      if (status.didJustFinish || (status.duration && position >= status.duration - 0.1)) await player.seekTo(0);
      player.play();
    } catch { setError('Kunne ikke spille demolyd. Prøv igjen.'); }
  };

  return <Modal transparent animationType="fade" onRequestClose={onClose}>
    <View style={s.overlay}><View style={s.card} accessibilityViewIsModal>
      <View style={s.head}><Text style={s.eyebrow}>SING · DEMOLYD</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Lukk demonstrasjonen" onPress={onClose} style={s.close}>
          <Ionicons aria-hidden name="close" size={21} color={Colors.textPrimary}/></Pressable></View>
      <Text accessibilityRole="header" style={s.title}>Prøv opptaksrommet</Text>
      <Text style={s.detail}>Spill lydprøven og sett markører mens du lytter. Mikrofonen er av. Markørene blir her til du lukker demoen.</Text>
      <View style={s.position}><Text style={s.label}>Instrumental · 86 BPM</Text><Text style={s.clock}>{clock(position)}</Text></View>
      <View style={s.track}><View style={[s.progress, { width: `${percent}%` }]}/></View>
      <View style={s.actions}>
        <Pressable accessibilityRole="button" accessibilityLabel={status.playing ? 'Sett demolyd på pause' : 'Spill demolyd'}
          onPress={play} disabled={!ready} style={[s.button, s.primary, !ready && s.disabled]}>
          <Ionicons aria-hidden name={status.playing ? 'pause' : 'play'} size={17} color={Colors.background}/>
          <Text style={s.primaryLabel}>{status.playing ? 'Pause' : 'Spill demolyd'}</Text></Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Sett demomarkør" disabled={!status.playing} style={[s.button, !status.playing && s.disabled]}
          onPress={() => setCues(old => { const time = Math.floor(position); return old.includes(time) ? old : [...old,time]; })}>
          <Ionicons aria-hidden name="flag-outline" size={16} color={Colors.textPrimary}/><Text style={s.label}>Markør</Text></Pressable>
      </View>
      {!!cues.length && <View style={s.actions}>{cues.map(time => <Pressable key={time} accessibilityRole="button" accessibilityLabel={'Hopp til demomarkør ' + clock(time)}
        onPress={() => void player.seekTo(time).catch(() => setError('Kunne ikke hoppe til markøren.'))} style={s.button}>
        <Ionicons aria-hidden name="flag-outline" size={14} color={Colors.gradientMid}/><Text style={s.label}>{clock(time)}</Text></Pressable>)}</View>}
      {(!!error || status.playbackState === 'error') && <Text accessibilityRole="alert" style={s.detail}>{error || 'Lydprøven kunne ikke åpnes.'}</Text>}
    </View></View>
  </Modal>;
}

const s = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 15, backgroundColor: 'rgba(0,0,0,0.74)' },
  card: { width: '100%', maxWidth: 450, padding: 20, gap: 12, borderRadius: 16, borderWidth: 1, borderColor: Colors.accentBorder, backgroundColor: Colors.surface },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  close: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  eyebrow: { color: Colors.gradientMid, fontSize: 11, fontFamily: 'Inter_600SemiBold', letterSpacing: 1.4 },
  title: { color: Colors.textPrimary, fontFamily: 'InstrumentSerif', fontSize: 40, lineHeight: 45 },
  detail: { color: Colors.textSecondary, fontSize: 14, lineHeight: 21 },
  position: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 },
  label: { color: Colors.textPrimary, fontFamily: 'Inter_600SemiBold', fontSize: 13 },
  clock: { color: Colors.textSecondary, fontVariant: ['tabular-nums'] },
  track: { height: 4, borderRadius: 2, backgroundColor: Colors.borderGlass, overflow: 'hidden' },
  progress: { backgroundColor: Colors.gradientMid, height: 4 },
  actions: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  button: { flexDirection: 'row', minHeight: 44, alignItems: 'center', gap: 6, paddingHorizontal: 11, borderColor: Colors.borderGlass, borderWidth: 1, borderRadius: 8 },
  primary: { backgroundColor: Colors.gradientMid },
  primaryLabel: { color: Colors.background, fontFamily: 'Inter_700Bold', fontSize: 13 },
  disabled: { opacity: 0.45 },
});
