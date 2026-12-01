import React from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import Colors from "@/constants/colors";
import { useAppUser } from "@/lib/use-app-user";
import { useAuth } from "@/lib/creatorhub-auth";
import { useIsFocused } from "@react-navigation/native";
import { Redirect, useGlobalSearchParams, usePathname } from "expo-router";
import { safeCreatorHubAuthNextPath } from "@/lib/auth-return";
import SignInScreen from "@/app/(auth)/sign-in";
import { PendingApprovalGate } from "./PendingApprovalGate";

type Props = { children: React.ReactNode };

export function AppGate({ children }: Props) {
  const account = useAppUser();
  return <StudioScreen account={account}>{children}</StudioScreen>;
}

export function canEnterStudio(user: ReturnType<typeof useAppUser>['user']) {
  return !!user && user.status !== 'banned' &&
    (user.status === 'admin' || user.studioAccess?.canProduce === true || !!user.studioAccess?.projectIds.length);
}

export function StudioScreen({ children, account, screenPath }: Props & { account: ReturnType<typeof useAppUser>; screenPath?: string }) {
  const auth = useAuth();
  const { user, loading, error, reload } = account;
  const focused = useIsFocused();
  const currentPath = usePathname();
  const path = screenPath ?? currentPath;
  const params = useGlobalSearchParams<{ projectId?: string; takeId?: string; capture?: string }>();

  if (loading || !auth.isLoaded) {
    return (
      <View style={styles.loadingScreen}>
        <ActivityIndicator color={Colors.textTertiary} />
      </View>
    );
  }

  if (!auth.isSignedIn) {
    if (!focused) return null;
    // At the normal entry the intro finishes before navigating to sign-in.
    if (path === '/') return <SignInScreen />;
    const query = new URLSearchParams();
    if (typeof params.projectId === 'string') query.set('projectId', params.projectId);
    if (typeof params.takeId === 'string') query.set('takeId', params.takeId);
    if (params.capture === '1') query.set('capture', '1');
    const search = query.toString();
    const next = safeCreatorHubAuthNextPath(path + (search ? '?' + search : '')) ?? '/';
    return <Redirect href={{ pathname: '/(auth)/sign-in', params: { next } }} />;
  }

  if (error) return <View style={styles.loadingScreen}>
    <Text style={{color:Colors.textPrimary,padding:24,textAlign:"center"}}>{error}</Text>
    <Pressable accessibilityRole="button" accessibilityLabel="Retry account access" onPress={() => { void reload(); }}
      style={{minHeight:48,padding:16,backgroundColor:Colors.surface,borderRadius:12}}>
      <Text style={{color:Colors.gradientMid}}>Try again</Text>
    </Pressable>
  </View>;

  if (!user || user.userId !== auth.user?.id) {
    return <View style={styles.loadingScreen}><ActivityIndicator color={Colors.textTertiary} /></View>;
  }

  if (!canEnterStudio(user)) {
    return (
      <PendingApprovalGate
        status={user.status === 'banned' ? 'banned' : 'pending'}
        email={user.email}
        onRefresh={() => {
          void reload();
        }}
      />
    );
  }

  // Pilot user with active expiry — show subtle countdown banner above app.
  const pilotMsRemaining = user.pilotExpiresAt ? Date.parse(user.pilotExpiresAt) - Date.now() : null;
  const showPilotBanner = pilotMsRemaining !== null && pilotMsRemaining > 0 && user.status === "approved";

  return (
    <View style={styles.wrapper}>
      {showPilotBanner ? <PilotBanner msRemaining={pilotMsRemaining} /> : null}
      <View style={{ flex: 1 }}>{children}</View>
    </View>
  );
}

function PilotBanner({ msRemaining }: { msRemaining: number }) {
  const days = Math.floor(msRemaining / 86_400_000);
  const hours = Math.floor((msRemaining % 86_400_000) / 3_600_000);
  const isUrgent = msRemaining < 48 * 3_600_000;
  const label =
    days >= 1
      ? `${days}d ${hours}h left in pilot`
      : `${hours}h left in pilot`;
  return (
    <View
      style={[
        styles.pilotBanner,
        isUrgent && { borderColor: Colors.warningUnderline + "88" },
      ]}
    >
      <Ionicons
        name="time-outline"
        size={12}
        color={isUrgent ? Colors.warningUnderline : Colors.gradientMid}
      />
      <Text style={[styles.pilotText, isUrgent && { color: Colors.warningUnderline }]}>
        Pilot access — {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: { flex: 1, backgroundColor: Colors.background },
  loadingScreen: {
    flex: 1,
    backgroundColor: Colors.background,
    alignItems: "center",
    justifyContent: "center",
  },
  pilotBanner: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 6,
    paddingHorizontal: 12,
    backgroundColor: Colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: Colors.gradientMid + "44",
  },
  pilotText: {
    color: Colors.gradientMid,
    fontFamily: "Inter_600SemiBold",
    fontSize: 11,
  },
});
