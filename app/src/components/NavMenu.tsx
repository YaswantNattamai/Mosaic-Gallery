import { createContext, ReactNode, useContext, useEffect, useMemo, useState } from "react";
import { Animated, Easing, Modal, Pressable, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useTheme } from "../theme/ThemeProvider";
import { useWide } from "./Cards";
import { Sidebar, SIDEBAR_WIDTH } from "./Sidebar";
import { IconButton } from "./ui";

/** Phones: the laptop sidebar as a slide-out menu, opened from the ☰ button. */
const NavMenuContext = createContext<{ open: () => void } | null>(null);

export function NavMenuProvider({ children }: { children: ReactNode }) {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const [visible, setVisible] = useState(false);
  const [shown, setShown] = useState(false); // stays true while the close animation runs
  const [progress] = useState(() => new Animated.Value(0));

  useEffect(() => {
    Animated.timing(progress, {
      toValue: visible ? 1 : 0,
      duration: visible ? 220 : 180,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start(({ finished }) => { if (finished && !visible) setShown(false); });
  }, [visible, progress]);

  const value = useMemo(() => ({ open: () => { setShown(true); setVisible(true); } }), []);
  const width = Math.min(SIDEBAR_WIDTH + 24, 320);

  return (
    <NavMenuContext.Provider value={value}>
      {children}
      <Modal visible={shown} transparent animationType="none" onRequestClose={() => setVisible(false)} statusBarTranslucent navigationBarTranslucent>
        <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: c.scrim, opacity: progress }]}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setVisible(false)} accessibilityLabel="Close menu" />
        </Animated.View>
        <Animated.View
          style={[s.panel, { width, transform: [{ translateX: progress.interpolate({ inputRange: [0, 1], outputRange: [-width, 0] }) }] }]}
          accessibilityViewIsModal
        >
          <View style={{ flex: 1, width }}>
            <Sidebar onNavigate={() => setVisible(false)} inset={{ top: insets.top, bottom: insets.bottom }} />
          </View>
        </Animated.View>
      </Modal>
    </NavMenuContext.Provider>
  );
}

/** ☰ button for the top-level screens. Renders nothing on laptops (the sidebar is always there). */
export function MenuButton() {
  const ctx = useContext(NavMenuContext);
  const wide = useWide();
  if (wide || !ctx) return null;
  return <IconButton icon="menu-outline" label="Open menu" onPress={ctx.open} />;
}

const s = StyleSheet.create({
  panel: { position: "absolute", top: 0, bottom: 0, left: 0, shadowColor: "#000", shadowOpacity: 0.18, shadowRadius: 16, shadowOffset: { width: 4, height: 0 }, elevation: 12 },
});
