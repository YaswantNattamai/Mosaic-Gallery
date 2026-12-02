import { useQuery, useQueryClient } from "@tanstack/react-query";
import { router, useLocalSearchParams } from "expo-router";
import { ScrollView } from "react-native";

import { TagManager } from "../../../components/TagManager";
import { IconButton, Screen, TopBar, Wrap } from "../../../components/ui";
import { api } from "../../../lib/api";
import { useRequireAuth } from "../../../lib/auth";
import type { Album, TagCount } from "../../../lib/types";
import { space } from "../../../theme/tokens";

/** Manage an online album's tags (creator and admins; the server checks). */
export default function AlbumTags() {
  const { id } = useLocalSearchParams<{ id: string }>();
  useRequireAuth();
  const qc = useQueryClient();
  const album = useQuery({ queryKey: ["album", id], queryFn: () => api<Album>("GET", `/albums/${id}`) });
  const tags = useQuery({ queryKey: ["tags", id], queryFn: () => api<TagCount[]>("GET", `/albums/${id}/tags`, { query: { limit: 500 } }) });
  const changed = () => { for (const k of ["tags", "photos"]) qc.invalidateQueries({ queryKey: [k] }); };
  const back = () => (router.canGoBack() ? router.back() : router.replace({ pathname: "/album/[id]", params: { id } }));

  return (
    <Screen>
      <Wrap><TopBar title="Tags" subtitle={album.data?.name} left={<IconButton icon="arrow-back" label="Back" onPress={back} />} /></Wrap>
      <ScrollView keyboardShouldPersistTaps="handled">
        <Wrap style={{ maxWidth: 640, paddingTop: space.sm, paddingBottom: 48 }}>
          <TagManager
            tags={tags.data ?? []}
            loading={tags.isPending}
            onOpen={(tag) => router.dismissTo({ pathname: "/album/[id]", params: { id, tag } })}
            onMerge={async (source, target) => { await api("POST", `/albums/${id}/tags/merge`, { body: { source, target } }); changed(); }}
            onRemove={async (tag) => { await api("DELETE", `/albums/${id}/tags/${encodeURIComponent(tag)}`); changed(); }}
          />
        </Wrap>
      </ScrollView>
    </Screen>
  );
}
