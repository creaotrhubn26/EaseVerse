import React, { type ReactNode } from 'react';
import { ProjectCover } from './ProjectCover';
import { StyleSheet, Text, View, useWindowDimensions, type ImageSourcePropType } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';

type HeroProps = {
  title: string;
  eyebrow?: string;
  subtitle?: string;
  image?: ImageSourcePropType;
  projectId?: string;
  imagePlacement?: 'cover' | 'right';
  children?: ReactNode;
};

export function StudioHero({ title, eyebrow, subtitle, image, imagePlacement, projectId, children }: HeroProps) {
  const { width } = useWindowDimensions();
  const compact = width < 720;
  const right = imagePlacement === 'right' && !compact;
  return (
    <View style={[styles.hero, compact && styles.heroCompact]}>
      <ProjectCover projectId={projectId} fallback={image} style={right ? styles.backdropRight : styles.backdrop} />
      <LinearGradient pointerEvents="none" colors={right
        ? ['#1b191a', '#1b191a', 'rgba(27,25,26,0.30)', 'rgba(27,25,26,0.04)']
        : ['rgba(12,13,17,0.97)', 'rgba(12,13,17,0.83)', 'rgba(12,13,17,0.12)']}
        locations={right ? [0, 0.39, 0.63, 1] : [0, 0.38, 1]}
        start={{ x: 0, y: right ? 0.5 : 0.62 }} end={{ x: 1, y: right ? 0.5 : 0.26 }} style={StyleSheet.absoluteFill} />
      <View style={[styles.heroCopy, compact && styles.copyCompact]}>
        {eyebrow && <Text style={styles.eyebrow}>{eyebrow}</Text>}
        <Text accessibilityRole="header" style={[styles.headline, compact && styles.headlineCompact]}>{title}</Text>
        {subtitle && <Text style={styles.subtitle}>{subtitle}</Text>}
        {children}
      </View>
    </View>
  );
}

export function StudioColumns({ primary, secondary, primaryFlex = 1.65 }: { primary: ReactNode; secondary: ReactNode; primaryFlex?: number }) {
  const { width } = useWindowDimensions();
  const wide = width >= 900;
  return <View style={[styles.columns, wide && styles.columnsWide]}>
    <View style={[styles.column, wide && { flex: primaryFlex }]}>{primary}</View>
    <View style={[styles.column, wide && styles.secondary]}>{secondary}</View>
  </View>;
}

const styles = StyleSheet.create({
  hero: { position: 'relative', overflow: 'hidden', borderRadius: 20, borderWidth: 1, borderColor: '#37343a', backgroundColor: '#171619', minHeight: 216, justifyContent: 'center' },
  heroCompact: { minHeight: 172, borderRadius: 16 },
  backdrop: { ...StyleSheet.absoluteFillObject, width: '100%', height: '100%' },
  backdropRight: { position: 'absolute', right: 0, top: 0, width: '62%', height: '100%' },
  heroCopy: { padding: 32, maxWidth: 670, alignItems: 'flex-start', gap: 8 },
  copyCompact: { padding: 20 },
  eyebrow: { color: '#F4B187', fontFamily: 'Inter_600SemiBold', fontSize: 11, lineHeight: 16, letterSpacing: 1.6, textTransform: 'uppercase' },
  headline: { color: '#F8F2E8', fontFamily: 'InstrumentSerif', fontSize: 60, lineHeight: 66 },
  headlineCompact: { fontSize: 43, lineHeight: 48 },
  subtitle: { color: '#DED8D1', fontFamily: 'Inter_400Regular', fontSize: 15, lineHeight: 22, maxWidth: 500 },
  columns: { gap: 16 }, columnsWide: { flexDirection: 'row', gap: 22, alignItems: 'flex-start' },
  column: { minWidth: 0, gap: 16 }, secondary: { flex: 1 },
});
