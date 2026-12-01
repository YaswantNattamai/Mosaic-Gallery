import Ionicons from "@expo/vector-icons/Ionicons";
import { ComponentProps, ReactNode } from "react";
import {
  ActivityIndicator,
  Pressable,
  PressableProps,
  StyleProp,
  StyleSheet,
  Text,
  TextProps,
  TextStyle,
  View,
  ViewStyle,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { useTheme } from "../theme/ThemeProvider";
import { radius, space, type } from "../theme/tokens";

export type IconName = ComponentProps<typeof Ionicons>["name"];

export function Icon({ name, size = 22, color }: { name: IconName; size?: number; color?: string }) {
  const { c } = useTheme();
  return <Ionicons name={name} size={size} color={color ?? c.text2} />;
}

type Variant = keyof typeof type;
export function Txt({
  v = "body",
  color,
  style,
  ...rest
}: TextProps & { v?: Variant; color?: "text" | "text2" | "text3" | "accent" | "danger" | "onInk" }) {
  const { c } = useTheme();
  return <Text {...rest} style={[type[v], { color: c[color ?? "text"] }, style]} />;
}

export function Screen({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const { c } = useTheme();
  return (
    <SafeAreaView edges={["top", "left", "right"]} style={[{ flex: 1, backgroundColor: c.bg }, style]}>
      {children}
    </SafeAreaView>
  );
}

/** Centres content and caps its width on laptops, like .wrap in the prototype. */
export function Wrap({ children, wide, style }: { children: ReactNode; wide?: boolean; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[{ width: "100%", maxWidth: wide ? 1320 : 720, alignSelf: "center", paddingHorizontal: space.lg }, style]}>
      {children}
    </View>
  );
}

export function TopBar({ title, subtitle, left, right }: { title: ReactNode; subtitle?: string; left?: ReactNode; right?: ReactNode }) {
  return (
    <View style={s.topbar}>
      {left}
      <View style={{ flex: 1, minWidth: 0, paddingLeft: left ? 4 : 0 }}>
        {typeof title === "string" ? (
          <Txt v={subtitle || left ? "heading" : "title"} numberOfLines={1}>
            {title}
          </Txt>
        ) : (
          title
        )}
        {subtitle ? (
          <Txt v="small" color="text2" numberOfLines={1}>
            {subtitle}
          </Txt>
        ) : null}
      </View>
      {right}
    </View>
  );
}

export function IconButton({ icon, label, onPress, color, size = 22 }: { icon: IconName; label: string; onPress?: () => void; color?: string; size?: number }) {
  const { c } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={4}
      style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => [
        s.iconBtn,
        (pressed || hovered) && { backgroundColor: c.surface2 },
      ]}
    >
      <Icon name={icon} size={size} color={color} />
    </Pressable>
  );
}

type ButtonKind = "ink" | "line" | "text" | "danger";
export function Button({
  title,
  onPress,
  kind = "ink",
  icon,
  small,
  block,
  loading,
  disabled,
  style,
}: {
  title: string;
  onPress?: PressableProps["onPress"];
  kind?: ButtonKind;
  icon?: IconName;
  small?: boolean;
  block?: boolean;
  loading?: boolean;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const { c } = useTheme();
  const fg = kind === "ink" ? c.onInk : kind === "danger" ? c.danger : c.text;
  const bg = kind === "ink" ? c.ink : kind === "line" || kind === "danger" ? c.surface : "transparent";
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: disabled || loading }}
      onPress={onPress}
      disabled={disabled || loading}
      style={({ pressed }) => [
        s.btn,
        small && s.btnSmall,
        block && { alignSelf: "stretch" },
        { backgroundColor: bg, opacity: disabled ? 0.45 : pressed ? 0.85 : 1 },
        (kind === "line" || kind === "danger") && { borderWidth: 1, borderColor: c.border },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={fg} size="small" />
      ) : (
        <>
          {icon ? <Icon name={icon} size={small ? 16 : 18} color={fg} /> : null}
          <Text style={[type.button, small && { fontSize: 13.5 }, { color: fg }]}>{title}</Text>
        </>
      )}
    </Pressable>
  );
}

