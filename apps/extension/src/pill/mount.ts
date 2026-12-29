// The inline "Play in Crossy" pill (D22): an enhancement on top of the popup,
// which stays the invariant path. Top-level publisher pages only; where the puzzle
// sits in the site's own frame, the top page still shows the pill
// (cells-words/pill.ts). The AmuseLabs adapter runs inside an embedded player and
// never grows pill logic. The pill lives in an open shadow root on a body-appended host so page
// styles cannot bleed in and these cannot bleed out; the styles are inlined here
// because ui.css must never be injected into the page. Every outcome renders ON
// the pill, never as page-level UI. Decisions live in logic.ts; this file is the
// thin DOM layer.

import * as Copy from "@crossy/copy/extension";
import { warnDiagnostic } from "../diagnostic";
import type { ExtractResponse } from "../messaging";
import { DARK_TOKENS, LIGHT_TOKENS } from "../tokens.generated";
import {
  IDLE_VIEW,
  isClickable,
  OPENING_VIEW,
  pillViewForReply,
  REMOUNT_DEBOUNCE_MS,
  REMOUNT_WINDOW_MS,
  shouldMountPill,
  shouldRemount,
} from "./logic";
import type { PillView } from "./logic";
import { PLAY_REQUEST } from "./messages";
import type { PlayReply, PlayRequest } from "./messages";
import { loadPillDisabled, setPillDisabled } from "./toggle";
import type { PillSite } from "./toggle";

/** After a success the new tab takes over; return to idle quietly for a comeback. */
const IDLE_RETURN_MS = 4000;

// High enough to clear ordinary page chrome, deliberately short of the 2^31 - 1
// arms race: a page that wants to cover the pill wins, and that is fine.
const HOST_Z_INDEX = 999999;

// The web's tokens, inlined: the shadow root cannot see the page's or the popup's custom
// properties, by design.
export const PILL_STYLES = `
  .pill {
    ${LIGHT_TOKENS}
    display: flex;
    align-items: center;
    gap: var(--spacing-1);
    max-width: 320px;
    padding: var(--spacing-2) var(--spacing-2) var(--spacing-2) var(--spacing-3);
    background: var(--color-panel);
    color: var(--color-text);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-pill);
    box-shadow: var(--shadow-md);
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Helvetica,
      Arial, sans-serif;
    font-size: var(--text-ui);
    line-height: var(--text-ui--line-height);
    -webkit-font-smoothing: antialiased;
    opacity: 0;
    transform: translateY(6px);
    transition:
      opacity var(--duration-base) var(--ease-out),
      transform var(--duration-base) var(--ease-out),
      box-shadow var(--duration-base) var(--ease-out);
  }
  .pill.in {
    opacity: 1;
    transform: none;
  }
  .pill:hover {
    box-shadow: var(--shadow-lg);
  }
  @media (prefers-reduced-motion: reduce) {
    .pill {
      transition: none;
    }
  }
  .night {
    display: none;
  }
  @media (prefers-color-scheme: dark) {
    .pill {
      ${DARK_TOKENS}
    }
    .day {
      display: none;
    }
    .night {
      display: inline;
    }
  }
  button {
    appearance: none;
    margin: 0;
    border: 0;
    padding: 0;
    background: none;
    color: inherit;
    font: inherit;
    border-radius: var(--radius-pill);
    cursor: pointer;
  }
  button:focus-visible {
    outline: 2px solid var(--color-focus-ring);
    outline-offset: 2px;
  }
  .play {
    display: flex;
    align-items: center;
    gap: var(--spacing-2);
    font-weight: var(--font-weight-medium);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .play:disabled {
    cursor: default;
    color: var(--color-text-muted);
  }
  .play:hover:not(:disabled) {
    color: var(--color-text-accent);
  }
  .play .mark {
    flex: none;
    display: block;
    width: 16px;
    height: 16px;
  }
  .pill.error .play,
  .pill.error .play:disabled {
    color: var(--color-danger-text);
  }
  .hide {
    flex: none;
    width: 24px;
    height: 24px;
    color: var(--color-text-muted);
    font-size: var(--text-body);
    line-height: 1;
  }
  .hide:hover {
    background: var(--color-fill-quiet);
    color: var(--color-text);
  }
  /* Touch devices (iOS Safari, the reason the pill ships to phones): scale the whole
     pill up. A bigger label and mark for legibility at arm's length, and each button
     takes the full finger target. Desktop keeps the compact cursor-scale pill above. */
  @media (pointer: coarse) {
    .pill {
      max-width: 360px;
      padding: 6px 6px 6px var(--spacing-4);
      font-size: var(--text-body);
    }
    .play {
      min-height: var(--grid-touch-target);
      padding-right: var(--spacing-2);
      gap: var(--spacing-3);
    }
    .play .mark {
      width: 20px;
      height: 20px;
    }
    .hide {
      display: flex;
      align-items: center;
      justify-content: center;
      width: var(--grid-touch-target);
      height: var(--grid-touch-target);
      font-size: var(--text-lead);
    }
  }
`;

// The asleep mark (docs/design/logo), at 16, the smallest it holds. Night adds the moonlight.
// generate.py fails if its numbers or fills drift.
const MARK_SVG = `<svg class="mark" viewBox="0 0 32 32" aria-hidden="true"><rect x="13.7" y="6.5" width="18" height="18" rx="3.06" transform="rotate(4 22.7 15.5)" fill="#D9A43A"/><rect class="day" x="0.6" y="5.4" width="23.2" height="23.2" rx="3.944" transform="rotate(-5 12.2 17)" fill="#17161A"/><g class="night"><rect x="0.4747" y="4.2468" width="23.2" height="23.2" rx="3.944" transform="rotate(-6.2 12.0747 15.8468)" fill="#EDEAE2"/><rect x="0.6" y="5.4" width="23.2" height="23.2" rx="3.944" transform="rotate(-5 12.2 17)" fill="#0C0B10"/></g></svg>`;

