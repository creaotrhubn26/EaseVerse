import React, { useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import Colors from '@/constants/colors';
import { rememberStudioEntry } from '@/lib/studio-entry';

type Props = {
  onCaptureIdea: () => void;
  onDemo: () => void;
  onChooseSong: () => void;
  onboarding?: React.ReactNode;
  notices?: React.ReactNode;
};

export function SingStartScreen({ onCaptureIdea, onChooseSong, onDemo, onboarding, notices }: Props) {
  const [inviteOpen, setInviteOpen] = useState(false);
  const { width } = useWindowDimensions();
  const wide = width >= 760;
  return (
    <ScrollView contentContainerStyle={[s.scroll, { paddingHorizontal: wide ? 32 : 16 }]}>
      <View style={s.content}>
        {notices}
        <View style={[s.hero, { minHeight: wide ? 448 : 410 }]}>
          <Image source={require('@/assets/images/studio-preparation-amber-v1.jpg')} style={s.photo} resizeMode="cover" accessible={false} />
          <LinearGradient colors={['rgba(16,15,17,0.98)', 'rgba(16,15,17,0.83)', 'rgba(16,15,17,0.08)']}
            start={wide ? { x: 0, y: 0 } : { x: 0, y: 1 }} end={wide ? { x: 0.95, y: 0 } : { x: 0.8, y: 0 }}
            style={StyleSheet.absoluteFill} />
          <View style={[s.heroCopy, { padding: wide ? 48 : 22 }]}>
            <Text accessibilityRole="header" accessibilityLabel="En melodi i hodet?" style={[s.title, { fontSize: wide ? 90 : 62, lineHeight: wide ? 83 : 61 }]}>
              En melodi{'\n'}<Text style={s.titleAccent}>i hodet?</Text>
            </Text>
            <Text style={s.description}>Nynn den inn mens du husker den.{'\n'}Du kan også begynne med teksten.</Text>
            <View style={s.choices}>
              <Pressable accessibilityRole="button" onPress={() => { rememberStudioEntry('sing'); onCaptureIdea(); }} accessibilityLabel="Ta opp en vokalidé"
                accessibilityHint="Åpner opptaksrommet. Opptaket starter når du trykker Ta opp."
                style={({ pressed }) => [s.button, s.primary, pressed && s.pressed]}>
                <Ionicons aria-hidden name="mic-outline" size={19} color={Colors.background} /><Text style={s.primaryLabel}>Ta opp en vokalidé</Text>
              </Pressable>
              <Pressable accessibilityRole="button" accessibilityLabel="Åpne Lyrics" onPress={() => { rememberStudioEntry('lyrics'); router.push('/(tabs)/lyrics'); }}
                style={({ pressed }) => [s.button, s.secondary, pressed && s.pressed]}>
                <Ionicons aria-hidden name="create-outline" size={18} color={Colors.textPrimary} /><Text style={s.actionTitle}>Åpne Lyrics</Text>
              </Pressable>
            </View>
          </View>
        </View>

        <View style={s.panel}>
          <View style={[s.invite, wide && s.inviteWide]}>
            <View style={s.row}>
              <View style={s.icon}><Ionicons aria-hidden name="headset-outline" size={23} color={Colors.gradientMid} /></View>
              <View style={s.copy}><Text accessibilityRole="header" style={s.actionTitle}>Invitert til Sound Room?</Text>
                <Text style={s.detail}>Produsenten sender deg en personlig lenke på e-post.</Text></View>
            </View>
            <Pressable onPress={() => setInviteOpen(!inviteOpen)} accessibilityRole="button" accessibilityLabel="Slik åpner du invitasjonen" accessibilityState={{ expanded: inviteOpen }} aria-expanded={inviteOpen}
              style={({ pressed }) => [s.link, pressed && s.pressed]}>
              <Text style={s.linkLabel}>Slik åpner du invitasjonen</Text>
              <Ionicons aria-hidden name={inviteOpen ? 'chevron-up' : 'arrow-forward'} size={16} color={Colors.gradientMid} />
            </Pressable>
          </View>
          {inviteOpen && <View style={s.steps}>
            <Text style={s.detail}>1. Åpne e-posten fra produsenten og velg «Åpne invitasjonen».</Text>
            <Text style={s.detail}>2. Logg inn med e-postadressen invitasjonen ble sendt til.</Text>
            <Text style={s.detail}>3. Fortsett til Sound Room for å høre miksen og gi tilbakemelding.</Text>
          </View>}
        </View>

        <View style={[s.tools, wide && s.toolsWide]}>
          <Action icon="headset-outline" title="Prøv Sing med demolyd" onPress={onDemo} />
          <Action icon="musical-notes-outline" title="Åpne en lagret låt" onPress={onChooseSong} />
          <Action icon="pulse-outline" title="Oppvarming" onPress={() => router.push('/warmup')} />
          <Action icon="leaf-outline" title="Finn fokus" onPress={() => router.push('/mindfulness')} />
        </View>
        {onboarding}
      </View>
    </ScrollView>
  );
}

function Action({ icon, title, onPress }: { icon: React.ComponentProps<typeof Ionicons>['name']; title: string; onPress: () => void }) {
  return <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={title} style={({ pressed }) => [s.tool, pressed && s.pressed]}>
    <Ionicons aria-hidden name={icon} size={19} color={Colors.gradientMid} /><Text style={[s.actionTitle, s.copy]}>{title}</Text>
    <Ionicons aria-hidden name="chevron-forward" size={16} color={Colors.textTertiary} /></Pressable>;
}

const s = StyleSheet.create({
  scroll: { flexGrow: 1, paddingTop: 16, paddingBottom: 28 },
  content: { width: '100%', maxWidth: 1210, alignSelf: 'center', gap: 15 },
  hero: { overflow: 'hidden', borderRadius: 17, borderWidth: 1, borderColor: '#423a33', backgroundColor: '#191616', justifyContent: 'flex-end' },
  photo: { ...StyleSheet.absoluteFillObject, width: '100%', height: '100%' },
  heroCopy: { gap: 19, maxWidth: 700 },
  title: { color: '#f9eee2', fontFamily: 'InstrumentSerif', letterSpacing: -2 },
  titleAccent: { color: '#ffc392' },
  description: { fontSize: 16, lineHeight: 24, color: '#e3d8d0' },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  button: { minHeight: 48, paddingHorizontal: 15, borderRadius: 8, gap: 8, flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  primary: { backgroundColor: Colors.gradientMid },
  primaryLabel: { color: Colors.background, fontSize: 14, fontFamily: 'Inter_700Bold' },
  secondary: { borderWidth: 1, borderColor: '#68605c', backgroundColor: '#252224' },
  panel: { borderRadius: 12, borderWidth: 1, borderColor: Colors.borderGlass, backgroundColor: Colors.surface },
  invite: { padding: 16, gap: 6, alignItems: 'flex-start' },
  inviteWide: { flexDirection: 'row', gap: 22, alignItems: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, flexGrow: 1, flexShrink: 1 },
  copy: { flex: 1, minWidth: 0, gap: 4 },
  icon: { width: 44, height: 44, borderRadius: 10, backgroundColor: Colors.accentSubtle, borderWidth: 1, borderColor: Colors.accentBorder, alignItems: 'center', justifyContent: 'center' },
  actionTitle: { color: Colors.textPrimary, fontSize: 15, fontFamily: 'Inter_600SemiBold' },
  detail: { color: Colors.textSecondary, fontSize: 13, lineHeight: 20 },
  link: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 7 },
  linkLabel: { color: Colors.gradientMid, fontSize: 13, fontFamily: 'Inter_600SemiBold' },
  steps: { borderTopWidth: 1, borderColor: Colors.borderGlass, padding: 16, gap: 8 },
  tools: { gap: 9 },
  toolsWide: { flexDirection: 'row' },
  tool: { flex: 1, minHeight: 52, paddingHorizontal: 15, flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1, borderColor: Colors.borderGlass, borderRadius: 10 },
  pressed: { opacity: 0.75 },
});
