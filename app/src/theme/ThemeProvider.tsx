import * as SystemUI from "expo-system-ui";
import { createContext, ReactNode, useContext, useEffect, useMemo, useState } from "react";
import { useColorScheme } from "react-native";

import { prefs } from "../lib/storage";
import { dark, light, Palette } from "./tokens";

export type ThemePref = "system" | "light" | "dark";

type ThemeValue = { c: Palette; isDark: boolean; pref: ThemePref; setPref: (p: ThemePref) => void };

const ThemeContext = createContext<ThemeValue | null>(null);
const KEY = "mosaic-theme";

export function ThemeProvider({ children }: { children: ReactNode }) {
  const system = useColorScheme();
  const [pref, setPrefState] = useState<ThemePref>("system");

  useEffect(() => {
    prefs.get(KEY).then((v) => {
      if (v === "light" || v === "dark" || v === "system") setPrefState(v);
    });
  }, []);

  const isDark = pref === "dark" || (pref === "system" && system === "dark");
  const c = isDark ? dark : light;

  useEffect(() => {
    SystemUI.setBackgroundColorAsync(c.bg); // colour behind screens during transitions
  }, [c.bg]);

  const value = useMemo<ThemeValue>(
    () => ({
      c,
      isDark,
      pref,
      setPref: (p) => {
        setPrefState(p);
        prefs.set(KEY, p);
      },
    }),
    [c, isDark, pref],
  );
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeValue {
  const v = useContext(ThemeContext);
  if (!v) throw new Error("useTheme must be used inside ThemeProvider");
  return v;
}
