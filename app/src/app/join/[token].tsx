import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { ScrollView, View } from "react-native";

import { Field } from "../../components/Field";
import { LogoMark } from "../../components/Logo";
import { Button, Empty, IconButton, Screen, TopBar, Txt, Wrap } from "../../components/ui";
import { api } from "../../lib/api";
import { useAuth, useRequireAuth } from "../../lib/auth";
import type { InvitePreview } from "../../lib/types";
import { space } from "../../theme/tokens";

/** Where invite links and QR codes lead: sign in (if needed), then join the album. */
export default function Join() {
  const { token } = useLocalSearchParams<{ token: string }>();
  useRequireAuth(`/join/${token}`);
  const { user } = useAuth();
  const qc = useQueryClient();
  const [password, setPassword] = useState("");

  const preview = useQuery({
    queryKey: ["invite", token],
    queryFn: () => api<InvitePreview>("GET", `/invites/${token}`),
    enabled: !!user,
    retry: false,
  });
  const join = useMutation({
    mutationFn: () => api<{ album_id: string; role: string }>("POST", `/invites/${token}/join`, { body: { password: password || null } }),
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: ["albums"] });
      router.replace({ pathname: "/album/[id]", params: { id: r.album_id } });
    },
  });
  const home = () => router.replace("/");
  const p = preview.data;

  return (
    <Screen>
      <Wrap><TopBar title="" left={<IconButton icon="close" label="Close" onPress={home} />} /></Wrap>
      <ScrollView keyboardShouldPersistTaps="handled">
        <Wrap style={{ maxWidth: 440, gap: space.xl, paddingTop: space.xl, paddingBottom: 48 }}>
          {preview.isError ? (
            <Empty icon="link-outline" title="This invite doesn't work" body={preview.error.message}
              action={<Button title="Go to my albums" kind="line" small onPress={home} />} />
          ) : p ? (
            <>
              <View style={{ alignItems: "center", gap: space.md }}>
                <LogoMark size={44} />
                <Txt v="small" color="text2">You&apos;re invited to</Txt>
                <Txt v="title" style={{ textAlign: "center" }}>{p.album_name}</Txt>
                <Txt v="small" color="text2" style={{ textAlign: "center", maxWidth: 340 }}>
                  {p.role === "viewer"
                    ? "As a viewer, you can look at and download the photos."
                    : "As an admin, you can add, edit and approve photos, and invite people."}
                </Txt>
              </View>
              {p.needs_password && (
                <Field label="Password" value={password} onChangeText={setPassword} placeholder="From the person who invited you"
                  autoCapitalize="none" secureTextEntry onSubmitEditing={() => join.mutate()} />
              )}
              {join.isError && <Txt v="small" color="danger" style={{ textAlign: "center" }}>{join.error.message}</Txt>}
              <Button title="Join album" block loading={join.isPending} disabled={join.isPending || (p.needs_password && !password)} onPress={() => join.mutate()} />
              <Txt v="small" color="text3" style={{ textAlign: "center" }}>Signed in as {user?.email}</Txt>
            </>
          ) : null}
        </Wrap>
      </ScrollView>
    </Screen>
  );
}
