import {
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
  useFonts,
} from "@expo-google-fonts/inter";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useState } from "react";
import { View } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { useWide } from "../components/Cards";
import { NavMenuProvider } from "../components/NavMenu";
import { Sidebar } from "../components/Sidebar";
import { ApiError } from "../lib/api";
import { AuthProvider } from "../lib/auth";
import { ThemeProvider, useTheme } from "../theme/ThemeProvider";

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

  if (!fontsLoaded) return <View style={{ flex: 1 }} />;
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <QueryClientProvider client={queryClient}>
          <ThemeProvider>
            <AuthProvider>
              <Shell />
            </AuthProvider>
          </ThemeProvider>
        </QueryClientProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
