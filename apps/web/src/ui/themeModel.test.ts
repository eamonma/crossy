// The tri-state theme (design/settings/UX.md, "Appearance"): System is a stored value that keeps
// tracking prefers-color-scheme live; Light and Dark are explicit. Stored light/dark values from
// the old binary toggle migrate unchanged, and the account menu's quick toggle writes an explicit
// value. Pure: storage and the media query are injected fakes, so this runs under node.
import { describe, expect, it } from "vitest";
import {
  DAY_PALETTE_KEY,
  HIDDEN_PALETTES,
  NIGHT_PALETTE_KEY,
  PALETTE_KEY,
  PALETTE_MODES,
  THEME_KEY,
  UNLOCKED_KEY,
  createPaletteModel,
  createThemeModel,
  palettesFor,
  parsePalette,
  parseThemePreference,
  resolveTheme,
  type ColorSchemeQuery,
  type ThemeStorage,
} from "./themeModel";

function memoryStorage(initial: string | null = null): ThemeStorage & {
  value: string | null;
} {
  const store = {
    value: initial,
    get: () => store.value,
    set: (v: string) => {
      store.value = v;
    },
  };
  return store;
}

function fakeQuery(dark: boolean): ColorSchemeQuery & {
  flip: (dark: boolean) => void;
  listeners: number;
} {
  const cbs = new Set<(dark: boolean) => void>();
  const query = {
    matches: dark,
    listeners: 0,
    subscribe(cb: (dark: boolean) => void) {
      cbs.add(cb);
      query.listeners = cbs.size;
      return () => {
        cbs.delete(cb);
        query.listeners = cbs.size;
      };
    },
    flip(next: boolean) {
      query.matches = next;
      for (const cb of cbs) cb(next);
    },
  };
  return query;
}

describe("parseThemePreference: the stored value", () => {
  it("migrates the old binary values unchanged", () => {
    expect(parseThemePreference("light")).toBe("light");
    expect(parseThemePreference("dark")).toBe("dark");
  });

  it("reads the new third value", () => {
    expect(parseThemePreference("system")).toBe("system");
  });

  it("treats nothing stored, or anything unknown, as System", () => {
    expect(parseThemePreference(null)).toBe("system");
    expect(parseThemePreference("")).toBe("system");
    expect(parseThemePreference("Dark")).toBe("system");
    expect(parseThemePreference("sepia")).toBe("system");
  });
});

describe("resolveTheme: what the page paints", () => {
  it("System follows the device", () => {
    expect(resolveTheme("system", true)).toBe("dark");
    expect(resolveTheme("system", false)).toBe("light");
  });

  it("an explicit choice ignores the device", () => {
    expect(resolveTheme("light", true)).toBe("light");
    expect(resolveTheme("dark", false)).toBe("dark");
  });
});

describe("createThemeModel: System keeps tracking the device", () => {
  it("starts from the stored preference", () => {
    const model = createThemeModel(memoryStorage("dark"), fakeQuery(false));
    expect(model.getSnapshot()).toEqual({ preference: "dark", theme: "dark" });
  });

  it("with nothing stored, starts on System and paints the device's scheme", () => {
    const model = createThemeModel(memoryStorage(), fakeQuery(true));
    expect(model.getSnapshot()).toEqual({
      preference: "system",
      theme: "dark",
    });
  });

  it("on System, a device change repaints live and notifies", () => {
    const query = fakeQuery(false);
    const model = createThemeModel(memoryStorage("system"), query);
    let calls = 0;
    const off = model.subscribe(() => {
      calls += 1;
    });
    query.flip(true);
    expect(model.getSnapshot().theme).toBe("dark");
    query.flip(false);
    expect(model.getSnapshot().theme).toBe("light");
    expect(calls).toBe(2);
    off();
    expect(query.listeners).toBe(0);
  });

  it("on an explicit choice, a device change paints nothing", () => {
    const query = fakeQuery(false);
    const model = createThemeModel(memoryStorage("light"), query);
    model.subscribe(() => {});
    query.flip(true);
    expect(model.getSnapshot()).toEqual({
      preference: "light",
      theme: "light",
    });
  });

  it("choosing System stores it and picks up the device scheme at once", () => {
    const storage = memoryStorage("light");
    const model = createThemeModel(storage, fakeQuery(true));
    model.setPreference("system");
    expect(storage.value).toBe("system");
    expect(model.getSnapshot()).toEqual({
      preference: "system",
      theme: "dark",
    });
  });

  it("keeps the snapshot identity stable until something changes", () => {
    const model = createThemeModel(memoryStorage(), fakeQuery(false));
    expect(model.getSnapshot()).toBe(model.getSnapshot());
  });
});

