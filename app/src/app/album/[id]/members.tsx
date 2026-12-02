import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import * as Clipboard from "expo-clipboard";
import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Platform, Pressable, ScrollView, Share, StyleSheet, View } from "react-native";

import { Field } from "../../../components/Field";
import { Menu, MenuItem } from "../../../components/Menu";
import { QrCode } from "../../../components/QrCode";
import { ReportSheet, ReportTarget } from "../../../components/ReportSheet";
import { Sheet } from "../../../components/Sheet";
import { Avatar, Button, Icon, IconButton, Label, Screen, Segmented, TopBar, Txt, Wrap } from "../../../components/ui";
import { api } from "../../../lib/api";
import { useAuth, useRequireAuth } from "../../../lib/auth";
import { confirm } from "../../../lib/confirm";
import type { Album, Invite, Member, Plans } from "../../../lib/types";
import { useTheme } from "../../../theme/ThemeProvider";
import { radius, space } from "../../../theme/tokens";

const ROLE_LABEL = { creator: "Creator", admin: "Admin", viewer: "Viewer" } as const;
const EXPIRY = { never: "Never", day: "1 day", week: "7 days", month: "30 days" } as const;
type Expiry = keyof typeof EXPIRY;
const DAYS: Record<Expiry, number | null> = { never: null, day: 1, week: 7, month: 30 };

const canShare = Platform.OS !== "web" || (typeof navigator !== "undefined" && !!navigator.share);
const fmt = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short" });

