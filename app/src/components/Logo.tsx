import { View } from "react-native";

import { useTheme } from "../theme/ThemeProvider";
import { Txt } from "./ui";

// Same tiles as design/logo/build_logo.py (MARK_B), on a 100x100 grid: [x, y, width, height, accent]
const TILES: [number, number, number, number, boolean][] = [
  [0, 0, 47, 58, false],
  [0, 64, 47, 36, false],
  [53, 0, 47, 36, true],
  [53, 42, 47, 58, false],
];

/** The Mosaic mark. Follows the theme: dark tiles in light mode, light tiles in dark mode. */
export function LogoMark({ size = 24 }: { size?: number }) {
  const { c } = useTheme();
  const k = size / 100;
  return (
    <View style={{ width: size, height: size }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {TILES.map(([x, y, w, h, accent], i) => (
        <View
          key={i}
          style={{
            position: "absolute",
            left: x * k,
            top: y * k,
            width: w * k,
            height: h * k,
            borderRadius: Math.max(1.5, 5 * k * 1.4),
            backgroundColor: accent ? c.accent : c.text,
          }}
        />
      ))}
    </View>
  );
}

/** Mark + "Mosaic", for headers. */
export function Wordmark({ size = 22 }: { size?: number }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: size * 0.42 }} accessibilityRole="header" accessibilityLabel="Mosaic">
      <LogoMark size={size} />
      <Txt v="title" style={{ fontSize: size * 0.95, letterSpacing: -0.5 }}>Mosaic</Txt>
    </View>
  );
}
