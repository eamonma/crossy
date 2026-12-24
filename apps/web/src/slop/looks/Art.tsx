// The one way art gets onto a page. It is hidden from a screen reader, it can hold nothing that takes a
// key or a press, and analytics never reads it, since it may hold what somebody typed. Anything that
// throws in it takes the look away and leaves the page.
import { Component } from "react";
import type { ReactNode } from "react";

class Fence extends Component<
  { readonly broke: () => void; readonly children: ReactNode },
  { readonly down: boolean }
> {
  override state = { down: false };
  static getDerivedStateFromError(): { down: boolean } {
    return { down: true };
  }
  override componentDidCatch(): void {
    this.props.broke();
  }
  override render(): ReactNode {
    return this.state.down ? null : this.props.children;
  }
}

export function Art({
  at,
  broke,
  children,
}: {
  /** Which place it fills. */
  at: string;
  broke: () => void;
  children: ReactNode;
}) {
  return (
    <div className="slop-art ph-no-capture" data-at={at} aria-hidden inert>
      <Fence broke={broke}>{children}</Fence>
    </div>
  );
}
