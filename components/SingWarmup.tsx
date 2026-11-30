import React, { useEffect, useRef, useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { AudioModule, useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import Colors from '@/constants/colors';

const humming = require('@/assets/audio/warmups/humming.mp3');

export function SingWarmup({ onPlaying }: { onPlaying: (playing: boolean) => void }) {
  const player = useAudioPlayer(null);
  const status = useAudioPlayerStatus(player);
  const loaded = useRef(false);
  const request = useRef(0);
  const [error, setError] = useState('');
  useEffect(() => { onPlaying(status.playing); }, [onPlaying, status.playing]);
  useEffect(() => () => { request.current++; onPlaying(false); }, [onPlaying]);

  const toggle = async () => {
    const ticket = ++request.current;
    setError('');
    try {
      if (status.playing) {
        player.pause();
        await player.seekTo(0);
        return;
      }
      if (Platform.OS !== 'web') await AudioModule.setAudioModeAsync({ playsInSilentMode: true });
      if (ticket !== request.current) return;
      if (!loaded.current || status.playbackState === 'error') {
        player.replace(humming);
        loaded.current = true;
      } else if (status.didJustFinish || (status.duration > 0 && status.currentTime >= status.duration - 0.1)) {
        await player.seekTo(0);
      }
      if (ticket === request.current) player.play();
    } catch {
      if (ticket === request.current) setError('Kunne ikke spille av øvelsen. Prøv igjen.');
    }
  };

  return <View style={s.wrap}>
    <View style={s.row}>
      <View style={s.icon}><Ionicons aria-hidden name="pulse-outline" size={21} color={Colors.gradientMid}/></View>
      <View style={s.copy}><Text accessibilityRole="header" style={s.title}>Oppvarming</Text>
        <Text style={s.detail}>Nynning · 20 sek</Text></View>
      <Pressable accessibilityRole="button" accessibilityLabel={status.playing ? 'Stopp oppvarming' : 'Spill oppvarming'}
        onPress={toggle} style={({ pressed }) => [s.control, pressed && { opacity: 0.75 }]}>
        <Ionicons aria-hidden name={status.playing ? 'stop' : 'play'} size={17} color={Colors.gradientMid}/></Pressable>
    </View>
    {!!(error || status.playbackState === 'error') && <Text accessibilityRole="alert" style={s.detail}>{error || 'Lydfilen kunne ikke åpnes. Prøv igjen.'}</Text>}
  </View>;
}

const s = StyleSheet.create({
  wrap: { padding: 12, borderWidth: 1, borderRadius: 12, borderColor: Colors.borderGlass, backgroundColor: Colors.surface, gap: 5 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  icon: { width: 38, height: 38, justifyContent: 'center', alignItems: 'center', borderRadius: 9, backgroundColor: Colors.accentSubtle },
  copy: { minWidth: 0, flex: 1, gap: 2 },
  title: { color: Colors.textPrimary, fontSize: 15, fontFamily: 'Inter_600SemiBold' },
  detail: { color: Colors.textTertiary, fontSize: 12, lineHeight: 18 },
  control: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', borderColor: Colors.accentBorder, borderWidth: 1 },
});
