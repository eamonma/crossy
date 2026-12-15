import { Copy } from "@crossy/copy/web";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { readSoundPref, SoundControl, writeSoundPref } from "./SoundControl";

function storage(): Pick<Storage, "getItem" | "setItem"> {
  const m = new Map<string, string>();
  return {
    getItem: (k) => m.get(k) ?? null,
    setItem: (k, v) => void m.set(k, v),
  };
}

describe("SoundControl", () => {
  it("says the state it is in, and is a real button a remote's OK presses", () => {
    const on = renderToStaticMarkup(<SoundControl on onToggle={() => {}} />);
    const off = renderToStaticMarkup(
      <SoundControl on={false} onToggle={() => {}} />,
    );
    expect(on).toContain(`>${Copy.party.sound.on}</button>`);
    expect(on).toContain('data-on="true"');
    expect(off).toContain(`>${Copy.party.sound.off}</button>`);
    expect(off).not.toContain("data-on");
    expect(on).toContain('type="button"');
  });

  it("remembers the choice; a TV that never chose starts with sound on", () => {
    const s = storage();
    expect(readSoundPref(s)).toBe(true);
    writeSoundPref(false, s);
    expect(readSoundPref(s)).toBe(false);
    writeSoundPref(true, s);
    expect(readSoundPref(s)).toBe(true);
  });

  it("a storage that refuses (private mode, a locked-down TV) is sound on, and never throws", () => {
    const refuses = {
      getItem: () => {
        throw new Error("denied");
      },
      setItem: () => {
        throw new Error("denied");
      },
    };
    expect(readSoundPref(refuses)).toBe(true);
    expect(() => writeSoundPref(false, refuses)).not.toThrow();
    expect(readSoundPref(undefined)).toBe(true);
  });
});
