import {
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
  useFonts,
} from "@expo-google-fonts/inter";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Stack } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useEffect, useState } from "react";
import { View } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { useWide } from "../components/Cards";
import { LogoMark } from "../components/Logo";
import { NavMenuProvider } from "../components/NavMenu";
import { Sidebar } from "../components/Sidebar";
import { ApiError } from "../lib/api";
import { AuthProvider, useAuth } from "../lib/auth";
import { ThemeProvider, useTheme } from "../theme/ThemeProvider";

// Keep the native splash (logo on the app's background, see app.json) until the app is ready to draw.
SplashScreen.preventAutoHideAsync();
SplashScreen.setOptions({ duration: 250, fade: true });

/**
 * Fonts loaded and the saved sign-in checked, so the first screen is the right one.
 * Never waits more than 3 s for the sign-in check (slow network): screens handle that themselves.
 */
function Boot({ fontsLoaded }: { fontsLoaded: boolean }) {
  const { ready } = useAuth();
  const [waited, setWaited] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setWaited(true), 3000);
    return () => clearTimeout(t);
  }, []);
  const show = fontsLoaded && (ready || waited);
  useEffect(() => {
    if (show) SplashScreen.hide();
  }, [show]);
  return show ? <Shell /> : <LaunchScreen />;
}

/** Same look as the native splash. Native: hidden under it. Web (no native splash): what you see while loading. */
function LaunchScreen() {
  const { c } = useTheme();
  return (
    <View style={{ flex: 1, backgroundColor: c.bg, alignItems: "center", justifyContent: "center" }} accessibilityLabel="Loading Mosaic">
      <LogoMark size={72} />
    </View>
  );
}

function Shell() {
  const { c, isDark } = useTheme();
  const wide = useWide();
  return (
    <>
      <StatusBar style={isDark ? "light" : "dark"} />
      {/* Laptops: sidebar always visible. Phones: the same sidebar as a slide-out menu (☰). */}
      <NavMenuProvider>
        <View style={{ flex: 1, flexDirection: "row", backgroundColor: c.bg }}>
          {wide && <Sidebar />}
          <View style={{ flex: 1, minWidth: 0 }}>
            <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: c.bg }, animation: "fade_from_bottom" }} />
          </View>
        </View>
      </NavMenuProvider>
    </>
  );
}

export default function RootLayout() {
  const [fontsLoaded] = useFonts({ Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold });
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 30_000,
            // Don't retry "not found" / "forbidden" style errors, only network hiccups.
            retry: (n, err) => n < 2 && !(err instanceof ApiError && err.status >= 400 && err.status < 500),
          },
        },
      }),
  );

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <QueryClientProvider client={queryClient}>
          <ThemeProvider>
            <AuthProvider>
              <Boot fontsLoaded={fontsLoaded} />
            </AuthProvider>
          </ThemeProvider>
        </QueryClientProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
