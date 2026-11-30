import { Link } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import Colors from '@/constants/colors';

export const copyrightNotice = '© 2026 Creatorhub AS';

export function AboutEaseVerseLink() {
  return (
    <View style={styles.footer}>
      <Link href="/about" style={styles.link}>Om EaseVerse</Link>
      <Text style={styles.notice}>{copyrightNotice}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  footer: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', columnGap: 14, paddingVertical: 4 },
  link: { color: Colors.gradientMid, fontFamily: 'Inter_600SemiBold', fontSize: 13, paddingVertical: 15 },
  notice: { color: Colors.textTertiary, fontFamily: 'Inter_400Regular', fontSize: 13 },
});
