import { useQuery } from "@tanstack/react-query";
import { Image } from "expo-image";
import { router } from "expo-router";
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from "react-native";

import { CardGrid, useWide } from "../components/Cards";
import { Wordmark } from "../components/Logo";
import { MenuButton } from "../components/NavMenu";
import { Button, Dot, Empty, Icon, Label, Screen, TopBar, Txt, Wrap } from "../components/ui";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import type { Album } from "../lib/types";
import { useTheme } from "../theme/ThemeProvider";
import { radius, space } from "../theme/tokens";

const DAY = 86_400_000;
const ROLE = { creator: "Creator", admin: "Admin", viewer: "Viewer" } as const;

/** The single most important thing to say about an album, if anything. */
function statusOf(a: Album): { tone: "danger" | "accent"; text: string } | null {
  if (a.plan === "free") {
    const days = Math.max(0, Math.ceil((new Date(a.expires_at).getTime() - Date.now()) / DAY));
    if (days <= 2) return { tone: "danger", text: days <= 1 ? "Deletes tomorrow" : `Deletes in ${days} days` };
  }
  if (a.plan === "premium" && a.paid_until && a.role === "creator") {
    const days = Math.ceil((new Date(a.paid_until).getTime() - Date.now()) / DAY);
    if (days <= 7) return { tone: "danger", text: days <= 1 ? "Subscription ends tomorrow" : `Subscription ends in ${days} days` };
  }
  if (a.pending_count > 0) {
    return { tone: "accent", text: a.pending_count === 1 ? "1 photo to review" : `${a.pending_count} photos to review` };
  }
  return null;
}

const metaOf = (a: Album) => `${a.photo_count === 1 ? "1 photo" : `${a.photo_count} photos`} · ${a.plan === "free" ? "Free" : "Premium"} · ${ROLE[a.role]}`;
const openAlbum = (id: string) => router.push({ pathname: "/album/[id]", params: { id } });

function AlbumRow({ a, first }: { a: Album; first: boolean }) {
  const { c } = useTheme();
  const status = statusOf(a);
  return (
    <Pressable
      accessibilityRole="link"
      onPress={() => openAlbum(a.id)}
      style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => [s.row, (pressed || hovered) && { backgroundColor: c.surface2 }]}
    >
      {!first && <View style={[s.divider, { backgroundColor: c.border }]} />}
      {a.cover_url ? (
        <Image source={{ uri: a.cover_url, cacheKey: `cover-${a.id}-${a.photo_count}` }} style={[s.cover, { backgroundColor: c.surface2 }]} contentFit="cover" transition={150} recyclingKey={a.id} />
      ) : (
        <View style={[s.cover, s.center, { backgroundColor: c.surface2 }]}><Icon name="images-outline" color={c.text3} /></View>
      )}
      <View style={{ flex: 1, minWidth: 0 }}>
        <Txt v="bodyStrong" numberOfLines={1}>{a.name}</Txt>
        <Txt v="small" color="text2" style={{ marginTop: 1 }}>{metaOf(a)}</Txt>
        {status && (
          <View style={s.status}><Dot color={c[status.tone]} /><Txt v="smallStrong" color={status.tone}>{status.text}</Txt></View>
        )}
      </View>
      <Icon name="chevron-forward" size={18} color={c.text3} />
    </Pressable>
  );
}

export default function Home() {
  const { c } = useTheme();
  const { user, ready } = useAuth();
  const wide = useWide();
  const albums = useQuery({ queryKey: ["albums"], queryFn: () => api<Album[]>("GET", "/albums"), enabled: !!user });

  const onlineBody = !ready ? null : !user ? (
    <Empty
      icon="cloud-outline"
      title="Sign in to see your online albums"
      body="Share albums with friends, collect photos from everyone, and keep them organised with tags."
      action={<Button title="Sign in" onPress={() => router.push("/sign-in")} />}
    />
  ) : albums.isPending ? (
    <View style={{ height: 160 }} />
  ) : albums.isError ? (
    <Empty icon="cloud-offline-outline" title="Couldn't load albums" body={albums.error.message}
      action={<Button title="Try again" kind="line" small onPress={() => albums.refetch()} />} />
  ) : wide ? (
    <CardGrid
      items={albums.data.map((a) => ({ key: a.id, title: a.name, meta: metaOf(a), urls: a.preview_urls ?? (a.cover_url ? [a.cover_url] : []), status: statusOf(a), onPress: () => openAlbum(a.id) }))}
      lead={{ label: "New album", icon: "add", onPress: () => router.push("/create") }}
    />
  ) : albums.data.length === 0 ? (
    <Empty icon="images-outline" title="No albums yet" body="Create an album, or open an invite link someone shared with you."
      action={<Button title="New album" icon="add" onPress={() => router.push("/create")} />} />
  ) : (
    albums.data.map((a, i) => <AlbumRow key={a.id} a={a} first={i === 0} />)
  );

  return (
    <Screen>
      <Wrap wide={wide}>
        <TopBar
          // Laptops: the sidebar carries the logo and account, so the header is just the page title.
          // Phones: ☰ opens the same sidebar as a menu.
          title={wide ? "Online albums" : <Wordmark />}
          left={<MenuButton />}
          right={user ? <Button title="New" icon="add" small onPress={() => router.push("/create")} /> : undefined}
        />
      </Wrap>
      <ScrollView
        contentContainerStyle={{ paddingBottom: 48 }}
        refreshControl={<RefreshControl refreshing={albums.isRefetching} onRefresh={() => void albums.refetch()} tintColor={c.text3} />}
      >
        <Wrap wide={wide} style={wide ? { paddingTop: space.md } : undefined}>
          {!wide && <Label style={{ marginTop: space.lg, marginBottom: space.xs }}>Online albums</Label>}
          {onlineBody}
          {/* Opened .mosaic/.zip files live on the "Import zip" page (sidebar on laptops, ☰ menu on phones). */}
        </Wrap>
      </ScrollView>
    </Screen>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 14, paddingVertical: space.md, paddingHorizontal: space.sm, marginHorizontal: -space.sm, borderRadius: radius.md },
  divider: { position: "absolute", top: 0, left: 86, right: space.sm, height: StyleSheet.hairlineWidth },
  cover: { width: 64, height: 64, borderRadius: radius.sm },
  center: { alignItems: "center", justifyContent: "center" },
  status: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 4 },
});
