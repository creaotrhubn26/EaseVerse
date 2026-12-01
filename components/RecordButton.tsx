import React, { useCallback, useLayoutEffect, useRef } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Colors from "@/constants/colors";

export const recorderColors = {
  frame: "#090A0C",
  border: "#464043",
  text: "#F8F2E8",
  muted: "#C8C0BB",
  orange: Colors.gradientMid,
  red: "#F45D65",
  green: "#A3DCB7",
};

type Props = {
  mode: "record" | "stop" | "cancel";
  label: string;
  accessibilityLabel?: string;
  disabled?: boolean;
  compact?: boolean;
  onPress: () => void;
  testID: string;
  actionKey?: string;
};

export default function RecordButton({
  mode,
  label,
  accessibilityLabel,
  disabled,
  compact,
  onPress,
  testID,
  actionKey = mode,
}: Props) {
  const recordButton = useRef<React.ComponentRef<typeof Pressable> | null>(
    null
  );
  const restoreKeyboardFocus = useRef(false);
  const rememberKeyboardFocus = useCallback(() => {
    if (typeof document === "undefined") return;
    const focused = document.activeElement;
    if (
      focused &&
      focused === (recordButton.current as unknown) &&
      focused.matches(":focus-visible")
    ) {
      restoreKeyboardFocus.current = true;
    }
  }, []);
  const setRecordButton = useCallback(
    (node: React.ComponentRef<typeof Pressable> | null) => {
      if (!node) rememberKeyboardFocus();
      recordButton.current = node;
    },
    [rememberKeyboardFocus]
  );
  useLayoutEffect(() => {
    if (
      disabled ||
      !restoreKeyboardFocus.current ||
      typeof document === "undefined"
    )
      return;
    restoreKeyboardFocus.current = false;
    // An async permission or recording transition may briefly disable the button.
    // Return keyboard focus only if the musician has not moved to another control.
    if (
      document.activeElement === document.body ||
      document.activeElement === (recordButton.current as unknown)
    ) {
      recordButton.current?.focus();
    }
  }, [actionKey, disabled]);
  return (
    <Pressable
      key={actionKey}
      ref={setRecordButton}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      testID={testID}
      onPress={() => {
        rememberKeyboardFocus();
        onPress();
      }}
      style={({ pressed }) => [
        s.button,
        disabled && s.disabled,
        pressed && s.pressed,
      ]}
    >
      <View style={[s.ring, compact && s.compact]}>
        <View
          style={[
            s.disk,
            mode !== "record" && s.square,
            mode === "cancel" && s.cancel,
          ]}
        />
      </View>
      <Text maxFontSizeMultiplier={1.35} style={s.label}>
        {label}
      </Text>
    </Pressable>
  );
}

const s = StyleSheet.create({
  button: {
    minWidth: 94,
    alignItems: "center",
    justifyContent: "center",
    gap: 3,
    paddingHorizontal: 3,
  },
  ring: {
    width: 55,
    height: 55,
    padding: 4,
    borderRadius: 28,
    borderWidth: 2,
    borderColor: recorderColors.text,
    alignItems: "center",
    justifyContent: "center",
  },
  compact: { width: 47, height: 47 },
  disk: {
    width: "100%",
    height: "100%",
    borderRadius: 25,
    backgroundColor: recorderColors.red,
  },
  square: { width: "64%", height: "64%", borderRadius: 4 },
  cancel: { backgroundColor: recorderColors.orange },
  label: {
    fontFamily: "Inter_600SemiBold",
    fontSize: 13,
    color: recorderColors.text,
  },
  disabled: { opacity: 0.45 },
  pressed: { opacity: 0.75 },
});
