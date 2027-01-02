// What keeps a fault in the Look step to the Look step. Look draws more than any other, and the puzzle behind it is
// well, so the way to every other step stays, and Look is tried afresh the next time it is opened.
//
// This stays where it is while Look comes and goes: a fault as Look goes is given to what is still there.
import { Component } from "react";
import type { ReactNode } from "react";
import { NotLoaded } from "../later";

interface Props {
  readonly open: boolean;
  /** A phone's row of tabs, which Look has in it, and which are the way out of it. */
  readonly tabs?: ReactNode;
  readonly children: ReactNode;
}
interface State {
  readonly down: boolean;
}

export class LookBoundary extends Component<Props, State> {
  override state: State = { down: false };

  static getDerivedStateFromError(): State {
    return { down: true };
  }
  static getDerivedStateFromProps({ open }: Props): State | null {
    return open ? null : { down: false };
  }

  override render(): ReactNode {
    const { open, tabs, children } = this.props;
    if (!open) return null;
    return (
      <div className="st-panel st-look">
        {!this.state.down ? (
          children
        ) : tabs === undefined ? (
          <NotLoaded />
        ) : (
          <div className="sl-step" data-stacked>
            {tabs}
            <NotLoaded />
          </div>
        )}
      </div>
    );
  }
}
