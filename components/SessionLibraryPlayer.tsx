import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { useIsFocused } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { useSessionAudioUri } from '@/lib/useSessionAudioUri';
import type { Session } from '@/lib/types';
import C from '@/constants/colors';
import WaveformTimeline from './WaveformTimeline';

// Browser captures have real audio bytes. For other sources the seek bar remains usable.
function useLocalPeaks(uri: string | undefined, duration: number) {
  const [peaks, setPeaks] = useState<number[]>();
  useEffect(() => {
    setPeaks(undefined);
    if (
      Platform.OS !== 'web' ||
      !uri ||
      !/^(?:blob:|data:|\/)/.test(uri) ||
      duration > 300 ||
      typeof OfflineAudioContext === 'undefined'
    )
      return;
    const controller = new AbortController();
    void (async () => {
      const response = await fetch(uri, { signal: controller.signal });
      if (!response.ok || Number(response.headers.get('Content-Length')) > 16000000) return;
      const blob = await response.blob();
      if (controller.signal.aborted || blob.size > 16000000) return;
      const context = new OfflineAudioContext(1, 1, 8000);
      const buffer = await context.decodeAudioData(await blob.arrayBuffer());
      if (controller.signal.aborted) return;
      const samples = buffer.getChannelData(0),
        count = Math.min(96, samples.length),
        bars: number[] = [];
      for (let i = 0; i < count; i++) {
        const end = Math.floor(((i + 1) * samples.length) / count);
        let peak = 0;
        for (let j = Math.floor((i * samples.length) / count); j < end; j++)
          peak = Math.max(peak, Math.abs(samples[j]));
        bars.push(peak);
      }
      const max = Math.max(...bars, 0.001);
      setPeaks(bars.map((value) => Math.sqrt(value / max)));
    })().catch(() => {
      /* The timeline still supports scrubbing. */
    });
    return () => controller.abort();
  }, [uri, duration]);
  return peaks;
}
type Props = { session: Session; request: number; onPlaying: (playing: boolean) => void };
export default function SessionLibraryPlayer({ session, request, onPlaying }: Props) {
  const [attempt, setAttempt] = useState(0),
    [loop, setLoop] = useState(false),
    [error, setError] = useState('');
  const currentRequest = useRef(0),
    focused = useIsFocused();
  const uri = useSessionAudioUri(
    session.id,
    session.recordingUri,
    session.recordingStorage === 'indexeddb',
    attempt
  );
  const playable =
    !!session.recordingUri && !(Platform.OS === 'web' && /^(file|content):/i.test(session.recordingUri));
  const source = useMemo(() => (playable && uri ? { uri } : null), [uri, playable]);
  const player = useAudioPlayer(source, { updateInterval: 160 }),
    status = useAudioPlayerStatus(player);
  const duration = status.duration || session.duration || 0;
  const peaks = useLocalPeaks(playable ? uri : undefined, session.duration);
  const toggle = useCallback(async () => {
    try {
      if (status.playing) {
        player.pause();
        return;
      }
      if (status.didJustFinish || (duration > 0 && status.currentTime >= duration - 0.05))
        await player.seekTo(0);
      setError('');
      player.play();
    } catch {
      setError('Kunne ikke spille av opptaket.');
    }
  }, [player, status.playing, status.didJustFinish, status.currentTime, duration]);
  useEffect(() => {
    onPlaying(status.playing);
  }, [onPlaying, status.playing]);
  useEffect(() => {
    if (!focused) {
      currentRequest.current = request;
      try {
        player.pause();
      } catch {}
      return;
    }
    if (request && request !== currentRequest.current && status.isLoaded) {
      currentRequest.current = request;
      void toggle();
    }
  }, [request, focused, player, status.isLoaded, toggle]);
  useEffect(() => {
    player.loop = loop;
  }, [player, loop]);
  useEffect(() => {
    setError('');
    if (!playable || status.isLoaded) return;
    const id = setTimeout(() => setError('Kunne ikke laste inn opptaket.'), 9000);
    return () => clearTimeout(id);
  }, [playable, status.isLoaded, attempt]);
  return (
    <View style={s.box}>
      <View style={s.transport}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={status.playing ? 'Pause valgt opptak' : 'Spill av valgt opptak'}
          disabled={!status.isLoaded || !playable}
          onPress={() => void toggle()}
          style={[s.play, (!status.isLoaded || !playable) && s.disabled]}
        >
          <Ionicons name={status.playing ? 'pause' : 'play'} color="#25170E" size={22} />
        </Pressable>
        <View style={s.wave}>
          <WaveformTimeline
            label="Avspillingsposisjon for valgt opptak"
            progress={duration ? status.currentTime / duration : 0}
            duration={duration}
            interactive={playable && status.isLoaded}
            peaks={peaks}
            onSeek={(fraction) => {
              void player
                .seekTo(fraction * duration)
                .catch(() => setError('Kunne ikke endre avspillingsposisjonen.'));
            }}
          />
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Gjenta opptaket"
          accessibilityState={{ selected: loop }}
          aria-pressed={loop}
          onPress={() => setLoop(!loop)}
          style={s.icon}
        >
          <Ionicons name="repeat-outline" color={loop ? C.gradientMid : C.textSecondary} size={22} />
        </Pressable>
      </View>
      {!playable && <Text style={s.hint}>Lydfilen er ikke tilgjengelig på denne enheten.</Text>}
      {!!error && (
        <View style={s.status}>
          <Text accessibilityRole="alert" style={s.hint}>
            {error}
          </Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              setAttempt((n) => n + 1);
              if (uri && playable) {
                try {
                  player.replace({ uri });
                } catch {
                  setError('Kunne ikke laste inn opptaket.');
                }
              }
            }}
            style={s.retry}
          >
            <Text style={s.link}>Prøv igjen</Text>
          </Pressable>
        </View>
      )}
    </View>
  );
}
const s = StyleSheet.create({
  box: {
    backgroundColor: '#201F25',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 12,
    borderColor: C.borderGlass,
    borderWidth: 1,
  },
  transport: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  play: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: C.gradientMid,
    alignItems: 'center',
    justifyContent: 'center',
  },
  disabled: { opacity: 0.45 },
  wave: { flex: 1, minWidth: 0 },
  icon: { height: 44, width: 44, alignItems: 'center', justifyContent: 'center' },
  hint: { fontSize: 12, color: C.textSecondary },
  status: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  retry: { minHeight: 44, justifyContent: 'center' },
  link: { color: C.gradientMid },
});
