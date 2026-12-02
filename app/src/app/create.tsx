import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { router } from "expo-router";
import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Switch, View } from "react-native";

import { Field } from "../components/Field";
import { StoragePicker } from "../components/StoragePicker";
import { Button, Icon, IconButton, IconName, Screen, TopBar, Txt, Wrap } from "../components/ui";
import { api } from "../lib/api";
import { useRequireAuth } from "../lib/auth";
import { canBuyHere } from "../lib/plans";
import type { Album, Plan, Plans } from "../lib/types";
import { useTheme } from "../theme/ThemeProvider";
import { radius, space } from "../theme/tokens";

const ALL_PLANS: { value: Plan; icon: IconName; title: string; points: string[] }[] = [
  { value: "free", icon: "people-outline", title: "Free online", points: ["Up to 5 people, all can edit", "500 MB", "Deleted 7 days after it’s created", "One per person"] },
  { value: "premium", icon: "diamond-outline", title: "Premium", points: ["Unlimited viewers", "Pay per GB of storage", "Optional approval queue", "Ad-free option"] },
];

// Premium is only offered on the website (see lib/plans.ts: Google Play billing rules).
const PLANS = canBuyHere ? ALL_PLANS : ALL_PLANS.filter((p) => p.value === "free");

export default function Create() {
  useRequireAuth();
  const { c } = useTheme();
  const qc = useQueryClient();
  const [name, setName] = useState("");
  const [plan, setPlan] = useState<Plan>("free");
  const [storageGb, setStorageGb] = useState<number | null>(null);
  const [queue, setQueue] = useState(false);
  const plans = useQuery({ queryKey: ["plans"], queryFn: () => api<Plans>("GET", "/plans"), enabled: canBuyHere });
  const premiumOff = plans.data ? !plans.data.premium_available : false;
  const steps = plans.data?.storage_steps_gb ?? [];
  const gb = storageGb ?? steps[0] ?? 5;

  const create = useMutation({
    mutationFn: () => api<Album>("POST", "/albums", {
      body: plan === "premium" ? { name: name.trim(), plan, storage_gb: gb, queue_enabled: queue } : { name: name.trim(), plan },
    }),
    onSuccess: (album) => {
      qc.invalidateQueries({ queryKey: ["albums"] });
      router.replace({ pathname: "/album/[id]", params: { id: album.id } });
    },
  });

  return (
    <Screen>
      <Wrap>
        <TopBar title="New album" left={<IconButton icon="close" label="Cancel" onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))} />} />
      </Wrap>
      <ScrollView keyboardShouldPersistTaps="handled">
        <Wrap style={{ maxWidth: 560, gap: space.xl, paddingTop: space.md, paddingBottom: 48 }}>
          <Field label="Album name" value={name} onChangeText={setName} placeholder="e.g. Goa 2026" maxLength={120} autoFocus />
          <View style={{ gap: space.md }} accessibilityRole="radiogroup">
            {PLANS.map((p) => {
              const on = plan === p.value;
              const off = p.value === "premium" && premiumOff;
              return (
                <Pressable
                  key={p.value}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: on, disabled: off }}
                  disabled={off}
                  onPress={() => setPlan(p.value)}
                  style={[s.plan, { borderColor: on ? c.ink : c.border, backgroundColor: c.surface }, off && { opacity: 0.5 }]}
                >
                  <View style={s.planHead}>
                    <Icon name={p.icon} color={c.text} />
                    <Txt v="bodyStrong" style={{ flex: 1 }}>{p.title}{off ? " · coming soon" : ""}</Txt>
                    <Icon name={on ? "radio-button-on" : "radio-button-off"} color={on ? c.ink : c.text3} />
                  </View>
                  {p.points.map((pt) => (
                    <Txt key={pt} v="small" color="text2" style={{ marginLeft: 34 }}>{pt}</Txt>
                  ))}
                </Pressable>
              );
            })}
          </View>
          {plan === "premium" && steps.length > 0 && (
            <View style={{ gap: space.lg }}>
              <View style={{ gap: space.sm }}>
                <Txt v="smallStrong" color="text2">Storage</Txt>
                <StoragePicker steps={steps} value={gb} onChange={setStorageGb} />
                <Txt v="small" color="text3">You can change it later in album settings. Payments aren&apos;t set up yet, so there&apos;s no charge for now.</Txt>
              </View>
              <View style={{ flexDirection: "row", alignItems: "center", gap: space.lg }}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Txt v="bodyStrong">Approval queue</Txt>
                  <Txt v="small" color="text2">Review admins&apos; photos before they appear. You can change this later.</Txt>
                </View>
                <Switch value={queue} onValueChange={setQueue} accessibilityLabel="Approval queue" trackColor={{ false: c.surface3, true: c.accent }} thumbColor="#fff" />
              </View>
            </View>
          )}
          {create.isError ? <Txt v="small" color="danger">{create.error.message}</Txt> : null}
          <Button title="Create album" onPress={() => create.mutate()} loading={create.isPending} disabled={!name.trim()} block />
        </Wrap>
      </ScrollView>
    </Screen>
  );
}

const s = StyleSheet.create({
  plan: { borderWidth: 1.5, borderRadius: radius.md, padding: space.lg, gap: 3 },
  planHead: { flexDirection: "row", alignItems: "center", gap: space.md, marginBottom: 4 },
});
