import Ionicons from "@expo/vector-icons/Ionicons";
import { Image } from "expo-image";
import { StatusBar } from "expo-status-bar";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  FlatList,
  Modal,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import type { Photo } from "../lib/types";
import { font, radius, space } from "../theme/tokens";
import { Menu, MenuItem } from "./Menu";

// The viewer is always dark, whatever the app theme.
const V = { bg: "#000", panel: "#161514", chip: "#262422", text: "#EDEBE7", text2: "#B9B4AC", text3: "#8C877F" };

type Props = {
  photos: Photo[];
  index: number | null; // null = closed
  onClose: () => void;
  onTag: (tag: string) => void;
  actions?: (p: Photo) => MenuItem[];
};

export function Viewer(props: Props) {
  return (
    <Modal visible={props.index !== null} animationType="fade" onRequestClose={props.onClose} statusBarTranslucent navigationBarTranslucent>
      <StatusBar style="light" />
      {props.index !== null && <ViewerBody key={props.index} {...props} index={props.index} />}
    </Modal>
  );
}

function ViewerBody({ photos, index, onClose, onTag, actions }: Props & { index: number }) {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const list = useRef<FlatList<Photo>>(null);
  const [current, setCurrent] = useState(index);
  const [expanded, setExpanded] = useState(false);
  const [chrome, setChrome] = useState(true);
  const [menuOpen, setMenuOpen] = useState(false);

  const go = useCallback((i: number) => {
    if (i < 0 || i >= photos.length) return;
    list.current?.scrollToIndex({ index: i, animated: true });
    setCurrent(i);
  }, [photos.length]);

  // Arrow keys and Escape on laptops.
  useEffect(() => {
    if (Platform.OS !== "web") return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") go(current + 1);
      else if (e.key === "ArrowLeft") go(current - 1);
      else if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [current, go, onClose]);

  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const i = Math.round(e.nativeEvent.contentOffset.x / width);
    if (i !== current && i >= 0 && i < photos.length) setCurrent(i);
  };

  const photo = photos[current];
  const wide = width >= 700;
  const pointer = Platform.OS === "web" && wide;

  return (
    <>
      <View style={{ flex: 1, backgroundColor: V.bg }}>
        {(
          <FlatList
            ref={list}
            data={photos}
            keyExtractor={(p) => p.id}
            horizontal
            pagingEnabled
            showsHorizontalScrollIndicator={false}
            initialScrollIndex={index}
            getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
            onScroll={onScroll}
            scrollEventThrottle={32}
            windowSize={3}
            initialNumToRender={1}
            renderItem={({ item }) => (
              <Pressable onPress={() => setChrome((v) => !v)} style={{ width, height }} accessibilityLabel={item.title || "Photo"}>
                <Image source={item.url ? { uri: item.url, cacheKey: `photo-${item.id}` } : null} style={{ width, height }} contentFit="contain" transition={150}
                  placeholder={item.thumb_url ? { uri: item.thumb_url, cacheKey: `thumb-${item.id}` } : undefined} placeholderContentFit="contain" />
              </Pressable>
            )}
          />
        )}

        {chrome && photo && (
          <>
            <View style={[s.top, { paddingTop: insets.top + 8 }]}>
              <Btn icon="close" label="Close" onPress={onClose} />
              <Text style={s.count}>{current + 1} of {photos.length}</Text>
              {actions ? <Btn icon="ellipsis-horizontal" label="Photo options" onPress={() => setMenuOpen(true)} /> : <View style={{ width: 44 }} />}
            </View>

            {pointer && current > 0 && <Btn icon="chevron-back" label="Previous photo" onPress={() => go(current - 1)} style={[s.nav, { left: 16 }]} />}
            {pointer && current < photos.length - 1 && <Btn icon="chevron-forward" label="Next photo" onPress={() => go(current + 1)} style={[s.nav, { right: 16 }]} />}

            <View
              style={[
                s.panel,
                wide
                  ? { alignSelf: "center", width: 560, bottom: 16, borderRadius: 16 }
                  : { left: 0, right: 0, bottom: 0, borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg, paddingBottom: 16 + insets.bottom },
              ]}
            >
              {!wide && <View style={s.grab} />}
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ expanded }}
                accessibilityLabel={`${photo.title || "Untitled"}. ${expanded ? "Hide" : "Show"} details`}
                onPress={() => setExpanded((v) => !v)}
                style={s.titleRow}
              >
                <Text style={s.title} numberOfLines={expanded ? undefined : 1}>{photo.title || "Untitled"}</Text>
                <Ionicons name={expanded ? "chevron-down" : "chevron-up"} size={18} color={V.text3} />
              </Pressable>
              {expanded && (
                <View style={{ gap: space.md, marginTop: space.md }}>
                  {photo.tags.length > 0 && (
                    <View style={s.tags}>
                      {photo.tags.map((t) => (
                        <Pressable key={t} onPress={() => onTag(t)} style={({ pressed }) => [s.tag, pressed && { backgroundColor: "#33312E" }]} accessibilityRole="button" accessibilityLabel={`Show photos tagged ${t}`}>
                          <Text style={s.tagText}>{t}</Text>
                        </Pressable>
                      ))}
                    </View>
                  )}
                  {photo.description ? <Text style={s.desc}>{photo.description}</Text> : null}
                  <View style={s.meta}>
                    <Ionicons name="camera-outline" size={14} color={V.text3} />
                    <Text style={s.metaText}>{formatDate(photo.taken_at ?? photo.created_at)}</Text>
                  </View>
                </View>
              )}
            </View>
          </>
        )}
      </View>
      {actions && photo && <Menu open={menuOpen} onClose={() => setMenuOpen(false)} items={actions(photo)} />}
    </>
  );
}

function Btn({ icon, label, onPress, style }: { icon: keyof typeof Ionicons.glyphMap; label: string; onPress: () => void; style?: object }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} hitSlop={6}
      style={({ pressed }) => [s.btn, style, pressed && { backgroundColor: "rgba(255,255,255,0.14)" }]}>
      <Ionicons name={icon} size={24} color="#fff" />
    </Pressable>
  );
}

const formatDate = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });

const s = StyleSheet.create({
  top: { position: "absolute", top: 0, left: 0, right: 0, flexDirection: "row", alignItems: "center", paddingHorizontal: 8, paddingBottom: 12, backgroundColor: "rgba(0,0,0,0.35)" },
  count: { flex: 1, textAlign: "center", color: "rgba(255,255,255,0.8)", fontFamily: font.medium, fontSize: 13.5 },
  btn: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  nav: { position: "absolute", top: "50%", marginTop: -22, backgroundColor: "rgba(0,0,0,0.4)" },
  panel: { position: "absolute", backgroundColor: V.panel, paddingHorizontal: 20, paddingTop: 10, paddingBottom: 16 },
  grab: { width: 36, height: 4, borderRadius: 2, backgroundColor: "#3A3835", alignSelf: "center", marginBottom: 8 },
  titleRow: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 32 },
  title: { flex: 1, color: V.text, fontFamily: font.semibold, fontSize: 16.5, letterSpacing: -0.2 },
  tags: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  tag: { height: 30, paddingHorizontal: 12, borderRadius: radius.pill, backgroundColor: V.chip, justifyContent: "center" },
  tagText: { color: "#E2DFDA", fontFamily: font.medium, fontSize: 13 },
  desc: { color: V.text2, fontFamily: font.regular, fontSize: 14, lineHeight: 21 },
  meta: { flexDirection: "row", alignItems: "center", gap: 6 },
  metaText: { color: V.text3, fontFamily: font.regular, fontSize: 12.5 },
});