export function Chip({ label, count, on, icon, onPress, small }: { label: string; count?: number; on?: boolean; icon?: IconName; onPress?: () => void; small?: boolean }) {
  const { c } = useTheme();
  const fg = on ? c.onInk : c.text;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: !!on }}
      onPress={onPress}
      style={({ pressed }) => [s.chip, small && s.chipSmall, { backgroundColor: on ? c.ink : pressed ? c.surface3 : c.surface2 }]}
    >
      {icon ? <Icon name={icon} size={15} color={fg} /> : null}
      <Text style={[type.smallStrong, { color: fg }, small && { fontSize: 12.5 }]}>{label}</Text>
      {count !== undefined ? <Text style={[type.small, { color: fg, opacity: on ? 0.65 : 1, fontSize: 12 }, !on && { color: c.text3 }]}>{count}</Text> : null}
    </Pressable>
  );
}

export function Tag({ label }: { label: string }) {
  const { c } = useTheme();
  return (
    <View style={[s.tag, { backgroundColor: c.surface2 }]}>
      <Text style={[type.smallStrong, { color: c.text2, fontSize: 12.5 }]}>{label}</Text>
    </View>
  );
}

export function Segmented<T extends string>({ options, value, onChange }: { options: { value: T; label: string; icon?: IconName }[]; value: T; onChange: (v: T) => void }) {
  const { c } = useTheme();
  return (
    <View style={[s.seg, { backgroundColor: c.surface2 }]} accessibilityRole="radiogroup">
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="radio"
            accessibilityState={{ checked: on }}
            onPress={() => onChange(o.value)}
            style={[s.segBtn, on && { backgroundColor: c.surface, shadowColor: "#000", shadowOpacity: 0.08, shadowRadius: 2, shadowOffset: { width: 0, height: 1 }, elevation: 1 }]}
          >
            {o.icon ? <Icon name={o.icon} size={15} color={on ? c.text : c.text2} /> : null}
            <Text style={[type.smallStrong, { fontSize: 13.5, color: on ? c.text : c.text2 }]}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Avatar({ name, size = 32 }: { name: string; size?: number }) {
  const { c } = useTheme();
  const initials = name.split(/[\s@._-]+/).filter(Boolean).slice(0, 2).map((p) => p[0]!.toUpperCase()).join("");
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: c.surface3, alignItems: "center", justifyContent: "center" }}>
      <Text style={[type.smallStrong, { fontSize: size * 0.38, color: c.text }]}>{initials || "?"}</Text>
    </View>
  );
}

export function Dot({ color }: { color: string }) {
  return <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: color }} />;
}

export function Empty({ icon, title, body, action }: { icon: IconName; title: string; body?: string; action?: ReactNode }) {
  const { c } = useTheme();
  return (
    <View style={s.empty}>
      <Icon name={icon} size={40} color={c.text3} />
      <Txt v="heading" style={{ marginTop: space.md, textAlign: "center" }}>{title}</Txt>
      {body ? <Txt v="small" color="text2" style={{ marginTop: 4, textAlign: "center", maxWidth: 320 }}>{body}</Txt> : null}
      {action ? <View style={{ marginTop: space.lg }}>{action}</View> : null}
    </View>
  );
}

export function Label({ children, style }: { children: ReactNode; style?: StyleProp<TextStyle> }) {
  return <Txt v="label" color="text2" style={style}>{children}</Txt>;
}

const s = StyleSheet.create({
  topbar: { height: 60, flexDirection: "row", alignItems: "center", gap: 4 },
  iconBtn: { width: 40, height: 40, borderRadius: radius.pill, alignItems: "center", justifyContent: "center" },
  btn: { height: 44, paddingHorizontal: 18, borderRadius: radius.pill, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6 },
  btnSmall: { height: 34, paddingHorizontal: 14 },
  chip: { height: 34, paddingHorizontal: 14, borderRadius: radius.pill, flexDirection: "row", alignItems: "center", gap: 6 },
  chipSmall: { height: 28, paddingHorizontal: 10 },
  tag: { height: 26, paddingHorizontal: 10, borderRadius: radius.pill, justifyContent: "center" },
  seg: { flexDirection: "row", padding: 3, borderRadius: radius.pill, gap: 2 },
  segBtn: { flex: 1, height: 34, borderRadius: radius.pill, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 4, paddingHorizontal: 10 },
  empty: { alignItems: "center", paddingVertical: 56, paddingHorizontal: space.lg },
});
