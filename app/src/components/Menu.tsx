import { Pressable, StyleSheet, View } from "react-native";

import { useTheme } from "../theme/ThemeProvider";
import { radius } from "../theme/tokens";
import { Sheet } from "./Sheet";
import { Icon, IconName, Txt } from "./ui";

export type MenuItem = { label: string; icon?: IconName; onPress: () => void; danger?: boolean; checked?: boolean };

/** A list of actions in a sheet. Used for sort options and "more" menus. */
export function Menu({ open, onClose, title, items }: { open: boolean; onClose: () => void; title?: string; items: MenuItem[] }) {
  const { c } = useTheme();
  return (
    <Sheet open={open} onClose={onClose} title={title}>
      <View style={{ marginHorizontal: -8 }}>
        {items.map((it) => (
          <Pressable
            key={it.label}
            accessibilityRole="menuitem"
            onPress={() => { onClose(); it.onPress(); }}
            style={({ pressed }) => [s.item, pressed && { backgroundColor: c.surface2 }]}
          >
            {it.icon ? <Icon name={it.icon} color={it.danger ? c.danger : c.text2} /> : null}
            <Txt color={it.danger ? "danger" : "text"} style={{ flex: 1, fontSize: 15.5 }}>{it.label}</Txt>
            {it.checked ? <Icon name="checkmark" color={c.accent} /> : null}
          </Pressable>
        ))}
      </View>
    </Sheet>
  );
}

const s = StyleSheet.create({
  item: { height: 48, paddingHorizontal: 10, borderRadius: radius.sm, flexDirection: "row", alignItems: "center", gap: 14 },
});
