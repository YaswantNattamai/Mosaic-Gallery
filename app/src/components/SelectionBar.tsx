import { StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useTheme } from "../theme/ThemeProvider";
import { radius, space } from "../theme/tokens";
import { Button, IconButton, Txt } from "./ui";

/** Floating bar while photos are being selected in an album grid. */
export function SelectionBar({ count, total, onAll, onNone, onTags, onDone }: {
  count: number; total: number; onAll: () => void; onNone: () => void; onTags: () => void; onDone: () => void;
}) {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <View style={[s.wrap, { bottom: 16 + insets.bottom }]} pointerEvents="box-none">
      <View style={[s.bar, { backgroundColor: c.surface, borderColor: c.border }]}>
        <IconButton icon="close" label="Stop selecting" size={20} onPress={onDone} />
        <Txt v="bodyStrong" style={{ flex: 1 }} numberOfLines={1}>{count === 0 ? "Select photos" : `${count} selected`}</Txt>
        {count < total ? <Button title="All" kind="text" small onPress={onAll} /> : <Button title="None" kind="text" small onPress={onNone} />}
        <Button title="Tags" icon="pricetag-outline" small disabled={count === 0} onPress={onTags} />
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { position: "absolute", left: 0, right: 0, alignItems: "center", paddingHorizontal: space.lg },
  bar: {
    width: "100%", maxWidth: 520, flexDirection: "row", alignItems: "center", gap: space.sm, paddingLeft: 6, paddingRight: 8, height: 56,
    borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth,
    shadowColor: "#000", shadowOpacity: 0.15, shadowRadius: 16, shadowOffset: { width: 0, height: 4 }, elevation: 6,
  },
});