/** Who's in the album, and invite links (with QR codes) to add more people. */
export default function Members() {
  const { id } = useLocalSearchParams<{ id: string }>();
  useRequireAuth();
  const { user } = useAuth();
  const { c } = useTheme();
  const qc = useQueryClient();
  const [inviteOpen, setInviteOpen] = useState(false);
  const [showing, setShowing] = useState<Invite | null>(null);
  const [menuFor, setMenuFor] = useState<Member | null>(null);
  const [reporting, setReporting] = useState<ReportTarget | null>(null);
  const [error, setError] = useState<string | null>(null);

  const album = useQuery({ queryKey: ["album", id], queryFn: () => api<Album>("GET", `/albums/${id}`) });
  const members = useQuery({ queryKey: ["members", id], queryFn: () => api<Member[]>("GET", `/albums/${id}/members`) });
  const plans = useQuery({ queryKey: ["plans"], queryFn: () => api<Plans>("GET", "/plans") });
  const a = album.data;
  const isCreator = a?.role === "creator";
  const canInvite = a ? a.role !== "viewer" : false;
  const invites = useQuery({ queryKey: ["invites", id], queryFn: () => api<Invite[]>("GET", `/albums/${id}/invites`), enabled: canInvite });
  const [now] = useState(() => Date.now()); // fixed per visit; fine for "is this link still valid"
  const activeInvites = (invites.data ?? []).filter(
    (i) => !i.revoked && (!i.expires_at || new Date(i.expires_at).getTime() > now) && (i.max_uses === null || i.uses < i.max_uses),
  );

  const refresh = () => {
    for (const k of ["members", "album", "albums", "invites"]) qc.invalidateQueries({ queryKey: [k] });
  };
  const run = async (fn: () => Promise<unknown>) => {
    setError(null);
    try { await fn(); refresh(); } catch (e) { setError((e as Error).message); }
  };

  const freeMax = plans.data?.free_album_max_members ?? 5;
  const list = members.data ?? [];
  const full = a?.plan === "free" && list.length >= freeMax;

  const actionsFor = (m: Member): MenuItem[] => {
    if (!a) return [];
    const self = m.user.id === user?.id;
    const items: MenuItem[] = [];
    if (self) {
      if (m.role === "creator") return items; // the creator can't leave (only delete the album)
      items.push({
        label: "Leave album", icon: "exit-outline", danger: true, onPress: async () => {
          if (!(await confirm("Leave this album?", "You'll need a new invite to join again.", "Leave", true))) return;
          await api("DELETE", `/albums/${id}/members/${m.user.id}`);
          qc.invalidateQueries({ queryKey: ["albums"] });
          router.replace("/");
        },
      });
      return items;
    }
    if (isCreator && m.role !== "creator" && a.plan === "premium") {
      items.push(m.role === "viewer"
        ? { label: "Make admin", icon: "shield-checkmark-outline", onPress: () => run(() => api("PATCH", `/albums/${id}/members/${m.user.id}`, { body: { role: "admin" } })) }
        : { label: "Make viewer", icon: "eye-outline", onPress: () => run(() => api("PATCH", `/albums/${id}/members/${m.user.id}`, { body: { role: "viewer" } })) });
    }
    items.push({ label: "Report", icon: "flag-outline", onPress: () => setReporting({ albumId: id, userId: m.user.id, label: m.user.name || m.user.email }) });
    // The creator can remove anyone; admins can remove viewers.
    if (m.role !== "creator" && (isCreator || (a.role === "admin" && m.role === "viewer"))) {
      items.push({
        label: "Remove from album", icon: "person-remove-outline", danger: true, onPress: async () => {
          if (!(await confirm(`Remove ${m.user.name || m.user.email}?`, "They lose access to this album. Photos they added stay.", "Remove", true))) return;
          run(() => api("DELETE", `/albums/${id}/members/${m.user.id}`));
        },
      });
    }
    return items;
  };

  const back = () => (router.canGoBack() ? router.back() : router.replace({ pathname: "/album/[id]", params: { id } }));

  return (
    <Screen>
      <Wrap><TopBar title="Members" subtitle={a?.name} left={<IconButton icon="arrow-back" label="Back" onPress={back} />} /></Wrap>
      <ScrollView contentContainerStyle={{ paddingBottom: 48 }}>
        <Wrap style={{ maxWidth: 640, gap: space.xl, paddingTop: space.sm }}>
          {canInvite && (
            <View style={[s.card, { backgroundColor: c.surface2 }]}>
              <View style={{ flex: 1, gap: 2 }}>
                <Txt v="bodyStrong">Invite people</Txt>
                <Txt v="small" color="text2">
                  {a?.plan === "free"
                    ? full ? `This album has ${freeMax} people, the most a free album can have.` : `Free albums have up to ${freeMax} people, and everyone can add and edit photos.`
                    : "Share a link or QR code. Viewers can only look; admins can add and edit photos."}
                </Txt>
              </View>
              <Button title="Invite" icon="person-add-outline" small disabled={full} onPress={() => setInviteOpen(true)} />
            </View>
          )}

          {error && <Txt v="small" color="danger">{error}</Txt>}

          <View>
            <Label style={{ marginBottom: space.sm }}>
              {a?.plan === "free" ? `${list.length} of ${freeMax} people` : list.length === 1 ? "1 person" : `${list.length} people`}
            </Label>
            {list.map((m) => {
              const self = m.user.id === user?.id;
              const hasActions = actionsFor(m).length > 0;
              return (
                <View key={m.user.id} style={[s.row, { borderBottomColor: c.border }]}>
                  <Avatar name={m.user.name || m.user.email} size={36} />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Txt v="bodyStrong" numberOfLines={1}>{m.user.name || m.user.email}{self ? " (you)" : ""}</Txt>
                    {m.user.name ? <Txt v="small" color="text2" numberOfLines={1}>{m.user.email}</Txt> : null}
                  </View>
                  <View style={[s.role, { backgroundColor: m.role === "viewer" ? c.surface2 : c.accentSoft }]}>
                    <Txt v="smallStrong" style={{ fontSize: 12 }} color={m.role === "viewer" ? "text2" : "accent"}>{ROLE_LABEL[m.role]}</Txt>
                  </View>
                  {hasActions ? <IconButton icon="ellipsis-horizontal" size={20} label={`Options for ${m.user.name || m.user.email}`} onPress={() => setMenuFor(m)} /> : <View style={{ width: 40 }} />}
                </View>
              );
            })}
          </View>

          {canInvite && activeInvites.length > 0 && (
            <View>
              <Label style={{ marginBottom: space.sm }}>Active invite links</Label>
              {activeInvites.map((inv) => (
                <View key={inv.id} style={[s.row, { borderBottomColor: c.border }]}>
                  <Pressable onPress={() => setShowing(inv)} accessibilityRole="button" accessibilityLabel={`${ROLE_LABEL[inv.role]} invite link. Show QR code`}
                    style={({ pressed }) => [s.linkMain, pressed && { opacity: 0.7 }]}>
                  <View style={[s.linkIcon, { backgroundColor: c.surface2 }]}><Icon name="link-outline" size={18} color={c.text2} /></View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Txt v="bodyStrong">{ROLE_LABEL[inv.role]} link</Txt>
                    <Txt v="small" color="text2" numberOfLines={1}>
                      {[inv.uses === 0 ? "Not used yet" : inv.uses === 1 ? "Used once" : `Used ${inv.uses} times`, inv.expires_at ? `ends ${fmt(inv.expires_at)}` : "no end date", inv.has_password ? "password" : null].filter(Boolean).join(" · ")}
                    </Txt>
                  </View>
                  <Icon name="qr-code-outline" size={20} color={c.text2} />
                  </Pressable>
                  <IconButton icon="close-circle-outline" size={20} label="Turn off this link" onPress={async () => {
                    if (!(await confirm("Turn off this link?", "People who already joined stay. Nobody new can join with it.", "Turn off", true))) return;
                    run(() => api("DELETE", `/albums/${id}/invites/${inv.id}`));
                  }} />
                </View>
              ))}
            </View>
          )}
        </Wrap>
      </ScrollView>

      <Menu open={!!menuFor} onClose={() => setMenuFor(null)} items={menuFor ? actionsFor(menuFor) : []} />
      <ReportSheet target={reporting} onClose={() => setReporting(null)} />
      {a && (
        <NewInviteSheet key={inviteOpen ? "open" : "closed"} open={inviteOpen} albumId={id} premium={a.plan === "premium"}
          onClose={() => setInviteOpen(false)} onCreated={(inv) => { setInviteOpen(false); refresh(); setShowing(inv); }} />
      )}
      <InviteLinkSheet invite={showing} albumName={a?.name ?? ""} onClose={() => setShowing(null)} />
    </Screen>
  );
}

