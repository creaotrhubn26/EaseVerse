import React, { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import Colors from '@/constants/colors';
import LogoHeader from '@/components/LogoHeader';
import { AuditionRows } from '@/components/ProjectAuditions';
import { StudioHero } from '@/components/StudioSurface';
import { useAuth } from '@/lib/creatorhub-auth';
import { listAuditionProjects, listAuditions, type Audition } from '@/lib/audition-client';
import { goBackWithFallback } from '@/lib/navigation';

type ProjectGroup = { id: string; name: string; items: Audition[]; failed: boolean };
type Inbox = { userId: string; projects: ProjectGroup[]; error?: string };

export default function AuditionInbox() {
  const insets = useSafeAreaInsets();
  const { user, getToken } = useAuth();
  const [result, setResult] = useState<Inbox>();
  const generation = useRef(0);
  const userId = user?.id;
  const reload = useCallback(async () => {
    if (!userId) return;
    const request = ++generation.current;
    setResult(undefined);
    try {
      const token = await getToken();
      const projects = await listAuditionProjects(token);
      const groups = await Promise.all(projects.map(async project => {
        try {
          const items = await listAuditions(token, project.id);
          return { ...project, items, failed: false };
        } catch {
          return { ...project, items: [], failed: true };
        }
      }));
      if (request === generation.current) setResult({ userId, projects: groups });
    } catch {
      if (request === generation.current) setResult({ userId, projects: [], error: 'Kunne ikke hente auditionforespørslene fra Sound Room.' });
    }
  }, [userId, getToken]);
  useFocusEffect(useCallback(() => {
    void reload();
    return () => { generation.current++; };
  }, [reload]));

  const inbox = result?.userId === userId ? result : undefined;
  const groups = inbox?.projects.filter(group => group.items.length || group.failed) ?? [];
  return (
    <ScrollView style={s.screen} contentContainerStyle={[s.content, { paddingTop: insets.top + 16, paddingBottom: insets.bottom + 28 }]}>
      <View style={s.header}>
        <Pressable accessibilityRole="button" accessibilityLabel="Tilbake til Sing" onPress={() => goBackWithFallback(router, '/')} style={s.tool}>
          <Ionicons name="chevron-back" color={Colors.textPrimary} size={22}/></Pressable>
        <LogoHeader />
        <Pressable accessibilityRole="button" accessibilityLabel="Oppdater forespørsler" onPress={reload} disabled={!inbox} style={s.tool}>
          <Ionicons name="refresh-outline" color={Colors.textPrimary} size={20}/></Pressable>
      </View>
      <StudioHero title="Auditions" image={require('@/assets/images/auditions-studio.jpg')}
        projectId={inbox?.projects.length === 1 ? inbox.projects[0].id : undefined}
        subtitle="Forespørslene du har fått fra produsenten." />
      {!inbox ? <ActivityIndicator color={Colors.gradientMid} accessibilityLabel="Henter auditionforespørsler"/> :
        inbox.error ? <Text accessibilityRole="alert" style={s.copy}>{inbox.error}</Text> :
        !groups.length ? <Text style={s.copy}>Ingen auditionforespørsler ennå. Når produsenten inviterer deg, finner du forespørselen her.</Text> :
        groups.map(group => <View key={group.id} style={s.card}>
          <Text accessibilityRole="header" style={s.title}>{group.name}</Text>
          {group.failed ? <Text accessibilityRole="alert" style={s.copy}>Kunne ikke hente forespørsler for dette prosjektet. Trykk på oppdater for å prøve igjen.</Text>
            : <AuditionRows projectId={group.id} items={group.items} />}
        </View>)}
    </ScrollView>
  );
}
const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.background },
  content: { width: '100%', maxWidth: 780, alignSelf: 'center', paddingHorizontal: 18, gap: 18 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  tool: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  title: { fontFamily: 'Inter_600SemiBold', color: Colors.textPrimary, fontSize: 17 },
  copy: { fontFamily: 'Inter_400Regular', color: Colors.textSecondary, fontSize: 14, lineHeight: 21 },
  card: { gap: 11, padding: 16, backgroundColor: Colors.surface, borderRadius: 16, borderWidth: 1, borderColor: Colors.borderGlass },
});
