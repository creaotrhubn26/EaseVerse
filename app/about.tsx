import { Feather } from '@expo/vector-icons';
import Constants from 'expo-constants';
import { Link, router } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { copyrightNotice } from '@/components/AboutEaseVerseLink';
import { StudioHero } from '@/components/StudioSurface';
import Colors from '@/constants/colors';
import { useAuth } from '@/lib/creatorhub-auth';
import { useResponsiveLayout } from '@/lib/responsive';

export default function AboutEaseVerseScreen() {
  const { isSignedIn } = useAuth();
  const insets = useSafeAreaInsets();
  const { contentPadding } = useResponsiveLayout();
  const version = Constants.expoConfig?.version;

  function goBack() {
    if (router.canGoBack()) router.back();
    else router.replace(isSignedIn ? '/(tabs)/profile' : '/(auth)/sign-in');
  }

  return (
    <ScrollView style={styles.screen} contentContainerStyle={[
      styles.content,
      { paddingHorizontal: contentPadding, paddingTop: insets.top + 12, paddingBottom: insets.bottom + 32 },
    ]}>
      <View style={styles.inner}>
        <Pressable accessibilityRole="button" onPress={goBack} style={styles.back}>
          <Feather name="arrow-left" color={Colors.textPrimary} size={19} />
          <Text style={styles.backText}>Tilbake</Text>
        </Pressable>
        <StudioHero
          title="Om EaseVerse"
          subtitle="EaseVerse er et produkt av Creatorhub AS."
          image={require('@/assets/images/studio-preparation-amber-v1.jpg')}
          imagePlacement="right"
        >
          {version && <Text style={styles.version}>Versjon {version}</Text>}
        </StudioHero>
        <Text style={styles.intro}>
          Skriv sangtekster, øv inn vokalen og lytt tilbake til opptakene dine. I Sound Room kan dere høre den samme miksen og samle tilbakemeldinger på ett sted.
        </Text>
        <View style={styles.card}>
          <Text accessibilityRole="header" style={styles.heading}>Lisens og opphavsrett</Text>
          <Text style={styles.body}>
            Du kan bruke EaseVerse i prosjektene du har tilgang til. Rettighetene til appens egen kode, design og logo tilhører Creatorhub AS eller selskapets lisensgivere. Tredjepartskomponenter har egne lisenser.
          </Text>
          <Text style={styles.body}>
            Du beholder rettighetene du har til sangtekster, opptak og annet materiale du legger inn. Creatorhub AS kan behandle materialet i den grad det trengs for å levere tjenesten, i tråd med brukervilkårene.
          </Text>
          <Link href="https://www.creatorhubn.com/terms-and-conditions" style={styles.link}>Les Creatorhubs brukervilkår</Link>
        </View>
        <Text style={styles.copyright}>{copyrightNotice}</Text>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.background },
  content: { alignItems: 'center' },
  inner: { width: '100%', maxWidth: 760, gap: 16 },
  back: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 8, minHeight: 44, paddingRight: 12 },
  backText: { color: Colors.textPrimary, fontSize: 15, fontFamily: 'Inter_600SemiBold' },
  version: { color: '#F4B187', fontFamily: 'Inter_500Medium', fontSize: 13 },
  intro: { fontFamily: 'Inter_400Regular', fontSize: 16, lineHeight: 25, color: Colors.textSecondary, marginVertical: 4 },
  card: { backgroundColor: Colors.surface, borderColor: Colors.borderGlass, borderWidth: 1, borderRadius: 16, padding: 20, gap: 12 },
  heading: { color: Colors.textPrimary, fontSize: 21, fontFamily: 'Inter_600SemiBold' },
  body: { color: Colors.textSecondary, fontSize: 15, lineHeight: 23, fontFamily: 'Inter_400Regular' },
  link: { color: Colors.gradientMid, fontSize: 15, fontFamily: 'Inter_600SemiBold', alignSelf: 'flex-start', paddingVertical: 12 },
  copyright: { color: Colors.textTertiary, fontSize: 13, fontFamily: 'Inter_400Regular' },
});