function NewInviteSheet({ open, albumId, premium, onClose, onCreated }: {
  open: boolean; albumId: string; premium: boolean; onClose: () => void; onCreated: (i: Invite) => void;
}) {
  const [role, setRole] = useState<"admin" | "viewer">(premium ? "viewer" : "admin");
  const [expiry, setExpiry] = useState<Expiry>("week");
  const [password, setPassword] = useState("");
  const create = useMutation({
    mutationFn: () => {
      const days = DAYS[expiry];
      return api<Invite>("POST", `/albums/${albumId}/invites`, {
        body: {
          role,
          password: password.trim() || null,
          expires_at: days ? new Date(Date.now() + days * 86_400_000).toISOString() : null,
        },
      });
    },
    onSuccess: onCreated,
  });
  const badPassword = password.trim().length > 0 && password.trim().length < 4;

  return (
    <Sheet open={open} onClose={onClose} title="New invite link">
      <View style={{ gap: space.lg }}>
        {premium ? (
          <View style={{ gap: space.sm }}>
            <Label>They join as</Label>
            <Segmented<"admin" | "viewer"> value={role} onChange={setRole}
              options={[{ value: "viewer", label: "Viewer", icon: "eye-outline" }, { value: "admin", label: "Admin", icon: "shield-checkmark-outline" }]} />
            <Txt v="small" color="text2">
              {role === "viewer" ? "Viewers can look at and download photos. They can't add or change anything." : "Admins can add, edit, approve and delete photos, and invite people. They can't delete the album or remove other admins."}
            </Txt>
          </View>
        ) : (
          <Txt v="small" color="text2">Everyone in a free album is an admin: they can add, edit and approve photos.</Txt>
        )}
        <View style={{ gap: space.sm }}>
          <Label>Link works for</Label>
          <View style={s.wrap}>
            {(Object.keys(EXPIRY) as Expiry[]).map((k) => (
              <Button key={k} title={EXPIRY[k]} small kind={expiry === k ? "ink" : "line"} onPress={() => setExpiry(k)} />
            ))}
          </View>
        </View>
        <Field label="Password (optional)" value={password} onChangeText={setPassword} placeholder="People type this to join" maxLength={100}
          error={badPassword ? "At least 4 characters" : null} autoCapitalize="none" />
        {create.isError && <Txt v="small" color="danger">{create.error.message}</Txt>}
        <Button title="Create link" icon="link-outline" block loading={create.isPending} disabled={create.isPending || badPassword} onPress={() => create.mutate()} />
      </View>
    </Sheet>
  );
}

function InviteLinkSheet({ invite, albumName, onClose }: { invite: Invite | null; albumName: string; onClose: () => void }) {
  const { c } = useTheme();
  const [copied, setCopied] = useState(false);
  if (!invite) return <Sheet open={false} onClose={onClose}><View /></Sheet>;
  const message = `Join "${albumName}" on Mosaic: ${invite.url}`;
  return (
    <Sheet open onClose={() => { setCopied(false); onClose(); }} title={`${ROLE_LABEL[invite.role]} invite`}>
      <View style={{ alignItems: "center", gap: space.lg }}>
        <QrCode value={invite.url} size={220} />
        <Txt v="small" color="text2" style={{ textAlign: "center" }}>
          Scan with a phone camera, or send the link.{invite.has_password ? " They'll also need the password you set." : ""}
        </Txt>
        <View style={[s.url, { backgroundColor: c.surface2 }]}>
          <Txt v="small" numberOfLines={1} selectable style={{ flex: 1 }}>{invite.url}</Txt>
        </View>
        <View style={[s.wrap, { justifyContent: "center" }]}>
          <Button title={copied ? "Copied" : "Copy link"} icon={copied ? "checkmark" : "copy-outline"} kind="line"
            onPress={async () => { await Clipboard.setStringAsync(invite.url); setCopied(true); }} />
          {canShare && <Button title="Share" icon="share-outline" onPress={() => Share.share({ message, url: invite.url }).catch(() => {})} />}
        </View>
      </View>
    </Sheet>
  );
}

const s = StyleSheet.create({
  card: { flexDirection: "row", alignItems: "center", gap: space.md, padding: space.lg, borderRadius: radius.md },
  row: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 60, paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth },
  role: { paddingHorizontal: 10, height: 24, borderRadius: radius.pill, justifyContent: "center" },
  linkMain: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 12, alignSelf: "stretch" },
  linkIcon: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center" },
  url: { alignSelf: "stretch", flexDirection: "row", alignItems: "center", paddingHorizontal: 14, height: 44, borderRadius: radius.md },
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: space.sm },
});