describe("createThemeModel: the account menu's quick toggle writes an explicit value", () => {
  it("from System on a dark device, toggles to an explicit Light", () => {
    const storage = memoryStorage("system");
    const model = createThemeModel(storage, fakeQuery(true));
    model.toggle();
    expect(storage.value).toBe("light");
    expect(model.getSnapshot()).toEqual({
      preference: "light",
      theme: "light",
    });
  });

  it("from Light, toggles to an explicit Dark, and back", () => {
    const storage = memoryStorage("light");
    const model = createThemeModel(storage, fakeQuery(false));
    model.toggle();
    expect(storage.value).toBe("dark");
    model.toggle();
    expect(storage.value).toBe("light");
  });

  it("after a toggle, a device change no longer repaints", () => {
    const query = fakeQuery(false);
    const model = createThemeModel(memoryStorage(), query);
    model.subscribe(() => {});
    model.toggle();
    query.flip(false);
    expect(model.getSnapshot().theme).toBe("dark");
  });

  it("blocked storage keeps the in-memory choice", () => {
    const model = createThemeModel(
      {
        get: () => {
          throw new Error("blocked");
        },
        set: () => {
          throw new Error("blocked");
        },
      },
      fakeQuery(false),
    );
    expect(model.getSnapshot().preference).toBe("system");
    model.setPreference("dark");
    expect(model.getSnapshot().theme).toBe("dark");
  });
});

// The palette is a second axis beside light and dark, chosen apart for each mode: the day palette
// paints light, the night palette dark (design/settings/UX.md, "Appearance"). Each is stored in
// its own key, so the mode's System, Light and Dark keep their meaning. A palette that offers one
// mode only (OLED, night) never applies to the other. A choice stored before the split (one key)
// reads as both. Hidden palettes are listed only once the device has unlocked them.
describe("parsePalette: a stored palette for one mode", () => {
  it("reads a palette that offers the mode", () => {
    expect(parsePalette("pink", "light")).toBe("pink");
    expect(parsePalette("pink", "dark")).toBe("pink");
    expect(parsePalette("oled", "dark")).toBe("oled");
    expect(parsePalette("straw", "light")).toBe("straw");
  });

  it("reads a night-only palette by day as Studio", () => {
    expect(parsePalette("oled", "light")).toBe("studio");
  });

  it("treats nothing stored, studio, or anything unknown as Studio, the default look", () => {
    for (const mode of ["light", "dark"] as const) {
      expect(parsePalette(null, mode)).toBe("studio");
      expect(parsePalette("studio", mode)).toBe("studio");
      expect(parsePalette("Pink", mode)).toBe("studio");
      expect(parsePalette("dark", mode)).toBe("studio");
    }
  });
});

describe("palettesFor: what each picker lists", () => {
  it("lists every palette that offers the mode, Studio first, hidden ones only once unlocked", () => {
    expect(palettesFor("light", false)).toEqual([
      "studio",
      "pink",
      "library",
      "blueprint",
    ]);
    expect(palettesFor("dark", false)).toEqual([
      "studio",
      "pink",
      "library",
      "blueprint",
      "oled",
      "dusk",
    ]);
    expect(palettesFor("light", true)).toEqual([
      "studio",
      "pink",
      "library",
      "blueprint",
      "straw",
      "umber",
    ]);
    expect(palettesFor("dark", true)).toEqual([
      "studio",
      "pink",
      "library",
      "blueprint",
      "straw",
      "umber",
      "oled",
      "dusk",
    ]);
  });

  it("hides straw and umber until unlocked, and OLED and Dusk offer only the night", () => {
    expect([...HIDDEN_PALETTES]).toEqual(["straw", "umber"]);
    expect(PALETTE_MODES.oled).toEqual(["dark"]);
    expect(PALETTE_MODES.dusk).toEqual(["dark"]);
    expect(PALETTE_MODES.studio).toEqual(["light", "dark"]);
  });
});

