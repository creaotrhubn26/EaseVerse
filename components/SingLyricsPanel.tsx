import React, { useEffect, useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Colors from '@/constants/colors';
import type { LyricLine } from '@/lib/types';
import LiveLyricsCanvas from './LiveLyricsCanvas';

type Props = {
  lines: LyricLine[];
  liveLine: number;
  followsVoice: boolean;
  editable: boolean;
  onEdit: () => void;
};

export function SingLyricsPanel({ lines, liveLine, followsVoice, editable, onEdit }: Props) {
  const [manual, setManual] = useState(0);
  const [sectionsOpen, setSectionsOpen] = useState(false);
  const content: number[] = [];
  const sections: { label: string; position: number }[] = [];
  for (const [index, line] of lines.entries()) {
    const section = line.words.map(word => word.text).join(' ').trim().match(/^\[(.+)\]$/);
    if (section) sections.push({ label: section[1], position: content.length });
    else content.push(index);
  }
  const voicePosition = content.findIndex(index => index >= liveLine);
  const position = Math.max(0, Math.min(content.length - 1, followsVoice ? (voicePosition < 0 ? content.length - 1 : voicePosition) : manual));
  useEffect(() => {
    if (followsVoice) setManual(position);
  }, [followsVoice, position]);
  const section = sections.filter(item => item.position <= position).pop();
  const sectionChoices = sections.filter(item => item.position < content.length);
  const go = (index: number) => { setManual(index); setSectionsOpen(false); };

  return <View style={s.panel}>
    <View style={s.bar}><Text accessibilityRole="header" style={s.title}>Sangtekst</Text>
      <Pressable testID="inline-edit-button" accessibilityRole="button" accessibilityLabel="Rediger sangtekst" disabled={!editable}
        onPress={onEdit} style={[s.control, !editable && s.dim]}><Ionicons aria-hidden name="create-outline" size={16} color={Colors.gradientMid}/><Text style={s.link}>Lyrics</Text></Pressable></View>
    {content.length ? <>
      <View style={s.band}>
        {sectionChoices.length && !followsVoice ? <Pressable accessibilityRole="button" accessibilityLabel="Velg låtdel"
          accessibilityState={{ expanded: sectionsOpen }} aria-expanded={sectionsOpen} style={s.control} onPress={() => setSectionsOpen(!sectionsOpen)}>
          <View style={s.dot}/><Text style={s.section}>{section?.label ?? 'Låtdeler'}</Text><Ionicons aria-hidden name="chevron-down" size={14} color={Colors.textSecondary}/></Pressable>
        : <Text style={s.section}>{section?.label ?? 'Tekst'}</Text>}
        <Text style={s.meta}>Linje {position + 1} av {content.length}</Text>
      </View>
      {sectionsOpen && !followsVoice && <View style={s.choices}>{sectionChoices.map((item, index) => <Pressable accessibilityRole="button"
        key={index} onPress={() => go(item.position)} style={s.control}><Text style={s.link}>{item.label}</Text></Pressable>)}</View>}
      <LiveLyricsCanvas lines={content.map(index => lines[index])} activeLineIndex={position} isListening={followsVoice} />
      <View style={s.band}><Text style={s.meta}>{followsVoice ? 'Følger stemmen din' : 'Manuelt linjevalg'}</Text>
        <View style={s.buttons}>{([-1, 1] as const).map(step => {
          const disabled = followsVoice || position + step < 0 || position + step >= content.length;
          return <Pressable key={step} disabled={disabled} accessibilityRole="button" accessibilityState={{ disabled }}
            accessibilityLabel={step < 0 ? 'Forrige linje' : 'Neste linje'} onPress={() => go(position + step)}
            style={[s.arrow, disabled && s.dim]}><Ionicons aria-hidden name={step < 0 ? 'chevron-up' : 'chevron-down'} size={17} color={Colors.textPrimary}/></Pressable>;
        })}</View>
      </View>
    </> : <View testID="sing-lyrics-canvas" style={s.empty}>
      <Ionicons aria-hidden name="musical-note-outline" size={24} color={Colors.gradientMid} />
      <Text style={s.emptyTitle}>Nynn fritt.</Text>
      <Text style={s.meta}>Du kan legge til sangteksten senere.</Text>
    </View>}
  </View>;
}

const s = StyleSheet.create({
  panel: { backgroundColor: Colors.surface, borderWidth: 1, borderColor: Colors.borderGlass, borderRadius: 14, overflow: 'hidden' },
  bar: { paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 48 },
  title: { color: Colors.textPrimary, fontSize: 19, fontFamily: 'Inter_600SemiBold' },
  section: { color: Colors.textPrimary, fontSize: 13, fontFamily: 'Inter_600SemiBold' },
  control: { minHeight: 44, flexDirection: 'row', gap: 6, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
  link: { color: Colors.gradientMid, fontSize: 13, fontFamily: 'Inter_600SemiBold' },
  band: { minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, borderTopWidth: 1, borderColor: Colors.borderGlass },
  meta: { color: Colors.textTertiary, fontSize: 12, lineHeight: 18 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: Colors.gradientMid },
  choices: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 12, gap: 10 },
  buttons: { flexDirection: 'row', gap: 4 },
  arrow: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  empty: { padding: 22, gap: 9, minHeight: 130 },
  emptyTitle: { color: Colors.textPrimary, fontSize: 35, fontFamily: 'InstrumentSerif' },
  dim: { opacity: 0.35 },
});
