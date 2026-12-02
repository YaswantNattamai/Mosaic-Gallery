import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { router, useLocalSearchParams } from "expo-router";
import { ReactNode, useState } from "react";
import { ScrollView, StyleSheet, Switch, View } from "react-native";

import { Collage } from "../../../components/Cards";
import { Field } from "../../../components/Field";
import { StoragePicker } from "../../../components/StoragePicker";
import { Button, Icon, IconButton, IconName, Label, Screen, TopBar, Txt, Wrap } from "../../../components/ui";
import { api } from "../../../lib/api";
import { useAuth, useRequireAuth } from "../../../lib/auth";
import { confirm } from "../../../lib/confirm";
import { formatBytes } from "../../../lib/format";
import { fromGallery } from "../../../lib/pickPhotos";
import { canBuyHere, GB } from "../../../lib/plans";
import { uploadCover } from "../../../lib/upload";
import type { Album, Plans } from "../../../lib/types";
import { useTheme } from "../../../theme/ThemeProvider";
import { radius, space } from "../../../theme/tokens";

const DAY = 86_400_000;
const fmtDate = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" });

/** Album settings: name, plan and storage, approval queue, ad-free, delete/leave. */
export default function AlbumSettings() {
  const { id } = useLocalSearchParams<{ id: string }>();
  useRequireAuth();
  const { user } = useAuth();
  const qc = useQueryClient();
  const album = useQuery({ queryKey: ["album", id], queryFn: () => api<Album>("GET", `/albums/${id}`) });
  const plans = useQuery({ queryKey: ["plans"], queryFn: () => api<Plans>("GET", "/plans") });
  const a = album.data;
  const back = () => (router.canGoBack() ? router.back() : router.replace({ pathname: "/album/[id]", params: { id } }));

  const refresh = (next?: Album) => {
    if (next) qc.setQueryData(["album", id], next);
    for (const k of ["album", "albums"]) qc.invalidateQueries({ queryKey: [k] });
  };

  return (
    <Screen>
      <Wrap><TopBar title="Album settings" subtitle={a?.name} left={<IconButton icon="arrow-back" label="Back" onPress={back} />} /></Wrap>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: 64 }}>
        {a && (
          <Wrap style={{ maxWidth: 640, gap: space.xxl, paddingTop: space.sm }}>
            {a.role !== "viewer" && <NameSection key={a.name} album={a} onSaved={refresh} />}
            {a.role !== "viewer" && <CoverSection album={a} onChanged={refresh} />}
            <PlanSection album={a} plans={plans.data} onChanged={refresh} />
            {a.role !== "viewer" && <QueueSection album={a} onChanged={refresh} />}
            {a.plan === "premium" && a.role === "creator" && canBuyHere && <AdFreeSection album={a} onChanged={refresh} />}
            <Section title={a.role === "creator" ? "Delete album" : "Leave album"} icon={a.role === "creator" ? "trash-outline" : "exit-outline"}>
              <Txt v="small" color="text2">
                {a.role === "creator" ? "Deletes the album and all its photos for everyone. This can't be undone." : "You'll lose access until someone invites you again."}
              </Txt>
              <View style={{ flexDirection: "row" }}>
                <Button
                  title={a.role === "creator" ? "Delete album" : "Leave album"}
                  kind="line"
                  small
                  onPress={async () => {
                    if (a.role === "creator") {
                      if (!(await confirm("Delete this album?", `"${a.name}" and all its photos will be deleted for everyone. This can't be undone.`, "Delete", true))) return;
                      await api("DELETE", `/albums/${id}`);
                    } else {
                      if (!(await confirm("Leave this album?", "You'll need a new invite to join again.", "Leave", true))) return;
                      await api("DELETE", `/albums/${id}/members/${user!.id}`);
                    }
                    qc.invalidateQueries({ queryKey: ["albums"] });
                    router.replace("/");
                  }}
                />
              </View>
            </Section>
          </Wrap>
        )}
      </ScrollView>
    </Screen>
  );
}

