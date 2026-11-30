import React, { useEffect, useState } from "react";
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import Colors from "@/constants/colors";
import { NATIVE_CALLBACK_URL, useAuth } from "@/lib/creatorhub-auth";
import { safeCreatorHubAuthNextPath } from "@/lib/auth-return";

function valueOf(value: string | string[] | undefined): string | null {
  return Array.isArray(value) ? value[0] ?? null : value ?? null;
}

export default function AuthCallbackScreen() {
  const params = useLocalSearchParams<{
    native?: string;
    chGoogleStatus?: string;
    chGoogleTransfer?: string;
    chGoogleMessage?: string;
    next?: string;
  }>();
  const { completeSignIn, isLoaded } = useAuth();
  const [error, setError] = useState<string | null>(null);
  const retryNext = safeCreatorHubAuthNextPath(valueOf(params.next));

  useEffect(() => {
    const native = valueOf(params.native) === "1";
    const status = valueOf(params.chGoogleStatus);
    const transferId = valueOf(params.chGoogleTransfer);
    const message = valueOf(params.chGoogleMessage);
    const next = safeCreatorHubAuthNextPath(valueOf(params.next));

    if (Platform.OS === "web" && native && typeof window !== "undefined") {
      const callback = new URL(NATIVE_CALLBACK_URL);
      if (status) callback.searchParams.set("chGoogleStatus", status);
      if (transferId) callback.searchParams.set("chGoogleTransfer", transferId);
      if (message) callback.searchParams.set("chGoogleMessage", message);
      if (next) callback.searchParams.set("next", next);
      window.location.replace(callback.toString());
      return;
    }

    if (!isLoaded) return;
    if (status === "error") {
      setError(message ?? "CreatorHub kunne ikke fullføre innloggingen.");
      return;
    }
    if (!transferId) {
      setError("Innloggingen mangler en bekreftelse fra CreatorHub. Prøv igjen.");
      return;
    }

    let cancelled = false;
    void completeSignIn(transferId)
      .then(() => {
        if (!cancelled) router.replace((next || "/(tabs)") as never);
      })
      .catch((reason) => {
        if (!cancelled) setError(reason instanceof Error ? reason.message : "Innloggingen mislyktes.");
      });
    return () => {
      cancelled = true;
    };
  }, [completeSignIn, isLoaded, params.chGoogleMessage, params.chGoogleStatus, params.chGoogleTransfer, params.native, params.next]);

  return (
    <View style={styles.container}>
      {error ? (
        <>
          <Ionicons name="alert-circle-outline" size={36} color={Colors.dangerUnderline} />
          <Text style={styles.title}>Kunne ikke logge inn</Text>
          <Text style={styles.message}>{error}</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Prøv igjen" onPress={() => router.replace({
            pathname: '/(auth)/sign-in',
            params: retryNext ? { next: retryNext, ...((retryNext === '/' || retryNext === '/lyrics') ? { launch: '1' } : {}) } : {},
          })} style={styles.button}>
            <Text style={styles.buttonText}>Prøv igjen</Text>
          </Pressable>
        </>
      ) : (
        <>
          <ActivityIndicator color={Colors.gradientMid} />
          <Text style={styles.title}>Fullfører innlogging hos CreatorHub …</Text>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 14,
    padding: 28,
    backgroundColor: Colors.background,
  },
  title: { color: Colors.textPrimary, fontFamily: "Inter_700Bold", fontSize: 20 },
  message: { color: Colors.textSecondary, textAlign: "center", lineHeight: 20 },
  button: { borderRadius: 12, backgroundColor: Colors.gradientStart, paddingHorizontal: 20, paddingVertical: 12 },
  buttonText: { color: "#fff", fontFamily: "Inter_700Bold" },
});
