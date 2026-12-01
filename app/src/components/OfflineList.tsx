import { Image } from "expo-image";
import { router } from "expo-router";
import { Platform, Pressable, StyleSheet, View } from "react-native";

import type { OfflineSummary } from "../lib/offlineTypes";
import { useOfflineAlbums } from "../lib/useOfflineAlbums";
import { useTheme } from "../theme/ThemeProvider";
import { radius, space } from "../theme/tokens";
import { CardGrid } from "./Cards";
import { Button, Icon, Label, Txt } from "./ui";

const HINT = Platform.OS === "web"
  ? "Kept in this browser and never uploaded. Start empty and add photos, or create one from a .mosaic or .zip file."
  : "Kept on this phone. Start empty and add photos, or create one from a .mosaic or .zip file.";
const goNew = () => router.push("/offline/new");

const meta = (a: OfflineSummary) => `${a.photoCount === 1 ? "1 photo" : `${a.photoCount} photos`} · Offline`;
const openAlbum = (id: string) => router.push({ pathname: "/offline/[id]", params: { id } });

/** Phone layout: a labelled list section (used on the home screen and the Import zip page). */
export function OfflineRowsSection({ label }: { label: string }) {
  const { c } = useTheme();
  const { items, previews } = useOfflineAlbums();
  return (
    <>
      <View style={s.head}>
        <Label>{label}</Label>
        <Button title="New offline album" kind="text" small icon="add" onPress={goNew} />
      </View>
      {items.length === 0 ? (
        <Txt v="small" color="text2" style={{ marginBottom: space.lg }}>{HINT}</Txt>
      ) : (
        items.map((a, i) => (
          <Pressable
            key={a.id}
            accessibilityRole="link"
            onPress={() => openAlbum(a.id)}
            style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => [s.row, (pressed || hovered) && { backgroundColor: c.surface2 }]}
          >
            {i > 0 && <View style={[s.divider, { backgroundColor: c.border }]} />}
            {previews[a.id]?.[0] ? (
              <Image source={{ uri: previews[a.id]![0]!, cacheKey: `offline-cover-${a.id}` }} style={[s.cover, { backgroundColor: c.surface2 }]} contentFit="cover" />
            ) : (
              <View style={[s.cover, s.center, { backgroundColor: c.surface2 }]}><Icon name="archive-outline" color={c.text3} /></View>
            )}
            <View style={{ flex: 1, minWidth: 0 }}>
              <Txt v="bodyStrong" numberOfLines={1}>{a.name}</Txt>
              <Txt v="small" color="text2" style={{ marginTop: 1 }}>{meta(a)}</Txt>
            </View>
            <Icon name="chevron-forward" size={18} color={c.text3} />
          </Pressable>
        ))
      )}
    </>
  );
}

/** Laptop layout: card grid with a "New offline album" card first. */
export function OfflineCardGrid() {
  const { items, previews } = useOfflineAlbums();
  return (
    <CardGrid
      leadFirst
      lead={{ label: "New offline album", icon: "add", hint: HINT, onPress: goNew }}
      items={items.map((a) => ({ key: a.id, title: a.name, meta: meta(a), urls: previews[a.id] ?? [], icon: "archive-outline", onPress: () => openAlbum(a.id) }))}
    />
  );
}

const s = StyleSheet.create({
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: space.xl, marginBottom: space.xs, minHeight: 34 },
  row: { flexDirection: "row", alignItems: "center", gap: 14, paddingVertical: space.md, paddingHorizontal: space.sm, marginHorizontal: -space.sm, borderRadius: radius.md },
  divider: { position: "absolute", top: 0, left: 86, right: space.sm, height: StyleSheet.hairlineWidth },
  cover: { width: 64, height: 64, borderRadius: radius.sm },
  center: { alignItems: "center", justifyContent: "center" },
});
