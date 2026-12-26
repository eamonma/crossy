// What stands between a page that broke and a blank one. The Studio and Slop load when they are opened,
// and a deploy takes the last one's files away (nginx answers 404), so a tab from before it finds nothing
// there. That page is loaded again, once, which brings the new files. When that does not help, or the page
// broke in some other way, it says so with a way to try again and a way home.
//
// Nobody offline is loaded again: they would be left with the browser's own page, and lose this one.
import { Component } from "react";
import type { ReactNode } from "react";
import { Copy } from "@crossy/copy/web";
import { LostPlinth } from "./arrivals/LostPlinth";
import { lostKind } from "./arrivals/arrivals";

/** Chrome, Firefox and Safari in turn, then Vite of a page's styles. */
const GONE =
  /fetch dynamically imported module|loading dynamically imported module|Importing a module script failed|Unable to preload CSS/i;

const LOADED_AGAIN = "crossy.loadedAgain";
/** Twice in this long is not a deploy. */
const APART_MS = 60_000;

/** Whether this page may load itself again, which it then has. */
function mayLoadAgain(): boolean {
  try {
    const last = Number(window.sessionStorage.getItem(LOADED_AGAIN) ?? 0);
    if (Date.now() - last < APART_MS) return false;
    window.sessionStorage.setItem(LOADED_AGAIN, String(Date.now()));
    return true;
  } catch {
    // With nowhere to remember it by, it could go round for ever.
    return false;
  }
}

/** Whether our server answers. */
async function reached(): Promise<boolean> {
  try {
    return (await globalThis.fetch("/config.json", { cache: "no-store" })).ok;
  } catch {
    return false;
  }
}

interface Props {
  readonly children: ReactNode;
  readonly reload?: () => void;
}
interface State {
  /** `gone`: a piece of the page is not there, and what to do about it is being found out. */
  readonly at: "fine" | "gone" | "failed";
  readonly offline: boolean;
}

export class PageBoundary extends Component<Props, State> {
  override state: State = { at: "fine", offline: false };

  static getDerivedStateFromError(error: unknown): Partial<State> {
    return { at: GONE.test(String(error)) ? "gone" : "failed" };
  }

  override componentDidCatch(error: unknown): void {
    if (GONE.test(String(error))) void this.loadAgain(mayLoadAgain);
  }

  private readonly loadAgain = async (may: () => boolean): Promise<void> => {
    const answers = await reached();
    if (answers && may())
      return (this.props.reload ?? (() => window.location.reload()))();
    this.setState({ at: "failed", offline: !answers });
  };

  override render(): ReactNode {
    const { at, offline } = this.state;
    if (at === "fine") return this.props.children;
    if (at === "gone") return null;
    const home = (): void => window.location.assign("/");
    return (
      <LostPlinth
        kind={lostKind({ retryable: true, offline })}
        title={Copy.common.page.loadFailed}
        body={offline ? Copy.common.errors.network : undefined}
        retry={{
          label: Copy.join.failed.retry,
          onClick: () => void this.loadAgain(() => true),
        }}
        back={{ label: Copy.join.failed.back, onClick: home }}
        page={{ onHome: home }}
      />
    );
  }
}
