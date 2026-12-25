// The rules every look keeps, as a list of what a look does wrong. looks.test.tsx runs it on every look
// in the list, so a new look is tested by being listed.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { act } from "react";
import { parse } from "yaml";
import type { SlopAsk, SlopWait } from "@crossy/protocol";
import { waitScreen } from "@crossy/protocol";
import { show } from "../../crews/crews.test-util";
import { AskWall } from "../AskPage";
import { useAsk } from "../useAsk";
import { heard } from "../patterns";
import { waiting } from "../slop.test-util";
import { WaitView } from "../WaitView";
import type { Dress, WaitActions } from "../WaitView";
import type { SlopApi } from "../api";
import { SUITS } from "./look";
import type { Look } from "./look";
import { nextScene, scenesFrom, stepOf } from "./scenes";

const root = resolve(import.meta.dirname, "../../../../..");
interface Case {
  readonly name: string;
  readonly given: {
    readonly yours?: boolean;
    readonly gameId?: string;
    readonly ask: Partial<SlopAsk>;
  };
}
const { screen: vectors } = JSON.parse(
  readFileSync(resolve(root, "vectors/slop/wait.json"), "utf-8"),
) as { screen: readonly Case[] };

/** What people type that a headline was not thinking of. */
const TYPED = [
  "a".repeat(140),
  "Donaudampfschifffahrtselektrizitätenhauptbetriebswerkbauunterbeamtengesellschaft",
  "голубь и его пятилетний план",
  "خطة الحمامة الخمسية",
  "鳩の五カ年計画",
  "🦐⚖️ 👩‍👩‍👧‍👦 🇧🇪",
  "<b>bold</b> & \"quoted\" 'things'",
];
export const CASES: readonly Case[] = [
  ...vectors,
  ...TYPED.map((words) => ({
    name: `typed: ${words.slice(0, 24)}`,
    given: { yours: true, ask: { state: "words", words } as const },
  })),
];
/** Words the shops' own rules leave out of everything Slop says (copy/slop.yaml, `banned`). */
const BANNED = Object.keys(
  (
    parse(readFileSync(resolve(root, "copy/slop.yaml"), "utf-8")) as {
      banned: Record<string, string>;
    }
  ).banned,
);

const ACTIONS: WaitActions = {
  pick: () => {},
  leave: () => {},
  change: () => {},
  stop: () => {},
  sameWords: () => {},
  keepWords: () => {},
  busy: false,
};
const NOTHING = () => null;
/** A look with no art: the room as every look has it. */
export const BLANK: Look = {
  Him: NOTHING,
  room: {
    Ground: NOTHING,
    Frame: NOTHING,
    Words: NOTHING,
    Window: NOTHING,
    Beside: NOTHING,
    Foot: NOTHING,
  },
  ask: { Ground: NOTHING, Name: NOTHING, Foot: NOTHING, posters: [] },
  decks: {},
  needs: { fonts: [], room: [], ask: [] },
};

const PRESSABLE =
  "a, button, input, textarea, select, iframe, video, audio, [tabindex], [contenteditable], [role=button]";
const plain = (text: string): string =>
  text.replace(/\s+/g, " ").trim().toLowerCase();

export async function draw(
  { name, given }: Case,
  dress: Dress,
  still = false,
): Promise<{ art: Element[]; rest: string; text: string }> {
  const wait: SlopWait = waiting(given.ask, {
    host: given.yours === true ? "mara" : "ivo",
    gameId: given.gameId ?? null,
  });
  const { stage, line } = waitScreen(
    wait.ask,
    wait.gameId,
    given.yours ?? false,
  );
  const page = await show(
    <WaitView
      wait={wait}
      you="mara"
      played={heard(null, wait.ask)}
      act={{
        on:
          stage === "tries" ? "board" : stage === "pattern" ? "panel" : "bill",
        pose: "carry",
      }}
      still={still}
      actions={line === "ready" ? null : ACTIONS}
      dress={{
        ...dress,
        broke: () => {
          throw new Error(`the look threw, at “${name}”`);
        },
        scenes: dress.scenes ?? scenesOf(stepOf(line)),
      }}
    />,
  );
  const copy = page.host.cloneNode(true) as HTMLElement;
  await page.close();
  const art = [...copy.querySelectorAll(".slop-art")];
  const text = plain(art.map((one) => one.textContent).join(" \n "));
  for (const one of art) one.remove();
  return { art, text, rest: copy.innerHTML.replace(/_r_\w+_/g, "id") };
}
/** A step that has gone on for a while. */
function scenesOf(step: Parameters<typeof scenesFrom>[0]) {
  let scenes = scenesFrom(step);
  if (step !== "ready" && step !== "over")
    for (let i = 0; i < 5; i += 1) scenes = nextScene(scenes, step);
  return scenes;
}