function Section({ title, icon, children }: { title: string; icon: IconName; children: ReactNode }) {
  const { c } = useTheme();
  return (
    <View style={{ gap: space.md }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <Icon name={icon} size={18} color={c.text2} />
        <Label>{title}</Label>
      </View>
      {children}
    </View>
  );
}

function NameSection({ album, onSaved }: { album: Album; onSaved: (a: Album) => void }) {
  const [name, setName] = useState(album.name);
  const save = useMutation({ mutationFn: () => api<Album>("PATCH", `/albums/${album.id}`, { body: { name: name.trim() } }), onSuccess: onSaved });
  const changed = name.trim() && name.trim() !== album.name;
  return (
    <Section title="Name" icon="text-outline">
      <View style={{ flexDirection: "row", gap: space.sm, alignItems: "flex-start" }}>
        <View style={{ flex: 1 }}><Field value={name} onChangeText={setName} maxLength={120} accessibilityLabel="Album name" /></View>
        <Button title="Save" disabled={!changed || save.isPending} loading={save.isPending} onPress={() => save.mutate()} style={{ height: 48 }} />
      </View>
      {save.isError && <Txt v="small" color="danger">{save.error.message}</Txt>}
    </Section>
  );
}

function CoverSection({ album: a, onChanged }: { album: Album; onChanged: (a: Album) => void }) {
  const choose = useMutation({
    mutationFn: async () => {
      const [asset] = await fromGallery(1);
      return asset ? uploadCover(a.id, asset) : null;
    },
    onSuccess: (x) => { if (x) onChanged(x); },
  });
  const reset = useMutation({ mutationFn: () => api<Album>("DELETE", `/albums/${a.id}/cover`), onSuccess: onChanged });
  const what = a.cover_kind === "image" ? "An image you chose." : a.cover_kind === "photo" ? "A photo from the album." : "The newest photos in the album.";
  return (
    <Section title="Cover" icon="image-outline">
      <View style={{ flexDirection: "row", gap: space.lg, alignItems: "center", flexWrap: "wrap" }}>
        <View style={{ width: 180 }}><Collage urls={a.preview_urls} name={a.name} /></View>
        <View style={{ flex: 1, minWidth: 200, gap: space.sm }}>
          <Txt v="small" color="text2">{what} You can also open any photo and choose “Set as album cover”.</Txt>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.sm }}>
            <Button title="Choose image" icon="image-outline" small loading={choose.isPending} disabled={choose.isPending || reset.isPending} onPress={() => choose.mutate()} />
            {a.cover_kind !== "auto" && (
              <Button title="Use newest photos" kind="line" small loading={reset.isPending} disabled={choose.isPending || reset.isPending} onPress={() => reset.mutate()} />
            )}
          </View>
          {(choose.isError || reset.isError) && <Txt v="small" color="danger">{(choose.error ?? reset.error)!.message}</Txt>}
        </View>
      </View>
    </Section>
  );
}

function Meter({ used, limit }: { used: number; limit: number }) {
  const { c } = useTheme();
  const pct = Math.min(100, (used / Math.max(1, limit)) * 100);
  return (
    <View style={{ gap: 6 }}>
      <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
        <Txt v="small" color="text2">{formatBytes(used)} used</Txt>
        <Txt v="small" color="text2">{formatBytes(limit)}</Txt>
      </View>
      <View style={[s.meter, { backgroundColor: c.surface3 }]}>
        <View style={{ width: `${pct}%`, height: "100%", backgroundColor: pct > 90 ? c.danger : c.text, borderRadius: 3 }} />
      </View>
    </View>
  );
}

