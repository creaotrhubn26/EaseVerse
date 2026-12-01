import { QueryClientProvider } from "@tanstack/react-query";
import { Stack } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import React, { useEffect } from "react";
import { Platform, View } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { KeyboardProvider } from "react-native-keyboard-controller";
import { CreatorHubAuthProvider } from "@/lib/creatorhub-auth";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { queryClient } from "@/lib/query-client";
import { AppProvider } from "@/lib/AppContext";
import { StatusBar } from "expo-status-bar";
import { useFonts } from "expo-font";
import { StudioIntroProvider } from "@/components/StudioIntro";
import { AppGate } from "@/components/AppGate";
import Colors from "@/constants/colors";


SplashScreen.preventAutoHideAsync();

const darkContentStyle = { backgroundColor: Colors.background };
const publicScreens = new Set(['(auth)', 'auth/callback', 'sound-room/invite/[token]', 'integrations/creatorhub', 'privacy', 'about', 'support', 'account-deletion', '+not-found', '_sitemap']);
function RootLayoutNav() {
  return (
    <Stack
      screenLayout={({ route, children }) => route.name === '(tabs)' || publicScreens.has(route.name) ? <>{children}</> : <AppGate>{children}</AppGate>}
      screenOptions={{
        headerBackTitle: "Back",
        headerShown: false,
        contentStyle: darkContentStyle,
        animation: "fade",
      }}
    >
      <Stack.Screen
        name="(tabs)"
        options={{ headerShown: false, animation: "none" }}
      />
      <Stack.Screen
        name="session/[id]"
        options={{
          headerShown: false,
          presentation: "card",
          animation: "slide_from_right",
        }}
      />
      <Stack.Screen
        name="practice/[id]"
        options={{
          headerShown: false,
          presentation: "card",
          animation: "slide_from_bottom",
        }}
      />
      <Stack.Screen name="audition/index" options={{ headerShown: false, animation: "slide_from_right" }} />
      <Stack.Screen name="audition/[id]" options={{headerShown:false, presentation:"card", animation:"slide_from_right"}} />
      <Stack.Screen name="warmup-session" options={{headerShown:false,presentation:"card",animation:"slide_from_bottom"}} />
      <Stack.Screen
        name="warmup"
        options={{
          headerShown: false,
          presentation: "card",
          animation: "slide_from_bottom",
        }}
      />
      <Stack.Screen
        name="mindfulness"
        options={{
          headerShown: false,
          presentation: "card",
          animation: "slide_from_bottom",
        }}
      />
      <Stack.Screen
        name="easepocket"
        options={{
          headerShown: false,
          presentation: "card",
          animation: "slide_from_bottom",
        }}
      />
      <Stack.Screen
        name="(auth)"
        options={{
          headerShown: false,
          presentation: "card",
          animation: "slide_from_bottom",
        }}
      />
      <Stack.Screen
        name="admin"
        options={{
          headerShown: false,
          presentation: "card",
          animation: "slide_from_right",
        }}
      />
      <Stack.Screen
        name="booth/[trackId]"
        options={{
          headerShown: false,
          presentation: "card",
          animation: "fade",
        }}
      />
      <Stack.Screen
        name="projects/index"
        options={{
          headerShown: false,
          presentation: "card",
          animation: "slide_from_right",
        }}
      />
      <Stack.Screen
        name="projects/[id]"
        options={{
          headerShown: false,
          presentation: "card",
          animation: "slide_from_right",
        }}
      />
      <Stack.Screen
        name="comp/[id]"
        options={{
          headerShown: false,
          presentation: "card",
          animation: "slide_from_right",
        }}
      />
      <Stack.Screen
        name="pro-tools"
        options={{
          headerShown: false,
          presentation: "card",
          animation: "slide_from_right",
        }}
      />
      <Stack.Screen
        name="session/live/[id]"
        options={{
          headerShown: false,
          presentation: "card",
          animation: "slide_from_bottom",
        }}
      />
    </Stack>
  );
}

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    InstrumentSerif: require("@/assets/fonts/InstrumentSerif-Regular.ttf"),
    Inter_400Regular: require("@/assets/fonts/Inter_400Regular.ttf"),
    Inter_500Medium: require("@/assets/fonts/Inter_500Medium.ttf"),
    Inter_600SemiBold: require("@/assets/fonts/Inter_600SemiBold.ttf"),
    Inter_700Bold: require("@/assets/fonts/Inter_700Bold.ttf"),
  });
  useEffect(() => {
    if (fontsLoaded || fontError) {
      SplashScreen.hideAsync();
    }
  }, [fontsLoaded, fontError]);

  useEffect(() => {
    if (Platform.OS !== "web" || __DEV__) {
      return;
    }

    if (typeof window === "undefined" || typeof navigator === "undefined") {
      return;
    }

    if (!("serviceWorker" in navigator)) {
      return;
    }

    // Web app is served from the root path. "/app" remains a redirect-only legacy alias.
    const swUrl = "/sw.js";
    const scope = "/";

    void navigator.serviceWorker.register(swUrl, { scope }).catch((error) => {
      console.warn("Service worker registration failed:", error);
    });
  }, []);

  if (!fontsLoaded && !fontError) {
    return <View style={{ flex: 1, backgroundColor: Colors.background }} />;
  }

  const tree = (
    <QueryClientProvider client={queryClient}>
      <GestureHandlerRootView
        style={{ flex: 1, backgroundColor: Colors.background }}
      >
        <KeyboardProvider>
          <AppProvider>
            <StatusBar style="light" />
            <StudioIntroProvider><RootLayoutNav /></StudioIntroProvider>
          </AppProvider>
        </KeyboardProvider>
      </GestureHandlerRootView>
    </QueryClientProvider>
  );

  return (
    <ErrorBoundary>
      <CreatorHubAuthProvider>{tree}</CreatorHubAuthProvider>
    </ErrorBoundary>
  );
}
