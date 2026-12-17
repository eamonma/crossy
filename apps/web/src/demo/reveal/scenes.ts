// Prototype only (`?demo=reveal`). The settings the reveal plays in, each one scene: every screen
// in it side by side on one clock. Pure.
//
//   tv         Room with a TV. The TV is the stage; the phones stay quiet (ENDGAME-SURFACE.md
//              2.8 rule 17) except your own buzz in the beat and your colour at your name.
//   remote     Together remotely. Each phone or laptop is its own stage, in sync; your own name
//              fills your screen with your colour.
//   tv-remote  In between: a room with a TV, and one person remote on their laptop.
//   no-tv      In between: a room without a TV. The phones are the stage, in sync.
//   later      Later, alone. The same sequence, no buzz, a shorter beat.
//   solo       Solo. One person; the title is the reveal.
//
// The buzz stands in for a haptic: a private tap on the named person's own phone in the beat,
// before anyone else knows. On a laptop it is the phone in their pocket.
import { positionAt, TIMING } from "./sequence";
import type { Position, Sequence } from "./sequence";

export type SceneKey =
  "tv" | "remote" | "tv-remote" | "no-tv" | "later" | "solo";
export type Form = "tv" | "laptop" | "phone";

export interface Screen {
  readonly id: string;
  readonly form: Form;
  /** Whose screen; null for the TV. */
  readonly owner: string | null;
  /** A stage stages the reveal; a quiet phone glances while a TV stages. */
  readonly role: "stage" | "quiet";
  readonly where: "room" | "remote" | "alone";
}

export interface Scene {
  readonly key: SceneKey;
  readonly label: string;
  readonly screens: readonly Screen[];
  readonly beat: number;
  readonly buzz: boolean;
}

export const SCENES: readonly { key: SceneKey; label: string }[] = [
  { key: "tv", label: "Room with a TV" },
  { key: "remote", label: "Together remotely" },
  { key: "tv-remote", label: "In between: TV room and one remote" },
  { key: "no-tv", label: "In between: a room with no TV" },
  { key: "later", label: "Later, alone" },
  { key: "solo", label: "Solo" },
];

/** Who has a laptop when people are apart: the first and the third, so a scene holds both. */
const onLaptop = (i: number): boolean => i === 0 || i === 2;

export function sceneFor(key: SceneKey, members: readonly string[]): Scene {
  const label = SCENES.find((s) => s.key === key)?.label ?? key;
  const phone = (
    owner: string,
    role: Screen["role"],
    where: Screen["where"],
  ): Screen => ({
    id: `phone-${owner}`,
    form: "phone",
    owner,
    role,
    where,
  });
  const tv: Screen = {
    id: "tv",
    form: "tv",
    owner: null,
    role: "stage",
    where: "room",
  };
  const base = { key, label, beat: TIMING.beat, buzz: true };
  switch (key) {
    case "tv":
      return {
        ...base,
        screens: [tv, ...members.map((m) => phone(m, "quiet", "room"))],
      };
    case "remote":
      return {
        ...base,
        screens: members.map((m, i) =>
          onLaptop(i)
            ? {
                id: `laptop-${m}`,
                form: "laptop",
                owner: m,
                role: "stage",
                where: "remote",
              }
            : phone(m, "stage", "remote"),
        ),
      };
    case "tv-remote": {
      // The one remote person is the last in the room's order.
      const away = members[members.length - 1] ?? "";
      return {
        ...base,
        screens: [
          tv,
          ...members.slice(0, -1).map((m) => phone(m, "quiet", "room")),
          {
            id: `laptop-${away}`,
            form: "laptop",
            owner: away,
            role: "stage",
            where: "remote",
          },
        ],
      };
    }
    case "no-tv":
      return {
        ...base,
        screens: members.map((m) => phone(m, "stage", "room")),
      };
    case "later":
    case "solo": {
      const who = members[0] ?? "";
      return {
        ...base,
        beat: key === "later" ? TIMING.laterBeat : TIMING.beat,
        // Later there is nobody to keep it from; alone there never was.
        buzz: false,
        screens: [
          {
            id: `laptop-${who}`,
            form: "laptop",
            owner: who,
            role: "stage",
            where: "alone",
          },
          phone(who, "stage", "alone"),
        ],
      };
    }
  }
}

export interface ScreenView {
  readonly pos: Position;
  /** The private buzz on this person's phone (or the phone in their pocket). */
  readonly buzz: boolean;
  /** This screen's owner is the one named: their screen takes their colour. */
  readonly mine: boolean;
}

export interface Frame {
  readonly t: number;
  readonly pos: Position;
  readonly views: Readonly<Record<string, ScreenView>>;
}

/** Every screen of a scene at the scene's clock `t`: one position, read by all. */
export function frameAt(scene: Scene, seq: Sequence, t: number): Frame {
  const pos = positionAt(seq, t);
  const card = pos.card;
  const named = (owner: string | null): boolean =>
    owner !== null &&
    card !== null &&
    card.kind === "reveal" &&
    card.userIds.includes(owner);
  const landing = seq.solo ? "title" : "name";
  const views: Record<string, ScreenView> = {};
  for (const s of scene.screens) {
    views[s.id] = {
      pos,
      buzz:
        scene.buzz &&
        pos.phase === "card" &&
        pos.step === "beat" &&
        named(s.owner),
      mine:
        !seq.solo &&
        named(s.owner) &&
        ((pos.phase === "card" && pos.step === landing) || pos.phase === "gap"),
    };
  }
  return { t, pos, views };
}