/** Everything a look gets wrong, in words. */
export async function faultsOf(look: Look): Promise<string[]> {
  const faults = new Set<string>();
  const cardsOf = (suit: (typeof SUITS)[number]): string[] =>
    Object.values(look.decks).flatMap((deck) =>
      deck[suit].map((card) => plain(card.replaceAll("|", " "))),
    );
  const onlyWhen = {
    ready: cardsOf("ready"),
    over: cardsOf("over"),
  };
  const others = SUITS.filter((s) => s !== "ready" && s !== "over").flatMap(
    cardsOf,
  );

  for (const one of CASES)
    for (const still of [false, true]) {
      const { ask } = one.given;
      const where = `${one.name}${still ? ", less motion" : ""}`;
      const drawn = await draw(one, { look }, still);
      const blank = await draw(one, { look: BLANK }, still);
      if (drawn.rest !== blank.rest)
        faults.add(`${where}: the room itself is not as in every look`);
      for (const art of drawn.art) {
        if (
          art.getAttribute("aria-hidden") !== "true" ||
          !art.hasAttribute("inert")
        )
          faults.add(`${where}: a screen reader would read the art`);
        if (art.querySelector(PRESSABLE) !== null)
          faults.add(`${where}: something in the art can be pressed`);
        for (const image of art.querySelectorAll("img"))
          if (image.getAttribute("alt") !== "")
            faults.add(`${where}: a picture has words for a screen reader`);
      }
      const said = (words: string | null | undefined): boolean =>
        Boolean(words) && drawn.text.includes(plain(words!));
      if (ask.wordsPrivate === true)
        for (const word of (ask.words ?? "").split(" "))
          if (
            word.length > 3 &&
            drawn.text.split(/[^a-z0-9’']+/).includes(plain(word))
          )
            faults.add(`${where}: words kept private are in the art`);
      if (said(ask.title) || said(ask.idea))
        faults.add(`${where}: the puzzle's title or idea is in a joke`);
      const { line } = waitScreen(
        waiting(ask).ask,
        one.given.gameId ?? null,
        one.given.yours ?? false,
      );
      const step = stepOf(line);
      for (const early of ["ready", "over"] as const)
        if (step !== early)
          for (const card of onlyWhen[early])
            if (!others.includes(card) && said(card))
              faults.add(`${where}: says “${card}”, which is not so yet`);
      // Once the puzzle is a game there is nothing left of the look.
      const gone = await draw(one, { look, art: "gone" }, still);
      if (gone.art.length > 0) faults.add(`${where}: some of the art stays`);
      // The board is the same one: it is only ever handed over once its pattern is settled.
      if (
        ask.mask != null &&
        gone.rest.replaceAll('data-dressed="gone"', "") !==
          blank.rest.replaceAll('data-dressed="up"', "")
      )
        faults.add(`${where}: the room changes as the art goes`);
    }

  // How a puzzle came to nothing is the plain line's to say, and a refusal is said to one person alone.
  const ends: string[] = [];
  for (const ask of [
    { state: "stopped" },
    { state: "failed", why: "unfinished" },
    { state: "failed", why: "noCrossword" },
    { state: "refused" },
  ] as const) {
    const given = { yours: true, ask: { ...ask, words: "shrimp law" } };
    const { art } = await draw({ name: "over", given }, { look });
    ends.push(art.map((one) => one.innerHTML).join());
  }
  if (new Set(ends).size > 1)
    faults.add("over: the art tells one kind of end from another");

  const all = [
    ...Object.entries(look.decks).flatMap(([name, deck]) =>
      SUITS.map((suit) => [name, suit, deck[suit]] as const),
    ),
    ...Object.entries(look.lines ?? {}).map(
      ([name, cards]) => [name, "asking", cards] as const,
    ),
  ];
  for (const [name, suit, cards] of all) {
    if (cards.length < 8) faults.add(`${name}, ${suit}: fewer than 8 cards`);
    if (new Set(cards).size !== cards.length)
      faults.add(`${name}, ${suit}: a card is there twice`);
    for (const card of cards) {
      const text = card.replaceAll("|", " ");
      for (const word of BANNED)
        if (new RegExp(`\\b${word}\\b`, "i").test(text))
          faults.add(`${name}, ${suit}: “${text}” says “${word}”`);
      if (/[—–]| - |\.\.\./.test(text))
        faults.add(`${name}, ${suit}: “${text}” has a dash or dots`);
    }
  }

  // The page where a puzzle is asked for: the posters put words in the field and nothing else is pressed.
  let asked = 0;
  const api = {
    ask: () => {
      asked += 1;
      return new Promise(() => {});
    },
    room: () => new Promise(() => {}),
    asking: () => new Promise(() => {}),
  } as unknown as SlopApi;
  const Asking = () => (
    <AskWall
      ask={useAsk({ api, you: "mara", from: null, onRoom: () => {} })}
      onLeave={() => {}}
      visit="a1"
      look={look}
      broke={() => faults.add("asking: something in the look threw")}
    />
  );
  const page = await show(<Asking />);
  for (const art of page.host.querySelectorAll(".slop-art"))
    if (
      art.getAttribute("aria-hidden") !== "true" ||
      art.querySelector(PRESSABLE) !== null
    )
      faults.add("asking: art that is read aloud or can be pressed");
  for (const { words } of look.ask.posters) {
    const poster = page.find(`Use the words “${words}”`);
    if (poster === undefined) {
      faults.add(`asking: no poster for “${words}”`);
      continue;
    }
    await act(async () => poster.click());
    if (page.host.querySelector("textarea")!.value !== words)
      faults.add(`asking: “${words}” is not put in the field`);
  }
  if (asked > 0) faults.add("asking: a poster asks for a puzzle");
  await page.close();
  return [...faults];
}
