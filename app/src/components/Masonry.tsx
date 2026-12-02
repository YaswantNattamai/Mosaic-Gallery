import { Image } from "expo-image";
import { memo, useMemo, useState } from "react";
import { LayoutChangeEvent, Pressable, StyleSheet, View } from "react-native";

import type { Photo } from "../lib/types";
import { useTheme } from "../theme/ThemeProvider";
import { radius } from "../theme/tokens";
import { Icon } from "./ui";

const GAP = 6;

/** The grid shows the small thumbnail when there is one (much less data), else the original. */
export const gridSource = (p: Photo) =>
  p.thumb_url ? { uri: p.thumb_url, cacheKey: `thumb-${p.id}` } : p.url ? { uri: p.url, cacheKey: `photo-${p.id}` } : null;
const columnsFor = (w: number) => (w < 600 ? 2 : w < 900 ? 3 : w < 1250 ? 4 : 5);

/**
 * Pinterest-style grid: each photo keeps its real proportions and goes into the shortest column.
 * Select mode: pass `selected` (ids) and every tile shows a check; taps still go to onOpen.
 */
export const Masonry = memo(function Masonry({ photos, onOpen, onLongPress, selected }: {
  photos: Photo[];
  onOpen: (index: number) => void;
  onLongPress?: (index: number) => void;
  selected?: Set<string>;
}) {
  const { c } = useTheme();
  const [width, setWidth] = useState(0);
  const n = columnsFor(width);
  const colWidth = width ? (width - GAP * (n - 1)) / n : 0;

  const columns = useMemo(() => {
    const cols = Array.from({ length: n }, () => ({ h: 0, items: [] as { p: Photo; i: number }[] }));
    photos.forEach((p, i) => {
      const col = cols.reduce((a, b) => (b.h < a.h ? b : a));
      col.h += p.height / p.width;
      col.items.push({ p, i });
    });
    return cols;
  }, [photos, n]);

  return (
    <View onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)} style={s.row}>
      {colWidth > 0 &&
        columns.map((col, ci) => (
          <View key={ci} style={{ width: colWidth, gap: GAP }}>
            {col.items.map(({ p, i }) => (
              <Pressable
                key={p.id}
                accessibilityRole={selected ? "checkbox" : "imagebutton"}
                accessibilityState={selected ? { checked: selected.has(p.id) } : undefined}
                accessibilityLabel={p.title || "Photo"}
                onPress={() => onOpen(i)}
                onLongPress={onLongPress ? () => onLongPress(i) : undefined}
                style={({ pressed }) => [s.tile, { height: (colWidth * p.height) / p.width, backgroundColor: c.surface2, opacity: pressed ? 0.85 : 1 }]}
              >
                <Image
                  source={gridSource(p)}
                  style={StyleSheet.absoluteFill}
                  contentFit="cover"
                  transition={200}
                  recyclingKey={p.id}
                />
                {selected && (
                  <>
                    {selected.has(p.id) && <View style={[StyleSheet.absoluteFill, s.picked, { borderColor: c.accent }]} />}
                    <View style={[s.check, selected.has(p.id) ? { backgroundColor: c.accent, borderColor: c.accent } : { borderColor: "#fff", backgroundColor: "rgba(0,0,0,0.25)" }]}>
                      {selected.has(p.id) && <Icon name="checkmark" size={15} color="#fff" />}
                    </View>
                  </>
                )}
              </Pressable>
            ))}
          </View>
        ))}
    </View>
  );
});

const s = StyleSheet.create({
  row: { flexDirection: "row", gap: GAP, alignItems: "flex-start" },
  tile: { width: "100%", borderRadius: radius.photo, overflow: "hidden" },
  picked: { borderWidth: 3, borderRadius: radius.photo, backgroundColor: "rgba(0,0,0,0.12)" },
  check: { position: "absolute", top: 8, left: 8, width: 24, height: 24, borderRadius: 12, borderWidth: 2, alignItems: "center", justifyContent: "center" },
});
