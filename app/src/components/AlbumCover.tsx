import { Image } from "expo-image";
import { StyleProp, StyleSheet, Text, View, ViewStyle } from "react-native";

import { useTheme } from "../theme/ThemeProvider";
import { font } from "../theme/tokens";

/**
 * What an album cover shows before its photo loads (or when there are no photos yet):
 * - one short word: the word itself ("Goa", "Kyoto")
 * - one long word: its first letter ("Photography" -> "P")
 * - several words: the first letter of each, up to 3 ("Design Sprint Notes" -> "DSN")
 */
export function coverText(name: string): { text: string; isWord: boolean } {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return { text: "?", isWord: false };
  if (words.length === 1) {
    const w = words[0]!;
    return w.length <= 8 ? { text: w, isWord: true } : { text: [...w][0]!.toUpperCase(), isWord: false };
  }
  return { text: words.slice(0, 3).map((w) => [...w][0]!.toUpperCase()).join(""), isWord: false };
}

/** Presigned URLs change on every request; the part before "?" identifies the stored file. */
export const imageCacheKey = (url: string) => `img:${url.split("?")[0]}`;

/** The name/initials placeholder, filling its parent. `small` for list thumbnails. */
export function CoverPlaceholder({ name, small }: { name: string; small?: boolean }) {
  const { c } = useTheme();
  const { text, isWord } = coverText(name);
  const size = small ? (isWord ? 13 : text.length > 2 ? 17 : 22) : isWord ? 24 : text.length > 2 ? 30 : 38;
  return (
    <View style={[StyleSheet.absoluteFill, s.center, { backgroundColor: c.accentSoft }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Text numberOfLines={1} adjustsFontSizeToFit style={{ color: c.accent, fontFamily: font.semibold, fontSize: size, letterSpacing: isWord ? -0.3 : 1, paddingHorizontal: 6 }}>
        {text}
      </Text>
    </View>
  );
}

/** A single-image cover (list rows): the placeholder shows until the image has loaded. */
export function CoverThumb({ name, url, style }: { name: string; url: string | null | undefined; style: StyleProp<ViewStyle> }) {
  return (
    <View style={[style, { overflow: "hidden" }]}>
      <CoverPlaceholder name={name} small />
      {url ? <Image source={{ uri: url, cacheKey: imageCacheKey(url) }} style={StyleSheet.absoluteFill} contentFit="cover" transition={150} /> : null}
    </View>
  );
}

const s = StyleSheet.create({ center: { alignItems: "center", justifyContent: "center" } });
