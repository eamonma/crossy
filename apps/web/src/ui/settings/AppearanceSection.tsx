// Appearance (design/settings/UX.md, "Appearance"). Three rows: the mode, System, Light or Dark,
// where System keeps tracking the device's light or dark setting live (themeModel.ts); then
// Colours by day and Colours by night, one look for each mode, chosen apart, the row that applies
// first. The account menu's quick toggle stays and writes an explicit Light or Dark; it never
// touches the colours.
//
// Crosstopher stands at the foot of the rows. Five taps, each within two seconds of the last
// (crosstopherUnlock.ts), unlock the hidden looks for this browser: he grows more uneasy with each
// tap and looks away on the fifth, and the looks arrive in both rows. While they are out he keeps
// looking away. A long press (or the context
// menu) on a hidden look offers to hide them again. Reduce Motion: the rows change at once and
// his face changes without easing. He takes the stage, so the shell's mark steps aside.
import { useEffect, useRef, useState } from "react";
import type { MouseEvent as ReactMouseEvent, PointerEvent } from "react";
import { Copy } from "@crossy/copy/web";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { LazyCrosstopher } from "../../crosstopher/LazyCrosstopher";
import { useTakeStage } from "../arrivals/onStage";
import { HIDDEN_PALETTES, PALETTES, palettesFor } from "../themeModel";
import {
  useTheme,
  type Palette,
  type Theme,
  type ThemePreference,
} from "../useTheme";
import {
  NO_TAPS,
  UNLOCK_TAPS,
  UNLOCK_WINDOW_MS,
  expressionAfter,
  restingFace,
  tapCrosstopher,
  type Taps,
} from "./crosstopherUnlock";
import { Section, Segmented, SettingRow } from "./layout";

const COPY = Copy.settings.appearance;
const LONG_PRESS_MS = 500;

const isHidden = (value: string | null | undefined): boolean =>
  HIDDEN_PALETTES.some((p) => p === value);

export function AppearanceSection({
  now = Date.now,
}: {
  /** The clock the unlock reads, in ms. Injected in tests. */
  now?: () => number;
}) {
  const { preference, setPreference, palettes, setPalette, setUnlocked } =
    useTheme();
  // One Crosstopher per screen: while he stands here the shell's mark steps aside.
  useTakeStage();
  const [taps, setTaps] = useState<Taps>(NO_TAPS);
  const [offerHide, setOfferHide] = useState(false);
  // True once the hidden looks arrive on this visit, so only that arrival animates.
  const [arrived, setArrived] = useState(false);

  // After a pause he settles back to watching; the count itself resets by the rule, not this.
  useEffect(() => {
    if (taps.count === 0) return;
    const id = window.setTimeout(() => setTaps(NO_TAPS), UNLOCK_WINDOW_MS);
    return () => window.clearTimeout(id);
  }, [taps]);

  function tap(): void {
    const next = tapCrosstopher(taps, now());
    setTaps(next);
    if (next.count === UNLOCK_TAPS && !palettes.unlocked) {
      setUnlocked(true);
      setArrived(true);
    }
  }

  const row = (mode: Theme) => (
    <PaletteRow
      key={mode}
      mode={mode}
      value={palettes[mode]}
      unlocked={palettes.unlocked}
      arrived={arrived && palettes.unlocked}
      onChange={(p) => setPalette(mode, p)}
      onOfferHide={() => setOfferHide(true)}
    />
  );
  const rows =
    preference === "dark"
      ? [row("dark"), row("light")]
      : [row("light"), row("dark")];

  return (
    <Section id="appearance" title={COPY.title} footer={COPY.footer}>
      <SettingRow
        label={COPY.mode}
        labelId="appearance-mode-label"
        control={
          <Segmented<ThemePreference>
            ariaLabelledBy="appearance-mode-label"
            value={preference}
            options={[
              { value: "system", label: COPY.system, title: COPY.systemTip },
              { value: "light", label: COPY.light },
              { value: "dark", label: COPY.dark },
            ]}
            onChange={setPreference}
          />
        }
      />
      {rows}
      <div className="flex justify-end pb-2">
        <button
          type="button"
          aria-label={COPY.crosstopher}
          onClick={tap}
          className="size-16 rounded-4 outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
        >
          <LazyCrosstopher
            set="tile"
            expression={
              taps.count === 0
                ? restingFace(palettes.unlocked)
                : expressionAfter(taps.count)
            }
            className="size-full"
          />
        </button>
      </div>
      <Dialog open={offerHide} onOpenChange={setOfferHide}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{COPY.hideHidden.title}</DialogTitle>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="secondary"
              size="lg"
              onClick={() => setOfferHide(false)}
            >
              {COPY.hideHidden.cancel}
            </Button>
            <Button
              variant="inverse"
              size="lg"
              onClick={() => {
                setUnlocked(false);
                setOfferHide(false);
              }}
            >
              {COPY.hideHidden.confirm}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Section>
  );
}

/** One mode's Colours row. It lists the looks that offer the mode, the hidden ones once
 *  unlocked, and the look in use even when it is hidden, so a choice always shows. */
function PaletteRow({
  mode,
  value,
  unlocked,
  arrived,
  onChange,
  onOfferHide,
}: {
  mode: Theme;
  value: Palette;
  unlocked: boolean;
  /** The hidden looks just arrived: the row enters once (never under Reduce Motion). */
  arrived: boolean;
  onChange: (p: Palette) => void;
  onOfferHide: () => void;
}) {
  const listed = palettesFor(mode, unlocked);
  const shown = PALETTES.filter((p) => listed.includes(p) || p === value);
  const labelId = `appearance-${mode === "dark" ? "night" : "day"}-label`;
  const press = useRef<number | null>(null);
  const held = useRef(false);

  const pressed = (target: EventTarget): string | null =>
    (target as HTMLElement)
      .closest?.("[data-value]")
      ?.getAttribute("data-value") ?? null;

  function cancel(): void {
    if (press.current !== null) window.clearTimeout(press.current);
    press.current = null;
  }

  return (
    <SettingRow
      label={mode === "dark" ? COPY.night : COPY.day}
      labelId={labelId}
      control={
        // The long press lives on the wrapper so the system Segmented stays as it is.
        <span
          className={arrived ? "block motion-safe:animate-enter" : "block"}
          key={arrived ? "arrived" : "still"}
          onPointerDown={(e: PointerEvent) => {
            held.current = false;
            if (!isHidden(pressed(e.target))) return;
            cancel();
            press.current = window.setTimeout(() => {
              held.current = true;
              onOfferHide();
            }, LONG_PRESS_MS);
          }}
          onPointerUp={cancel}
          onPointerLeave={cancel}
          onPointerCancel={cancel}
          onClickCapture={(e: ReactMouseEvent) => {
            // A press held into the offer is not also a choice.
            if (!held.current) return;
            held.current = false;
            e.stopPropagation();
          }}
          onContextMenu={(e: ReactMouseEvent) => {
            if (!isHidden(pressed(e.target))) return;
            e.preventDefault();
            cancel();
            onOfferHide();
          }}
        >
          <Segmented<Palette>
            ariaLabelledBy={labelId}
            value={value}
            options={shown.map((p) => ({ value: p, label: COPY[p] }))}
            onChange={onChange}
            wrap
          />
        </span>
      }
    />
  );
}
