import React from 'react';
import { Image, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

export default function LogoHeader({ variant = 'compact', style }: { variant?: 'compact' | 'hero'; style?: StyleProp<ViewStyle> }) {
  const hero = variant === 'hero';
  return <View accessible accessibilityRole="image" accessibilityLabel="EaseVerse logo" style={[styles.lockup, style]}>
    <Image source={require('@/assets/images/studio/mark.png')} accessible={false} resizeMode="contain" style={{ width: hero ? 56 : 31, height: hero ? 56 : 31 }} />
    <Text style={[styles.name, hero && styles.large]}>EaseVerse</Text>
  </View>;
}
const styles = StyleSheet.create({
  lockup: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  name: { fontFamily: 'Inter_600SemiBold', fontSize: 22, color: '#F8F2E8', letterSpacing: -1.3 },
  large: { fontSize: 36, letterSpacing: -1.8 },
});
