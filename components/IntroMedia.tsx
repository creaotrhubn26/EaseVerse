import React, { forwardRef, useEffect, useImperativeHandle, useState } from 'react';
import { StyleSheet } from 'react-native';
import { useEventListener } from 'expo';
import { useVideoPlayer, VideoView } from 'expo-video';
import type { IntroMediaHandle, IntroMediaProps } from './IntroMedia.types';

function NativeClip({ source, sound, onFinish, onError }: IntroMediaProps & { sound: boolean }) {
  const player = useVideoPlayer(source, p => {
    p.loop = false;
    p.muted = !sound;
    p.staysActiveInBackground = false;
  });
  useEventListener(player, 'playToEnd', onFinish);
  useEventListener(player, 'statusChange', ({ status }) => { if (status === 'error') onError(); });
  useEffect(() => { player.play(); }, [player]);
  return <VideoView player={player} style={StyleSheet.absoluteFill} contentFit="contain" nativeControls={false} />;
}

const IntroMedia = forwardRef<IntroMediaHandle, IntroMediaProps>(function IntroMedia({ source, onFinish, onError }, ref) {
  const [clip, setClip] = useState<{ id: number; source: number; sound: boolean } | null>(null);
  useImperativeHandle(ref, () => ({
    play: sound => setClip(previous => ({ id: (previous?.id ?? 0) + 1, source, sound })),
    stop: () => setClip(null),
  }), [source]);
  return clip && <NativeClip key={clip.id} source={clip.source} sound={clip.sound} onFinish={onFinish} onError={onError} />;
});
export default IntroMedia;
