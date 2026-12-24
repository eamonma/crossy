// A waiting room as the API answers it, for the tests here.
import type { SlopAsk, SlopPerson, SlopWait } from "@crossy/protocol";
import { createMockIdentity } from "../identity";
import type { Identity } from "../identity";

export const TOKEN = "Zk3_9-abcdefghijklmnop";
export const ROOM = "6f1d2c3b-4a59-4e8d-9c7b-1a2b3c4d5e6f";
export const MASK = [
  "....#....",
  "....#....",
  "....#....",
  "........#",
  "###...###",
  "#........",
  "....#....",
  "....#....",
  "....#....",
];

export const person = (
  userId: string,
  over: Partial<SlopPerson> = {},
): SlopPerson => ({
  userId,
  name: userId[0]!.toUpperCase() + userId.slice(1),
  avatarUrl: null,
  here: true,
  start: null,
  ...over,
});

export const waiting = (
  ask: Partial<SlopAsk> = {},
  over: Partial<SlopWait> = {},
): SlopWait => ({
  waitingRoomId: ROOM,
  link: `https://crossy.party/slop/${TOKEN}`,
  host: "mara",
  people: [person("mara"), person("ivo")],
  gameId: null,
  crew: null,
  ...over,
  ask: {
    askId: "a1",
    size: 9,
    level: "medium",
    askedAt: "2026-12-22T20:00:00.000Z",
    usuallySeconds: null,
    state: "queued",
    why: null,
    ahead: 0,
    words: null,
    wordsPrivate: false,
    namesSomeone: false,
    title: null,
    idea: null,
    turned: null,
    tries: [],
    mask: null,
    entries: null,
    ...ask,
  },
});

export const signedInAs = (
  userId: string,
  {
    guest = false,
    features = ["slop"],
  }: { guest?: boolean; features?: readonly ("slop" | "crews")[] } = {},
): Identity =>
  createMockIdentity({
    features,
    initialSession: {
      userId,
      displayName: userId[0]!.toUpperCase() + userId.slice(1),
      isAnonymous: guest,
      avatarUrl: null,
      ...(!guest && features.length > 0 && { features }),
    },
  });
