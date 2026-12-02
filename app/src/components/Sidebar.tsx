import { useQuery } from "@tanstack/react-query";
import { Href, router, usePathname } from "expo-router";
import { Pressable, StyleSheet, View } from "react-native";

import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { formatBytes } from "../lib/format";
import type { Album } from "../lib/types";
import { useTheme } from "../theme/ThemeProvider";
import { radius, space } from "../theme/tokens";
import { Wordmark } from "./Logo";
import { Avatar, Icon, IconName, Txt } from "./ui";

export const SIDEBAR_WIDTH = 248;

type Section = "online" | "offline" | "settings" | null;
function sectionOf(path: string): Section {
  if (path === "/" || path.startsWith("/album") || path === "/create") return "online";
  if (path.startsWith("/offline")) return "offline";
  if (path === "/settings") return "settings";
  return null;
}

/** Laptop navigation. Phones keep the single-column screens and never render this. */
/** `onNavigate` lets the phone menu close itself after a choice. `inset` adds safe-area padding (phone menu). */
export function Sidebar({ onNavigate, inset }: { onNavigate?: () => void; inset?: { top: number; bottom: number } }) {
  const { c } = useTheme();
  const { user } = useAuth();
  const path = usePathname();
  const current = sectionOf(path);
  const albums = useQuery({ queryKey: ["albums"], queryFn: () => api<Album[]>("GET", "/albums"), enabled: !!user });
  const free = albums.data?.find((a) => a.plan === "free" && a.role === "creator");

  return (
    <View style={[s.bar, { borderRightColor: c.border, backgroundColor: c.bg }, inset && { width: "100%", borderRightWidth: 0, paddingTop: 18 + inset.top, paddingBottom: 18 + inset.bottom, height: "100%" }]} accessibilityRole="navigation">
      <View style={s.brand}><Wordmark size={21} /></View>
      <SidebarItem on={current === "online"} icon="images-outline" label="Online albums" href="/" onNavigate={onNavigate} />
      <SidebarItem on={current === "offline"} icon="phone-portrait-outline" label="Offline albums" href="/offline" onNavigate={onNavigate} />

      <View style={s.foot}>
        {free && (
          <View style={[s.storage, { backgroundColor: c.surface2 }]}>
            <Txt v="smallStrong">Your free album</Txt>
            <Txt v="small" color="text2">{formatBytes(free.storage_used_bytes)} of {formatBytes(free.storage_limit_bytes)} used</Txt>
            <View style={[s.meter, { backgroundColor: c.surface3 }]}>
              <View style={{ width: `${Math.min(100, (free.storage_used_bytes / free.storage_limit_bytes) * 100)}%`, height: "100%", backgroundColor: c.text, borderRadius: 2 }} />
            </View>
          </View>
        )}
        {/* Account and Settings side by side at the bottom. */}
        <View style={s.footRow}>
          {user ? (
            <Pressable onPress={() => { router.navigate("/settings"); onNavigate?.(); }} style={s.account} accessibilityRole="link" accessibilityLabel={`Account: ${user.name || user.email}`}>
              <Avatar name={user.name || user.email} />
              <View style={{ flex: 1, minWidth: 0 }}>
                {user.name ? <Txt v="smallStrong" numberOfLines={1}>{user.name}</Txt> : null}
                <Txt v="small" color="text3" numberOfLines={1}>{user.email}</Txt>
              </View>
            </Pressable>
          ) : (
            <Pressable onPress={() => { router.push("/sign-in"); onNavigate?.(); }} style={s.account} accessibilityRole="link">
              <Icon name="log-in-outline" size={20} />
              <Txt v="smallStrong">Sign in</Txt>
            </Pressable>
          )}
          <Pressable
            accessibilityRole="link"
            accessibilityLabel="Settings"
            accessibilityState={{ selected: current === "settings" }}
            onPress={() => { router.navigate("/settings"); onNavigate?.(); }}
            style={({ hovered, pressed }: { hovered?: boolean; pressed?: boolean }) => [s.gear, (current === "settings" || hovered || pressed) && { backgroundColor: c.surface2 }]}
          >
            <Icon name="settings-outline" size={20} color={current === "settings" ? c.text : c.text2} />
          </Pressable>
        </View>
      </View>
    </View>
  );
}

function SidebarItem({ on, icon, label, href, onNavigate }: { on: boolean; icon: IconName; label: string; href: "/" | "/offline"; onNavigate?: () => void }) {
  const { c } = useTheme();
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityState={{ selected: on }}
      onPress={() => { router.navigate(href as Href); onNavigate?.(); }} // typed routes list "/offline" as "/offline/index"
      style={({ hovered }: { hovered?: boolean }) => [s.item, (on || hovered) && { backgroundColor: c.surface2 }]}
    >
      <Icon name={icon} size={20} color={on ? c.text : c.text2} />
      <Txt v={on ? "bodyStrong" : "body"} color={on ? "text" : "text2"} style={{ fontSize: 14.5 }}>{label}</Txt>
    </Pressable>
  );
}

const s = StyleSheet.create({
  bar: { width: SIDEBAR_WIDTH, borderRightWidth: StyleSheet.hairlineWidth, paddingVertical: 18, paddingHorizontal: 14, gap: 4 },
  brand: { paddingHorizontal: 10, paddingTop: 6, paddingBottom: 18 },
  item: { height: 40, paddingHorizontal: 10, borderRadius: radius.sm, flexDirection: "row", alignItems: "center", gap: 12 },
  foot: { marginTop: "auto", gap: 14 },
  storage: { padding: space.md, borderRadius: radius.md, gap: 1 },
  meter: { height: 4, borderRadius: 2, overflow: "hidden", marginTop: 8 },
  footRow: { flexDirection: "row", alignItems: "center", gap: 4 },
  account: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 6, paddingVertical: 4 },
  gear: { width: 40, height: 40, borderRadius: radius.sm, alignItems: "center", justifyContent: "center" },
});
