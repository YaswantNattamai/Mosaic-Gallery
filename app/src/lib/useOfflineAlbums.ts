import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";

import { offline } from "./offlineAlbums";

/** Offline albums with up to 3 preview photo URLs each. */
export function useOfflineAlbums() {
  const list = useQuery({ queryKey: ["offline"], queryFn: () => offline.list() });
  const [previews, setPreviews] = useState<Record<string, string[]>>({});

  useEffect(() => {
    const made: Record<string, string>[] = [];
    let cancelled = false;
    (async () => {
      const next: Record<string, string[]> = {};
      for (const a of list.data ?? []) {
        const urls = await offline.photoUrls(a.id, a.previewPhotoIds);
        made.push(urls);
        next[a.id] = a.previewPhotoIds.map((pid) => urls[pid]).filter((u): u is string => !!u);
      }
      if (!cancelled) setPreviews(next);
    })();
    return () => { cancelled = true; made.forEach((u) => offline.release(u)); };
  }, [list.data]);

  return { items: list.data ?? [], loaded: list.isSuccess, previews };
}
