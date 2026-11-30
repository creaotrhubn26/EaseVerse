import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useAuth, useUser } from '@/lib/creatorhub-auth';
import Colors from '@/constants/colors';

type Props = { children?: React.ReactNode };

export function AccountSection({ children }: Props) {
  const { user, isLoaded } = useUser();
  const { signOut } = useAuth();
  const [signingOut, setSigningOut] = useState(false);
  const [photoFailed, setPhotoFailed] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => { setPhotoFailed(false); setError(''); }, [user?.id, user?.picture]);

  async function logout() {
    if (signingOut) return;
    setSigningOut(true);
    setError('');
    try {
      await signOut();
      router.replace({ pathname: '/(auth)/sign-in', params: { launch: '1' } });
    } catch {
      setError('Kunne ikke logge ut. Prøv igjen.');
    } finally {
      setSigningOut(false);
    }
  }
  const displayName = user?.displayName || user?.name || user?.email || 'CreatorHub-konto';
  return (
    <View style={s.card}>
      <View style={s.head}>
        <View style={s.icon}><Feather name="headphones" size={21} color={Colors.gradientMid} /></View>
        <View style={s.badge}><View style={[s.dot, !!user && s.online]} />
          <Text style={s.badgeText}>{!isLoaded ? 'Sjekker konto' : user ? 'Tilkoblet' : 'Ikke tilkoblet'}</Text></View>
      </View>
      <Text accessibilityRole="header" style={s.title}>Sound Room</Text>
      <Text style={s.copy}>Åpne studioprosjektene og miksene produsenten har delt med deg.</Text>
      {!isLoaded ? <ActivityIndicator accessibilityLabel="Laster konto" color={Colors.gradientMid} /> : user ? <>
        <View style={s.identity}>
          {user.picture && !photoFailed
            ? <Image source={{ uri: user.picture }} onError={() => setPhotoFailed(true)} accessible={false} style={s.avatar} />
            : <View style={[s.avatar, s.initial]}><Text style={s.initialText}>{displayName.trim().charAt(0).toUpperCase()}</Text></View>}
          <View style={s.identityText}><Text style={s.name}>{displayName}</Text>
            {!!user.email && user.email !== displayName && <Text style={s.copy}>{user.email}</Text>}</View>
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel="Logg ut av CreatorHub" disabled={signingOut}
          onPress={() => void logout()} style={s.signOut}>
          {signingOut ? <ActivityIndicator color={Colors.textSecondary} /> : <Text style={s.linkText}>Logg ut</Text>}
        </Pressable>
        {!!error && <Text accessibilityRole="alert" style={s.error}>{error}</Text>}
      </> : <Pressable accessibilityRole="button" accessibilityLabel="Logg inn med CreatorHub"
        onPress={() => router.push('/(auth)/sign-in')} style={({ pressed }) => [s.signIn, pressed && s.pressed]}>
        <Text style={s.signInText}>Logg inn med CreatorHub</Text><Feather name="arrow-up-right" color="#ffc49b" size={16} />
      </Pressable>}
      <View style={s.list}>
        <StudioLink icon="link-2" label="Invitert av en produsent?" onPress={() => router.push('/(auth)/sign-up')} />
        <StudioLink icon="layers" label="Studioprosjekter" onPress={() => router.push('/projects')} />
        {children}
      </View>
    </View>
  );
}

function StudioLink({ icon, label, onPress }: { icon: 'link-2' | 'layers'; label: string; onPress: () => void }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={({ pressed }) => [s.row, pressed && s.pressed]}>
    <Feather name={icon} size={16} color={Colors.textSecondary} /><Text style={s.linkText}>{label}</Text>
    <Feather name="chevron-right" size={15} color={Colors.textTertiary} />
  </Pressable>;
}

const s = StyleSheet.create({
  card: { padding: 17, paddingBottom: 4, gap: 10, borderRadius: 12, borderWidth: 1, borderColor: '#2d2e38', backgroundColor: '#15171f' },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  icon: { width: 37, height: 37, borderRadius: 9, alignItems: 'center', justifyContent: 'center', backgroundColor: '#39291f', borderColor: '#564032', borderWidth: 1 },
  badge: { flexDirection: 'row', alignItems: 'center', gap: 5, borderWidth: 1, borderColor: '#393940', borderRadius: 14, paddingHorizontal: 8, paddingVertical: 4 },
  badgeText: { fontFamily: 'Inter_500Medium', fontSize: 10, color: '#c4c2ca' },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#9795a0' }, online: { backgroundColor: '#8ec4a5' },
  title: { fontSize: 23, fontFamily: 'Inter_600SemiBold', color: '#f2efe9', letterSpacing: -.6 },
  copy: { color: '#bbbac5', fontSize: 13, lineHeight: 20, flexShrink: 1 },
  signIn: { flexDirection: 'row', minHeight: 46, alignItems: 'center', justifyContent: 'center', gap: 8, borderRadius: 7, borderWidth: 1, borderColor: '#604431', backgroundColor: '#302723' },
  signInText: { fontSize: 13, fontFamily: 'Inter_700Bold', color: '#ffc49b' },
  list: { borderTopWidth: 1, borderColor: '#2d2e38' },
  row: { flexDirection: 'row', minHeight: 47, alignItems: 'center', gap: 9, borderBottomWidth: 1, borderColor: '#2d2e38' },
  linkText: { flexShrink: 1, flexGrow: 1, color: '#edeae6', fontFamily: 'Inter_500Medium', fontSize: 13 },
  identity: { flexDirection: 'row', alignItems: 'center', gap: 10 }, identityText: { flex: 1, minWidth: 0 },
  name: { color: Colors.textPrimary, fontFamily: 'Inter_600SemiBold', fontSize: 15 },
  avatar: { width: 36, height: 36, borderRadius: 18 }, initial: { backgroundColor: '#39312d', alignItems: 'center', justifyContent: 'center' },
  initialText: { color: Colors.gradientMid, fontFamily: 'Inter_700Bold' },
  signOut: { minHeight: 44, alignItems: 'center', flexDirection: 'row' }, error: { color: Colors.dangerUnderline },
  pressed: { opacity: .75 },
});