/** For a page that can change its puzzle in place, so one pill never outlives its puzzle. */
export interface PillLife {
  /** Aborted when the page moves to another puzzle: the pill goes, or never mounts. */
  readonly signal: AbortSignal;
  /** The puzzle to send, asked for on each play click; null when it is gone, and so is the
   *  pill. Rejects when it could not be asked for, which the solver can retry. */
  readonly current: () => Promise<ExtractResponse | null>;
}

/**
 * An adapter's entry point, once its page has a puzzle to read (document_idle for
 * most): mount only after the page's own extraction succeeds and only where the
 * solver has not hidden the pill (logic.ts). The extraction is captured once and
 * rides the play click.
 */
export async function maybeMountPill(
  site: PillSite,
  extract: () => Promise<ExtractResponse>,
  life?: PillLife,
): Promise<void> {
  const disabled = await loadPillDisabled();
  if (disabled[site] === true || life?.signal.aborted) return;
  const extraction = await extract();
  if (!shouldMountPill(site, extraction, disabled)) return;
  if (!document.body || life?.signal.aborted) return;
  mountPill(site, extraction, life);
}

function mountPill(
  site: PillSite,
  extraction: ExtractResponse & { ok: true },
  life?: PillLife,
): void {
  const host = document.createElement("div");
  // Inline host styles, not :host rules: page stylesheets outrank :host, and the
  // corner placement has to survive whatever the page declares.
  host.setAttribute(
    "style",
    `position: fixed; right: 16px; bottom: 16px; z-index: ${HOST_Z_INDEX}; margin: 0; padding: 0;`,
  );
  const root = host.attachShadow({ mode: "open" });
  // Static markup only, with no words: every string lands via textContent, title or
  // setAttribute, from the catalog.
  root.innerHTML = `<style>${PILL_STYLES}</style><div class="pill"><button class="play" type="button">${MARK_SVG}<span class="label"></span></button><button class="hide" type="button">&#215;</button></div>`;
  const pill = root.querySelector(".pill") as HTMLDivElement;
  const play = root.querySelector(".play") as HTMLButtonElement;
  const label = root.querySelector(".label") as HTMLSpanElement;
  const hide = root.querySelector(".hide") as HTMLButtonElement;
  hide.title = Copy.pill.hide;
  hide.setAttribute("aria-label", Copy.pill.hide);

  let inFlight = false;

  const render = (view: PillView): void => {
    label.textContent = view.label;
    pill.classList.toggle("error", view.kind === "rejected");
    play.disabled = inFlight || !isClickable(view);
    if (view.kind === "rejected") play.title = view.title;
    else play.removeAttribute("title");
  };

  play.addEventListener("click", () => {
    if (inFlight) return;
    inFlight = true;
    render(OPENING_VIEW);
    void (async () => {
      let reply: PlayReply;
      try {
        const puzzle = life === undefined ? extraction : await life.current();
        if (puzzle?.ok !== true || life?.signal.aborted) {
          unmount();
          return;
        }
        reply = (await chrome.runtime.sendMessage({
          type: PLAY_REQUEST,
          format: puzzle.format,
          document: puzzle.document,
        } satisfies PlayRequest)) as PlayReply;
      } catch {
        // The worker was unreachable; same face as any transient failure.
        reply = { ok: false, reason: "network" };
      }
      inFlight = false;
      if (!reply.ok) {
        warnDiagnostic("pill", {
          reason: reply.reason,
          code: reply.reason === "rejected" ? reply.code : null,
        });
      }
      render(pillViewForReply(reply));
      if (reply.ok) {
        setTimeout(() => {
          if (!inFlight) render(IDLE_VIEW);
        }, IDLE_RETURN_MS);
      }
    })();
  });

  // Re-mount on SPA re-renders: watch for the host leaving the DOM, debounce the
  // re-append, and give up quietly once the page has torn it down too often
  // (shouldRemount). The isConnected check leads because this callback fires for
  // every page mutation and must stay cheap.
  let removals: number[] = [];
  let remountTimer: ReturnType<typeof setTimeout> | null = null;
  const observer = new MutationObserver(() => {
    if (host.isConnected || remountTimer !== null) return;
    remountTimer = setTimeout(() => {
      remountTimer = null;
      if (host.isConnected) return;
      const now = Date.now();
      removals = removals.filter((t) => now - t < REMOUNT_WINDOW_MS);
      removals.push(now);
      if (!shouldRemount(removals, now)) {
        observer.disconnect();
        return;
      }
      document.body.appendChild(host);
    }, REMOUNT_DEBOUNCE_MS);
  });
  const stopObserving = (): void => {
    observer.disconnect();
    if (remountTimer !== null) {
      clearTimeout(remountTimer);
      remountTimer = null;
    }
  };

  const unmount = (): void => {
    stopObserving();
    host.remove();
  };

  hide.addEventListener("click", () => {
    unmount();
    void setPillDisabled(site, true);
  });
  life?.signal.addEventListener("abort", unmount);

  render(IDLE_VIEW);
  document.body.appendChild(host);
  observer.observe(document.documentElement, {
    childList: true,
    subtree: true,
  });
  // Two frames so the initial state paints before the entrance transition runs.
  requestAnimationFrame(() => {
    requestAnimationFrame(() => pill.classList.add("in"));
  });
}
