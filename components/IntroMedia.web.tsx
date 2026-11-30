import React, { forwardRef, useImperativeHandle, useRef } from 'react';
import { Asset } from 'expo-asset';
import type { IntroMediaHandle, IntroMediaProps } from './IntroMedia.types';

const IntroMedia = forwardRef<IntroMediaHandle, IntroMediaProps>(function IntroMedia({ source, onFinish, onError }, ref) {
  const video = useRef<HTMLVideoElement>(null);
  const generation = useRef(0);
  useImperativeHandle(ref, () => ({
    play(sound) {
      const node = video.current;
      if (!node) return;
      const id = ++generation.current;
      const url = Asset.fromModule(source).uri;
      if (node.getAttribute('src') !== url) node.setAttribute('src', url);
      node.muted = !sound;
      node.currentTime = 0;
      // Starting synchronously inside the replay button's gesture enables sound on mobile Safari.
      void node.play().catch(() => { if (generation.current === id) onError(); });
    },
    stop() {
      generation.current++;
      const node = video.current;
      if (!node) return;
      node.pause();
      node.removeAttribute('src');
      node.load();
    },
  }), [source, onError]);
  return <video ref={video} playsInline disablePictureInPicture aria-hidden="true" tabIndex={-1}
    preload="none" onEnded={onFinish} onError={() => { if (video.current?.getAttribute('src')) onError(); }}
    style={{ width: '100%', height: '100%', objectFit: 'contain', display: 'block', pointerEvents: 'none' }} />;
});
export default IntroMedia;