function PlanSection({ album: a, plans, onChanged }: { album: Album; plans?: Plans; onChanged: (a: Album) => void }) {
  const { c } = useTheme();
  const steps = plans?.storage_steps_gb ?? [];
  const currentGb = Math.round(a.storage_limit_bytes / GB);
  const [gb, setGb] = useState<number | null>(null);
  const picked = gb ?? (a.plan === "premium" ? currentGb : steps[0] ?? 5);
  const canChange = a.role === "creator" && canBuyHere && !!plans?.premium_available;

  const upgrade = useMutation({ mutationFn: () => api<Album>("POST", `/albums/${a.id}/upgrade`, { body: { storage_gb: picked } }), onSuccess: (x) => { setGb(null); onChanged(x); } });
  const resize = useMutation({ mutationFn: () => api<Album>("POST", `/albums/${a.id}/storage`, { body: { storage_gb: picked } }), onSuccess: (x) => { setGb(null); onChanged(x); } });
  const [now] = useState(() => Date.now());
  const daysLeft = Math.max(0, Math.ceil((new Date(a.expires_at).getTime() - now) / DAY));

  return (
    <Section title="Plan and storage" icon={a.plan === "premium" ? "diamond-outline" : "people-outline"}>
      <View style={[s.card, { backgroundColor: c.surface2 }]}>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space.md }}>
          <Txt v="bodyStrong">{a.plan === "premium" ? "Premium" : "Free online album"}</Txt>
          <Txt v="small" color={a.plan === "free" && daysLeft <= 2 ? "danger" : "text2"}>
            {a.plan === "premium" ? `Active until ${fmtDate(a.expires_at)}` : `Deleted on ${fmtDate(a.expires_at)}${daysLeft <= 7 ? ` · ${daysLeft === 1 ? "1 day" : `${daysLeft} days`} left` : ""}`}
          </Txt>
        </View>
        <Meter used={a.storage_used_bytes} limit={a.storage_limit_bytes} />
        {a.plan === "premium" && <Txt v="small" color="text3">Unlimited viewers{a.ad_free ? " · Ad-free" : ""}</Txt>}
      </View>

      {canChange && a.plan === "free" && (
        <View style={{ gap: space.md }}>
          <Txt v="bodyStrong">Keep it with Premium</Txt>
          <Txt v="small" color="text2">
            Premium albums aren&apos;t deleted after {plans?.free_album_lifetime_days ?? 7} days. They get more storage, can have any number of viewers, and the approval queue becomes optional. Pick a storage size:
          </Txt>
          <StoragePicker steps={steps} value={picked} onChange={setGb} usedBytes={a.storage_used_bytes} />
          {upgrade.isError && <Txt v="small" color="danger">{upgrade.error.message}</Txt>}
          <View style={{ flexDirection: "row" }}>
            <Button title={`Upgrade to Premium · ${picked} GB`} icon="diamond-outline" loading={upgrade.isPending} disabled={upgrade.isPending}
              onPress={async () => {
                if (await confirm("Upgrade to Premium?", `"${a.name}" becomes a Premium album with ${picked} GB for ${plans?.premium_period_days ?? 30} days. Payments aren't set up yet, so there's no charge.`, "Upgrade")) upgrade.mutate();
              }} />
          </View>
        </View>
      )}

      {canChange && a.plan === "premium" && steps.length > 0 && (
        <View style={{ gap: space.md }}>
          <Txt v="bodyStrong">Storage size</Txt>
          <StoragePicker steps={steps} value={picked} onChange={setGb} usedBytes={a.storage_used_bytes} />
          {resize.isError && <Txt v="small" color="danger">{resize.error.message}</Txt>}
          {picked !== currentGb && (
            <View style={{ flexDirection: "row" }}>
              <Button title={`Change to ${picked} GB`} loading={resize.isPending} disabled={resize.isPending} onPress={() => resize.mutate()} />
            </View>
          )}
        </View>
      )}

      {a.role === "creator" && canBuyHere && plans && !plans.premium_available && a.plan === "free" && (
        <Txt v="small" color="text2">Premium is coming soon.</Txt>
      )}
    </Section>
  );
}

function SwitchRow({ title, body, value, disabled, onChange }: { title: string; body: string; value: boolean; disabled?: boolean; onChange: (v: boolean) => void }) {
  const { c } = useTheme();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: space.lg }}>
      <View style={{ flex: 1, gap: 2 }}>
        <Txt v="bodyStrong">{title}</Txt>
        <Txt v="small" color="text2">{body}</Txt>
      </View>
      <Switch value={value} disabled={disabled} onValueChange={onChange} accessibilityLabel={title}
        trackColor={{ false: c.surface3, true: c.accent }} thumbColor="#fff" {...({ activeThumbColor: "#fff" } as object)} />
    </View>
  );
}

function QueueSection({ album: a, onChanged }: { album: Album; onChanged: (a: Album) => void }) {
  const set = useMutation({ mutationFn: (on: boolean) => api<Album>("PATCH", `/albums/${a.id}`, { body: { queue_enabled: on } }), onSuccess: onChanged });
  return (
    <Section title="Approval queue" icon="checkmark-done-outline">
      <SwitchRow
        title="Review photos before they appear"
        body={a.plan === "free"
          ? "Always on for free albums. Photos from admins wait until the creator or another admin approves them."
          : "Photos from admins wait until the creator or another admin approves them. The creator's own photos never wait."}
        value={set.isPending ? !!set.variables : a.queue_enabled}
        disabled={a.plan === "free" || set.isPending}
        onChange={(v) => set.mutate(v)}
      />
      {set.isError && <Txt v="small" color="danger">{set.error.message}</Txt>}
    </Section>
  );
}

function AdFreeSection({ album: a, onChanged }: { album: Album; onChanged: (a: Album) => void }) {
  const set = useMutation({ mutationFn: (on: boolean) => api<Album>("PATCH", `/albums/${a.id}`, { body: { ad_free: on } }), onSuccess: onChanged });
  return (
    <Section title="Ads" icon="megaphone-outline">
      <SwitchRow
        title="Ad-free"
        body="Nobody in this album sees ads. (Ads aren't shown anywhere yet, so this changes nothing for now.)"
        value={set.isPending ? !!set.variables : a.ad_free}
        disabled={set.isPending}
        onChange={(v) => set.mutate(v)}
      />
      {set.isError && <Txt v="small" color="danger">{set.error.message}</Txt>}
    </Section>
  );
}

const s = StyleSheet.create({
  card: { padding: space.lg, borderRadius: radius.md, gap: space.md },
  meter: { height: 6, borderRadius: 3, overflow: "hidden" },
});
