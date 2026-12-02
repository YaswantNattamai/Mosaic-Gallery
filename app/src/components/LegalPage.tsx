import { router } from "expo-router";
import { ScrollView, View } from "react-native";

import { contact, LAST_UPDATED, LegalSection } from "../lib/legal";
import { useTheme } from "../theme/ThemeProvider";
import { space } from "../theme/tokens";
import { IconButton, Screen, TopBar, Txt, Wrap } from "./ui";

/** Privacy policy / terms of use. Public pages: no sign-in needed (Google Play links to them). */
export function LegalPage({ title, sections, other }: { title: string; sections: LegalSection[]; other: { label: string; href: "/privacy" | "/terms" } }) {
  const { c } = useTheme();
  const fill = (t: string) => t.replace("{contact}", contact());
  return (
    <Screen>
      <Wrap><TopBar title={title} left={<IconButton icon="arrow-back" label="Back" onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))} />} /></Wrap>
      <ScrollView>
        <Wrap style={{ maxWidth: 720, paddingTop: space.sm, paddingBottom: 64, gap: space.xl }}>
          <Txt v="small" color="text3">Mosaic Gallery · Last updated {LAST_UPDATED}</Txt>
          {sections.map((sec) => (
            <View key={sec.heading} style={{ gap: space.sm }} accessibilityRole="summary">
              <Txt v="heading" accessibilityRole="header">{sec.heading}</Txt>
              {sec.body.map((b, i) =>
                typeof b === "string" ? (
                  <Txt key={i} color="text2" style={{ lineHeight: 23 }}>{fill(b)}</Txt>
                ) : (
                  <View key={i} style={{ gap: 6 }}>
                    {b.bullets.map((line) => (
                      <View key={line} style={{ flexDirection: "row", gap: 10 }}>
                        <View style={{ width: 5, height: 5, borderRadius: 3, backgroundColor: c.text3, marginTop: 9 }} />
                        <Txt color="text2" style={{ flex: 1, lineHeight: 23 }}>{fill(line)}</Txt>
                      </View>
                    ))}
                  </View>
                ),
              )}
            </View>
          ))}
          <Txt color="text2">
            See also our{" "}
            <Txt color="accent" accessibilityRole="link" onPress={() => router.replace(other.href)}>{other.label}</Txt>.
          </Txt>
        </Wrap>
      </ScrollView>
    </Screen>
  );
}
