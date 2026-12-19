// The tri-state theme (design/settings/UX.md, "Appearance"): System is a stored value that keeps
// tracking prefers-color-scheme live; Light and Dark are explicit. Stored light/dark values from
// the old binary toggle migrate unchanged, and the account menu's quick toggle writes an explicit
// value. Pure: storage and the media query are injected fakes, so this runs under node.
import { describe, expect, it } from "vitest";
import {
  PALETTE_KEY,
  THEME_KEY,
  createPaletteModel,
  createThemeModel,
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

// Crossy pink: the palette is a second axis beside light and dark. It is stored in its own key,
// so the mode's System, Light and Dark keep their meaning, and either palette paints both modes.
describe("parsePalette: the stored palette", () => {
  it("reads pink", () => {
    expect(parsePalette("pink")).toBe("pink");
  });

  it("treats nothing stored, studio, or anything unknown as Studio, the default look", () => {
    expect(parsePalette(null)).toBe("studio");
    expect(parsePalette("studio")).toBe("studio");
    expect(parsePalette("Pink")).toBe("studio");
    expect(parsePalette("dark")).toBe("studio");
  });
});

describe("createPaletteModel: the palette persists like the mode", () => {
  it("starts from the stored palette", () => {
    expect(createPaletteModel(memoryStorage("pink")).getSnapshot()).toBe(
      "pink",
    );
    expect(createPaletteModel(memoryStorage()).getSnapshot()).toBe("studio");
  });

  it("choosing a palette stores it and notifies", () => {
    const storage = memoryStorage();
    const model = createPaletteModel(storage);
    let calls = 0;
    model.subscribe(() => {
      calls += 1;
    });
    model.setPalette("pink");
    expect(storage.value).toBe("pink");
    expect(model.getSnapshot()).toBe("pink");
    model.setPalette("pink");
    expect(calls).toBe(1);
    model.setPalette("studio");
    expect(storage.value).toBe("studio");
    expect(calls).toBe(2);
  });

  it("blocked storage keeps the in-memory choice", () => {
    const model = createPaletteModel({
      get: () => {
        throw new Error("blocked");
      },
      set: () => {
        throw new Error("blocked");
      },
    });
    expect(model.getSnapshot()).toBe("studio");
    model.setPalette("pink");
    expect(model.getSnapshot()).toBe("pink");
  });

  it("keeps its own key, apart from the mode's", () => {
    expect(PALETTE_KEY).not.toBe(THEME_KEY);
    expect(THEME_KEY).toBe("crossy-theme");
  });
});
