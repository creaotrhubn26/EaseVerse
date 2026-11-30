import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useLocalSearchParams, type Href } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AboutEaseVerseLink } from '@/components/AboutEaseVerseLink';
import LogoHeader from '@/components/LogoHeader';
import { useStudioIntro } from '@/components/StudioIntro';
import Colors from '@/constants/colors';
import { useAuth } from '@/lib/creatorhub-auth';
import { safeCreatorHubAuthNextPath } from '@/lib/auth-return';

const studio = require('@/assets/images/studio-preparation-amber-v1.jpg');

export default function SignInScreen() {
  const { next, launch } = useLocalSearchParams<{ next?: string; launch?: string }>();
  const nextPath = safeCreatorHubAuthNextPath(next);
  const launchEntry = launch === '1';
  const destination = (nextPath ?? '/') as Href;
  const insets = useSafeAreaInsets();
  const intro = useStudioIntro();
  const introButton = useRef<View>(null);
  const { signIn, isLoaded, isSignedIn, isSigningIn } = useAuth();
  const starting = useRef(false);
  const [notice, setNotice] = useState('');

  useEffect(() => {
    if (isLoaded && isSignedIn) router.replace(destination);
  }, [isLoaded, isSignedIn, destination]);

  const start = async () => {
    if (starting.current || isSigningIn || !isLoaded || isSignedIn) return;
    starting.current = true;
    setNotice('');
    try {
      const completed = await signIn(nextPath ?? (launchEntry ? '/' : undefined));
      if (!completed && Platform.OS !== 'web') setNotice('Innloggingen ble avbrutt. Du kan prøve igjen.');
    } catch {
      setNotice('CreatorHub kunne ikke fullføre innloggingen. Prøv igjen.');
    } finally {
      starting.current = false;
    }
  };

  return (
    <ScrollView
      style={s.screen}
      contentContainerStyle={[s.scroll, { paddingTop: insets.top + 18, paddingBottom: insets.bottom + 24 }]}
    >
      <View style={s.shell}>
        <View style={s.card}>
          <View style={s.hero}>
            <Image source={studio} accessible={false} resizeMode="cover" style={s.image} />
            <LinearGradient
              pointerEvents="none"
              start={{ x: 0, y: 1 }}
              end={{ x: 1, y: 0 }}
              colors={['rgba(14,14,18,0.97)', 'rgba(16,14,16,0.52)', 'rgba(16,14,16,0.12)']}
              style={StyleSheet.absoluteFill}
            />
            <LogoHeader variant="hero" />
            <Pressable
              accessibilityRole="button"
              ref={introButton}
              accessibilityLabel="Se introfilmen"
              onPress={() => intro.replay(true, true, introButton)}
              style={s.replay}
            >
              <Ionicons name="play-circle-outline" size={19} color="#FFD0A5" />
              <Text style={s.replayLabel}>Se introfilmen</Text>
            </Pressable>
          </View>
          <View style={s.body}>
            <Text accessibilityRole="header" style={s.title}>
              Logg inn i EaseVerse
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Fortsett med Google"
              disabled={!isLoaded || isSigningIn || isSignedIn}
              accessibilityState={{ disabled: !isLoaded || isSigningIn || isSignedIn, busy: isSigningIn }}
              onPress={start}
              style={({ pressed }) => [s.button, s.primary, (pressed || isSigningIn) && s.dim]}
            >
              {isSigningIn ? (
                <ActivityIndicator size="small" color="#22150D" />
              ) : (
                <Ionicons name="logo-google" size={18} color="#22150D" />
              )}
              <Text style={s.primaryText}>{isSigningIn ? 'Åpner innlogging …' : 'Fortsett med Google'}</Text>
            </Pressable>
            {!!notice && (
              <Text accessibilityRole="alert" style={s.notice}>
                {notice}
              </Text>
            )}
          </View>
        </View>
        <AboutEaseVerseLink />
      </View>
    </ScrollView>
  );
}
const s = StyleSheet.create({
  replay: {
    minHeight: 44,
    paddingHorizontal: 9,
    marginTop: 6,
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 7,
    borderRadius: 8,
    backgroundColor: 'rgba(16,15,17,0.72)',
  },
  replayLabel: { color: '#F8E6D3', fontSize: 13, fontFamily: 'Inter_600SemiBold' },
  screen: { flex: 1, backgroundColor: Colors.background },
  scroll: { flexGrow: 1, paddingHorizontal: 18, justifyContent: 'center', alignItems: 'center' },
  shell: { width: '100%', maxWidth: 520, gap: 6 },
  card: {
    backgroundColor: '#181920',
    borderColor: '#39343A',
    borderWidth: 1,
    borderRadius: 20,
    overflow: 'hidden',
  },
  hero: { minHeight: 170, justifyContent: 'flex-end', padding: 24, backgroundColor: '#292321' },
  image: { ...StyleSheet.absoluteFillObject, width: '100%', height: '100%' },
  body: { padding: 23, gap: 15 },
  title: { fontFamily: 'InstrumentSerif', fontSize: 42, lineHeight: 47, color: '#F7EFE5' },
  button: {
    minHeight: 50,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 9,
    flexDirection: 'row',
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  primary: { backgroundColor: Colors.gradientMid, marginTop: 4 },
  primaryText: { fontFamily: 'Inter_700Bold', fontSize: 15, color: '#22150D' },
  dim: { opacity: 0.77 },
  notice: { color: '#FFB99B', fontSize: 14, lineHeight: 21 },
});
