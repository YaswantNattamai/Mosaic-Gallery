import { Platform, ScrollView } from "react-native";

import { useWide } from "../../components/Cards";
import { OfflineCardGrid, OfflineRowsSection } from "../../components/OfflineList";
import { MenuButton } from "../../components/NavMenu";
import { Screen, TopBar, Wrap } from "../../components/ui";
import { space } from "../../theme/tokens";

/** "Offline albums" (sidebar / phone menu): albums kept on this phone or in this browser, never uploaded. */
export default function OfflineAlbums() {
  const wide = useWide();
  return (
    <Screen>
      <Wrap wide={wide}>
        <TopBar
          title="Offline albums"
          subtitle={Platform.OS === "web" ? "Kept in this browser · never uploaded" : "Kept on this phone"}
          left={<MenuButton />}
        />
      </Wrap>
      <ScrollView contentContainerStyle={{ paddingBottom: 48 }}>
        <Wrap wide={wide} style={{ paddingTop: space.md }}>
          {wide ? <OfflineCardGrid /> : <OfflineRowsSection label={Platform.OS === "web" ? "In this browser" : "On this phone"} />}
        </Wrap>
      </ScrollView>
    </Screen>
  );
}
