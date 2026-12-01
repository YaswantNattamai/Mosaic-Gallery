import { Image } from "expo-image";
import { ReactNode, useState } from "react";
import { LayoutChangeEvent, Pressable, StyleSheet, useWindowDimensions, View } from "react-native";

import { useTheme } from "../theme/ThemeProvider";
import { radius, space } from "../theme/tokens";
import { Dot, Icon, IconName, Txt } from "./ui";

/** Laptop layout (sidebar, card grids, folder panel) from this width up. */
export const WIDE = 1024;
export function useWide() {
  return useWindowDimensions().width >= WIDE;
}

/** Album cover: newest photo large on the left, the next two stacked on the right. */
export function Collage({ urls, cacheKey, fallbackIcon = "images-outline" }: { urls: string[]; cacheKey: string; fallbackIcon?: IconName }) {
  const { c } = useTheme();
  const img = (u: string, i: number, style: object) => (
    <Image key={i} source={{ uri: u, cacheKey: `${cacheKey}-${i}` }} style={[style, { backgroundColor: c.surface3 }]} contentFit="cover" transition={150} />
  );
  return (
    <View style={[s.collage, { backgroundColor: c.surface2 }]}>
      {urls.length === 0 ? (
        <View style={[s.center, { flex: 1 }]}><Icon name={fallbackIcon} size={30} color={c.text3} /></View>
      ) : urls.length === 1 ? (
        img(urls[0]!, 0, StyleSheet.absoluteFill)
      ) : (
        <>
          {img(urls[0]!, 0, s.big)}
          <View style={s.side}>
            {img(urls[1]!, 1, { flex: 1 })}
            {urls[2] ? img(urls[2], 2, { flex: 1 }) : <View style={{ flex: 1, backgroundColor: c.surface3 }} />}
          </View>
        </>
      )}
    </View>
  );
}

export type CardItem = {
  key: string;
  title: string;
  meta: string;
  urls: string[];
  status?: { tone: "accent" | "danger"; text: string } | null;
  onPress: () => void;
  icon?: IconName;
};

/** Responsive grid of album cards (as many ~220px columns as fit). `lead` is an extra first card, e.g. "New album". */
export function CardGrid({ items, lead, leadFirst }: { items: CardItem[]; lead?: { label: string; icon: IconName; hint?: string; onPress: () => void }; leadFirst?: boolean }) {
  const { c } = useTheme();
  const [width, setWidth] = useState(0);
  const gap = 20;
  const cols = Math.max(1, Math.floor((width + gap) / (220 + gap)));
  const cardW = width ? (width - gap * (cols - 1)) / cols : 0;

  const all: ReactNode[] = items.map((it) => (
    <Pressable
      key={it.key}
      accessibilityRole="link"
      accessibilityLabel={it.title}
      onPress={it.onPress}
      style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => [{ width: cardW }, (pressed || hovered) && { opacity: 0.88 }]}
    >
      <Collage urls={it.urls} cacheKey={`card-${it.key}`} fallbackIcon={it.icon} />
      <Txt v="bodyStrong" numberOfLines={1} style={{ marginTop: space.md }}>{it.title}</Txt>
      <Txt v="small" color="text2">{it.meta}</Txt>
      {it.status ? (
        <View style={s.status}><Dot color={c[it.status.tone]} /><Txt v="smallStrong" color={it.status.tone}>{it.status.text}</Txt></View>
      ) : null}
    </Pressable>
  ));
  if (lead) {
    all[leadFirst ? "unshift" : "push"](
      <Pressable key="__lead" accessibilityRole="button" onPress={lead.onPress}
        style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => [{ width: cardW }, (pressed || hovered) && { opacity: 0.88 }]}>
        <View style={[s.collage, s.center, s.lead, { borderColor: c.border }]}>
          <Icon name={lead.icon} size={24} color={c.text2} />
          <Txt v="smallStrong" color="text2">{lead.label}</Txt>
        </View>
        {lead.hint ? <Txt v="small" color="text3" style={{ marginTop: space.md }}>{lead.hint}</Txt> : null}
      </Pressable>,
    );
  }
  return (
    <View onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)} style={[s.grid, { gap }]}>
      {cardW > 0 && all}
    </View>
  );
}

const s = StyleSheet.create({
  grid: { flexDirection: "row", flexWrap: "wrap", rowGap: 24 },
  collage: { aspectRatio: 4 / 3, borderRadius: radius.md, overflow: "hidden", flexDirection: "row", gap: 3 },
  big: { flex: 2 },
  side: { flex: 1, gap: 3 },
  center: { alignItems: "center", justifyContent: "center", gap: 8 },
  lead: { borderWidth: 1.5, borderStyle: "dashed", backgroundColor: "transparent" },
  status: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 4 },
});
