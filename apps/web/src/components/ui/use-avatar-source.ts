import { useEffect, useState, useSyncExternalStore } from "react";
import { loadAvatar } from "@/net/avatarImage";
import {
  hasAvatarLoadFailed,
  recordAvatarLoadFailure,
  subscribeAvatarLoadFailures,
} from "./avatar-load-failures";

export function useAvatarSource(src: string | null | undefined): string | null {
  const getSnapshot = () => !!src && hasAvatarLoadFailed(src);
  const failed = useSyncExternalStore(
    subscribeAvatarLoadFailures,
    getSnapshot,
    getSnapshot,
  );
  const direct = !!src && /^(data|blob):/i.test(src);
  const [resolved, setResolved] = useState<{ src: string; url: string } | null>(
    null,
  );
  if (resolved !== null && resolved.src !== src) setResolved(null);

  useEffect(() => {
    if (!src || failed || direct) return;
    let active = true;
    let objectUrl: string | undefined;
    void loadAvatar(src).then((result) => {
      if (result === null) {
        recordAvatarLoadFailure(src);
      } else if (active) {
        if (typeof result === "string") {
          setResolved({ src, url: result });
        } else {
          objectUrl = URL.createObjectURL(result);
          setResolved({ src, url: objectUrl });
        }
      }
    });
    return () => {
      active = false;
      if (objectUrl !== undefined) URL.revokeObjectURL(objectUrl);
    };
  }, [src, failed, direct]);

  if (!src || failed) return null;
  if (direct) return src;
  return resolved?.src === src ? resolved.url : null;
}
