// Sound (design/settings/UX.md, "Sound"): one switch, for the short piano piece that is heard when a puzzle is
// finished (finishSound/). Off until somebody turns it on. Turning it on plays the piece once, softly, so people
// know what they turned on, and that press is what a browser wants before it lets a page sound.
import { useEffect, useRef } from "react";
import { Copy } from "@crossy/copy/web";
import { Switch } from "@/components/ui/switch";
import { keepFinishSound, useFinishSoundOn } from "../../finishSound/choice";
import { playPiece, type Playing } from "../../finishSound/speaker";
import { Section, SettingRow } from "./layout";

const COPY = Copy.settings.sound;
/** A puzzle with no black square, whose tune is the same upside down. */
const PLAIN = { cols: 5, rows: 5, blocks: new Set<number>() };
const SOFTLY = 0.4;
/** The files come with this press, over whatever line there is. */
const WITHIN_MS = 8000;

export function SoundSection() {
  const on = useFinishSoundOn();
  const playing = useRef<Playing | null>(null);
  /** Counts the presses, so a piece that was still on its way knows it is no longer wanted. */
  const press = useRef(0);
  const quiet = (): void => {
    press.current += 1;
    playing.current?.stop();
    playing.current = null;
  };
  useEffect(() => quiet, []);

  const change = (next: boolean): void => {
    quiet();
    keepFinishSound(next);
    if (!next) return;
    const mine = press.current;
    void playPiece(PLAIN, { loud: SOFTLY, within: WITHIN_MS }).then((piece) => {
      if (press.current === mine) playing.current = piece;
      else piece?.stop();
    });
  };

  return (
    <Section id="sound" title={COPY.title} footer={COPY.footer}>
      <SettingRow
        label={COPY.finish.title}
        labelId="sound-finish-label"
        description={
          <span id="sound-finish-explanation">
            {on ? COPY.finish.on : COPY.finish.off}
          </span>
        }
        control={
          <Switch
            aria-labelledby="sound-finish-label"
            aria-describedby="sound-finish-explanation"
            checked={on}
            onCheckedChange={change}
          />
        }
      />
    </Section>
  );
}
