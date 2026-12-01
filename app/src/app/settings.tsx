import Constants from "expo-constants";
import { router } from "expo-router";
import { useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";

import { LogoMark } from "../components/Logo";
import { MenuButton } from "../components/NavMenu";
import { Avatar, Button, Label, Screen, Segmented, TopBar, Txt, Wrap } from "../components/ui";
import { useAuth } from "../lib/auth";
import { confirm } from "../lib/confirm";
import { ThemePref, useTheme } from "../theme/ThemeProvider";
import { space } from "../theme/tokens";

export default function Settings() {
  const { c, pref, setPref } = useTheme();
  const { user, signOut, deleteAccount } = useAuth();
  const [deleting, setDeleting] = useState(false);

  const onDelete = async () => {
    const ok = await confirm(
      "Delete your account?",
      "Albums you created will be deleted for everyone, with all their photos. Photos you added to other people's albums stay there. This can't be undone.",
      "Delete account",
      true,
    );
    if (!ok) return;
    setDeleting(true);
    try {
      await deleteAccount();
      router.replace("/");
    } catch (e) {
      setDeleting(false);
      await confirm("Couldn't delete your account", (e as Error).message);
    }
  };

  return (
    <Screen>
      <Wrap>
        <TopBar title="Settings" left={<MenuButton />} />
      </Wrap>
      <ScrollView>
        <Wrap style={{ gap: space.xl, paddingTop: space.md, paddingBottom: 48 }}>
          {user ? (
            <View style={s.account}>
              <Avatar name={user.name || user.email} size={44} />
              <View style={{ flex: 1, minWidth: 0 }}>
                {user.name ? <Txt v="bodyStrong" numberOfLines={1}>{user.name}</Txt> : null}
                <Txt v="small" color="text2" numberOfLines={1}>{user.email}</Txt>
              </View>
            </View>
          ) : (
            <Button title="Sign in" onPress={() => router.push("/sign-in")} block />
          )}

          <View style={{ gap: space.md }}>
            <Label>Appearance</Label>
            <Segmented<ThemePref>
              value={pref}
              onChange={setPref}
              options={[
                { value: "system", label: "System", icon: "contrast-outline" },
                { value: "light", label: "Light", icon: "sunny-outline" },
                { value: "dark", label: "Dark", icon: "moon-outline" },
              ]}
            />
            <Txt v="small" color="text3">System follows your phone’s setting. Photos always open on a dark background.</Txt>
          </View>

          {user && (
            <View style={{ gap: space.md }}>
              <Label>Account</Label>
              <Button title="Sign out" kind="line" icon="log-out-outline" onPress={async () => { await signOut(); router.replace("/"); }} block />
              <View style={[s.dangerBox, { borderColor: c.border }]}>
                <Txt v="smallStrong">Delete account</Txt>
                <Txt v="small" color="text2">Permanently deletes your account and the albums you created.</Txt>
                <Button title="Delete account" kind="danger" small onPress={onDelete} loading={deleting} style={{ alignSelf: "flex-start", marginTop: space.sm }} />
              </View>
            </View>
          )}

          <View style={{ gap: space.md }}>
            <Label>About</Label>
            <View style={{ flexDirection: "row", alignItems: "center", gap: space.md }}>
              <LogoMark size={32} />
              <View>
                <Txt v="bodyStrong">Mosaic Gallery</Txt>
                <Txt v="small" color="text3">Version {Constants.expoConfig?.version ?? "1.0.0"}</Txt>
              </View>
            </View>
          </View>
        </Wrap>
      </ScrollView>
    </Screen>
  );
}

const s = StyleSheet.create({
  account: { flexDirection: "row", alignItems: "center", gap: space.md },
  dangerBox: { borderWidth: 1, borderRadius: 12, padding: space.lg, gap: 2 },
});
