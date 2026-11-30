import React from 'react';
import { Tabs } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { PlatformPressable } from '@react-navigation/elements';
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import LogoHeader from '@/components/LogoHeader';
import { rememberStudioEntry } from '@/lib/studio-entry';
import { useStudioIntro } from '@/components/StudioIntro';
import { canEnterStudio, StudioScreen } from '@/components/AppGate';
import { useAppUser } from '@/lib/use-app-user';

const sections = {
  index: { name: 'Sing', icon: 'mic-outline' },
  lyrics: { name: 'Lyrics', icon: 'book-outline' },
  sessions: { name: 'Sessions', icon: 'pulse-outline' },
  profile: { name: 'Profil', icon: 'person-circle-outline' },
} as const;

function ReplayButton() {
  const { replay, recordingBusy } = useStudioIntro();
  const filmButton = React.useRef<View>(null);
  const soundButton = React.useRef<View>(null);
  const { width } = useWindowDimensions();
  return <View style={s.replayControls}>
    <Pressable ref={filmButton} accessibilityRole="button" accessibilityLabel="Se introen igjen uten lyd" disabled={recordingBusy}
      onPress={() => replay(false, true, filmButton)} style={[s.replay, recordingBusy && s.disabled]}>
      <Ionicons name="film-outline" color="#C9C3BE" size={17} />
      <Text style={s.replayText}>{width >= 800 ? 'Se introen igjen' : 'Introfilm'}</Text>
    </Pressable>
    <Pressable ref={soundButton} accessibilityRole="button" accessibilityLabel="Spill introen med lyd" disabled={recordingBusy}
    accessibilityState={{ disabled: recordingBusy }} onPress={() => replay(true, false, soundButton)} style={[s.replay, recordingBusy && s.disabled]}>
    <Ionicons name="volume-medium-outline" color="#F2B18A" size={18} />
    {width >= 380 && <Text style={s.replayText}>{width >= 800 ? 'Hør introlyden' : 'Introlyd'}</Text>}
  </Pressable></View>;
}

function Navigation({ state, navigation, descriptors }: BottomTabBarProps) {
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const desktop = width >= 800;
  return <View style={[s.bar, desktop ? [s.top, { paddingTop: insets.top }] : [s.bottom, { paddingBottom: Math.max(insets.bottom, 4) }]]}>
    <View style={[s.inner, !desktop && s.mobileNav]}>
      {desktop && <LogoHeader />}
      <View accessibilityRole="tablist" style={[s.tabs, !desktop && s.mobileNav]}>
        {state.routes.map((route, i) => {
          const tab = sections[route.name as keyof typeof sections];
          if (!tab) return null;
          const selected = state.index === i;
          return <PlatformPressable key={route.key} role="tab" aria-selected={selected} accessibilityState={{ selected }}
            accessibilityLabel={descriptors[route.key].options.tabBarAccessibilityLabel} href={route.name === 'index' ? '/' : '/' + route.name}
            onPress={() => {
              const event = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
              if (!event.defaultPrevented) {
                if (route.name === 'lyrics' || route.name === 'index') rememberStudioEntry(route.name === 'index' ? 'sing' : 'lyrics');
                if (!selected) navigation.navigate(route.name, route.params);
              }
            }}
            onLongPress={() => navigation.emit({ type: 'tabLongPress', target: route.key })}
            style={[s.tab, !desktop && s.mobileTab, selected && desktop && s.selected]}>
            <Ionicons name={tab.icon} color={selected ? '#FFAD78' : '#A9A5AB'} size={desktop ? 17 : 21} />
            <Text style={[s.label, !desktop && s.smallLabel, selected && s.activeLabel]}>{tab.name}</Text>
          </PlatformPressable>;
        })}
      </View>
      {desktop && <ReplayButton />}
    </View>
  </View>;
}

export default function TabLayout() {
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const account = useAppUser();
  const showNavigation = !account.loading && !account.error && canEnterStudio(account.user);
  return <>
    {showNavigation && width < 800 && <View style={[s.bar, s.top, { paddingTop: insets.top }]}>
      <View style={[s.inner, s.mobileHeader]}><LogoHeader /><ReplayButton /></View>
    </View>}
    <Tabs tabBar={props => showNavigation ? <Navigation {...props} /> : null}
      screenLayout={({ route, children }) => <StudioScreen account={account} screenPath={route.name === 'index' ? '/' : '/' + route.name}>{children}</StudioScreen>}
      screenOptions={{
      headerShown: false, tabBarPosition: width >= 800 ? 'top' : 'bottom', sceneStyle: { backgroundColor: '#0E0F14' },
    }}>
      <Tabs.Screen name="index" options={{ title: 'Sing', tabBarAccessibilityLabel: 'Sing tab' }} />
      <Tabs.Screen name="lyrics" options={{ title: 'Lyrics', tabBarAccessibilityLabel: 'Lyrics tab' }} />
      <Tabs.Screen name="sessions" options={{ title: 'Sessions', tabBarAccessibilityLabel: 'Sessions tab' }} />
      <Tabs.Screen name="profile" options={{ title: 'Profil', tabBarAccessibilityLabel: 'Profile tab' }} />
    </Tabs>
  </>;
}

const s = StyleSheet.create({
  bar: { backgroundColor: '#111115' }, top: { borderBottomColor: '#302D33', borderBottomWidth: 1 },
  bottom: { paddingTop: 4, borderTopWidth: 1, borderTopColor: '#302D33' },
  inner: { minHeight: 64, maxWidth: 1320, width: '100%', alignSelf: 'center', paddingHorizontal: 24, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 16 },
  mobileHeader: { minHeight: 50, paddingHorizontal: 16 },
  tabs: { flexDirection: 'row', alignItems: 'center', gap: 5 }, mobileNav: { width: '100%', minHeight: 48, justifyContent: 'space-evenly', paddingHorizontal: 0, gap: 0 },
  tab: { minHeight: 44, borderRadius: 10, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, paddingHorizontal: 13 },
  mobileTab: { flex: 1, flexDirection: 'column', gap: 2, paddingHorizontal: 2 },
  selected: { backgroundColor: '#33241D' }, label: { fontFamily: 'Inter_500Medium', fontSize: 14, color: '#BFBAC0' },
  smallLabel: { fontSize: 11 }, activeLabel: { color: '#FFB185' }, replayControls: { flexDirection: 'row', alignItems: 'center' }, replay: { minWidth: 44, minHeight: 44, justifyContent: 'center', flexDirection: 'row', alignItems: 'center', gap: 7, paddingHorizontal: 8 },
  replayText: { color: '#DDD6CF', fontFamily: 'Inter_500Medium', fontSize: 13 }, disabled: { opacity: 0.4 },
});