function paletteStorage(
  initial: Partial<
    Record<"day" | "night" | "legacy" | "unlocked", string>
  > = {},
) {
  const day = memoryStorage(initial.day ?? null);
  const night = memoryStorage(initial.night ?? null);
  const legacy = memoryStorage(initial.legacy ?? null);
  const unlocked = memoryStorage(initial.unlocked ?? null);
  return { day, night, legacy, unlocked };
}

describe("createPaletteModel: a day palette and a night palette, chosen apart", () => {
  it("starts from Studio for both, locked, on an untouched browser", () => {
    expect(createPaletteModel(paletteStorage()).getSnapshot()).toEqual({
      light: "studio",
      dark: "studio",
      unlocked: false,
    });
  });

  it("migrates a choice made before the split to both modes", () => {
    expect(
      createPaletteModel(paletteStorage({ legacy: "pink" })).getSnapshot(),
    ).toEqual({ light: "pink", dark: "pink", unlocked: false });
  });

  it("reads each mode's own key over the old one", () => {
    const model = createPaletteModel(
      paletteStorage({ legacy: "pink", day: "studio", night: "oled" }),
    );
    expect(model.getSnapshot()).toMatchObject({
      light: "studio",
      dark: "oled",
    });
  });

  it("pink by day and OLED by night: each choice stores its own key and notifies", () => {
    const storage = paletteStorage();
    const model = createPaletteModel(storage);
    let calls = 0;
    model.subscribe(() => {
      calls += 1;
    });
    model.setPalette("light", "pink");
    model.setPalette("dark", "oled");
    expect(storage.day.value).toBe("pink");
    expect(storage.night.value).toBe("oled");
    expect(storage.legacy.value).toBeNull();
    expect(model.getSnapshot()).toMatchObject({ light: "pink", dark: "oled" });
    expect(calls).toBe(2);
    model.setPalette("dark", "oled");
    expect(calls).toBe(2);
  });

  it("refuses a palette for a mode it does not offer", () => {
    const storage = paletteStorage();
    const model = createPaletteModel(storage);
    model.setPalette("light", "oled");
    expect(model.getSnapshot().light).toBe("studio");
    expect(storage.day.value).toBeNull();
  });

  it("the unlock is stored and stays; a stored hidden palette paints whether or not it is listed", () => {
    const storage = paletteStorage();
    const model = createPaletteModel(storage);
    model.setUnlocked(true);
    expect(storage.unlocked.value).toBe("1");
    expect(createPaletteModel(storage).getSnapshot().unlocked).toBe(true);
    model.setPalette("light", "straw");
    model.setUnlocked(false);
    expect(createPaletteModel(storage).getSnapshot()).toEqual({
      light: "straw",
      dark: "studio",
      unlocked: false,
    });
  });

  it("blocked storage keeps the in-memory choice", () => {
    const blocked: ThemeStorage = {
      get: () => {
        throw new Error("blocked");
      },
      set: () => {
        throw new Error("blocked");
      },
    };
    const model = createPaletteModel({
      day: blocked,
      night: blocked,
      legacy: blocked,
      unlocked: blocked,
    });
    expect(model.getSnapshot().light).toBe("studio");
    model.setPalette("light", "pink");
    model.setUnlocked(true);
    expect(model.getSnapshot()).toMatchObject({
      light: "pink",
      unlocked: true,
    });
  });

  it("keeps its own keys, apart from the mode's", () => {
    const keys = [
      PALETTE_KEY,
      DAY_PALETTE_KEY,
      NIGHT_PALETTE_KEY,
      UNLOCKED_KEY,
    ];
    expect(new Set([...keys, THEME_KEY]).size).toBe(5);
    expect(THEME_KEY).toBe("crossy-theme");
    expect(PALETTE_KEY).toBe("crossy-palette");
  });
});
