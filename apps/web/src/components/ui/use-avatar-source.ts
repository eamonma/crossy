import { useEffect, useState, useSyncExternalStore } from "react";
import { loadAvatar } from "@/net/avatarImage";
import {
  hasAvatarLoadFailed,
  recordAvatarLoadFailure,
  subscribeAvatarLoadFailures,
} from "./avatar-load-failures";

// Session-lifetime memory of every avatar that loaded: src to the url an <img> or <image> can
// show (an object url over the fetched bytes, or the src itself for a host that blocks fetch).
// A teammate's photo on the board remounts each time their cursor moves to another square, up to
// ten times a second; without this every move refetched the bytes, minted a fresh object url, and
// showed the initial until the fetch landed. One entry per person, never revoked.
const resolvedSources = new Map<string, string>();

export function useAvatarSource(src: string | null | undefined): string | null {
  const getSnapshot = () => !!src && hasAvatarLoadFailed(src);
  const failed = useSyncExternalStore(
    subscribeAvatarLoadFailures,
    getSnapshot,
    getSnapshot,
  );
  const direct = !!src && /^(data|blob):/i.test(src);
  const cached = src ? resolvedSources.get(src) : undefined;
  // Bumped when a load lands, so the render after it reads the cache.
  const [, setLoaded] = useState(0);

  useEffect(() => {
    if (!src || failed || direct || resolvedSources.has(src)) return;
    let active = true;
    void loadAvatar(src).then((result) => {
      if (result === null) {
        recordAvatarLoadFailure(src);
        return;
      }
      if (!resolvedSources.has(src)) {
        resolvedSources.set(
          src,
          typeof result === "string" ? result : URL.createObjectURL(result),
        );
      }
      if (active) setLoaded((n) => n + 1);
    });
    return () => {
      active = false;
    };
  }, [src, failed, direct]);

  if (!src || failed) return null;
  if (direct) return src;
  return cached ?? null;
}
