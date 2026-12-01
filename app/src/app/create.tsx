import { useMutation, useQueryClient } from "@tanstack/react-query";
import { router } from "expo-router";
import { useState } from "react";
import { Platform, Pressable, ScrollView, StyleSheet, View } from "react-native";

import { Field } from "../components/Field";
import { Button, Icon, IconButton, IconName, Screen, TopBar, Txt, Wrap } from "../components/ui";
import { api } from "../lib/api";
import { useRequireAuth } from "../lib/auth";
import type { Album, Plan } from "../lib/types";
import { useTheme } from "../theme/ThemeProvider";
import { radius, space } from "../theme/tokens";

const ALL_PLANS: { value: Plan; icon: IconName; title: string; points: string[] }[] = [
  { value: "free", icon: "people-outline", title: "Free online", points: ["Up to 5 people, all can edit", "500 MB", "Deleted 7 days after it’s created", "One per person"] },
  { value: "premium", icon: "diamond-outline", title: "Premium", points: ["Unlimited viewers", "Pay per GB of storage", "Optional approval queue", "Ad-free option"] },
];

// Google Play: digital purchases inside the Android app must use Play Billing, and the app may not
// point users to other ways to pay. So Premium is only offered on the web for now; premium albums
// bought there still appear in the app.
const PLANS = Platform.OS === "android" ? ALL_PLANS.filter((p) => p.value === "free") : ALL_PLANS;

export default function Create() {
  useRequireAuth();
  const { c } = useTheme();
  const qc = useQueryClient();
  const [name, setName] = useState("");
  const [plan, setPlan] = useState<Plan>("free");

  const create = useMutation({
    mutationFn: () => api<Album>("POST", "/albums", { body: { name: name.trim(), plan } }),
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
              return (
                <Pressable
                  key={p.value}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: on }}
                  onPress={() => setPlan(p.value)}
                  style={[s.plan, { borderColor: on ? c.ink : c.border, backgroundColor: c.surface }]}
                >
                  <View style={s.planHead}>
                    <Icon name={p.icon} color={c.text} />
                    <Txt v="bodyStrong" style={{ flex: 1 }}>{p.title}</Txt>
                    <Icon name={on ? "radio-button-on" : "radio-button-off"} color={on ? c.ink : c.text3} />
                  </View>
                  {p.points.map((pt) => (
                    <Txt key={pt} v="small" color="text2" style={{ marginLeft: 34 }}>{pt}</Txt>
                  ))}
                </Pressable>
              );
            })}
          </View>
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
