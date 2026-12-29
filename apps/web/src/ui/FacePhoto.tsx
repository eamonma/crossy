// A person's picture laid over their initial, for a face that is not the Avatar's round one: the TV's
// faces and the callers' squares. The initial stays under it, and shows while the picture loads, when
// there is none and when it fails (PROTOCOL.md section 4). It reads the Avatar's own cache, so a face
// that comes and goes never asks for its picture twice.
import type { CSSProperties } from "react";
import { recordAvatarLoadFailure } from "@/components/ui/avatar-load-failures";
import { useAvatarSource } from "@/components/ui/use-avatar-source";

export function FacePhoto({
  avatarUrl,
  className,
  style,
}: {
  avatarUrl: string | null;
  className?: string;
  style?: CSSProperties;
}) {
  const source = useAvatarSource(avatarUrl);
  if (source === null || avatarUrl === null) return null;
  return (
    <img
      src={source}
      alt=""
      className={className}
      style={style}
      onError={() => recordAvatarLoadFailure(avatarUrl)}
    />
  );
}
