import React from "react";
import {
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import RecordButton, { recorderColors as color } from "./RecordButton";
import VUMeter from "./VUMeter";
import QualityPill from "./QualityPill";
import type { SignalQuality } from "@/lib/types";

type Props = {
  isRecording: boolean;
  isPaused: boolean;
  busy: boolean;
  countIn: number | null;
  state: string;
  time: string;
  feedback?: string | null;
  quality: SignalQuality;
  level: number;
  markerCount: number;
  onRecord: () => void;
  onStop: () => void;
  onMarker: () => void;
  onRestart: () => void;
  onPractice: () => void;
};

export function SingTransport(props: Props) {
  const { isRecording, isPaused, busy, countIn } = props;
  const { height } = useWindowDimensions();
  const mode = isRecording ? "stop" : countIn !== null ? "cancel" : "record";
  const live = isRecording && !isPaused;
  const recordOrPause = () => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    props.onRecord();
  };

  return (
    <View testID="sing-transport" style={s.panel}>
      <View style={s.header} testID="sing-recording-status">
        <View style={[s.dot, live && s.live]} />
        <Text
          accessibilityRole="header"
          accessibilityLiveRegion="polite"
          style={s.state}
        >
          {props.state}
        </Text>
        {live && (
          <View style={s.meter}>
            <VUMeter isActive audioLevel={props.level} barCount={10} />
            <QualityPill quality={props.quality} />
          </View>
        )}
        <Text style={s.time}>{props.time}</Text>
      </View>
      <View style={s.actions}>
        <Control
          icon={isPaused ? "play-outline" : "pause-outline"}
          title={isPaused ? "Fortsett" : "Pause"}
          label={isPaused ? "Fortsett opptak" : "Sett opptak på pause"}
          disabled={!isRecording || busy}
          onPress={recordOrPause}
        />
        <RecordButton
          mode={mode}
          label={
            mode === "stop"
              ? "Stopp opptak"
              : mode === "cancel"
              ? "Avbryt"
              : "Ta opp"
          }
          accessibilityLabel={
            mode === "stop"
              ? "Stopp"
              : mode === "cancel"
              ? "Avbryt inntelling"
              : "Ta opp"
          }
          compact={height < 670}
          testID={mode === "stop" ? "stop-button" : "record-button"}
          disabled={busy && countIn === null}
          onPress={mode === "stop" ? props.onStop : recordOrPause}
        />
        <Control
          icon="flag-outline"
          title={props.markerCount ? "Markør · " + props.markerCount : "Markør"}
          label="Legg til markør"
          disabled={!live || busy}
          onPress={props.onMarker}
        />
      </View>
      {isRecording && (
        <View style={s.extraActions}>
          <Control
            compact
            icon="refresh"
            title="Start på nytt"
            label="Start opptaket på nytt"
            id="restart-button"
            onPress={props.onRestart}
            disabled={busy}
          />
          <Control
            compact
            icon="repeat"
            title="Øv på delen"
            label="Øv på denne delen"
            id="practice-from-recording-button"
            onPress={props.onPractice}
            disabled={busy}
          />
        </View>
      )}
      {props.feedback && (
        <Text style={s.hint} accessibilityLiveRegion="polite">
          {props.feedback}
        </Text>
      )}
    </View>
  );
}

function Control({
  icon,
  title,
  label,
  id,
  disabled,
  compact,
  onPress,
}: {
  icon: React.ComponentProps<typeof Ionicons>["name"];
  title: string;
  label: string;
  id?: string;
  disabled?: boolean;
  compact?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      testID={id}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        s.control,
        compact && s.compactControl,
        disabled && s.disabled,
        pressed && s.pressed,
      ]}
    >
      <Ionicons
        aria-hidden
        name={icon}
        size={compact ? 17 : 24}
        color={color.orange}
      />
      <Text maxFontSizeMultiplier={1.35} style={s.controlLabel}>
        {title}
      </Text>
    </Pressable>
  );
}

const s = StyleSheet.create({
  panel: {
    borderRadius: 14,
    borderWidth: 1,
    borderColor: color.border,
    backgroundColor: color.frame,
    paddingHorizontal: 12,
    paddingVertical: 5,
  },
  header: {
    minHeight: 33,
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    borderBottomColor: color.border,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: color.muted },
  live: { backgroundColor: color.red },
  state: {
    flex: 1,
    color: color.text,
    fontSize: 13,
    fontFamily: "Inter_600SemiBold",
  },
  time: {
    color: color.text,
    fontSize: 14,
    fontFamily: "Inter_600SemiBold",
    fontVariant: ["tabular-nums"],
  },
  meter: { alignItems: "center", flexDirection: "row", gap: 5 },
  actions: {
    minHeight: 79,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 4,
  },
  control: {
    flex: 1,
    minWidth: 44,
    minHeight: 44,
    gap: 3,
    alignItems: "center",
    justifyContent: "center",
  },
  controlLabel: {
    color: color.muted,
    fontSize: 12,
    fontFamily: "Inter_500Medium",
    textAlign: "center",
  },
  extraActions: {
    flexDirection: "row",
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: color.border,
  },
  compactControl: { flexDirection: "row", gap: 7 },
  hint: { color: color.muted, fontSize: 12, paddingVertical: 3 },
  disabled: { opacity: 0.45 },
  pressed: { opacity: 0.75 },
});
