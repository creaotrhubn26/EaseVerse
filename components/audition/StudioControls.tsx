import React from "react";
import { Pressable, StyleSheet, Text } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import Colors from "@/constants/colors";
import type { DraftSource } from "@/lib/audition-drafts";

export type CaptureProps = {
  title: string;
  projectName: string;
  instructions: string;
  onBack: () => void;
  onLibrary: () => void;
  issue?: string;
  lyrics: string;
  disabled: boolean;
  autoOpen: boolean;
  videoOnly: boolean;
  onRecordingChange: (recording: boolean) => void;
  onSave: (source: DraftSource) => Promise<void>;
  onError: (message: string) => void;
};

export function Action({
  label,
  icon,
  onPress,
  disabled,
  primary,
  testID,
}: {
  label: string;
  icon?: keyof typeof Ionicons.glyphMap;
  onPress: () => void;
  disabled?: boolean;
  primary?: boolean;
  testID?: string;
}) {
  const color = primary ? "#1E130D" : "#F8F2E8";
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      testID={testID}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.action,
        primary && styles.primary,
        { opacity: disabled ? 0.47 : pressed ? 0.76 : 1 },
      ]}
    >
      {icon && <Ionicons name={icon} size={19} color={color} />}
      <Text style={[styles.actionText, { color }]}>{label}</Text>
    </Pressable>
  );
}

export const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: Colors.background },
  wrap: {
    width: "100%",
    maxWidth: 820,
    alignSelf: "center",
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 72,
    gap: 16,
  },
  card: {
    backgroundColor: "#19191E",
    borderRadius: 18,
    borderWidth: 1,
    borderColor: "#36343A",
    padding: 16,
    gap: 12,
  },
  title: {
    fontFamily: "InstrumentSerif",
    fontSize: 31,
    lineHeight: 36,
    color: "#F8F2E8",
  },
  subtitle: {
    fontFamily: "Inter_600SemiBold",
    fontSize: 16,
    color: "#F8F2E8",
    lineHeight: 23,
  },
  text: { color: "#E4DDD7", fontSize: 15, lineHeight: 22 },
  muted: { color: "#BDB5AE", fontSize: 14, lineHeight: 20 },
  error: { color: "#FFA99B", fontSize: 15, lineHeight: 21 },
  action: {
    borderColor: "#554941",
    borderWidth: 1,
    borderRadius: 12,
    backgroundColor: "#28252A",
    paddingHorizontal: 13,
    paddingVertical: 9,
    minHeight: 44,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: 8,
  },
  primary: { backgroundColor: Colors.tabActive, borderColor: Colors.tabActive },
  actionText: {
    fontSize: 14,
    lineHeight: 20,
    fontFamily: "Inter_600SemiBold",
    flexShrink: 1,
  },
  actions: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    alignItems: "center",
  },
  track: {
    borderColor: "#454044",
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    gap: 8,
  },
  selected: { borderColor: Colors.tabActive, backgroundColor: "#332921" },
  input: {
    borderWidth: 1,
    borderColor: "#655951",
    borderRadius: 8,
    padding: 8,
    color: "#F8F2E8",
    minWidth: 72,
  },
});
