import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { router, usePathname } from 'expo-router';
import { AccessibilityInfo, AppState, Platform, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import IntroMedia from './IntroMedia';
import type { IntroMediaHandle } from './IntroMedia.types';
import LogoHeader from './LogoHeader';
import { studioEntryKey } from '@/lib/studio-entry';
import { useAuth } from '@/lib/creatorhub-auth';

const sources = {
  wide: require('@/assets/videos/studio-wide.mp4'),
  mobile: require('@/assets/videos/studio-mobile.mp4'),
};
type ReplayOpener = React.RefObject<View | null>;
const IntroContext = createContext({ replay: (_sound = true, _showFilm = false, _opener?: ReplayOpener) => {}, reduced: false, recordingBusy: false, setRecordingBusy: (_busy: boolean) => {} });
export const useStudioIntro = () => useContext(IntroContext);

export function StudioIntroProvider({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const { isLoaded, isSignedIn } = useAuth();
  const firstPath = useRef(path);
  const lastPath = useRef(path);
  const media = useRef<IntroMediaHandle>(null);
  const active = useRef(false);
  const requested = useRef(false);
  const launchTarget = useRef<'/' | '/lyrics' | null>(null);
  const [finishedLaunch, setFinishedLaunch] = useState<'/' | '/lyrics' | null>(null);
  const [showFilm, setShowFilm] = useState(false);
  const [playbackError, setPlaybackError] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [mode, setMode] = useState<'idle' | 'silent' | 'sound' | 'retry'>('idle');
  const [reduced, setReduced] = useState(false);
  const [recordingBusy, setRecordingBusy] = useState(false);
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const skipRef = useRef<View>(null);
  const returnFocus = useRef<ReplayOpener | null>(null);

  const stop = useCallback(() => {
    if (!active.current) return;
    active.current = false;
    clearTimeout(timer.current);
    media.current?.stop();
    setMode('idle');
    if (launchTarget.current) {
      setFinishedLaunch(launchTarget.current);
      launchTarget.current = null;
    }
  }, []);
  const fail = useCallback(() => {
    if (!active.current) return;
    if (launchTarget.current && !requested.current) {
      clearTimeout(timer.current);
      media.current?.stop();
      setMode('retry');
      return;
    }
    setPlaybackError(true);
    stop();
  }, [stop]);
  const play = useCallback((sound: boolean, explicit = true) => {
    setPlaybackError(false);
    requested.current = explicit;
    active.current = true;
    clearTimeout(timer.current);
    setMode(sound ? 'sound' : 'silent');
    timer.current = setTimeout(fail, 12000);
    if (explicit) {
      media.current?.play(sound);
    } else {
      // Mobile browsers can reject autoplay while the video is display:none.
      requestAnimationFrame(() => {
        if (active.current && !requested.current) media.current?.play(sound);
      });
    }
  }, [fail]);
  const replay = useCallback((sound = true, withFilm = false, opener?: ReplayOpener) => {
    if (recordingBusy) return;
    if (Platform.OS === 'web' && !active.current && opener) returnFocus.current = opener;
    setShowFilm(withFilm);
    play(sound);
  }, [play, recordingBusy]);

  useEffect(() => {
    if (lastPath.current !== path) {
      lastPath.current = path; firstPath.current = ''; launchTarget.current = null;
      setFinishedLaunch(null); setPlaybackError(false); stop();
    }
    if (path !== '/' || firstPath.current !== '/' || (Platform.OS === 'web' && window.location.pathname !== '/')) return;
    let live = true;
    void Promise.all([
      AsyncStorage.getItem(studioEntryKey).catch(() => null),
      AccessibilityInfo.isReduceMotionEnabled().catch(() => false),
    ]).then(([entry, reduceMotion]) => {
      if (!live || firstPath.current !== '/') return;
      firstPath.current = '';
      setReduced(reduceMotion);
      const target = entry === 'lyrics' ? '/lyrics' : '/';
      if (reduceMotion || AppState.currentState === 'background') {
        setFinishedLaunch(target);
      } else {
        launchTarget.current = target;
        play(false, false);
      }
    });
    return () => { live = false; };
  }, [path, play, stop]);
  useEffect(() => {
    if (!finishedLaunch || !isLoaded || path !== '/') return;
    setFinishedLaunch(null);
    if (!isSignedIn) {
      router.replace({ pathname: '/(auth)/sign-in', params: { launch: '1', next: finishedLaunch } });
    } else if (finishedLaunch === '/lyrics') {
      router.replace('/(tabs)/lyrics');
    }
  }, [finishedLaunch, isLoaded, isSignedIn, path]);
  useEffect(() => {
    let live = true;
    void AccessibilityInfo.isReduceMotionEnabled().then(v => { if (live) setReduced(v); }).catch(() => {});
    const motion = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduced);
    const state = AppState.addEventListener('change', value => { if (value === 'background') stop(); });
    return () => { live = false; motion.remove(); state.remove(); clearTimeout(timer.current); };
  }, [stop]);
  useEffect(() => {
    if (reduced && !showFilm && mode === 'silent') stop();
    if (Platform.OS !== 'web') return;
    if (mode === 'idle') {
      // Restore keyboard focus after React has removed inert from the studio.
      returnFocus.current?.current?.focus();
      returnFocus.current = null;
      return;
    }
    const focus = requestAnimationFrame(() => skipRef.current?.focus());
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') stop(); };
    const onHidden = () => { if (document.hidden) stop(); };
    document.addEventListener('keydown', onKey);
    document.addEventListener('visibilitychange', onHidden);
    return () => {
      cancelAnimationFrame(focus);
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('visibilitychange', onHidden);
    };
  }, [mode, reduced, showFilm, stop]);

  const shown = mode !== 'idle';
  return <IntroContext.Provider value={{ replay, reduced, recordingBusy, setRecordingBusy }}>
    <View style={s.app} pointerEvents={shown ? 'none' : 'auto'} accessibilityElementsHidden={shown}
      importantForAccessibility={shown ? 'no-hide-descendants' : 'auto'}
      {...(Platform.OS === 'web' && shown ? { inert: true } : {})}>{children}</View>
    {playbackError && <View style={[s.error, { top: Math.max(insets.top, 8) }]}><Text accessibilityRole="alert" style={s.label}>Introen kunne ikke spilles av.</Text>
      <Pressable accessibilityRole="button" accessibilityLabel="Lukk melding" onPress={() => setPlaybackError(false)} style={s.close}>
        <Ionicons aria-hidden name="close" size={18} color="#F4EEE6" /></Pressable></View>}
    <View style={[s.overlay, !shown && s.hidden]} accessibilityViewIsModal={shown} aria-hidden={!shown}>
      <View style={[StyleSheet.absoluteFill, reduced && !showFilm && s.invisible]} pointerEvents="none">
        <IntroMedia ref={media} source={height > width && width <= 820 ? sources.mobile : sources.wide} onFinish={stop} onError={fail} />
      </View>
      {shown && ((reduced && !showFilm) || mode === 'retry') && <LogoHeader variant="hero" />}
      {shown && <View style={[s.controls, { bottom: Math.max(20, insets.bottom + 10), right: Math.max(16, insets.right + 12) }]}>
        {mode === 'retry' && <Pressable style={s.button} accessibilityRole="button" onPress={() => replay(true, true)}>
          <Ionicons name="play" size={17} color="#F6C0A0" /><Text style={s.label}>Spill introvideoen</Text>
        </Pressable>}
        {mode === 'silent' && <Pressable style={s.button} accessibilityRole="button" onPress={() => replay(true, showFilm)}>
          <Ionicons name="volume-high-outline" size={17} color="#F6C0A0" /><Text style={s.label}>Hør introlyden</Text>
        </Pressable>}
        <Pressable ref={skipRef} accessibilityRole="button" accessibilityLabel="Skip intro" onPress={stop} style={s.button}>
          <Text style={s.label}>{reduced && !showFilm ? 'Stopp lyden' : 'Hopp over'}</Text><Ionicons name="chevron-forward" size={16} color="#F4EEE6" />
        </Pressable>
      </View>}
    </View>
  </IntroContext.Provider>;
}
const s = StyleSheet.create({
  app: { flex: 1, minHeight: 0 },
  overlay: { ...StyleSheet.absoluteFillObject, zIndex: 100, backgroundColor: '#09090B', justifyContent: 'center', alignItems: 'center' },
  hidden: { display: 'none' }, invisible: { opacity: 0 },
  controls: { position: 'absolute', flexDirection: 'row', gap: 9 },
  button: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44, borderRadius: 22, paddingHorizontal: 16, backgroundColor: '#17171AE8', borderColor: '#514943', borderWidth: 1 },
  error: { position: 'absolute', zIndex: 90, alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#372922', borderRadius: 10, paddingLeft: 16 },
  close: { minHeight: 44, minWidth: 44, alignItems: 'center', justifyContent: 'center' },
  label: { fontFamily: 'Inter_500Medium', color: '#F4EEE6', fontSize: 13 },
});
