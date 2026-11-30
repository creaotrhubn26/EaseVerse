import React from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import Colors from '@/constants/colors';

type Props = {
  isRecording: boolean;
  isPaused: boolean;
  countIn: number | null;
  disabled: boolean;
  onPress: () => void;
};

export default function RecordButton({ isRecording, isPaused, countIn, disabled, onPress }: Props) {
  const label = countIn !== null ? 'Avbryt' : isPaused ? 'Fortsett' : isRecording ? 'Pause' : 'Ta opp';
  return <Pressable testID="record-button" accessibilityRole="button" disabled={disabled}
    accessibilityLabel={countIn !== null ? 'Avbryt inntelling' : isPaused ? 'Fortsett opptak' : isRecording ? 'Sett opptak på pause' : 'Ta opp'}
    style={({ pressed }) => [s.button, (pressed || disabled) && { opacity: 0.7 }]}
    onPress={() => { void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium); onPress(); }}>
    <Ionicons aria-hidden name={countIn !== null ? 'close' : isPaused ? 'play' : isRecording ? 'pause' : 'radio-button-on'} size={17} color={Colors.background}/>
    <Text style={s.text}>{label}</Text></Pressable>;
}

const s = StyleSheet.create({
  button: { minHeight: 45, paddingHorizontal: 15, borderRadius: 8, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, backgroundColor: Colors.gradientMid },
  text: { fontFamily: 'Inter_700Bold', fontSize: 14, color: Colors.background },
});
