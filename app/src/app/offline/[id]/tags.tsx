import { useQueryClient } from "@tanstack/react-query";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { ScrollView } from "react-native";

import { TagManager } from "../../../components/TagManager";
import { IconButton, Screen, TopBar, Wrap } from "../../../components/ui";
import { offline } from "../../../lib/offlineAlbums";
import type { OfflineAlbum } from "../../../lib/offlineTypes";
import { space } from "../../../theme/tokens";

/** Manage an offline album's tags. */
export default function OfflineTags() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const qc = useQueryClient();
  const [album, setAlbum] = useState<OfflineAlbum | null>(null);
  const [version, setVersion] = useState(0);
  useEffect(() => { offline.get(id).then(setAlbum); }, [id, version]);
  const changed = () => { setVersion((v) => v + 1); qc.invalidateQueries({ queryKey: ["offline"] }); };

  const counts = new Map<string, number>();
  for (const p of album?.photos ?? []) for (const t of p.tags) counts.set(t, (counts.get(t) ?? 0) + 1);
  const tags = [...counts.entries()].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  const back = () => (router.canGoBack() ? router.back() : router.replace({ pathname: "/offline/[id]", params: { id } }));

  return (
    <Screen>
      <Wrap><TopBar title="Tags" subtitle={album?.name} left={<IconButton icon="arrow-back" label="Back" onPress={back} />} /></Wrap>
      <ScrollView keyboardShouldPersistTaps="handled">
        <Wrap style={{ maxWidth: 640, paddingTop: space.sm, paddingBottom: 48 }}>
          <TagManager
            tags={tags}
            loading={!album}
            onOpen={(tag) => router.dismissTo({ pathname: "/offline/[id]", params: { id, tag } })}
            onMerge={async (source, target) => { await offline.mergeTag(id, source, target); changed(); }}
            onRemove={async (tag) => { await offline.removeTag(id, tag); changed(); }}
          />
        </Wrap>
      </ScrollView>
    </Screen>
  );
}
